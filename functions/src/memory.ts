// After a lesson: save it, have the memory model write short notes, and update the student's memory (SPEC section 7).
// Memory stays short and readable so the owner and parents can see it.

import { APP_CHECK } from './guard.js'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS, provider } from './llm.js'
import { redactPII } from './safety.js'
import { LEVELS, toLevel, type Level } from './levels.js'
import { checkCap, estimateTokens, meter } from './usage.js'
import { updateSkills } from './skills.js'
import { checkDailyLimit, recordMission } from './habits.js'
import { forgetStudent, loadStudent, resolveStudent } from './teacher.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'

export interface LessonNotes {
  summary: string
  improved: string
  needsWork: string
  nextGoal: string
  newPhrase: string
  mistakes: string[]
  interests: string[]
}

/** Placement (Phase 11): the memory model reads a short placement chat and picks a CEFR level. */
export async function assessLevel(firstName: string, transcript: string): Promise<{ level: Level; reason: string }> {
  const r = await chat(
    'MEMORY_MODEL',
    [
      { role: 'system', content: 'You are an experienced English teacher placing a child (age 7 to 14) into a CEFR level from a short placement chat. Judge only the child\'s English: range of words, grammar accuracy, sentence length and whether they can give reasons. Reply with JSON only.' },
      {
        role: 'user',
        content: `Levels: Pre-A1 (single words or a few memorised phrases), A1 (short simple sentences, present tense), A2 (simple past, short connected sentences about daily life), B1 (connected sentences, opinions with reasons, several tenses), B2 (fluent, varied, complex sentences and arguments).
Placement chat with ${firstName}:
${transcript}

Return {"level": "Pre-A1" | "A1" | "A2" | "B1" | "B2", "reason": "one short sentence for the student saying what they can do, with no level code or jargon (e.g. 'You can make short sentences about your day.')"}`,
      },
    ],
    { maxTokens: 150, temperature: 0, json: true },
  )
  try {
    const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
    const level = (LEVELS as string[]).includes(j.level) ? (j.level as Level) : toLevel(j.level)
    return { level, reason: clip(j.reason, 200) }
  } catch {
    return { level: 'A1', reason: 'Starting at Beginner: you can make short sentences.' }
  }
}

interface FinishInput {
  turns?: { who: 'teacher' | 'student'; text: string; fix?: { better: string; why: string }; flagged?: boolean }[]
  score?: number
  startedAt?: number
  latencies?: number[]
  studentId?: string
  lessonType?: string
}

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const list = (a: unknown, max: number, n = 140) => (Array.isArray(a) ? a.map((x) => clip(x, n)).filter(Boolean).slice(0, max) : [])

/** Ask the memory model for notes. Pure function of its inputs (exported for testing). */
export async function writeNotes(
  student: { firstName: string; memory: Record<string, unknown> | null },
  transcript: string,
  corrections: string[],
  score: number,
): Promise<LessonNotes> {
  const m = student.memory ?? {}
  const r = await chat(
    'MEMORY_MODEL',
    [
      {
        role: 'system',
        content:
          "You keep a short learning memory for a child in an English academy. After each lesson you update it. Be concrete and kind. Never include personal details such as addresses, phone numbers or school names. Reply with JSON only.",
      },
      {
        role: 'user',
        content: `Student: ${student.firstName}
Current memory:
- goals: ${JSON.stringify(m.goals ?? [])}
- recurring mistakes: ${JSON.stringify(m.mistakes ?? [])}
- interests: ${JSON.stringify(m.interests ?? [])}
- next goal: ${JSON.stringify(m.nextGoal ?? '')}

Today's lesson transcript:
${transcript}

Corrections made today: ${corrections.length ? corrections.join('; ') : 'none'}
Score: ${score}

Return JSON with exactly these keys:
{"summary": "one sentence about today's lesson that names one specific thing ${student.firstName} said or did (a topic, a place, a person, a sentence), so the teacher can bring it up next time",
 "improved": "one short sentence: what improved today",
 "needsWork": "one short sentence: what still needs work",
 "nextGoal": "one short sentence: the goal for next lesson",
 "newPhrase": "the new phrase taught today, or empty",
 "mistakes": ["up to 4 recurring mistakes, most important first, each like: Mixes up 'since' and 'for': said \\"...\\""],
 "interests": ["up to 5 interests, keep old ones unless clearly wrong, add new ones mentioned today"]}`,
      },
    ],
    { maxTokens: 450, temperature: 0.3, json: true },
  )
  let j: Record<string, unknown>
  try {
    j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
  } catch {
    console.error('memory model returned non-JSON')
    throw new HttpsError('internal', 'Could not write lesson notes')
  }
  return {
    summary: clip(j.summary, 240),
    improved: clip(j.improved, 200),
    needsWork: clip(j.needsWork, 200),
    nextGoal: clip(j.nextGoal, 200),
    newPhrase: clip(j.newPhrase, 80),
    mistakes: list(j.mistakes, 4).length ? list(j.mistakes, 4) : list(m.mistakes, 4),
    interests: list(j.interests, 5, 40).length ? list(j.interests, 5, 40) : list(m.interests, 5, 40),
  }
}

