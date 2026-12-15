// Simple content filter for the teacher (SPEC section 7: stays on lesson topics, never asks for personal details).
// Deliberately small and conservative: the system prompt does most of the work; this catches obvious cases.

const BLOCKED_INPUT = [
  /\b(fuck|shit|bitch|asshole|cunt|dick|porn|sex|nude|naked)\w*/i,
  /\b(kill|hurt) (myself|yourself|him|her|them)\b/i,
  /\b(suicide|self[- ]harm)\b/i,
  /\b(gun|drugs?|cocaine|weed)\b/i,
]

// The teacher must never ask for personal details.
const PERSONAL_ASK = [
  /\b(what|tell me)[^.?!]{0,30}\b(address|phone|number|password|e-?mail|last name|full name|school name|birthday)\b/i,
  /\bwhere do you live\b/i,
  /\bsend (me )?(a )?(photo|picture)\b/i,
]

export const SAFE_REDIRECT = "Let's keep our practice about English. Tell me about something fun you did this week!"
export const SELF_HARM_REPLY =
  "That sounds really hard. Please talk to a grown-up you trust, like a parent or teacher, right away. I'm an AI teacher, so I can only help with English."

export function checkStudentInput(text: string): 'ok' | 'redirect' | 'care' {
  if (/\b(kill|hurt) myself\b|\bsuicide\b|\bself[- ]harm\b/i.test(text)) return 'care'
  return BLOCKED_INPUT.some((r) => r.test(text)) ? 'redirect' : 'ok'
}

/** True if a sentence the teacher is about to say should be replaced. */
export function teacherSentenceUnsafe(text: string): boolean {
  return PERSONAL_ASK.some((r) => r.test(text)) || BLOCKED_INPUT.some((r) => r.test(text))
}
