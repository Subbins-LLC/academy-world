// Calendar helpers in an academy's own time zone (IANA name, e.g. 'Asia/Seoul' or 'America/Los_Angeles').
// Shared by the Cloud Functions, the app and the seed script. All values are plain UTC milliseconds;
// "day start" means local midnight in that zone. The demo and older academies use Asia/Seoul (KST).

export const H = 3600_000
export const DAY = 24 * H
export const DEFAULT_TZ = 'Asia/Seoul'
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Is this a real IANA time zone name (as offered by Intl)? */
export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** The time zone stored on an academy (settings.timezone), or Korea time when it isn't set. */
export function tzOf(v: unknown): string {
  return isTimeZone(v) ? v : DEFAULT_TZ
}

const fmtCache = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string) {
  let f = fmtCache.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    fmtCache.set(tz, f)
  }
  return f
}

interface Parts { y: number; m: number; d: number; h: number; min: number; s: number }
function parts(tz: string, ms: number): Parts {
  const p: Record<string, string> = {}
  for (const x of fmt(tz).formatToParts(new Date(ms))) p[x.type] = x.value
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute), s: Number(p.second) }
}

/** Offset of the zone from UTC at an instant, in ms (east positive). */
function offsetAt(tz: string, ms: number): number {
  const p = parts(tz, ms)
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000
}

/** UTC ms of local midnight for the calendar date (y, m, d) in tz. */
function midnight(tz: string, y: number, m: number, d: number): number {
  const utc = Date.UTC(y, m - 1, d)
  const g = utc - offsetAt(tz, utc)
  return utc - offsetAt(tz, g)
}

/** UTC ms of 00:00 local time on the local day containing `ms`. */
export function dayStart(ms: number, tz = DEFAULT_TZ): number {
  const p = parts(tz, ms)
  return midnight(tz, p.y, p.m, p.d)
}

/** Day of week (0 = Sunday) in tz. */
export function dow(ms: number, tz = DEFAULT_TZ): number {
  const p = parts(tz, ms)
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
}

/**
 * Local midnight `days` calendar days after the local day containing `ms` (negative = before). Calendar arithmetic,
 * so daylight-saving changes (23-hour and 25-hour days) never shift the result to 23:00 or 01:00.
 */
export function addLocalDays(ms: number, days: number, tz = DEFAULT_TZ): number {
  const p = parts(tz, ms)
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + days))
  return midnight(tz, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** UTC ms of Monday 00:00 local time of the week containing `ms`. */
export function weekStart(ms: number, tz = DEFAULT_TZ): number {
  const p = parts(tz, ms)
  const back = (new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay() + 6) % 7
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d - back))
  return midnight(tz, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** UTC ms of the 1st of the local month (00:00) containing `ms`. */
export function monthStart(ms: number, tz = DEFAULT_TZ): number {
  const p = parts(tz, ms)
  return midnight(tz, p.y, p.m, 1)
}

/** 'YYYY-MM-DD' in tz. */
export function dateId(ms: number, tz = DEFAULT_TZ): string {
  const p = parts(tz, ms)
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`
}

/** 'YYYY-MM' in tz. */
export function monthId(ms: number, tz = DEFAULT_TZ): string {
  const p = parts(tz, ms)
  return `${p.y}-${String(p.m).padStart(2, '0')}`
}

/** 'YYYY-MM' of the month after the one containing `ms`. */
export function nextMonthId(ms: number, tz = DEFAULT_TZ): string {
  const p = parts(tz, ms)
  return new Date(Date.UTC(p.y, p.m, 1)).toISOString().slice(0, 7)
}

/** ISO week id in tz, e.g. '2026-W51'. */
export function weekId(ms: number, tz = DEFAULT_TZ): string {
  const p = parts(tz, ms)
  const date = new Date(Date.UTC(p.y, p.m - 1, p.d))
  const back = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - back + 3) // Thursday of this week
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(), 0, 4))
  const week = 1 + Math.round(((date.getTime() - firstThu.getTime()) / DAY - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7)
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** UTC ms for 'HH:MM' local time on the local day containing `dayStartMs`. */
export function at(dayStartMs: number, hhmm: string, tz = DEFAULT_TZ): number {
  const p = parts(tz, dayStartMs)
  const [h, m] = hhmm.split(':').map(Number)
  const utc = Date.UTC(p.y, p.m - 1, p.d, h, m)
  const g = utc - offsetAt(tz, utc)
  return utc - offsetAt(tz, g)
}

/** 'Wed Dec 16, 16:00' in tz. */
export function label(ms: number, tz = DEFAULT_TZ): string {
  const p = parts(tz, ms)
  return `${DOW[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()]} ${MON[p.m - 1]} ${p.d}, ${String(p.h).padStart(2, '0')}:${String(p.min).padStart(2, '0')}`
}

/** Short zone name at an instant, e.g. 'KST' or 'PST'. */
export function zoneName(ms: number, tz = DEFAULT_TZ): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' }).formatToParts(new Date(ms)).find((x) => x.type === 'timeZoneName')?.value ?? tz
  } catch {
    return tz
  }
}

export const KST = { H, DAY }

// Old names (Korea time): the seed script and any code that hasn't picked a zone yet.
export const kstDayStart = (ms: number) => dayStart(ms)
export const kstDow = (ms: number) => dow(ms)
export const kstWeekStart = (ms: number) => weekStart(ms)
export const kstDateId = (ms: number) => dateId(ms)
export const kstMonthId = (ms: number) => monthId(ms)
export const kstWeekId = (ms: number) => weekId(ms)
export const kstAt = (dayStartMs: number, hhmm: string) => at(dayStartMs, hhmm)
export const kstLabel = (ms: number) => label(ms)

/** The visitor's own time zone, as the browser reports it (used when a new academy signs up). */
export function deviceTz(): string {
  try {
    return tzOf(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    return DEFAULT_TZ
  }
}

/** Time zones offered in the owner's Settings: the browser's full list when it has one, else common ones. */
export function timeZones(): string[] {
  try {
    const all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone')
    if (all && all.length > 50) return all
  } catch { /* older browsers */ }
  return ['Asia/Seoul', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Asia/Singapore', 'Asia/Bangkok', 'Asia/Ho_Chi_Minh', 'Asia/Jakarta', 'Asia/Manila', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Riyadh', 'Asia/Istanbul', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Rome', 'Europe/Warsaw', 'Europe/Moscow', 'Africa/Lagos', 'Africa/Johannesburg', 'America/Sao_Paulo', 'America/Mexico_City', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Vancouver', 'America/Toronto', 'Australia/Sydney', 'Pacific/Auckland', 'UTC']
}
