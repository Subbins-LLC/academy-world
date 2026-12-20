// The front office (SPEC section 8): the AI front desk chats with parents, books trials, moves or cancels classes,
// and hands jobs to the AI billing clerk. Every hand-off is logged for the owner's board.

import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS } from './llm.js'
import { loadAcademy } from './teacher.js'
import { academyTz, checkCap, estimateTokens, meter } from './usage.js'
import { DEFAULT_TZ, H, addLocalDays, at, dateId, dow, label, monthId, nextMonthId, tzOf } from './kst.js'
import { MIN_INSTANCES } from './warm.js'

export const FRONT_DESK = { name: 'Sunny', label: 'AI front desk' }
export const BILLING = { name: 'Ben', label: 'AI billing clerk' }
// Sunshine English Academy (the shared demo) keeps its made-up tuition when the settings doc has none.
const DEMO_MONTHLY_FEE = 280000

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

interface ClassDef { classId: string; className: string; day: number; time: string; minutes?: number }
interface Slot { id: string; at: number; label: string; classId: string; className: string }

async function loadClasses(academyId: string): Promise<ClassDef[]> {
  const snap = await getFirestore().collection('schedule').where('academyId', '==', academyId).where('type', '==', 'class').get()
  return snap.docs.map((d) => d.data() as ClassDef)
}

