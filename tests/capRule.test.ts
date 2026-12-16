import { describe, expect, it } from 'vitest'
import { monthlyCap } from '../functions/src/capRule'

describe('monthly AI allowance', () => {
  it('scales with enrollment at $5 per student, with a $25 floor', () => {
    expect(monthlyCap(undefined, 0)).toBe(25)
    expect(monthlyCap(undefined, 5)).toBe(25)
    expect(monthlyCap(undefined, 20)).toBe(100)
    expect(monthlyCap(0, 50)).toBe(250)
  })
  it("the owner's own number always wins", () => {
    expect(monthlyCap(15, 50)).toBe(15)
    expect(monthlyCap('30', 2)).toBe(30)
  })
})
