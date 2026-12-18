// Levels and lesson types (SPEC Phase 11).
// CEFR levels Pre-A1 to B2 set vocabulary, sentence length, question style and speaking speed.

export type Level = 'Pre-A1' | 'A1' | 'A2' | 'B1' | 'B2'
export const LEVELS: Level[] = ['Pre-A1', 'A1', 'A2', 'B1', 'B2']

/** Plain names people see (Chris, Dec 17). The codes stay in the database and in the AI prompts. */
export const LEVEL_NAMES: Record<Level, { en: string; ko: string }> = {
  'Pre-A1': { en: 'Starter', ko: '입문' },
  A1: { en: 'Beginner', ko: '초급' },
  A2: { en: 'Elementary', ko: '초중급' },
  B1: { en: 'Intermediate', ko: '중급' },
  B2: { en: 'Advanced', ko: '고급' },
}

const ALIASES: Record<string, Level> = {
  starter: 'Pre-A1', 'pre-a1': 'Pre-A1', beginner: 'A1', elementary: 'A2', 'pre-intermediate': 'B1', intermediate: 'B1', 'upper-intermediate': 'B2', advanced: 'B2',
}

/** The plain name for a stored level code (falls back to whatever text was stored). */
export function levelName(level: unknown, lang: 'en' | 'ko' = 'en'): string {
  const s = String(level ?? '').trim()
  const code = (LEVELS as string[]).includes(s) ? (s as Level) : ALIASES[s.toLowerCase()]
  return code ? LEVEL_NAMES[code][lang] : s
}

export interface LevelProfile {
  label: string
  /** words per teacher sentence, at most */
  maxWords: number
  sentences: string
  vocabulary: string
  grammar: string
  questions: string
  /** speaking rate for the voice (1.0 = normal) */
  rate: number
}

export const PROFILES: Record<Level, LevelProfile> = {
  'Pre-A1': {
    label: 'Pre-A1 (starter)', maxWords: 7, sentences: '1 or 2 very short sentences',
    vocabulary: 'only very common, concrete words (colors, numbers, animals, family, food, toys); no idioms',
    grammar: 'present simple, "I like", "I have", "It is"', questions: 'tiny yes/no questions or two-word choices (e.g. "Park or home?", "Pizza or rice?"), never a long question, then one short model answer in quotes to copy', rate: 0.82,
  },
  A1: {
    label: 'A1 (beginner)', maxWords: 10, sentences: '1 to 2 short sentences',
    vocabulary: 'everyday words about home, school, hobbies and food', grammar: 'present simple, can, simple past of common verbs',
    questions: 'simple Wh- questions (what, where, who), sometimes with two choices', rate: 0.9,
  },
  A2: {
    label: 'A2 (elementary)', maxWords: 14, sentences: '2 short sentences',
    vocabulary: 'everyday topics, simple feelings and experiences', grammar: 'past simple, going to, comparatives, present perfect with for/since',
    questions: 'open Wh- questions about their own life', rate: 0.96,
  },
  B1: {
    label: 'B1 (intermediate)', maxWords: 20, sentences: '2 to 3 sentences',
    vocabulary: 'wider vocabulary, some phrasal verbs, opinions and reasons', grammar: 'all main tenses, conditionals, should/might',
    questions: '"why" and opinion questions, ask for reasons and examples', rate: 1.0,
  },
  B2: {
    label: 'B2 (upper-intermediate)', maxWords: 26, sentences: '2 to 3 natural sentences',
    vocabulary: 'natural, varied vocabulary and common idioms', grammar: 'complex sentences, passive, reported speech',
    questions: 'follow-up questions that ask them to compare, explain or argue a point', rate: 1.04,
  },
}

/** Older seed data used names; map them to CEFR. */
export function toLevel(v: unknown): Level {
  const s = String(v ?? '').trim()
  if ((LEVELS as string[]).includes(s)) return s as Level
  return ALIASES[s.toLowerCase()] ?? 'A2'
}

/** How much of the class unit's grammar to use at each level: the same unit, made simpler for beginners. */
const UNIT_GRAMMAR: Record<Level, string> = {
  'Pre-A1': "Use only the single simplest form of this week's grammar (e.g. just \"bigger\", never \"the biggest\"; just \"I went\", never a question form), and use it in the model answer, not in your question.",
  A1: "Use only the basic form of this week's grammar, one form at a time.",
  A2: '',
  B1: '',
  B2: '',
}

export function levelBlock(level: Level): string {
  const p = PROFILES[level]
  return `Level: ${p.label}. Speak at this level:
- ${p.sentences}, each at most about ${p.maxWords} words.
- Vocabulary: ${p.vocabulary}.
- Grammar you use: ${p.grammar}.${UNIT_GRAMMAR[level] ? `\n- ${UNIT_GRAMMAR[level]}` : ''}
- Questions: ${p.questions}.`
}

/** Live difficulty: from how the last few answers went. */
export function adjustNote(perf: { ok: number; fix: number; lastWords: number } | undefined, level: Level): string {
  if (!perf || perf.ok + perf.fix < 2) return ''
  const struggling = perf.fix >= 2 && perf.ok === 0 ? true : perf.lastWords <= 2
  const cruising = perf.ok >= 2 && perf.fix === 0 && perf.lastWords >= 6
  if (struggling) return 'They are finding this hard: make your next question easier (shorter, give two choices, and a model answer they can copy).'
  if (cruising && level !== 'B2') return 'They are doing very well: make your next question a little more challenging (ask why, or for an example).'
  return ''
}

