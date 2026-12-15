import { describe, expect, it } from 'vitest'
import { speakable } from '../functions/src/speakable'

describe('speakable: text as the voice should say it', () => {
  it('says teacher titles as words, never letters', () => {
    expect(speakable("Hi Mina! I'm Ms. Kim, an AI teacher.")).toBe("Hi Mina! I'm Miz Kim, an AI teacher.")
    expect(speakable('Ms Luna and Mr. Max say hello.')).toBe('Miz Luna and Mister Max say hello.')
    expect(speakable('Mrs. Jo and Dr. Lee')).toBe('Missus Jo and Doctor Lee')
  })
  it('leaves ordinary words alone', () => {
    expect(speakable('Mr and Ms are titles. Drive to the mall.')).toBe('Mr and Ms are titles. Drive to the mall.')
    expect(speakable('Say: "I ate rice."')).toBe('Say: "I ate rice."')
  })
  it('expands e.g. and etc.', () => {
    expect(speakable('Fruit, e.g. apples, pears, etc.')).toBe('Fruit, for example, apples, pears, and so on.')
  })
})