/** Class sessions in the next `days` days, in the academy's own time zone, soonest first. */
export function upcomingSlots(classes: ClassDef[], now: number, days = 7, tz = DEFAULT_TZ): Slot[] {
  const out: Slot[] = []
  for (let i = 0; i <= days; i++) {
    // Calendar arithmetic in the academy's zone: stays right across daylight-saving changes.
    const day = addLocalDays(now, i, tz)
    for (const c of classes) {
      if (c.day !== dow(day, tz)) continue
      // A schedule entry with a blank or malformed time is skipped (one bad record must never break the front desk).
      if (typeof c.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) continue
      const slotAt = at(day, c.time, tz)
      if (!Number.isFinite(slotAt)) continue
      if (slotAt < now + 2 * H) continue // need at least 2 hours' notice
      out.push({ id: `${c.classId}@${dateId(day, tz)}`, at: slotAt, label: `${label(slotAt, tz)} (${c.className} class)`, classId: c.classId, className: c.className })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Open class times a child's session can move to: future, not the session itself, not one they already have. */
export function movableTargets<S extends { id: string; at: number; classId: string }>(slots: S[], mine: { id: string; at: number }[], fromId: string, now: number): S[] {
  const mineAt = new Set(mine.map((m) => m.at))
  const mineIds = new Set(mine.map((m) => m.id))
  return slots.filter((s) => s.id !== fromId && s.at > now && !mineIds.has(s.id) && !mineAt.has(s.at))
}

/** Money in the academy's currency. */
export function formatMoney(amount: number, currency: string): string {
  if (currency === 'KRW') return `${Math.round(amount).toLocaleString('en-US')} KRW`
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
  } catch {
    return `${amount.toLocaleString('en-US')} ${currency}`
  }
}

export interface AcademyBilling { tuitionMonthly: number | null; currency: string; lessonMinutes: number | null; ageRange: string | null; trialPolicy: string | null }

/** The academy's own tuition and class facts, read from its settings. Never borrows Sunshine's numbers. */
export function billingFromAcademy(a: DocumentData | undefined): AcademyBilling {
  const st = ((a?.settings ?? {}) as Record<string, unknown>)
  const isDemo = a?.demo === true
  const tuition = Number(st.tuitionMonthly)
  const minutes = Number(st.lessonMinutes)
  const cur = typeof st.currency === 'string' && /^[A-Z]{3}$/.test(st.currency) ? st.currency : isDemo ? 'KRW' : 'USD'
  return {
    tuitionMonthly: tuition > 0 ? tuition : isDemo ? DEMO_MONTHLY_FEE : null,
    currency: cur,
    lessonMinutes: minutes > 0 ? minutes : isDemo ? 50 : null,
    ageRange: typeof st.ageRange === 'string' && st.ageRange.trim() ? st.ageRange.trim().slice(0, 40) : isDemo ? '7 to 14' : null,
    trialPolicy: typeof st.trialPolicy === 'string' && st.trialPolicy.trim() ? st.trialPolicy.trim().slice(0, 80) : isDemo ? 'free 50-minute trial class' : null,
  }
}

/** The facts block for the front desk's prompt, built only from this academy's own settings and real schedule. */
export function buildFacts(academyName: string, b: AcademyBilling, classes: ClassDef[], kids: { firstName: string; studentId: string; level: string; sessions: Slot[] }[], trials: { childName: string; slotLabel: string }[], slots: Slot[]): string {
  const classLines = [...new Set(classes.map((c) => c.classId))].map((id) => {
    const cs = classes.filter((c) => c.classId === id)
    return `${cs[0].className} (${cs.map((c) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][c.day]).join(' and ')} at ${cs[0].time})`
  })
  const lines = [
    `Academy: ${academyName}.`,
    b.ageRange ? `Ages: ${b.ageRange}.` : 'Ages: not set in the system.',
    b.lessonMinutes ? `Class length: ${b.lessonMinutes} minutes.` : 'Class length: not set in the system.',
    b.tuitionMonthly ? `Monthly fee: ${formatMoney(b.tuitionMonthly, b.currency)}.` : 'Monthly fee: not set in the system. Do NOT quote a price; say the academy will confirm it.',
    b.trialPolicy ? `Trial: ${b.trialPolicy}.` : 'Trial policy: not set in the system. Do NOT promise a free trial; say the academy will confirm it.',
    `Classes: ${classLines.join('; ') || 'none set up yet'}.`,
    'Only use the facts above and the ids listed below. If something is not listed or says "not set", say you do not have that information and that the academy will confirm it. Never invent tuition, availability, class times or a trial policy.',
  ]
  return lines.join('\n') + `

Parent's children: ${kids.length ? kids.map((k) => `${k.firstName} (studentId ${k.studentId}, ${k.level}, upcoming classes: ${k.sessions.map((s) => `${s.label} [sessionId ${s.id}]`).join('; ') || 'none this week'})`).join(' | ') : 'none yet'}
Existing trial bookings for this family: ${trials.length ? trials.map((t) => `${t.childName} — ${t.slotLabel}`).join('; ') : 'none'}
Open times this week (for trials and moved classes): ${slots.map((s) => `${s.label} [slotId ${s.id}]`).join('; ') || 'none'}`
}

type Action =
  | { type: 'book_trial'; slotId: string; childName: string; childAge?: number }
  | { type: 'move_class'; studentId: string; sessionId: string; toSlotId: string }
  | { type: 'cancel_class'; studentId: string; sessionId: string }

interface DeskMessage { from: 'parent' | 'desk'; text: string }

export const frontDesk = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60, minInstances: MIN_INSTANCES }, async (req) => {
  const t0 = Date.now()
  // Parents ask Sunny; the academy owner can try the front desk too (it is their academy's assistant).
  const who = staffOrParent(req, ['parent', 'owner'])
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
  // The parent's language: what the app is set to, or Korean writing in the message. Fixed replies follow it.
  const ko = req.data?.lang === 'ko' || /[가-힣]/.test(text)
  const L = (en: string, kr: string) => (ko ? kr : en)

  const now = Date.now()
  const [userSnap, kidsSnap, classes, academySnap, oneOffsSnap, trialsSnap] = await Promise.all([
    db.doc(`users/${who.uid}`).get(),
    db.collection('students').where('academyId', '==', who.academyId).where('parentIds', 'array-contains', who.uid).get(),
    loadClasses(who.academyId),
    db.doc(`academies/${who.academyId}`).get(),
    db.collection('schedule').where('academyId', '==', who.academyId).get(),
    db.collection('trialBookings').where('academyId', '==', who.academyId).get(),
  ])
  const parentName = (userSnap.get('displayName') as string) ?? 'Parent'
  const tz = tzOf(academySnap.get('settings.timezone') ?? academySnap.get('timezone'))
  const allSlots = upcomingSlots(classes, now, 7, tz)
  // Confirmed schedule changes are respected: a class session a child has cancelled or moved is gone for good,
  // and a slot with a booked trial is not offered again.
  const oneOffs = oneOffsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as Record<string, unknown> & { id: string; type?: string; studentId?: string; at?: Timestamp; classId?: string })
  const absenceIds = new Set(oneOffs.filter((s) => s.type === 'cancelled' || s.type === 'moved').map((s) => String(s.id)))
  const trials = trialsSnap.docs.map((d) => d.data()).filter((tr) => tr.status !== 'cancelled')
  const takenByTrial = new Set(trials.filter((tr) => tr.status === 'booked' && tr.slotAt?.toMillis?.() >= now - 2 * H).map((tr) => `${tr.classId}@${dateId(tr.slotAt.toMillis(), tz)}`))
  const slots = allSlots.filter((s) => !takenByTrial.has(s.id))
  const kids = kidsSnap.docs.map((d) => {
    const s = d.data()
    const mine = allSlots.filter((x) => x.classId === s.classId && !absenceIds.has(`absence-${d.id}-${x.id}`))
    // Make-up classes the front desk already booked for this child are real upcoming classes too.
    const makeups: Slot[] = oneOffs
      .map((x) => ({ ...x, atMs: x.at?.toMillis?.() ?? 0 }))
      .filter((x) => x.type === 'makeup' && x.studentId === d.id && x.atMs >= now - 2 * H)
      .map((x) => ({ id: `makeup:${x.id}`, at: x.atMs, label: `${label(x.atMs, tz)} (make-up class)`, classId: String(x.classId ?? ''), className: 'make-up' }))
    return { studentId: d.id, name: s.name as string, firstName: (s.firstName as string) ?? s.name, level: s.level as string, classId: s.classId as string, sessions: [...mine, ...makeups].sort((a, b) => a.at - b.at) }
  })
  const myTrials = trials.filter((tr) => tr.parentUid === who.uid && tr.status === 'booked' && tr.slotAt?.toMillis?.() >= now - 2 * H)

  const settings = await loadAcademy(who.academyId)
  const billing = billingFromAcademy(academySnap.data())
  // "Free" only when the academy's own trial policy says so (never assumed).
  const freeTrial = !!billing.trialPolicy && /free|무료/i.test(billing.trialPolicy)
  const trialWord = freeTrial ? 'Free trial' : 'Trial'
  const facts = buildFacts(String(academySnap.get('name') ?? settings.name), billing, classes, kids, myTrials.map((tr) => ({ childName: String(tr.childName), slotLabel: String(tr.slotLabel) })), slots)

  // Execute one validated action. Returns a human summary and optional hand-off.
  const execute = async (action: Action, t: number): Promise<{ done: null | { type: string; summary: string }; handoff: null | { from: 'front-desk'; to: 'billing'; task: string; result: string }; reply: string }> => {
    const now2 = Timestamp.fromMillis(t)
    if (action.type === 'book_trial') {
      const slot = slots.find((s) => s.id === action.slotId)
      const childName = clip(action.childName, 30).split(' ')[0]
      // An age the parent gave (3 to 18); a missing or odd one stays unknown, never made up.
      const ageN = Math.round(Number(action.childAge))
      const childAge = Number.isFinite(ageN) && ageN >= 3 && ageN <= 18 ? ageN : null
      if (!slot || !childName) {
        const open = slots.slice(0, 4).map((s) => s.label).join(', ')
        return { done: null, handoff: null, reply: L(`Sorry, that time isn't open. Open times: ${open || 'none this week'}. Which works for you?`, `죄송해요, 그 시간은 비어 있지 않아요. 가능한 시간: ${open || '이번 주에는 없어요'}. 어느 시간이 좋으세요?`) }
      }
      // Duplicate protection inside a transaction: the same child cannot be booked twice for the same slot.
      const trialRef = db.collection('trialBookings').doc()
      const task = `Prepare a trial welcome pack for ${childName}`
      const dup = await db.runTransaction(async (tx) => {
        const existing = await tx.get(db.collection('trialBookings').where('academyId', '==', who.academyId).where('status', '==', 'booked').where('slotAt', '==', Timestamp.fromMillis(slot.at)))
        const same = existing.docs.find((x) => String(x.get('childName') ?? '').toLowerCase() === childName.toLowerCase() && (x.get('parentUid') === who.uid || x.get('parentUid') == null))
        if (same) return same.get('slotLabel') as string
        // A slot holds one trial: another family that booked this class time a moment ago wins, re-checked here.
        if (existing.docs.some((x) => x.get('classId') === slot.classId)) return { taken: true as const }
        tx.set(trialRef, {
          academyId: who.academyId, parentUid: who.uid, parentName, childName, childAge,
          slotAt: Timestamp.fromMillis(slot.at), slotLabel: slot.label, classId: slot.classId,
          status: 'booked', bookedBy: 'front-desk', createdAt: now2,
        })
        tx.set(db.collection('schedule').doc(`trial-${trialRef.id}`), {
          type: 'trial', academyId: who.academyId, at: Timestamp.fromMillis(slot.at), classId: slot.classId,
          label: `${trialWord}: ${childName}${childAge ? ` (${childAge})` : ''}`, trialId: trialRef.id, parentUid: who.uid,
        })
        // Billing's part of the hand-off: a welcome pack with a first-month invoice draft, test mode only.
        // A first-month amount is included only when the academy has set its tuition.
        tx.set(db.collection('invoices').doc(`trial-${trialRef.id}`), {
          academyId: who.academyId, parentIds: [who.uid], studentId: null, childName, type: 'trial-welcome',
          month: monthId(slot.at, tz), amount: 0, firstMonthDraft: billing.tuitionMonthly, currency: billing.currency, status: 'draft', testMode: true,
          note: `${trialWord} on ${slot.label}${billing.trialPolicy ? ` (${billing.trialPolicy})` : ' (trial policy not set: the academy confirms any fee)'}. ` + (billing.tuitionMonthly
            ? `First month ${formatMoney(billing.tuitionMonthly, billing.currency)} only if they join.`
            : 'Monthly tuition is not set yet, so no amount is shown.'),
          createdAt: now2,
        })
        const log = db.collection('staffLog')
        tx.set(log.doc(), { academyId: who.academyId, at: now2, who: 'front-desk', what: `Booked a ${freeTrial ? 'free ' : ''}trial for ${childName}${childAge ? ` (age ${childAge})` : ''}, ${slot.label}`, ref: trialRef.id })
        tx.set(log.doc(), { academyId: who.academyId, at: Timestamp.fromMillis(now2.toMillis() + 1), who: 'front-desk', what: `Handed off to billing: ${task.charAt(0).toLowerCase()}${task.slice(1)}`, handoff: 'billing', ref: trialRef.id })
        tx.set(log.doc(), { academyId: who.academyId, at: Timestamp.fromMillis(now2.toMillis() + 2), who: 'billing', what: `Drafted ${childName}'s trial welcome pack and a first-month invoice draft (test mode)`, ref: trialRef.id })
        return ''
      })
      if (typeof dup === 'object') {
        const others = slots.filter((s) => s.id !== slot.id).slice(0, 3).map((s) => s.label).join(', ')
        return { done: null, handoff: null, reply: L(`Sorry, ${slot.label} was just booked by another family.${others ? ` Open times: ${others}.` : ''} Which works for you?`, `죄송해요, ${slot.label}은 방금 다른 가족이 예약했어요.${others ? ` 가능한 시간: ${others}.` : ''} 어느 시간이 좋으세요?`) }
      }
      if (dup) return { done: null, handoff: null, reply: L(`${childName} is already booked for a trial on ${dup}. Is there another day you would like instead?`, `${childName}은(는) 이미 ${dup}에 체험 수업이 예약되어 있어요. 다른 날을 원하세요?`) }
      return {
        done: { type: 'book_trial', summary: `Trial for ${childName}, ${slot.label}` },
        handoff: { from: 'front-desk', to: 'billing', task, result: `Welcome pack and first-month invoice draft for ${childName} (test mode)` },
        reply: '',
      }
    }
    // move_class or cancel_class
    const kid = kids.find((k) => k.studentId === action.studentId)
    const session = kid?.sessions.find((s) => s.id === action.sessionId && !s.id.startsWith('makeup:'))
    // A move goes to any open future class time the child doesn't already have (earlier or later, any class),
    // never to the session being moved, a past time, or a time that overlaps one of the child's own classes.
    const target = action.type === 'move_class' && kid ? movableTargets(slots, kid.sessions, session?.id ?? '', t).find((s) => s.id === action.toSlotId) : null
    if (!kid || !session || (action.type === 'move_class' && !target)) {
      const next = kid ? kid.sessions.slice(0, 3).map((s) => s.label).join(', ') || L('none', '없음') : ''
      const noSpare = action.type === 'move_class' && kid && session && movableTargets(slots, kid.sessions, session.id, t).length === 0
      if (noSpare) return { done: null, handoff: null, reply: L(`There's no other open class time this week to move ${kid!.firstName} to. I can cancel this class instead, or the academy can help directly.`, `이번 주에는 ${kid!.firstName}을(를) 옮길 다른 수업 시간이 없어요. 이 수업을 취소하거나 학원에 직접 문의하실 수 있어요.`) }
      return { done: null, handoff: null, reply: L(`Sorry, I couldn't find that class. ${kid ? `${kid.firstName}'s next classes: ${next}.` : ''} Which one should I change?`, `죄송해요, 그 수업을 찾지 못했어요. ${kid ? `${kid.firstName}의 다음 수업: ${next}.` : ''} 어떤 수업을 바꿀까요?`) }
    }
    // Every guardian of the child sees the change, not only the one who asked for it.
    const guardians = (kidsSnap.docs.find((d) => d.id === kid.studentId)?.get('parentIds') as string[] | undefined) ?? []
    const base = { academyId: who.academyId, studentId: kid.studentId, parentIds: [...new Set([who.uid, ...guardians])], createdAt: now2, by: 'front-desk' }
    // One transaction: if another guardian already moved or cancelled this session (or the confirmation is stale),
    // nothing is written twice and the parent is told what already happened.
    const absenceRef = db.collection('schedule').doc(`absence-${kid.studentId}-${session.id}`)
    const already = await db.runTransaction(async (tx) => {
      const cur = await tx.get(absenceRef)
      if (cur.exists) return String(cur.get('type') ?? 'changed')
      tx.set(absenceRef, { ...base, type: action.type === 'move_class' ? 'moved' : 'cancelled', at: Timestamp.fromMillis(session.at), label: `${kid.firstName}: ${action.type === 'move_class' ? 'moved' : 'cancelled'} (${session.label})` })
      if (target) tx.set(db.collection('schedule').doc(`makeup-${kid.studentId}-${target.id}`), { ...base, type: 'makeup', at: Timestamp.fromMillis(target.at), classId: target.classId, label: `${kid.firstName}: make-up class (${target.label})` })
      tx.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: now2, who: 'front-desk', what: target ? `Moved ${kid.firstName}'s class from ${session.label} to ${target.label}` : `Cancelled ${kid.firstName}'s class on ${session.label}` })
      return ''
    })
    if (already) return { done: null, handoff: null, reply: L(`${kid.firstName}'s class on ${session.label} was already ${already === 'cancelled' ? 'cancelled' : 'moved'}. Nothing else was changed.`, `${kid.firstName}의 ${session.label} 수업은 이미 ${already === 'cancelled' ? '취소' : '변경'}되었어요. 더 바뀐 것은 없어요.`) }
    return { done: { type: action.type, summary: target ? `${kid.firstName}: ${session.label} → ${target.label}` : `${kid.firstName}: cancelled ${session.label}` }, handoff: null, reply: '' }
  }

  // A confirmed schedule change from the confirmation card: validate and execute the exact action the parent approved.
  const confirmAction = req.data?.confirmAction as Action | undefined
  if (confirmAction && (confirmAction.type === 'move_class' || confirmAction.type === 'cancel_class')) {
    const ca = confirmAction as { type: 'move_class' | 'cancel_class'; studentId?: unknown; sessionId?: unknown; toSlotId?: unknown }
    const action: Action = ca.type === 'move_class'
      ? { type: 'move_class', studentId: String(ca.studentId ?? ''), sessionId: String(ca.sessionId ?? ''), toSlotId: String(ca.toSlotId ?? '') }
      : { type: 'cancel_class', studentId: String(ca.studentId ?? ''), sessionId: String(ca.sessionId ?? '') }
    const r = await execute(action, now)
    // Say only what actually happened: the academy's schedule (which staff see) is updated; no message is sent.
    const reply = r.done
      ? L(`Done — ${r.done.summary}. The academy's schedule is updated.`, `완료했어요 — ${r.done.summary}. 학원 시간표에 반영됐어요.`)
      : r.reply
    return { reply, done: r.done, handoff: null, pending: null, ms: Date.now() - t0 }
  }

  const system = `You are ${FRONT_DESK.name}, the ${FRONT_DESK.label} at the academy. You are an AI and say so if asked.
You chat with a parent on the academy website. Be warm, clear and brief: 1 to 3 short sentences. Reply in the language the parent writes in (English or Korean).
You can: answer questions about the academy, book a trial class for a new child (call it free only if the trial policy says so), and move or cancel one of the parent's children's classes.
Before booking a trial you need the child's first name; ask for their age if the parent hasn't said it, but don't insist. Never say you have told or messaged anyone: you update the schedule, which staff can see.
Only take an action when the parent has clearly asked for it and you know every detail; otherwise ask one short question. Never invent times: use only the ids listed below.
Never ask for or repeat personal details beyond a child's first name and age. You cannot take payments.

Facts:
${facts}

Parent: ${parentName}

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
  void meter(who.academyId, { kind: 'frontDesk', provider: r.providerId, tokensIn: r.usage?.prompt_tokens ?? estimateTokens(system), tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text), firstMs: Date.now() - tDesk })
  let reply = clip(out.reply, 600) || 'Sorry, could you say that again?'
  const action = out.action && typeof out.action === 'object' ? out.action : null

  let done: null | { type: string; summary: string } = null
  let handoff: null | { from: 'front-desk'; to: 'billing'; task: string; result: string } = null
  let pending: null | { type: 'move_class' | 'cancel_class'; studentId: string; sessionId: string; toSlotId?: string; summary: string } = null

  if (action?.type === 'book_trial') {
    const ex = await execute(action, now)
    reply = ex.reply || reply
    done = ex.done
    handoff = ex.handoff
  } else if (action?.type === 'move_class' || action?.type === 'cancel_class') {
    // Significant schedule changes always get an explicit confirmation step before anything is written.
    const kid = kids.find((k) => k.studentId === action.studentId)
    const session = kid?.sessions.find((s) => s.id === action.sessionId && !s.id.startsWith('makeup:'))
    const target = action.type === 'move_class' ? slots.find((s) => s.id === action.toSlotId && s.classId !== kid?.classId && s.at > (session?.at ?? 0)) : null
    if (!kid || !session || (action.type === 'move_class' && !target)) {
      reply = `Sorry, I couldn't find that class. ${kid ? `${kid.firstName}'s next classes: ${kid.sessions.slice(0, 3).map((s) => s.label).join(', ') || 'none'}.` : ''} Which one should I change?`
    } else if (action.type === 'move_class') {
      const summary = `${kid.firstName}: ${session.label} → ${target!.label}`
      pending = { type: 'move_class', studentId: kid.studentId, sessionId: session.id, toSlotId: target!.id, summary }
      reply = `Just to confirm: move ${kid.firstName}'s class from ${session.label} to ${target!.label}?`
    } else {
      const summary = `${kid.firstName}: cancel ${session.label}`
      pending = { type: 'cancel_class', studentId: kid.studentId, sessionId: session.id, summary }
      reply = `Just to confirm: cancel ${kid.firstName}'s class on ${session.label}?`
    }
  }

  return { reply, done, handoff, pending, ms: Date.now() - t0 }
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
  const [students, invoices, academySnap] = await Promise.all([
    db.collection('students').where('academyId', '==', who.academyId).get(),
    db.collection('invoices').where('academyId', '==', who.academyId).where('month', '==', thisMonth).get(),
    db.doc(`academies/${who.academyId}`).get(),
  ])
  await checkCap(who.academyId)
  const unpaid = invoices.docs.filter((d) => d.get('status') === 'unpaid')
  const names = new Map(students.docs.map((d) => [d.id, (d.get('firstName') as string) ?? d.get('name')]))
  const billing = billingFromAcademy(academySnap.data())
  // No tuition configured: never draft invoices with an invented price. The owner is told what to set.
  if (!billing.tuitionMonthly) {
    await logStaff(who.academyId, 'billing', `Could not draft ${nextMonth} invoices: monthly tuition is not set in Academy setup > Settings`)
    return { drafted: 0, flagged: unpaid.length, month: nextMonth, needsTuition: true, ms: Date.now() - t0 }
  }
  const fee = billing.tuitionMonthly
  const feeText = formatMoney(fee, billing.currency)

  // One model call for all reminder drafts (English and Korean). Drafts only; the academy decides whether to send.
  let drafts: Record<string, { en: string; ko: string }> = {}
  if (unpaid.length) {
    const r = await chat(
      'STAFF_MODEL',
      [
        { role: 'system', content: `You are ${BILLING.name}, the ${BILLING.label} at an English academy. Write short, kind payment reminder drafts for parents. Sign as "${BILLING.name} (AI billing clerk)". Reply with JSON only.` },
        { role: 'user', content: `Unpaid ${thisMonth} tuition (${feeText}) for: ${unpaid.map((d) => `${d.get('studentId')} = ${names.get(d.get('studentId'))}`).join(', ')}.\nReturn {"<studentId>": {"en": "2 sentences", "ko": "2 sentences in natural Korean"}} for each.` },
      ],
      { maxTokens: 900, temperature: 0.3, json: true },
    )
    void meter(who.academyId, { kind: 'billing', provider: r.providerId, tokensIn: r.usage?.prompt_tokens ?? 300, tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text) })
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
      academyId: who.academyId, studentId: s.id, parentIds: s.get('parentIds') ?? [], month: nextMonth, amount: fee, currency: billing.currency,
      status: 'draft', testMode: true, createdAt: ts, by: 'billing',
    }, { merge: true })
  }
  for (const d of unpaid) {
    const dr = drafts[d.get('studentId') as string]
    batch.set(d.ref, { flagged: true, flaggedAt: ts, ...(dr?.en ? { reminderDraft: { en: clip(dr.en, 400), ko: clip(dr.ko, 400) } } : {}) }, { merge: true })
  }
  batch.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: ts, who: 'billing', what: `Drafted ${students.size} invoices for ${nextMonth} (test mode) and flagged ${unpaid.length} unpaid for ${thisMonth} with reminder drafts` })
  await batch.commit()
  return { drafted: students.size, flagged: unpaid.length, month: nextMonth, currency: billing.currency, needsTuition: false, ms: Date.now() - t0 }
})