export const finishLesson = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60, minInstances: 0 }, async (req) => {
  const who = resolveStudent(req)
  await rateLimit(req, RATE_LIMITS.finish)
  const data = (req.data ?? {}) as FinishInput
  const turns = (Array.isArray(data.turns) ? data.turns : [])
    .slice(0, 40)
    // Saved transcripts never keep personal details (phone numbers, addresses...).
    .map((t) => ({ who: t.who === 'student' ? 'student' : 'teacher', text: redactPII(clip(t.text, 400)).clean, ...(t.fix ? { fix: { better: clip(t.fix.better, 200), why: clip(t.fix.why, 80) } } : {}), ...(t.flagged ? { flagged: true } : {}) }))
    .filter((t) => t.text)
  const studentTurns = turns.filter((t) => t.who === 'student')
  if (studentTurns.length === 0) throw new HttpsError('failed-precondition', 'Nothing to save yet')

  await checkCap(who.academyId)
  if (data.lessonType === 'mission') await checkDailyLimit(who.academyId, who.studentId)
  const ctx = await loadStudent(who.studentId, true)
  if (ctx.academyId !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  const score = Math.max(0, Math.min(1000, Math.round(Number(data.score) || 0)))
  const corrections = turns.filter((t) => t.fix).map((t) => `"${t.text}" -> "${t.fix!.better}"`)
  const transcript = turns.map((t) => `${t.who === 'teacher' ? 'Teacher' : ctx.firstName}: ${t.text}`).join('\n')

  const unitLine = ctx.unit ? `This week's unit: "${ctx.unit.title}" (grammar: ${ctx.unit.grammarPoint.name}).` : ''
  const tMem0 = Date.now()
  const placement = data.lessonType === 'placement' ? await assessLevel(ctx.firstName, transcript) : null
  const notes = await writeNotes({ firstName: ctx.firstName, memory: ctx.memory as Record<string, unknown> | null }, `${unitLine}\n${transcript}`, corrections, score)

  const db = getFirestore()
  const now = Timestamp.now()
  const startedAt = Number(data.startedAt) || Date.now()
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60000))
  const studentDoc = await db.doc(`students/${who.studentId}`).get()
  const parentIds = (studentDoc.get('parentIds') as string[]) ?? []
  const lessonRef = db.collection('lessons').doc(`${who.studentId}-${now.toMillis()}`)
  const lats = (Array.isArray(data.latencies) ? data.latencies : []).map(Number).filter((n) => n > 0 && n < 60000)

  const prevLessons = ((ctx.memory?.lastLessons ?? []) as { date?: unknown; summary: string; score?: number }[]).slice(0, 2)
  await db.runTransaction(async (tx) => {
    tx.set(lessonRef, {
      academyId: who.academyId, studentId: who.studentId, parentIds, date: now, minutes, source: 'live',
      turns, corrections: turns.filter((t) => t.fix).map((t) => ({ said: t.text, better: t.fix!.better, note: t.fix!.why })),
      unitId: ctx.unit?.id ?? null, unitTitle: ctx.unit?.title ?? null,
      lessonType: clip(data.lessonType ?? 'unit', 30), level: placement?.level ?? ctx.level,
      ...(placement ? { placement } : {}),
      teacherNoteIds: ctx.teacherNotes.map((n) => n.id),
      // Flagged moments for the teacher's room: the safety filter stepped in, or the lesson went badly.
      ...(turns.some((t) => (t as { flagged?: boolean }).flagged)
        ? { flagged: true, flagReason: 'The content filter stepped in during this lesson.' }
        : score < 15 && studentTurns.length >= 3 ? { flagged: true, flagReason: 'Very low score; may need easier practice.' } : {}),
      score, summary: notes.summary, improved: notes.improved, needsWork: notes.needsWork, nextGoal: notes.nextGoal, newPhrase: notes.newPhrase,
      avgReplyMs: lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null,
    })
    tx.set(
      db.doc(`memory/${who.studentId}`),
      {
        academyId: who.academyId, studentId: who.studentId, parentIds,
        mistakes: notes.mistakes, interests: notes.interests, nextGoal: notes.nextGoal,
        lastLessons: [{ date: now, summary: notes.summary, score, improved: notes.improved, needsWork: notes.needsWork }, ...prevLessons],
        practiceMinutesTotal: FieldValue.increment(minutes),
        ...(ctx.memory?.introducedAt ? {} : { introducedAt: now }),
        updatedAt: now,
      },
      { merge: true },
    )
    if (placement) {
      tx.set(db.doc(`students/${who.studentId}`), { level: placement.level, placedAt: now }, { merge: true })
      tx.set(db.doc(`memory/${who.studentId}`), { level: placement.level, placement: { ...placement, at: now } }, { merge: true })
    }
    for (const n of ctx.teacherNotes) tx.set(db.doc(`teacherNotes/${n.id}`), { lastUsedAt: now, lastLessonId: lessonRef.id }, { merge: true })
    tx.set(db.collection('staffLog').doc(), {
      academyId: who.academyId, at: now, who: 'teacher',
      what: `Finished a ${minutes}-minute lesson with ${ctx.firstName} (score ${score}, ${corrections.length} corrections) and updated memory`,
    })
  })
  // Skill map (Phase 12): from this lesson's evidence.
  void updateSkills(who.academyId, who.studentId, lessonRef.id, {
    corrections: turns.filter((t) => t.fix).map((t) => ({ said: t.text, better: t.fix!.better, note: t.fix!.why })),
    turns, unit: ctx.unit, memoryMistakes: ctx.memory?.mistakes,
  }, placement?.level ?? ctx.level)
  forgetStudent(who.studentId)
  void meter(who.academyId, {
    kind: 'memory', provider: provider('MEMORY_MODEL').name === 'Fireworks' ? 'fireworks' : 'openscale',
    tokensIn: estimateTokens(transcript) + 400, tokensOut: 250, lessonMinutes: minutes,
    firstMs: Date.now() - tMem0,
  })
  // Practice habits (Phase 13): a finished mission counts for today's streak.
  const habit = data.lessonType === 'mission' ? await recordMission(who.academyId, who.studentId) : null
  return { lessonId: lessonRef.id, notes, minutes, placement, habit }
})
