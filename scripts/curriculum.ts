// Made-up demo curriculum (SPEC section 10, from Phase 7): three classes at different levels, four weekly units each.

export interface UnitSeed {
  week: number
  title: string
  grammarPoint: { name: string; explanation: string; examples: string[] }
  targetPhrases: string[]
  vocabulary: string[]
  practicePrompts: string[]
}

export interface ClassSeed {
  id: string
  name: string
  level: string
  days: number[] // 0 = Sunday
  time: string
  currentWeek: number
  aiTeacherId?: string
  units: UnitSeed[]
}

export const CURRICULUM: ClassSeed[] = [
  {
    id: 'eagles',
    name: 'Eagles',
    level: 'A2',
    days: [2, 5],
    time: '16:00',
    currentWeek: 2,
    units: [
      {
        week: 1,
        title: 'How long?',
        grammarPoint: { name: "Present perfect with 'for' and 'since'", explanation: "'For' + a length of time, 'since' + a starting point.", examples: ['I have lived here for three years.', 'I have played piano since 2022.'] },
        targetPhrases: ['How long have you...?', 'I have ... for ...', 'ever since'],
        vocabulary: ['since', 'for', 'already', 'yet', 'hobby'],
        practicePrompts: ['How long have you lived in your town?', 'How long have you known your best friend?', 'What hobby have you had since you were little?'],
      },
      {
        week: 2,
        title: 'Last weekend',
        grammarPoint: { name: 'Past simple, irregular verbs', explanation: 'Many common verbs change form in the past: go-went, see-saw, buy-bought, eat-ate.', examples: ['I went to the park.', 'We saw a movie.', 'My mom bought pizza.'] },
        targetPhrases: ['What did you do last weekend?', 'It was really fun!', 'After that, ...'],
        vocabulary: ['went', 'saw', 'bought', 'ate', 'made', 'took'],
        practicePrompts: ['What did you do last Saturday?', 'What did you eat for dinner yesterday?', 'Tell me about something fun you saw this week.'],
      },
      {
        week: 3,
        title: 'Bigger and better',
        grammarPoint: { name: 'Comparatives', explanation: "Short words add -er (bigger, faster); long words use 'more' (more interesting).", examples: ['A cheetah is faster than a lion.', 'Math is more difficult than art for me.'] },
        targetPhrases: ['... is better than ...', 'I think ... is more ... than ...', 'Which do you like more?'],
        vocabulary: ['faster', 'bigger', 'more exciting', 'better', 'worse'],
        practicePrompts: ['Which is better, summer or winter? Why?', 'Compare two animals you like.', 'Which subject is harder for you?'],
      },
      {
        week: 4,
        title: 'My plans',
        grammarPoint: { name: "'Going to' for plans", explanation: "Use 'be going to' + verb for plans you have already made.", examples: ["I'm going to visit my grandma on Sunday.", "We're going to play soccer after school."] },
        targetPhrases: ['What are you going to do...?', "I'm going to...", "I can't wait!"],
        vocabulary: ['tomorrow', 'next week', 'plan', 'visit', 'practice'],
        practicePrompts: ['What are you going to do this weekend?', 'What are you going to do on your next birthday?', 'Where are you going to go on vacation?'],
      },
    ],
  },
  {
    id: 'dolphins',
    name: 'Dolphins',
    level: 'A1',
    aiTeacherId: 'luna',
    days: [1, 4],
    time: '16:00',
    currentWeek: 2,
    units: [
      {
        week: 1,
        title: 'My family',
        grammarPoint: { name: "'have' and 'has'", explanation: "I/you/we/they have; he/she has.", examples: ['I have a brother.', 'She has a cat.'] },
        targetPhrases: ['This is my...', 'I have a...', 'He has...'],
        vocabulary: ['mom', 'dad', 'brother', 'sister', 'grandma'],
        practicePrompts: ['Who is in your family?', 'Do you have a brother or a sister?', 'Tell me about your grandma or grandpa.'],
      },
      {
        week: 2,
        title: 'Animals can...',
        grammarPoint: { name: "'can' and 'can't'", explanation: "Use 'can' + verb for ability. No -s after 'can'.", examples: ['A bird can fly.', "A fish can't walk."] },
        targetPhrases: ['It can...', "It can't...", 'Can it...?'],
        vocabulary: ['fly', 'swim', 'jump', 'run', 'climb'],
        practicePrompts: ['What can a dolphin do?', 'What can your favorite animal do?', 'What can you do very well?'],
      },
      {
        week: 3,
        title: 'My day',
        grammarPoint: { name: 'Present simple routines', explanation: "Use the present simple for every day. He/she adds -s: she gets up.", examples: ['I get up at seven.', 'He goes to school by bus.'] },
        targetPhrases: ['Every day I...', 'In the morning...', 'After school...'],
        vocabulary: ['get up', 'eat breakfast', 'go to school', 'do homework', 'go to bed'],
        practicePrompts: ['What do you do in the morning?', 'What does your mom or dad do after dinner?', 'What time do you go to bed?'],
      },
      {
        week: 4,
        title: 'Yummy food',
        grammarPoint: { name: "'like' and 'don't like'", explanation: "I like / I don't like; he likes / he doesn't like.", examples: ['I like apples.', "My sister doesn't like carrots."] },
        targetPhrases: ['I like...', "I don't like...", 'My favorite food is...'],
        vocabulary: ['apples', 'noodles', 'rice', 'carrots', 'ice cream'],
        practicePrompts: ['What food do you like?', "What food don't you like?", 'What is your favorite snack?'],
      },
    ],
  },
  {
    id: 'pandas',
    name: 'Pandas',
    level: 'B1',
    aiTeacherId: 'max',
    days: [1, 3],
    time: '17:30',
    currentWeek: 2,
    units: [
      {
        week: 1,
        title: 'Have you ever...?',
        grammarPoint: { name: "Present perfect for experiences ('ever', 'never')", explanation: "Use have/has + past participle for experiences, with 'ever' in questions and 'never' for no.", examples: ['Have you ever been to Jeju?', "I've never eaten durian."] },
        targetPhrases: ['Have you ever...?', "I've never...", 'Once, I...'],
        vocabulary: ['been', 'tried', 'seen', 'never', 'ever'],
        practicePrompts: ['Have you ever tried a strange food?', 'Have you ever been on a plane?', 'What have you never done but want to?'],
      },
      {
        week: 2,
        title: 'Giving advice',
        grammarPoint: { name: "'should' and 'shouldn't'", explanation: "Use should + verb (no 'to') to give advice.", examples: ['You should drink more water.', "You shouldn't stay up late."] },
        targetPhrases: ['You should...', "Maybe you shouldn't...", 'Why don\'t you...?'],
        vocabulary: ['advice', 'tired', 'stressed', 'healthy', 'practice'],
        practicePrompts: ['Your friend is always tired. What should they do?', 'What should a new student at your school know?', 'Give me advice for learning English.'],
      },
      {
        week: 3,
        title: 'If it rains...',
        grammarPoint: { name: 'First conditional', explanation: "If + present simple, will + verb, for real possibilities.", examples: ["If it rains, we'll stay inside.", 'If I finish my homework, I will play games.'] },
        targetPhrases: ['If ..., I will...', 'What will you do if...?', 'It depends.'],
        vocabulary: ['if', 'unless', 'will', 'probably', 'weather'],
        practicePrompts: ['What will you do if it snows tomorrow?', 'What will happen if you are late for class?', 'If you get a good grade, what will you do?'],
      },
      {
        week: 4,
        title: 'Story time',
        grammarPoint: { name: 'Past continuous and past simple', explanation: 'Past continuous for the background, past simple for the action that interrupts it.', examples: ['I was walking home when it started to rain.', 'We were eating dinner when the phone rang.'] },
        targetPhrases: ['I was ... when ...', 'Suddenly, ...', 'In the end, ...'],
        vocabulary: ['suddenly', 'while', 'when', 'in the end', 'surprised'],
        practicePrompts: ['Tell me about a time something surprised you.', 'What were you doing at 8 pm yesterday?', 'Tell a short story that starts with "I was walking home when..."'],
      },
    ],
  },
]

export const unitId = (classId: string, week: number) => `${classId}-u${week}`
