import { describe, expect, it } from 'vitest'
import { TeacherStreamParser, type TeacherEvent } from '../functions/src/teacherFormat'

function run(text: string, student = '', chunk = 3): TeacherEvent[] {
  const p = new TeacherStreamParser(student)
  const out: TeacherEvent[] = []
  for (let i = 0; i < text.length; i += chunk) out.push(...p.push(text.slice(i, i + chunk)))
  out.push(...p.end())
  return out
}
const says = (ev: TeacherEvent[]) => ev.filter((e) => e.type === 'say').map((e) => (e as { text: string }).text)
const find = <T extends TeacherEvent['type']>(ev: TeacherEvent[], type: T) => ev.find((e) => e.type === type) as Extract<TeacherEvent, { type: T }> | undefined

describe('teacher stream format (SAY first)', () => {
  const reply =
    'SAY: Almost! Say "I have lived here for three years." Can you try?\nFIX: I have lived here for three years. || for + length of time\nHINTS: I have lived here for three years. | I live here since 2020. | Can you say it again?'

  it('speaks sentence by sentence, then gives the correction and hints', () => {
    const ev = run(reply, 'I live here since three years')
    expect(says(ev)).toEqual(['Almost!', 'Say "I have lived here for three years."', 'Can you try?'])
    expect(find(ev, 'fix')).toEqual({ type: 'fix', better: 'I have lived here for three years.', why: 'for + length of time' })
    expect(find(ev, 'hints')?.items).toEqual(['I have lived here for three years.', 'I live here since 2020.', 'Can you say it again?'])
    expect(ev.findIndex((e) => e.type === 'say')).toBeLessThan(ev.findIndex((e) => e.type === 'fix'))
  })

  it('works with any chunk size, including one character at a time', () => {
    for (const size of [1, 2, 5, 17, 1000]) {
      const ev = run(reply, 'I live here since three years', size)
      expect(says(ev)).toHaveLength(3)
      expect(find(ev, 'fix')?.better).toBe('I have lived here for three years.')
      expect(find(ev, 'hints')?.items).toHaveLength(3)
    }
  })

  it('releases the first sentence before the rest has arrived', () => {
    const p = new TeacherStreamParser()
    expect(p.push('SAY: Hi Mina! How')).toEqual([{ type: 'say', text: 'Hi Mina!' }])
  })

  it('never speaks the FIX or HINTS lines', () => {
    expect(says(run(reply)).join(' ')).not.toMatch(/FIX|HINTS|\|\|/)
  })

  it('FIX: none -> ok', () => {
    const ev = run('SAY: Great sentence! What else do you like?\nFIX: none\nHINTS: I like cats. | I like dogs.')
    expect(find(ev, 'ok')).toBeTruthy()
    expect(find(ev, 'fix')).toBeUndefined()
  })

  it('a "fix" identical to what the student said counts as correct', () => {
    const ev = run('SAY: Nice!\nFIX: I like soccer. || \n', 'I like soccer')
    expect(find(ev, 'ok')).toBeTruthy()
    expect(find(ev, 'fix')).toBeUndefined()
  })
})

describe('teacher stream format (robustness)', () => {
  it('still accepts the older FIX-first order', () => {
    const ev = run('FIX: I have played soccer for two years. || for + length\nSAY: Good try! Say it again?', 'i play soccer since two years')
    expect(find(ev, 'fix')?.better).toBe('I have played soccer for two years.')
    expect(says(ev)).toEqual(['Good try!', 'Say it again?'])
  })

  it('falls back to plain speech when the model ignores the format', () => {
    const ev = run('Hello Mina! How are you today?')
    expect(says(ev)).toEqual(['Hello Mina!', 'How are you today?'])
    expect(find(ev, 'ok')).toBeTruthy()
  })

  it('handles a reply with no SAY label but a FIX line after it', () => {
    const ev = run('Good job, Mina! Tell me more.\nFIX: none')
    expect(says(ev)).toEqual(['Good job, Mina!', 'Tell me more.'])
  })
})

describe('titles are not sentence ends (the voice said "M S Kim")', () => {
  it('keeps "Ms. Kim" in one spoken sentence at any chunk size', () => {
    for (const size of [1, 3, 7, 1000]) {
      const ev = run("FIX: none\nSAY: Hi Mina! I'm Ms. Kim, an AI teacher. Mr. Lee and Dr. Park say hi. What did you do?", '', size)
      expect(says(ev)).toEqual(['Hi Mina!', "I'm Ms. Kim, an AI teacher.", 'Mr. Lee and Dr. Park say hi.', 'What did you do?'])
    }
  })
  it('still ends a sentence after an ordinary word', () => {
    expect(says(run('SAY: I like cats. Do you?'))).toEqual(['I like cats.', 'Do you?'])
  })
  it('every spoken piece is voiced as "Miz", never with a bare "Ms."', async () => {
    const { speakable } = await import('../functions/src/speakable')
    const ev = run("SAY: I'm Ms. Kim. Ms. Jo asked me to help.", '', 2)
    for (const s of says(ev)) expect(speakable(s)).not.toMatch(/\bMs\b/)
    expect(speakable("I'm Ms.")).toBe("I'm Miz")
  })
})