// ---------- Lesson types ----------

export type LessonType = 'unit' | 'free' | 'roleplay-cafe' | 'roleplay-doctor' | 'roleplay-club' | 'picture' | 'story' | 'placement' | 'mission'
export const LESSON_TYPES: LessonType[] = ['unit', 'free', 'roleplay-cafe', 'roleplay-doctor', 'roleplay-club', 'picture', 'story', 'mission']

export const ROLEPLAYS: Record<string, { scene: string; you: string; student: string; opener: string; moves: string }> = {
  'roleplay-cafe': { scene: 'ordering at a café', you: 'the friendly person working at the café counter', student: 'a customer ordering a drink and a snack', opener: 'Welcome to Sunny Café! What would you like today?', moves: 'size (small or large), hot or cold, a snack, eat here or take away, the price, paying, saying thank you' },
  'roleplay-doctor': { scene: 'a visit to the doctor', you: 'a kind doctor', student: 'a patient who feels a little sick', opener: "Hello! Come in and sit down. What's the matter today?", moves: 'where it hurts, since when, what they ate, sleep, simple advice (rest, water, medicine), feeling better' },
  'roleplay-club': { scene: 'an interview to join a school club', you: 'the leader of the school English club', student: 'a student who wants to join the club', opener: 'Hi, thanks for coming! Why do you want to join our English club?', moves: 'their hobbies, what they are good at, free days, a fun idea for the club, welcoming them to the club' },
}

/** Pictures drawn for this project (shown on the board). The teacher only knows this description. */
export const PICTURES: Record<string, { title: string; description: string }> = {
  park: {
    title: 'A sunny day at the park',
    description: 'A sunny park. A girl in a red dress is flying a yellow kite. A boy is throwing a ball to a brown dog. An old man sits on a green bench reading a book. There is a big tree, a small pond with two ducks, and three white clouds in a blue sky.',
  },
  party: {
    title: 'A birthday party',
    description: 'A birthday party in a living room. A big chocolate cake with eight candles is on the table. A boy wearing a blue party hat is blowing out the candles. Two girls are clapping. There are five colorful balloons, a pile of presents with ribbons, and a cat sleeping under the table.',
  },
  rain: {
    title: 'A rainy street',
    description: 'A rainy city street. A woman with a purple umbrella is waiting at a bus stop. A boy in a yellow raincoat is jumping in a puddle. A red bus is coming. There is a small bakery with bread in the window, and a dog wearing little boots.',
  },
}

export function typeNote(type: LessonType, turn: number, N: number, firstName: string, pictureId?: string, missionFocus?: string): string | null {
  if (type === 'unit') return null
  if (type === 'mission') {
    const focus = missionFocus || 'their weakest point'
    if (turn === 0) return `This is a short 5-minute daily mission, focused on one thing: ${focus}. Say in one short, fun sentence what today's mission is (use the word "mission"), then start with one easy question.`
    if (turn >= N - 1) return `Finish the mission warmly: say they completed today's mission, praise one specific thing, and say goodbye.`
    return `Mission (${focus}): keep every question on this one focus, with 1 to 2 short sentences.`
  }
  if (type === 'free') {
    if (turn === 0) return 'This is a free conversation lesson: ask about anything they enjoy. Keep correcting gently.'
    return 'Free conversation: respond to what they said with real interest, then ask a natural follow-up question.'
  }
  if (type.startsWith('roleplay-')) {
    const r = ROLEPLAYS[type]
    if (turn === 0) return `This is a role-play: ${r.scene}. You are ${r.you}; ${firstName} is ${r.student}. Explain the game in one short sentence, then start the scene in character with: "${r.opener}"`
    if (turn >= N - 1) return `End the role-play kindly in character, then step out of the role and praise one thing they did well.`
    return `Stay in character in the role-play (${r.scene}) for the whole lesson: every question must be part of the scene, never about their own day or the weekly unit. Reply naturally as ${r.you} and move the scene forward with one question, for example about: ${r.moves}. Corrections still go in the FIX line.`
  }
  if (type === 'picture') {
    const p = PICTURES[pictureId ?? 'park'] ?? PICTURES.park
    if (turn === 0) return `This is a picture lesson. A picture is on the board: "${p.title}". What it shows: ${p.description} Ask them to look at the board and tell you one thing they can see.`
    return `Picture lesson (${p.description}) Respond to what they described, then ask about another part of the picture (who, what is happening, colors, where). Only ask about things that are really in the picture.`
  }
  if (type === 'story') {
    if (turn === 0) return `This is a story lesson. Tell a very short, simple story (3 sentences at their level, about a child and an animal), then ask them to tell it back to you in their own words.`
    if (turn === 1) return 'Respond to their retelling: praise what they remembered, gently fix mistakes, and ask one question about the story (who, where, what happened).'
    return 'Story lesson: ask another question about the story, or ask what they think happens next.'
  }
  if (type === 'placement') {
    const steps = [
      'This is a short placement chat to find the right level. Greet them warmly and ask a very easy question: "What is your favorite color?"',
      'Ask a slightly harder question: "What did you do last weekend?"',
      'Ask a harder question: "Tell me about a time something surprised you, and why."',
      'Ask a harder question: "Do you think children should have homework? Why or why not?"',
      'Thank them warmly. Say the placement chat is finished and their teacher will now choose the best lessons for them. Say goodbye.',
    ]
    return steps[Math.min(turn, steps.length - 1)] + ' During placement, do not correct mistakes (write "FIX: none").'
  }
  return null
}
