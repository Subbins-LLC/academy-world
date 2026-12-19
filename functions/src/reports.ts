// "Write this week's parent reports" (SPEC section 8): one click writes every student's weekly report in English and Korean.
// Reports are always labelled as written by the AI teacher. This week's activity is reported as this week; last
// week is only context. Only missing reports are written, and a retry can be limited to the students that failed.
import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS } from './llm.js'
import { addLocalDays, weekId, weekStart } from './kst.js'
import { logStaff } from './office.js'
import { loadAcademy } from './teacher.js'
import { teacherFor, teacherNameFor } from './teachers.js'
import { checkCap, estimateTokens, meter } from './usage.js'
import { MIN_INSTANCES } from './warm.js'

const CONCURRENCY = 20
const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    }),
  )
  return out
}

export interface ReportLesson { date: number; minutes: number; score?: number | null; source?: string; summary?: string }

/** Split a student's lessons into this calendar week (academy time zone) and last week (context only). Pure. */
export function splitWeeks(lessons: ReportLesson[], weekBegin: number, prevBegin: number): { thisWeek: ReportLesson[]; lastWeek: ReportLesson[] } {
  const thisWeek = lessons.filter((l) => l.date >= weekBegin).sort((a, b) => a.date - b.date)
  const lastWeek = lessons.filter((l) => l.date >= prevBegin && l.date < weekBegin).sort((a, b) => a.date - b.date)
  return { thisWeek, lastWeek }
}

/** One line describing a set of lessons. Only individual lessons have an academic points figure; group lessons are counted as practice. */
export function weekFacts(label: string, ls: ReportLesson[]): string {
  if (!ls.length) return `${label}: no lessons.`
  const minutes = ls.reduce((a, l) => a + (Number(l.minutes) || 0), 0)
  const individual = ls.filter((l) => l.source !== 'group')
  const group = ls.length - individual.length
  const pts = individual.map((l) => l.score).filter((x): x is number => typeof x === 'number')
  const parts = [`${ls.length} lesson${ls.length === 1 ? '' : 's'} (${minutes} minutes of speaking practice)`]
  if (individual.length) parts.push(`${individual.length} one-on-one with the AI teacher${pts.length ? `, earned points in order: ${pts.join(', ')} (points: 10 for a sentence right first time, 4 after a correction — not a percentage)` : ''}`)
  if (group) parts.push(`${group} group class${group === 1 ? '' : 'es'} (participation only)`)
  return `${label}: ${parts.join('; ')}.`
}

