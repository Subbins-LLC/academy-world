// Practice habits (SPEC Phase 13): daily missions, streaks, badges and cosmetic items for the avatar.
// streaks/{studentId}: { current, longest, lastDay (KST date), days: [...] }; badges on the same doc.
// The academy can set a daily practice limit (off by default) and turn the class practice board off.

import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { DAY, dateId, dayStart, tzOf } from './kst.js'
import { academyTz } from './usage.js'

export interface StreakDoc {
  current: number
  longest: number
  lastDay: string
  days: string[]
  badges: { id: string; at: Timestamp }[]
  missions: number
}

export { BADGES, COSMETICS } from './habitsData.js'

/** Is today's mission already done? (Also enforces the optional daily limit.) */
export async function checkDailyLimit(academyId: string, studentId: string): Promise<void> {
  const db = getFirestore()
  const [academy, streak] = await Promise.all([db.doc(`academies/${academyId}`).get(), db.doc(`streaks/${studentId}`).get()])
  const limit = Number(academy.get('settings.dailyPracticeLimit'))
  if (!limit || limit <= 0) return
  const today = dateId(Date.now(), tzOf(academy.get('settings.timezone') ?? academy.get('timezone')))
  const done = (streak.get('days') ?? []).includes(today)
  if (done) throw new HttpsError('resource-exhausted', "Today's mission is done. Come back tomorrow!")
}

/** Record a completed mission: streak, badges, and the student's own choice of cosmetics. */
export async function recordMission(academyId: string, studentId: string): Promise<{ streak: number; newBadges: string[] }> {
  const db = getFirestore()
  const ref = db.doc(`streaks/${studentId}`)
  const now = Timestamp.now()
  const tz = await academyTz(academyId)
  const today = dateId(now.toMillis(), tz)
  const yesterday = dateId(dayStart(now.toMillis(), tz) - DAY, tz)
  // parentIds are kept so the family can read the streak under the security rules.
  const parentIds = (await db.doc(`students/${studentId}`).get()).get('parentIds') ?? []
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    const d: StreakDoc = cur.exists
      ? (cur.data() as StreakDoc)
      : { current: 0, longest: 0, lastDay: '', days: [], badges: [], missions: 0 }
    if (d.days.includes(today)) return { streak: d.current, newBadges: [] }
    const current = d.lastDay === yesterday ? d.current + 1 : 1
    const days = [...d.days, today].slice(-120)
    const missions = d.missions + 1
    const have = new Set((d.badges ?? []).map((b) => b.id))
    const award: string[] = []
    const give = (id: string) => {
      if (!have.has(id)) {
        award.push(id)
        have.add(id)
      }
    }
    give('first-mission')
    if (current >= 3) give('streak-3')
    if (current >= 7) give('streak-7')
    if (missions >= 10) give('missions-10')
    if (missions >= 30) give('missions-30')
    const skills = await tx.get(db.doc(`skills/${studentId}`))
    if (skills.exists && ((skills.get('items') ?? []) as { status: string }[]).some((i) => i.status === 'mastered')) give('first-mastered')
    tx.set(ref, {
      academyId, studentId, parentIds,
      current, longest: Math.max(d.longest ?? 0, current), lastDay: today, days, missions,
      badges: [...(d.badges ?? []), ...award.map((id) => ({ id, at: now }))],
      updatedAt: now,
    })
    return { streak: current, newBadges: award }
  })
}
