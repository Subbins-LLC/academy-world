/** "2026-W50" -> "Dec 7 – 13" (or "12월 7일 – 13일"): the Monday-to-Sunday dates of an ISO week, for people. */
export function weekLabel(weekId: string, lang: 'en' | 'ko'): string {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(String(weekId))
  if (!m) return String(weekId ?? '')
  const year = Number(m[1])
  const week = Number(m[2])
  // ISO week 1 contains January 4th; weeks start on Monday.
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000 + (week - 1) * 7 * 86400000)
  const sunday = new Date(monday.getTime() + 6 * 86400000)
  const mon = (d: Date) => d.toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'short', timeZone: 'UTC' })
  const day = (d: Date) => d.getUTCDate()
  if (lang === 'ko') return `${monday.getUTCMonth() + 1}월 ${day(monday)}일 – ${monday.getUTCMonth() === sunday.getUTCMonth() ? '' : `${sunday.getUTCMonth() + 1}월 `}${day(sunday)}일`
  return monday.getUTCMonth() === sunday.getUTCMonth() ? `${mon(monday)} ${day(monday)} – ${day(sunday)}` : `${mon(monday)} ${day(monday)} – ${mon(sunday)} ${day(sunday)}`
}
