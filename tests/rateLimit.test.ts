// Abuse protection: the rate-limit rules and counter keys (pure; no emulator needed).
import { describe, expect, it } from 'vitest'
import { RATE_LIMITS, RATE_MESSAGE, rateKeys, rateKeysFor } from '../functions/src/rateLimit'

describe('rate limits', () => {
  it('the brief’s examples are in the rules: 30 teacher replies / user / 10 min, 5 report runs / user / hour', () => {
    expect(RATE_LIMITS.teacher.max).toBe(30)
    expect(RATE_LIMITS.teacher.windowSec).toBe(600)
    expect(RATE_LIMITS.reports.max).toBe(5)
    expect(RATE_LIMITS.reports.windowSec).toBe(3600)
  })
  it('every rule has a positive user limit, an IP limit at least as large, and a window', () => {
    for (const r of Object.values(RATE_LIMITS)) {
      expect(r.max).toBeGreaterThan(0)
      expect(r.ipMax ?? r.max * 2).toBeGreaterThanOrEqual(r.max)
      expect(r.windowSec).toBeGreaterThanOrEqual(60)
    }
  })
  it('keys are per user and per IP (hashed), and change with the time window', () => {
    const t = Date.UTC(2026, 11, 16, 12, 0, 5)
    const keys = rateKeys(RATE_LIMITS.teacher, 'user-1', '203.0.113.9', t)
    expect(keys).toHaveLength(2)
    expect(keys[0].id).toMatch(/^teacher_u_user-1_\d+$/)
    expect(keys[1].id).toMatch(/^teacher_ip_[0-9a-f]{16}_\d+$/)
    expect(keys[1].id).not.toContain('203.0.113.9') // the IP is hashed in the document id
    const later = rateKeys(RATE_LIMITS.teacher, 'user-1', '203.0.113.9', t + 10 * 60 * 1000)
    expect(later[0].id).not.toBe(keys[0].id)
    const other = rateKeys(RATE_LIMITS.teacher, 'user-2', '203.0.113.9', t)
    expect(other[0].id).not.toBe(keys[0].id)
    expect(other[1].id).toBe(keys[1].id) // same IP, same window
  })
  it('a public callable (no signed-in user) is limited by IP only', () => {
    const keys = rateKeys(RATE_LIMITS.invite, undefined, '198.51.100.4')
    expect(keys).toHaveLength(1)
    expect(keys[0].id).toMatch(/^invite_ip_/)
  })
  it('the shared demo academy is limited per IP only (one public login, many judges)', () => {
    const demo = rateKeysFor(RATE_LIMITS.teacher, 'demo-student-uid', '203.0.113.9', true)
    expect(demo).toHaveLength(1)
    expect(demo[0].id).toMatch(/^teacher_ip_/)
    expect(demo[0].max).toBe(RATE_LIMITS.teacher.ipMax)
    // A real academy keeps both the per-user and the per-IP counter.
    const real = rateKeysFor(RATE_LIMITS.teacher, 'student-uid', '203.0.113.9', false)
    expect(real).toHaveLength(2)
    expect(real[0].id).toMatch(/^teacher_u_student-uid_/)
    expect(real[0].max).toBe(RATE_LIMITS.teacher.max)
    // No IP readable at all: the demo login still gets the per-user limit instead of no limit.
    const noIp = rateKeysFor(RATE_LIMITS.teacher, 'demo-student-uid', '', true)
    expect(noIp).toHaveLength(1)
    expect(noIp[0].id).toMatch(/^teacher_u_demo-student-uid_/)
  })
  it('the message is friendly and in both languages', () => {
    expect(RATE_MESSAGE).toMatch(/[A-Za-z]/)
    expect(RATE_MESSAGE).toMatch(/[가-힯]/)
    expect(RATE_MESSAGE).not.toMatch(/error|exception/i)
  })
})
