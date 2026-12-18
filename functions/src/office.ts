// The front office (SPEC section 8): the AI front desk chats with parents, books trials, moves or cancels classes,
// and hands jobs to the AI billing clerk. Every hand-off is logged for the owner's board.

import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS } from './llm.js'
import { loadAcademy } from './teacher.js'
import { academyTz, checkCap, estimateTokens, meter } from './usage.js'
import { DAY, DEFAULT_TZ, H, at, dateId, dayStart, dow, label, monthId, nextMonthId, tzOf } from './kst.js'
import { MIN_INSTANCES } from './warm.js'

export const FRONT_DESK = { name: 'Sunny', label: 'AI front desk' }
export const BILLING = { name: 'Ben', label: 'AI billing clerk' }
const MONTHLY_FEE = 280000

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

export async function logStaff(academyId: string, who: 'front-desk' | 'billing' | 'teacher' | 'owner', what: string, extra: Record<string, unknown> = {}) {
  await getFirestore().collection('staffLog').add({ academyId, at: Timestamp.now(), who, what, ...extra })
}

function staffOrParent(req: CallableRequest, roles: string[]) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const role = req.auth.token.role as string
  if (!roles.includes(role)) throw new HttpsError('permission-denied', 'Not allowed for this role.')
  return { uid: req.auth.uid, role, academyId: req.auth.token.academyId as string }
}

interface ClassDef { classId: string; className: string; day: number; time: string }
interface Slot { id: string; at: number; label: string; classId: string; className: string }

async function loadClasses(academyId: string): Promise<ClassDef[]> {
  const snap = await getFirestore().collection('schedule').where('academyId', '==', academyId).where('type', '==', 'class').get()
  return snap.docs.map((d) => d.data() as ClassDef)
}

