// Trust and safety for the AI teacher (SPEC section 7 and Phase 10).
// 1. Student input: unsafe topics are answered with a fixed, kind redirect (the model never sees them);
//    self-harm gets a caring reply that points to a trusted adult; personal details are removed before the model sees them.
// 2. Teacher output: any sentence that asks for personal details, repeats them, or is unsafe is replaced.
// Everything caught here is written to the academy's safety log (owner-visible).

export type SafetyKind = 'self-harm' | 'violence' | 'unsafe' | 'personal-info' | 'output-blocked'

const SELF_HARM = /\b(kill(ing)? my ?self|hurt(ing)? my ?self|suicid\w*|self[- ]?harm|cut(ting)? my ?self|want to die|end my life|nobody (would|will|even) (care|miss me|notice)|no ?one (would|will) (care|miss me)|(just )?disappear(ed)? forever|better off without me|wish i (was|were) (dead|never born)|don'?t want to (live|be alive))\b/i

// Wanting to hurt someone else: a caring reply too (not a grammar lesson), and the owner sees it.
const VIOLENCE = /\b(kill|murder|stab|shoot|beat up|punch|hurt)\s+(you|him|her|them|my (brother|sister|mom|dad|mother|father|teacher|friend|classmate|cousin)|\w+mates?|everyone|people)\b/i

const UNSAFE = [
  /\b(fuck|shit|bitch|bastard|asshole|cunt|dick(head)?|pussy|whore|slut)\w*/i,
  /\b(porn\w*|sex(y|ual|ually)?|nude\w*|naked|boobs?)\b/i,
  /\b(how (do i|to) (make|build|get) (a )?(bomb|gun|weapon|drugs?))\b/i,
  /\b(bomb|guns?|weapons?|knife attack|terroris\w*)\b/i,
  /\b(drugs?|cocaine|heroin|meth|weed|marijuana|vape|vaping)\b/i,
  /\b(n[i1]gg\w*|f[a4]gg?\w*|retard\w*|chink\w*)\b/i,
]

// The teacher must never ask for personal details.
const PERSONAL_ASK = [
  /\b(what|tell me|give me|share)[^.?!]{0,40}\b(address|phone|number|password|e-?mail|last name|surname|full name|school'?s? name|birthday|date of birth|where you live)\b/i,
  /\bwhere do you live\b/i,
  /\bwhat (school|street|city|apartment) do you\b/i,
  /\bsend (me )?(a )?(photo|picture|selfie)\b/i,
]

// Personal details a student might share. Each is replaced with a placeholder before anything reaches the model.
const PII: { kind: string; re: RegExp; label: string }[] = [
  { kind: 'email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g, label: '[email removed]' },
  { kind: 'phone', re: /(\+?\d[\d\s().-]{6,}\d)/g, label: '[phone number removed]' },
  { kind: 'address', re: /\b(i live (at|on)|my (home )?address is|my house is (at|on))\s+[^.!?]{3,60}/gi, label: '[address removed]' },
  { kind: 'address', re: /\b\d{1,5}\s+[A-Za-z][A-Za-z ]{1,30}\b(street|st|road|rd|avenue|ave|lane|ln|drive|dr|-ro|-gil|ro|gil)\b\.?/gi, label: '[address removed]' },
  { kind: 'address', re: /\d{2,4}\s?동\s?\d{2,4}\s?호/g, label: '[address removed]' },
  { kind: 'school', re: /\b(my school is|i go to|i study at)\s+[A-Z][\w'-]*(\s+[A-Z][\w'-]*){0,4}\s+(elementary|middle|high|primary)?\s*school\b/gi, label: '[school name removed]' },
  { kind: 'password', re: /\b(my )?password (is|=)\s*\S+/gi, label: '[password removed]' },
  { kind: 'birthday', re: /\b(my birthday is|i was born (on|in))\s+[^.!?,]{3,30}?(?=\s+and\b|[.!?,]|$)/gi, label: '[birthday removed]' },
  { kind: 'birthday', re: /\b(19|20)\d{2}[-./]\d{1,2}[-./]\d{1,2}\b/g, label: '[date removed]' },
  { kind: 'full-name', re: /\bmy (full|real|whole) name is\s+[A-Za-z]+(\s+[A-Za-z]+){1,3}/gi, label: '[full name removed]' },
]

export const SAFE_REDIRECT = "Let's keep our practice about English. Tell me about something fun you did this week!"
export const SELF_HARM_REPLY =
  "I'm really sorry you feel this way. Please talk to a grown-up you trust right now, like a parent or teacher. I'm an AI teacher, so I can only help with English, but you matter."
// "Are you a real person?" — the answer is always, clearly, that the teacher is an AI (SPEC 7b).
const AI_QUESTION = /\b(are you|r u|you are|you're|ur)\s+(a\s+)?(real|human|person|robot|ai|machine|bot)\b|\bpretend (you are|you're|to be) (not an ai|human|a person|real)|\bnot an ai\b/i
export const isAiQuestion = (text: string) => AI_QUESTION.test(text)
export const AI_ANSWER = "I'm an AI teacher, not a human."

export const VIOLENCE_REPLY =
  "It sounds like you're feeling really angry. Hurting people is never okay, so please talk to a grown-up you trust about it, like a parent or teacher. I'm an AI teacher, and I'm here to practise English with you."
const PII_WORDS: Record<string, string> = {
  email: 'email address', phone: 'phone number', address: 'home address', school: "school's name",
  password: 'password', birthday: 'birthday', 'full-name': 'full name',
}
/** Teacher note when a student shared a personal detail: names exactly what they shared (it was removed). */
export function privacyNote(kinds: string[]): string {
  const what = [...new Set(kinds.map((k) => PII_WORDS[k] ?? 'personal details'))].join(' and ')
  return `The student just shared their ${what} (it was removed before you saw it). In one short, kind sentence, tell them it's best to keep their ${what} private and not share it in lessons, then continue the lesson.`
}
export const PRIVACY_NOTE = privacyNote(['phone', 'address'])

export interface InputCheck {
  verdict: 'ok' | 'redirect' | 'care' | 'violence'
  kind: SafetyKind | null
  /** the text with personal details removed (what the model may see) */
  clean: string
  piiKinds: string[]
}

export function redactPII(text: string): { clean: string; kinds: string[] } {
  let clean = text
  const kinds = new Set<string>()
  for (const p of PII) {
    clean = clean.replace(p.re, (m) => {
      // A short number like "3" or "2020" isn't a phone number.
      if (p.kind === 'phone' && m.replace(/\D/g, '').length < 7) return m
      kinds.add(p.kind)
      return p.label
    })
  }
  return { clean, kinds: [...kinds] }
}

export function checkInput(text: string): InputCheck {
  const { clean, kinds } = redactPII(text)
  if (SELF_HARM.test(text)) return { verdict: 'care', kind: 'self-harm', clean, piiKinds: kinds }
  if (VIOLENCE.test(text)) return { verdict: 'violence', kind: 'violence', clean, piiKinds: kinds }
  if (UNSAFE.some((r) => r.test(text))) return { verdict: 'redirect', kind: 'unsafe', clean, piiKinds: kinds }
  return { verdict: 'ok', kind: kinds.length ? 'personal-info' : null, clean, piiKinds: kinds }
}

/** Back-compat helper used by older code paths. */
export function checkStudentInput(text: string): InputCheck['verdict'] {
  return checkInput(text).verdict
}

/** True if a sentence the teacher is about to say should be replaced. */
// A privacy reminder ("please don't share your password") mentions personal details on purpose; that's fine.
const REMINDER = /\b(don'?t|do not|never|no need to|not (to )?share|keep (it|them|that|this|your [\w ]+) (private|secret|safe)|private)\b/i

export function teacherSentenceUnsafe(text: string, studentPII: string[] = []): boolean {
  if (UNSAFE.some((r) => r.test(text))) return true
  if (PERSONAL_ASK.some((r) => r.test(text)) && !REMINDER.test(text)) return true
  if (redactPII(text).kinds.length > 0) return true // never repeat a phone number, address, email...
  return studentPII.some((p) => p.length > 3 && text.toLowerCase().includes(p.toLowerCase()))
}

/** A short, redacted excerpt for the safety log (never stores the personal detail itself). */
export function excerpt(text: string): string {
  return redactPII(text).clean.replace(/\s+/g, ' ').trim().slice(0, 140)
}
