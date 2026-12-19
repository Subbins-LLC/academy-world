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

describe('the greeting never reads lesson-note templates aloud', () => {
  it('drops a quoted phrase stem ending in an ellipsis, keeps real quotes', async () => {
    const { dropTemplateFragments, summaryForPrompt } = await import('../functions/src/speakable')
    expect(dropTemplateFragments('I remember you love soccer and "I\'m into…"!')).toBe('I remember you love soccer!')
    expect(dropTemplateFragments('Last time we learned "How about...?", remember?')).toBe('Last time we learned, remember?')
    expect(dropTemplateFragments('Hi Mina! You said "I went to the park."')).toBe('Hi Mina! You said "I went to the park."')
    expect(dropTemplateFragments("I'm Ms. Kim, an AI teacher.")).toBe("I'm Ms. Kim, an AI teacher.")
    expect(summaryForPrompt('Talked about soccer. Practised: past tense. New phrase: "I\'m into…"')).toBe('Talked about soccer. Practised: past tense.')
    expect(summaryForPrompt('Talked about cats.')).toBe('Talked about cats.')
  })
})
