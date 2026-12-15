// Korean time helpers (the demo academy is in Korea). Shared by the Cloud Functions and the seed script.
// All values are plain UTC milliseconds; "KST day" means the calendar day in Asia/Seoul (UTC+9, no DST).

const H = 3600_000
const DAY = 24 * H
const OFFSET = 9 * H
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const shifted = (ms: number) => new Date(ms + OFFSET)

/** UTC ms of 00:00 KST on the KST day containing `ms`. */
export function kstDayStart(ms: number): number {
  return Math.floor((ms + OFFSET) / DAY) * DAY - OFFSET
}

/** Day of week (0 = Sunday) in KST. */
export function kstDow(ms: number): number {
  return shifted(ms).getUTCDay()
}

/** UTC ms of Monday 00:00 KST of the week containing `ms`. */
export function kstWeekStart(ms: number): number {
  const day = kstDayStart(ms)
  return day - ((kstDow(ms) + 6) % 7) * DAY
}

/** 'YYYY-MM-DD' in KST. */
export function kstDateId(ms: number): string {
  return shifted(ms).toISOString().slice(0, 10)
}

/** 'YYYY-MM' in KST. */
export function kstMonthId(ms: number): string {
  return shifted(ms).toISOString().slice(0, 7)
}

/** ISO week id in KST, e.g. '2026-W51'. */
export function kstWeekId(ms: number): string {
  const d = shifted(ms)
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  const dow = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - dow + 3) // Thursday of this week
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((date.getTime() - firstThu.getTime()) / DAY - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** UTC ms for 'HH:MM' KST on the KST day starting at `dayStart`. */
export function kstAt(dayStart: number, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return dayStart + h * H + m * 60_000
}

/** 'Wed Dec 16, 16:00' in KST. */
export function kstLabel(ms: number): string {
  const d = shifted(ms)
  return `${DOW[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

export const KST = { H, DAY }
