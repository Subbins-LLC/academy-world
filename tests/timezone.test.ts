import { describe, expect, it } from 'vitest'
import { DEFAULT_TZ, at, dateId, dayStart, dow, isTimeZone, label, monthId, monthStart, nextMonthId, tzOf, weekId, weekStart, zoneName, kstDayStart } from '../functions/src/kst'

const iso = (ms: number) => new Date(ms).toISOString()
const T = (s: string) => Date.parse(s)

describe('timezone calendar helpers: each academy uses its own day, week and month', () => {
  it('Korea time is the default and matches the old KST helpers', () => {
    expect(DEFAULT_TZ).toBe('Asia/Seoul')
    expect(tzOf(undefined)).toBe('Asia/Seoul')
    expect(tzOf('America/Los_Angeles')).toBe('America/Los_Angeles')
    expect(iso(kstDayStart(T('2026-12-16T16:00:00Z')))).toBe('2026-12-16T15:00:00.000Z')
    expect(dateId(T('2026-12-16T16:00:00Z'))).toBe('2026-12-17')
    expect(label(T('2026-12-17T07:00:00Z'))).toBe('Thu Dec 17, 16:00')
  })
  it('a Los Angeles academy gets its own day, week and month', () => {
    const tz = 'America/Los_Angeles'
    expect(iso(dayStart(T('2026-12-16T16:00:00Z'), tz))).toBe('2026-12-16T08:00:00.000Z')
    expect(dateId(T('2026-12-16T16:00:00Z'), tz)).toBe('2026-12-16')
    expect(dow(T('2026-12-16T16:00:00Z'), tz)).toBe(3)
    expect(weekId(T('2026-12-16T16:00:00Z'), tz)).toBe('2026-W51')
    expect(monthId(T('2027-01-01T03:00:00Z'), tz)).toBe('2026-12')
    expect(monthId(T('2027-01-01T03:00:00Z'), 'Asia/Seoul')).toBe('2027-01')
    expect(nextMonthId(T('2026-12-15T00:00:00Z'), tz)).toBe('2027-01')
  })
  it('handles daylight saving changes', () => {
    const tz = 'America/Los_Angeles'
    // 2026-03-08: clocks spring forward at 02:00 (PST -> PDT).
    expect(iso(dayStart(T('2026-03-08T12:00:00Z'), tz))).toBe('2026-03-08T08:00:00.000Z')
    expect(iso(dayStart(T('2026-03-09T12:00:00Z'), tz))).toBe('2026-03-09T07:00:00.000Z')
    expect(iso(weekStart(T('2026-03-11T12:00:00Z'), tz))).toBe('2026-03-09T07:00:00.000Z')
    expect(iso(at(dayStart(T('2026-03-09T12:00:00Z'), tz), '16:00', tz))).toBe('2026-03-09T23:00:00.000Z')
  })
  it('schedule times are local times', () => {
    const tz = 'Asia/Seoul'
    const day = dayStart(T('2026-12-16T16:00:00Z'), tz) // Thu Dec 17 in Seoul
    expect(iso(at(day, '16:00', tz))).toBe('2026-12-17T07:00:00.000Z')
    expect(label(at(day, '16:00', tz), tz)).toBe('Thu Dec 17, 16:00')
    expect(iso(monthStart(T('2026-12-17T07:00:00Z'), tz))).toBe('2026-11-30T15:00:00.000Z')
  })
  it('rejects names that are not real time zones', () => {
    expect(isTimeZone('Asia/Seoul')).toBe(true)
    expect(isTimeZone('Mars/Phobos')).toBe(false)
    expect(isTimeZone('')).toBe(false)
    expect(isTimeZone(42)).toBe(false)
    expect(zoneName(T('2026-12-17T07:00:00Z'), 'Asia/Seoul')).toMatch(/KST|GMT\+9/)
  })
})
