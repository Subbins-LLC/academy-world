import { describe, expect, it } from 'vitest'
import { ceilingFor, monthlyCap, PILOT_CEILING_USD } from '../functions/src/capRule'

describe('monthly AI allowance', () => {
  it('scales with enrollment at $5 per student, with a $25 floor', () => {
    expect(monthlyCap(undefined, 0)).toBe(25)
    expect(monthlyCap(undefined, 5)).toBe(25)
    expect(monthlyCap(undefined, 20)).toBe(100)
    expect(monthlyCap(0, 25)).toBe(125)
  })
  it("the owner's own number always wins", () => {
    expect(monthlyCap(15, 50)).toBe(15)
    expect(monthlyCap('30', 2)).toBe(30)
  })
  it('never goes past the pilot ceiling the owner cannot change', () => {
    expect(monthlyCap(100000, 3)).toBe(PILOT_CEILING_USD)
    expect(monthlyCap(undefined, 200)).toBe(PILOT_CEILING_USD)
    expect(monthlyCap(400, 80, ceilingFor(500))).toBe(400)
    expect(monthlyCap(undefined, 80, ceilingFor(500))).toBe(400)
    expect(ceilingFor(undefined)).toBe(PILOT_CEILING_USD)
  })
})
