// Shared by the server (habits.ts) and the app: badges and cosmetics. No imports, so the browser can use it safely.

export const BADGES: Record<string, { en: string; ko: string; icon: string }> = {
  'first-mission': { en: 'First mission', ko: '첫 미션', icon: '🌟' },
  'streak-3': { en: '3-day streak', ko: '3일 연속', icon: '🔥' },
  'streak-7': { en: '7-day streak', ko: '7일 연속', icon: '🔥' },
  'missions-10': { en: '10 missions', ko: '미션 10개', icon: '🏅' },
  'missions-30': { en: '30 missions', ko: '미션 30개', icon: '🏆' },
  'first-mastered': { en: 'First skill mastered', ko: '첫 실력 완성', icon: '✅' },
}

/** Cosmetic items for the student's avatar on campus (purely visual). */
export const COSMETICS = [
  { id: 'none', en: 'No hat', ko: '모자 없음' },
  { id: 'cap-red', en: 'Red cap', ko: '빨간 모자' },
  { id: 'cap-blue', en: 'Blue cap', ko: '파란 모자' },
  { id: 'star', en: 'Star badge', ko: '별 배지' },
] as const

// Daily mission limit rules, shared by the server and the browser (mission card, Library board).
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

