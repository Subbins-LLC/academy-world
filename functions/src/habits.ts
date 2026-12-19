// Practice habits (SPEC Phase 13): daily missions, streaks, badges and cosmetic items for the avatar.
// streaks/{studentId}: { current, longest, lastDay (academy-local date), days: [...], missionLog: [date...] }; badges too.
// The academy can set a daily practice limit (off by default; e.g. 3 = up to three missions a day) and turn the
// class practice board off.

import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { addLocalDays, dateId, tzOf } from './kst.js'
import { academyTz } from './usage.js'

export interface StreakDoc {
  current: number
  longest: number
  lastDay: string
  days: string[]
  /** One entry per completed mission (date in the academy's time zone), so a limit above 1 counts correctly. */
  missionLog?: string[]
  /** Keys of missions already recorded, so a retried save never counts the same mission twice. */
  missionIds?: string[]
  badges: { id: string; at: Timestamp }[]
  missions: number
}

export { BADGES, COSMETICS } from './habitsData.js'

export { dailyLimitOf, missionLimitOf, missionsDoneToday } from './habitsData.js'
import { missionLimitOf, missionsDoneToday } from './habitsData.js'

/** Is today's mission limit reached? (0 = no limit, so any number of missions is allowed.) */
export async function checkDailyLimit(academyId: string, studentId: string): Promise<void> {
  const db = getFirestore()
  const [academy, streak] = await Promise.all([db.doc(`academies/${academyId}`).get(), db.doc(`streaks/${studentId}`).get()])
  // Off (0) still means the standard one daily mission; a positive limit allows that many missions a day.
  const limit = missionLimitOf(academy.get('settings'))
  const today = dateId(Date.now(), tzOf(academy.get('settings.timezone') ?? academy.get('timezone')))
  if (missionsDoneToday(streak.data() ?? {}, today) >= limit) {
    throw new HttpsError('resource-exhausted', limit === 1 ? "Today's mission is done. Come back tomorrow!" : `Today's missions are done (${limit} a day). Come back tomorrow!`)
  }
}

/** A mission counts once the student has answered at least this many times (the mission has 3 answers). */
export const MIN_MISSION_ANSWERS = 3

/**
 * Record a completed mission: streak and badges. Idempotent per missionKey, and the day's limit is re-checked inside
 * the same transaction that awards it, so two lessons finishing at the same moment can't both be counted past the
 * limit. The student's chosen cosmetic, parent links and anything else on the record are kept (merged, never replaced).
 */
export async function recordMission(academyId: string, studentId: string, missionKey?: string): Promise<{ streak: number; newBadges: string[]; overLimit?: boolean }> {
  const db = getFirestore()
  const ref = db.doc(`streaks/${studentId}`)
  const now = Timestamp.now()
  const academy = await db.doc(`academies/${academyId}`).get()
  const tz = tzOf(academy.get('settings.timezone') ?? academy.get('timezone') ?? (await academyTz(academyId)))
  const limit = missionLimitOf(academy.get('settings'))
  const today = dateId(now.toMillis(), tz)
  const yesterday = dateId(addLocalDays(now.toMillis(), -1, tz), tz)
  // parentIds are kept so the family can read the streak under the security rules.
  const parentIds = (await db.doc(`students/${studentId}`).get()).get('parentIds') ?? []
  return db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    const d: StreakDoc = cur.exists
      ? (cur.data() as StreakDoc)
      : { current: 0, longest: 0, lastDay: '', days: [], missionLog: [], missionIds: [], badges: [], missions: 0 }
    const ids = d.missionIds ?? []
    const log = d.missionLog ?? []
    // A retried save of the same mission changes nothing.
    if (missionKey && ids.includes(missionKey)) return { streak: d.current, newBadges: [] }
    // Today's missions are already done (another lesson won the race): the practice is saved, no second credit.
    if (missionsDoneToday(d, today) >= limit) return { streak: d.current, newBadges: [], overLimit: true }
    const alreadyToday = d.days.includes(today)
    const current = alreadyToday ? d.current : d.lastDay === yesterday ? d.current + 1 : 1
    const days = alreadyToday ? d.days : [...d.days, today].slice(-120)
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
      current, longest: Math.max(d.longest ?? 0, current), lastDay: today, days,
      missionLog: [...log, today].slice(-120),
      missionIds: [...ids, ...(missionKey ? [missionKey] : [])].slice(-60),
      missions,
      badges: [...(d.badges ?? []), ...award.map((id) => ({ id, at: now }))],
      updatedAt: now,
      ...(cur.exists ? {} : { cosmetic: 'none' }),
    }, { merge: true })
    return { streak: current, newBadges: award }
  })
}
