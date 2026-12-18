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

/** The raw setting: 0 / missing = the standard one mission a day. */
export function dailyLimitOf(settings: { dailyPracticeLimit?: unknown } | undefined): number {
  const n = Math.floor(Number(settings?.dailyPracticeLimit))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** How many missions are allowed per day: the owner's limit, or the standard one a day when the limit is off. */
export function missionLimitOf(settings: { dailyPracticeLimit?: unknown } | undefined): number {
  return dailyLimitOf(settings) || 1
}

/** How many missions have been completed on `today` (from missionLog; falls back to the unique days list for old data). */
export function missionsDoneToday(streak: { missionLog?: unknown; days?: unknown }, today: string): number {
  if (Array.isArray(streak.missionLog)) return streak.missionLog.filter((d) => d === today).length
  return Array.isArray(streak.days) && streak.days.includes(today) ? 1 : 0
}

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

/** Record a completed mission: streak, badges, and the student's own choice of cosmetics. Idempotent per missionKey. */
export async function recordMission(academyId: string, studentId: string, missionKey?: string): Promise<{ streak: number; newBadges: string[] }> {
  const db = getFirestore()
  const ref = db.doc(`streaks/${studentId}`)
  const now = Timestamp.now()
  const tz = await academyTz(academyId)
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
    })
    return { streak: current, newBadges: award }
  })
}
