import { describe, expect, it } from 'vitest'
import { monthlyCap } from '../functions/src/capRule'

describe('monthly AI allowance', () => {
  it('scales with enrollment at $2 per student, with a $20 floor', () => {
    expect(monthlyCap(undefined, 0)).toBe(20)
    expect(monthlyCap(undefined, 8)).toBe(20)
    expect(monthlyCap(undefined, 20)).toBe(40)
    expect(monthlyCap(0, 50)).toBe(100)
  })
  it("the owner's own number always wins", () => {
    expect(monthlyCap(15, 50)).toBe(15)
    expect(monthlyCap('30', 2)).toBe(30)
  })
})
