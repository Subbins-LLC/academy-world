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
  unit?: { grammarPoint?: { name: string; explanation?: string; examples?: string[] }; targetPhrases?: string[]; title?: string } | null
  memoryMistakes?: string[]
}

// Grammar terms say what a skill is called, not what a sentence using it contains.
const GENERIC = new Set('past present future simple perfect continuous progressive tense tenses verb verbs irregular regular words word sentence sentences mixes mixed drops leaves uses use using with without question questions form forms plural singular article articles about when'.split(' '))
/** The words a sentence that really practises this skill would contain (e.g. "went", "saw" for irregular past; "since"). */
export function signalWords(...texts: (string | undefined)[]): Set<string> {
  const out = new Set<string>()
  for (const t of texts) for (const w of tokens(t ?? '')) if (w.length > 2 && !STOP.has(w) && !GENERIC.has(w)) out.add(w)
  return out
}
/** Words without surrounding quotes ("'since'" -> "since"; "I'm" stays "i'm"). */
const tokens = (t: string) => norm(t).split(' ').map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean)
const hasSignal = (signals: Set<string>, text: string) => tokens(text).some((w) => signals.has(w))

export interface SkillTouch { key: string; label: string; kind: 'grammar' | 'phrase'; correct: boolean }

/**
 * What one lesson shows about each skill (pure, unit-tested). Evidence only, per skill:
 *  - incorrect when a correction points at that skill;
 *  - correct only when a student sentence the teacher marked ok actually attempts that skill (contains its signal
 *    words), so "Hello!" or "Fine." marked ok never clears a grammar point or a remembered mistake;
 *  - a target phrase counts only when the student really used the phrase (not mere word overlap);
 *  - anything ambiguous leaves the skill unknown.
 */
export function skillEvidence(ev: LessonEvidence): SkillTouch[] {
  const out: SkillTouch[] = []
  const studentTurns = ev.turns.filter((t) => t.who === 'student' && t.text)
  const okTurns = studentTurns.filter((t) => t.ok === true && !t.fix)
  const gp = ev.unit?.grammarPoint
  if (gp?.name && studentTurns.length > 0) {
    const mistakes = ev.corrections.filter((c) => mentions(gp.name, `${c.note ?? ''} ${c.better}`))
    const signals = signalWords(gp.name, gp.explanation, ...(gp.examples ?? []))
    const attemptedOk = okTurns.some((t) => hasSignal(signals, t.text))
    if (mistakes.length > 0) out.push({ key: `grammar:${norm(gp.name)}`, label: gp.name, kind: 'grammar', correct: false })
    else if (attemptedOk) out.push({ key: `grammar:${norm(gp.name)}`, label: gp.name, kind: 'grammar', correct: true })
  }
  for (const p of (ev.unit?.targetPhrases ?? []).slice(0, 3)) {
    const core = norm(p.replace(/(\.\.\.|…)+\s*$/, ''))
    if (core.split(' ').filter(Boolean).length === 0) continue
    if (studentTurns.some((t) => ` ${norm(t.text)} `.includes(` ${core} `))) out.push({ key: `phrase:${norm(p)}`, label: p, kind: 'phrase', correct: true })
  }
  for (const m of (ev.memoryMistakes ?? []).slice(0, 4)) {
    const label = m.split(':')[0].trim()
    if (!label || studentTurns.length < 2) continue
    const corrected = ev.corrections.some((c) => mentions(label, `${c.note ?? ''} ${c.said} ${c.better}`))
    const signals = signalWords(label)
    if (corrected) out.push({ key: `mistake:${norm(label)}`, label, kind: 'grammar', correct: false })
    else if (signals.size > 0 && okTurns.some((t) => hasSignal(signals, t.text))) out.push({ key: `mistake:${norm(label)}`, label, kind: 'grammar', correct: true })
  }
  return out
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
      // One lesson is one piece of evidence per skill: a repeated save never adds it again.
      if (it.history.some((h) => h.lessonId === lessonId)) return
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

    for (const e of skillEvidence(ev)) touch(e.key, e.label, e.kind, e.correct)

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
