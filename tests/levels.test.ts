import { describe, expect, it } from 'vitest'
import { LEVELS, levelName, toLevel } from '../functions/src/levels'

describe('levels: plain names people see, codes kept in the database', () => {
  it('names each level in English and Korean', () => {
    expect(LEVELS.map((l) => levelName(l, 'en'))).toEqual(['Starter', 'Beginner', 'Elementary', 'Intermediate', 'Advanced'])
    expect(LEVELS.map((l) => levelName(l, 'ko'))).toEqual(['입문', '초급', '초중급', '중급', '고급'])
  })
  it('takes plain names and old seed names back to the stored code', () => {
    expect(toLevel('Advanced')).toBe('B2')
    expect(toLevel('beginner')).toBe('A1')
    expect(toLevel('Pre-A1')).toBe('Pre-A1')
    expect(toLevel('upper-intermediate')).toBe('B2')
    expect(levelName('Beginner', 'en')).toBe('Beginner')
    expect(levelName('초급', 'ko')).toBe('초급')
  })
  it('shows unknown text as stored instead of guessing a level', () => {
    expect(levelName('', 'en')).toBe('')
    expect(levelName('C1', 'en')).toBe('C1')
  })
})