export const writeReports = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 120, minInstances: MIN_INSTANCES, memory: '512MiB' }, async (req) => {
  const t0 = Date.now()
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const role = req.auth.token.role as string
  if (role !== 'owner' && role !== 'teacher-admin') throw new HttpsError('permission-denied', 'Only staff can write reports.')
  await rateLimit(req, RATE_LIMITS.reports)
  const academyId = req.auth.token.academyId as string
  const db = getFirestore()
  const now = Date.now()
  const settings = await loadAcademy(academyId, true)
  const tz = settings.timezone
  const week = weekId(now, tz)
  await checkCap(academyId)
  const weekBegin = weekStart(now, tz)
  const prevBegin = addLocalDays(weekBegin, -7, tz) // calendar arithmetic: right across daylight-saving changes
  const since = Timestamp.fromMillis(prevBegin)

  const [students, memories, lessons, classes, units, existing] = await Promise.all([
    db.collection('students').where('academyId', '==', academyId).get(),
    db.collection('memory').where('academyId', '==', academyId).get(),
    db.collection('lessons').where('academyId', '==', academyId).where('date', '>=', since).get(),
    db.collection('classes').where('academyId', '==', academyId).get(),
    db.collection('units').where('academyId', '==', academyId).get(),
    db.collection('reports').where('academyId', '==', academyId).where('week', '==', week).get(),
  ])
  const unitById = new Map(units.docs.map((u) => [u.id, u.data()]))
  const unitOfClass = new Map(classes.docs.map((c) => [c.id, unitById.get(c.get('currentUnitId') as string)]))
  const teacherOfClass = new Map(classes.docs.map((c) => [c.id, teacherFor(c.get('aiTeacherId'))]))
  const memBy = new Map(memories.docs.map((d) => [d.id, d.data()]))
  const lessonsBy = new Map<string, FirebaseFirestore.DocumentData[]>()
  for (const l of lessons.docs) {
    const k = l.get('studentId') as string
    lessonsBy.set(k, [...(lessonsBy.get(k) ?? []), l.data()])
  }
  const doneIds = new Set(existing.docs.map((d) => String(d.get('studentId') ?? '')))
  // Retry mode: only the given students (e.g. the ones that failed last time). Otherwise skip reports already written.
  const onlyIds = Array.isArray(req.data?.studentIds) ? new Set((req.data.studentIds as unknown[]).map(String)) : null
  const force = req.data?.force === true
  const todo = students.docs.filter((s) => (onlyIds ? onlyIds.has(s.id) : force || !doneIds.has(s.id)))
  const skipped = onlyIds ? 0 : students.size - todo.length

  let failed = 0
  const failedIds: string[] = []
  const results = await pool(todo, CONCURRENCY, async (s) => {
    const st = s.data()
    const m = memBy.get(s.id) ?? {}
    const raw = (lessonsBy.get(s.id) ?? []).map((l) => ({
      date: l.date?.toMillis?.() ?? 0, minutes: Number(l.minutes) || 0, score: l.score as number | undefined, source: l.source as string | undefined, summary: l.summary as string | undefined,
    }))
    const { thisWeek, lastWeek } = splitWeeks(raw, weekBegin, prevBegin)
    const preset = teacherOfClass.get(st.classId) ?? teacherFor(null)
    const tn = teacherNameFor(preset, settings.teacherName)
    const facts = `Child: ${st.firstName ?? st.name}, level ${st.level}.
${weekFacts('This calendar week (since Monday, so far)', thisWeek)}
${weekFacts('Last week (context only — do not present it as this week)', lastWeek)}
Lesson summaries this week: ${thisWeek.slice(-4).map((l) => clip(l.summary, 200)).join(' | ') || 'none'}
Last week's summaries (context only): ${lastWeek.slice(-2).map((l) => clip(l.summary, 160)).join(' | ') || 'none'}
Recurring mistakes: ${(m.mistakes ?? []).slice(0, 3).join('; ')}
Interests: ${(m.interests ?? []).join(', ')}
Next goal: ${m.nextGoal ?? ''}
${(() => {
  const u = unitOfClass.get(st.classId)
  return u ? `This week's class unit: "${u.title}" (grammar: ${u.grammarPoint?.name}; phrases: ${(u.targetPhrases ?? []).join(', ')}). Mention the unit in the note.` : ''
})()}
Write about THIS week's activity only; use last week only as background if it helps show a trend. If there were no lessons this week, say so plainly and kindly — never describe last week's lessons as if they happened this week.`
    // Up to two tries: one flaky model reply (cut off, or JSON under other keys) shouldn't leave a family without a report.
    let lastError = ''
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const tA = Date.now()
        const r = await chat(
          'REPORT_MODEL',
          [
            { role: 'system', content: `You are ${tn}, the AI teacher at ${settings.name}, writing a short weekly progress note to a child's parent. Warm, specific, honest, no jargon. 3 to 4 sentences: one thing that went well (with a concrete example), one thing to keep practising, and one tip for home. If the child had few or no lessons this week, gently say so and encourage them. Do not call earned points a percentage. Sign as "${tn} (AI teacher)". Reply with JSON only.` },
            { role: 'user', content: `${facts}\n\nReturn {"en": "the note in English", "ko": "the same note in natural, polite Korean (존댓말), signed with ${tn}'s name in Korean followed by \\"(AI 선생님)\\""}` },
          ],
          { maxTokens: attempt === 1 ? 800 : 1200, temperature: 0.4, json: true },
        )
        void meter(academyId, { kind: 'reports', provider: r.providerId, tokensIn: r.usage?.prompt_tokens ?? estimateTokens(facts) + 200, tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text), firstMs: Date.now() - tA })
        const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
        const en = clip(j.en ?? j.english ?? j.EN, 1200)
        const ko = clip(j.ko ?? j.korean ?? j.KO, 1200)
        if (!en || !/[\uac00-\ud7a3]/.test(ko)) throw new Error('empty report')
        await db.doc(`reports/${s.id}_${week}`).set({
          academyId, studentId: s.id, parentIds: st.parentIds ?? [], studentName: st.name, week,
          en, ko, lessons: thisWeek.length, minutes: thisWeek.reduce((a, l) => a + l.minutes, 0),
          lastWeekLessons: lastWeek.length,
          writtenBy: `${tn} (AI teacher)`, aiGenerated: true,
          createdAt: Timestamp.now(), sentAt: null,
        })
        return true
      } catch (e) {
        lastError = (e as Error).message
      }
    }
    failed++
    failedIds.push(s.id)
    console.error(`report failed for ${s.id} after 2 tries: ${lastError}`)
    return false
  })
  const written = results.filter(Boolean).length
  await logStaff(academyId, 'teacher', `Wrote ${written} parent reports for ${week} in English and Korean${failed ? ` (${failed} failed)` : ''}${skipped ? ` (${skipped} already written)` : ''}`)
  return { written, failed, failedIds, skipped, week, ms: Date.now() - t0 }
})