/** Class sessions in the next `days` days, in the academy's own time zone, soonest first. */
export function upcomingSlots(classes: ClassDef[], now: number, days = 7, tz = DEFAULT_TZ): Slot[] {
  const out: Slot[] = []
  const today = dayStart(now, tz)
  for (let i = 0; i <= days; i++) {
    // Midday of the i-th local day, then back to its midnight (stays right across daylight saving changes).
    const day = i === 0 ? today : dayStart(today + i * DAY + 12 * H, tz)
    for (const c of classes) {
      if (c.day !== dow(day, tz)) continue
      const slotAt = at(day, c.time, tz)
      if (slotAt < now + 2 * H) continue // need at least 2 hours' notice
      out.push({ id: `${c.classId}@${dateId(day, tz)}`, at: slotAt, label: `${label(slotAt, tz)} (${c.className} class)`, classId: c.classId, className: c.className })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

type Action =
  | { type: 'book_trial'; slotId: string; childName: string; childAge?: number }
  | { type: 'move_class'; studentId: string; sessionId: string; toSlotId: string }
  | { type: 'cancel_class'; studentId: string; sessionId: string }

interface DeskMessage { from: 'parent' | 'desk'; text: string }

export const frontDesk = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60, minInstances: MIN_INSTANCES }, async (req) => {
  const t0 = Date.now()
  const who = staffOrParent(req, ['parent'])
  // Warm-up when a parent signs in or walks toward the office: boots this instance (cold starts take ~25 s) so
  // Sunny's first real reply comes in seconds. No AI call, no cost.
  if (req.data?.warm) {
    await rateLimit(req, RATE_LIMITS.warm)
    return { warm: true, ms: Date.now() - t0 }
  }
  await rateLimit(req, RATE_LIMITS.desk)
  const db = getFirestore()
  const text = clip(req.data?.text, 500)
  if (!text) throw new HttpsError('invalid-argument', 'text is required')
  await checkCap(who.academyId)
  const history = (Array.isArray(req.data?.history) ? (req.data.history as DeskMessage[]) : []).slice(-10)

  const now = Date.now()
  const [userSnap, kidsSnap, classes, academySnap] = await Promise.all([
    db.doc(`users/${who.uid}`).get(),
    db.collection('students').where('academyId', '==', who.academyId).where('parentIds', 'array-contains', who.uid).get(),
    loadClasses(who.academyId),
    db.doc(`academies/${who.academyId}`).get(),
  ])
  const parentName = (userSnap.get('displayName') as string) ?? 'Parent'
  const tz = tzOf(academySnap.get('settings.timezone') ?? academySnap.get('timezone'))
  const slots = upcomingSlots(classes, now, 7, tz)
  const kids = kidsSnap.docs.map((d) => {
    const s = d.data()
    const sessions = slots.filter((x) => x.classId === s.classId)
    return { studentId: d.id, name: s.name as string, firstName: (s.firstName as string) ?? s.name, level: s.level as string, classId: s.classId as string, sessions }
  })

  const settings = await loadAcademy(who.academyId)
  const facts = `Academy: ${academySnap.get('name') ?? settings.name}. English classes for ages 7 to 14, 50 minutes, twice a week, small groups.
Monthly fee: 280,000 KRW. A free 50-minute trial class is available for new children.
Every child also gets extra speaking practice with ${settings.teacherName}, the academy's AI teacher, who remembers each child's progress.
Classes: ${[...new Set(classes.map((c) => c.classId))].map((id) => {
    const cs = classes.filter((c) => c.classId === id)
    return `${cs[0].className} (${cs.map((c) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][c.day]).join(' and ')} at ${cs[0].time})`
  }).join('; ')}.`

  const system = `You are ${FRONT_DESK.name}, the ${FRONT_DESK.label} at the academy. You are an AI and say so if asked.
You chat with a parent on the academy website. Be warm, clear and brief: 1 to 3 short sentences. Reply in the language the parent writes in (English or Korean).
You can: answer questions about the academy, book a free trial class for a new child, and move or cancel one of the parent's children's classes.
Only take an action when the parent has clearly asked for it and you know every detail; otherwise ask one short question. Never invent times: use only the ids listed below.
Never ask for or repeat personal details beyond a child's first name and age. You cannot take payments.

Facts:
${facts}

Parent: ${parentName}
Their children: ${kids.length ? kids.map((k) => `${k.firstName} (studentId ${k.studentId}, ${k.level}, upcoming classes: ${k.sessions.map((s) => `${s.label} [sessionId ${s.id}]`).join('; ') || 'none this week'})`).join(' | ') : 'none yet'}
Open times this week (for trials and moved classes): ${slots.map((s) => `${s.label} [slotId ${s.id}]`).join('; ')}

Reply with JSON only:
{"reply": "what you say to the parent",
 "action": null
   or {"type": "book_trial", "slotId": "...", "childName": "...", "childAge": 9}
   or {"type": "move_class", "studentId": "...", "sessionId": "...", "toSlotId": "..."}
   or {"type": "cancel_class", "studentId": "...", "sessionId": "..."}}`

  const tDesk = Date.now()
  const r = await chat(
    'STAFF_MODEL',
    [
      { role: 'system', content: system },
      ...history.map((m) => ({ role: m.from === 'parent' ? ('user' as const) : ('assistant' as const), content: m.from === 'parent' ? m.text : JSON.stringify({ reply: m.text, action: null }) })),
      { role: 'user', content: text },
    ],
    { maxTokens: 300, temperature: 0.3, json: true },
  )
  let out: { reply?: string; action?: Action | null }
  try {
    out = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
  } catch {
    out = { reply: r.text.replace(/[{}"]/g, '').slice(0, 300), action: null }
  }
  void meter(who.academyId, { kind: 'frontDesk', tokensIn: r.usage?.prompt_tokens ?? estimateTokens(system), tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text), firstMs: Date.now() - tDesk })
  let reply = clip(out.reply, 600) || 'Sorry, could you say that again?'
  const action = out.action && typeof out.action === 'object' ? out.action : null

  let done: null | { type: string; summary: string } = null
  let handoff: null | { from: 'front-desk'; to: 'billing'; task: string; result: string } = null
  const now2 = Timestamp.now()

  if (action?.type === 'book_trial') {
    const slot = slots.find((s) => s.id === action.slotId)
    const childName = clip(action.childName, 30).split(' ')[0]
    const childAge = Math.max(3, Math.min(18, Math.round(Number(action.childAge) || 0))) || null
    if (!slot || !childName) {
      reply = `Sorry, that time isn't open. Open times: ${slots.slice(0, 4).map((s) => s.label).join(', ')}. Which works for you?`
    } else {
      const trialRef = db.collection('trialBookings').doc()
      const task = `Prepare a trial welcome pack for ${childName}`
      await db.runTransaction(async (tx) => {
        tx.set(trialRef, {
          academyId: who.academyId, parentUid: who.uid, parentName, childName, childAge,
          slotAt: Timestamp.fromMillis(slot.at), slotLabel: slot.label, classId: slot.classId,
          status: 'booked', bookedBy: 'front-desk', createdAt: now2,
        })
        tx.set(db.collection('schedule').doc(`trial-${trialRef.id}`), {
          type: 'trial', academyId: who.academyId, at: Timestamp.fromMillis(slot.at), classId: slot.classId,
          label: `Free trial: ${childName}${childAge ? ` (${childAge})` : ''}`, trialId: trialRef.id, parentUid: who.uid,
        })
        // Billing's part of the hand-off: a welcome pack with a first-month invoice draft, test mode only.
        tx.set(db.collection('invoices').doc(`trial-${trialRef.id}`), {
          academyId: who.academyId, parentIds: [who.uid], studentId: null, childName, type: 'trial-welcome',
          month: monthId(slot.at, tz), amount: 0, firstMonthDraft: MONTHLY_FEE, currency: 'KRW', status: 'draft', testMode: true,
          note: `Free trial on ${slot.label}. First month ${MONTHLY_FEE.toLocaleString('en-US')} KRW only if they join.`, createdAt: now2,
        })
        const log = db.collection('staffLog')
        tx.set(log.doc(), { academyId: who.academyId, at: now2, who: 'front-desk', what: `Booked a free trial for ${childName}${childAge ? ` (age ${childAge})` : ''}, ${slot.label}`, ref: trialRef.id })
        tx.set(log.doc(), { academyId: who.academyId, at: Timestamp.fromMillis(now2.toMillis() + 1), who: 'front-desk', what: `Handed off to billing: ${task.charAt(0).toLowerCase()}${task.slice(1)}`, handoff: 'billing', ref: trialRef.id })
        tx.set(log.doc(), { academyId: who.academyId, at: Timestamp.fromMillis(now2.toMillis() + 2), who: 'billing', what: `Drafted ${childName}'s trial welcome pack and a first-month invoice draft (test mode)`, ref: trialRef.id })
      })
      done = { type: 'book_trial', summary: `Trial for ${childName}, ${slot.label}` }
      handoff = { from: 'front-desk', to: 'billing', task, result: `Welcome pack and first-month invoice draft for ${childName} (test mode)` }
    }
  } else if (action?.type === 'move_class' || action?.type === 'cancel_class') {
    const kid = kids.find((k) => k.studentId === action.studentId)
    const session = kid?.sessions.find((s) => s.id === action.sessionId)
    const target = action.type === 'move_class' ? slots.find((s) => s.id === action.toSlotId && s.classId !== kid?.classId) : null
    if (!kid || !session || (action.type === 'move_class' && !target)) {
      reply = `Sorry, I couldn't find that class. ${kid ? `${kid.firstName}'s next classes: ${kid.sessions.slice(0, 3).map((s) => s.label).join(', ')}.` : ''} Which one should I change?`
    } else {
      const base = { academyId: who.academyId, studentId: kid.studentId, parentIds: [who.uid], createdAt: now2, by: 'front-desk' }
      const batch = db.batch()
      batch.set(db.collection('schedule').doc(`absence-${kid.studentId}-${session.id}`), { ...base, type: action.type === 'move_class' ? 'moved' : 'cancelled', at: Timestamp.fromMillis(session.at), label: `${kid.firstName}: ${action.type === 'move_class' ? 'moved' : 'cancelled'} (${session.label})` })
      if (target) batch.set(db.collection('schedule').doc(`makeup-${kid.studentId}-${target.id}`), { ...base, type: 'makeup', at: Timestamp.fromMillis(target.at), classId: target.classId, label: `${kid.firstName}: make-up class (${target.label})` })
      batch.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: now2, who: 'front-desk', what: target ? `Moved ${kid.firstName}'s class from ${session.label} to ${target.label}` : `Cancelled ${kid.firstName}'s class on ${session.label}` })
      await batch.commit()
      done = { type: action.type, summary: target ? `${kid.firstName}: ${session.label} → ${target.label}` : `${kid.firstName}: cancelled ${session.label}` }
    }
  }

  return { reply, done, handoff, ms: Date.now() - t0 }
})

