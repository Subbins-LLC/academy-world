// Skill map (SPEC Phase 12): each grammar point and phrase a student works on moves from new -> practising -> mastered
// from lesson evidence. Stored in skills/{studentId}: items[{key,label,kind,status,attempts,correct,history[],lastSeenAt}].

import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { toLevel } from './levels.js'

export type SkillStatus = 'new' | 'practising' | 'mastered'
export interface SkillItem {
  key: string
  label: string
  kind: 'grammar' | 'phrase'
  status: SkillStatus
  attempts: number
  correct: number
  history: { at: Timestamp; correct: boolean; lessonId?: string }[]
  lastSeenAt: Timestamp | null
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim()
const STOP = new Set('a an the to of in on at for with and or but i you he she it we they my your his her our their is am are was were be been do does did have has had this that'.split(' '))

/** Word overlap (0..1) of two short texts, ignoring common words. */
function overlap(a: string, b: string): number {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2 && !STOP.has(w)))
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 2 && !STOP.has(w)))
  if (!A.size || !B.size) return 0
  let n = 0
  for (const w of A) if (B.has(w)) n++
  return n / Math.min(A.size, B.size)
}

/** Does the reason (or corrected sentence) point at this grammar point / phrase? */
function mentions(label: string, text: string): boolean {
  const t = norm(text)
  // a grammar label like "Mixes up 'since' and 'for'" -> look for its distinctive words
  const words = norm(label).split(' ').filter((w) => w.length > 3 && !STOP.has(w) && !['mixes', 'drops', 'leaves', 'uses', 'regular', 'present', 'tense', 'words'].includes(w))
  return words.some((w) => t.includes(w)) || overlap(label, text) >= 0.5
}

export interface LessonEvidence {
  corrections: { said: string; better: string; note?: string }[]
  turns: { who: string; text: string; fix?: { better: string; why: string }; ok?: boolean }[]
  unit?: { grammarPoint?: { name: string }; targetPhrases?: string[]; title?: string } | null
  memoryMistakes?: string[]
}

/** Update a student's skill map after a lesson, in a transaction. */
export async function updateSkills(academyId: string, studentId: string, lessonId: string, ev: LessonEvidence, level?: unknown): Promise<SkillItem[]> {
  const db = getFirestore()
  const ref = db.doc(`skills/${studentId}`)
  const now = Timestamp.now()
  const studentTurns = ev.turns.filter((t) => t.who === 'student')
  const unitGrammar = ev.unit?.grammarPoint?.name
  const unitPhrases = ev.unit?.targetPhrases ?? []

  // parentIds are copied from the student so the family can read the map under the security rules.
  const parentIds = (await db.doc(`students/${studentId}`).get()).get('parentIds') ?? []
  const out = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    const items: SkillItem[] = cur.exists ? ((cur.get('items') ?? []) as SkillItem[]) : []
    const byKey = new Map(items.map((i) => [i.key, i]))
    const touch = (key: string, label: string, kind: 'grammar' | 'phrase', correct: boolean) => {
      let it = byKey.get(key)
      if (!it) {
        it = { key, label, kind, status: 'new', attempts: 0, correct: 0, history: [], lastSeenAt: null }
        items.push(it); byKey.set(key, it)
      }
      it.attempts++
      if (correct) it.correct++
      it.history.push({ at: now, correct, lessonId })
      it.history = it.history.slice(-20)
      it.lastSeenAt = now
      // Mastered: improving accuracy over the last three lessons (the latest correct, at least 2 of 3 correct),
      // with at least 3 lessons of evidence. The trend matters, not the average.
      const last3 = it.history.slice(-3)
      const rightIn3 = last3.filter((h) => h.correct).length
      it.status = last3.length === 3 && last3[2].correct && rightIn3 >= 2 && it.correct >= 2 ? 'mastered' : 'practising'
    }

    // Evidence only: a skill is recorded when the lesson actually shows something about it. No evidence (no
    // attempt, no correction, no marked-correct sentence) leaves the skill unknown — it is never counted as correct.
    // 1. This week's unit: the grammar point. Incorrect when a correction points at it; correct only when the
    //    teacher marked a student sentence ok and no correction pointed at the grammar point.
    if (unitGrammar && studentTurns.length > 0) {
      const mistakes = ev.corrections.filter((c) => mentions(unitGrammar, `${c.note ?? ''} ${c.better}`))
      const anyOk = studentTurns.some((t) => t.ok === true)
      if (mistakes.length > 0) touch(`grammar:${norm(unitGrammar)}`, unitGrammar, 'grammar', false)
      else if (anyOk) touch(`grammar:${norm(unitGrammar)}`, unitGrammar, 'grammar', true)
    }
    // Target phrases: only when the student actually used one in a sentence.
    for (const p of unitPhrases.slice(0, 3)) {
      const used = studentTurns.some((t) => overlap(p, t.text) >= 0.6 || norm(t.text).includes(norm(p)))
      if (used) touch(`phrase:${norm(p)}`, p, 'phrase', true)
    }
    // 2. The student's own recurring mistakes (from memory): incorrect when a correction points at one; correct
    //    only when there was a corrected-free attempt the teacher marked ok.
    for (const m of (ev.memoryMistakes ?? []).slice(0, 4)) {
      const label = m.split(':')[0].trim()
      const corrected = ev.corrections.some((c) => mentions(label, `${c.note ?? ''} ${c.said} ${c.better}`))
      const anyOk = studentTurns.some((t) => t.ok === true)
      if (studentTurns.length >= 2 && corrected) touch(`mistake:${norm(label)}`, label, 'grammar', false)
      else if (studentTurns.length >= 2 && anyOk) touch(`mistake:${norm(label)}`, label, 'grammar', true)
    }

    tx.set(ref, {
      academyId, studentId, parentIds, level: toLevel(level), updatedAt: now,
      items: items.map((i) => ({ ...i, rate: i.attempts ? Math.round((i.correct / i.attempts) * 100) / 100 : 0 })),
      counts: {
        mastered: items.filter((i) => i.status === 'mastered').length,
        practising: items.filter((i) => i.status === 'practising').length,
        new: items.filter((i) => i.status === 'new').length,
      },
    }, { merge: true })
    return items
  })
  return out
}