/** The billing clerk drafts next month's invoices (test mode) and flags unpaid ones, with polite reminder drafts. Nothing is sent. */
export const billingRun = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60, minInstances: 0 }, async (req) => {
  const t0 = Date.now()
  const who = staffOrParent(req, ['owner', 'teacher-admin'])
  await rateLimit(req, RATE_LIMITS.billing)
  const db = getFirestore()
  const now = Date.now()
  const tz = await academyTz(who.academyId)
  const thisMonth = monthId(now, tz)
  const nextMonth = nextMonthId(now, tz)
  const [students, invoices] = await Promise.all([
    db.collection('students').where('academyId', '==', who.academyId).get(),
    db.collection('invoices').where('academyId', '==', who.academyId).where('month', '==', thisMonth).get(),
  ])
  await checkCap(who.academyId)
  const unpaid = invoices.docs.filter((d) => d.get('status') === 'unpaid')
  const names = new Map(students.docs.map((d) => [d.id, (d.get('firstName') as string) ?? d.get('name')]))

  // One model call for all reminder drafts (English and Korean). Drafts only; the academy decides whether to send.
  let drafts: Record<string, { en: string; ko: string }> = {}
  if (unpaid.length) {
    const r = await chat(
      'STAFF_MODEL',
      [
        { role: 'system', content: `You are ${BILLING.name}, the ${BILLING.label} at an English academy. Write short, kind payment reminder drafts for parents. Sign as "${BILLING.name} (AI billing clerk)". Reply with JSON only.` },
        { role: 'user', content: `Unpaid ${thisMonth} tuition (280,000 KRW) for: ${unpaid.map((d) => `${d.get('studentId')} = ${names.get(d.get('studentId'))}`).join(', ')}.\nReturn {"<studentId>": {"en": "2 sentences", "ko": "2 sentences in natural Korean"}} for each.` },
      ],
      { maxTokens: 900, temperature: 0.3, json: true },
    )
    void meter(who.academyId, { kind: 'billing', tokensIn: r.usage?.prompt_tokens ?? 300, tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text) })
    try {
      drafts = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
    } catch {
      drafts = {}
    }
  }

  const batch = db.batch()
  const ts = Timestamp.now()
  for (const s of students.docs) {
    batch.set(db.doc(`invoices/${s.id}-${nextMonth}`), {
      academyId: who.academyId, studentId: s.id, parentIds: s.get('parentIds') ?? [], month: nextMonth, amount: MONTHLY_FEE, currency: 'KRW',
      status: 'draft', testMode: true, createdAt: ts, by: 'billing',
    }, { merge: true })
  }
  for (const d of unpaid) {
    const dr = drafts[d.get('studentId') as string]
    batch.set(d.ref, { flagged: true, flaggedAt: ts, ...(dr?.en ? { reminderDraft: { en: clip(dr.en, 400), ko: clip(dr.ko, 400) } } : {}) }, { merge: true })
  }
  batch.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: ts, who: 'billing', what: `Drafted ${students.size} invoices for ${nextMonth} (test mode) and flagged ${unpaid.length} unpaid for ${thisMonth} with reminder drafts` })
  await batch.commit()
  return { drafted: students.size, month: nextMonth, flagged: unpaid.length, ms: Date.now() - t0 }
})
