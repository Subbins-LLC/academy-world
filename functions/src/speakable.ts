// Text as it should be SAID, not shown. Voices (Google Chirp 3 HD, Polly, browser voices) sometimes spell out
// abbreviations letter by letter ("Ms. Kim" -> "M S Kim"). Every line goes through this right before it is voiced;
// the transcript and board keep the original text. Pure, shared by the Cloud Functions and the browser fallback voice.

const TITLES: [RegExp, string][] = [
  [/\bMs\.?(?=\s+[A-Z]|\s*$)/g, 'Miz'],
  [/\bMrs\.?(?=\s+[A-Z]|\s*$)/g, 'Missus'],
  [/\bMr\.?(?=\s+[A-Z]|\s*$)/g, 'Mister'],
  [/\bDr\.?(?=\s+[A-Z]|\s*$)/g, 'Doctor'],
]

const OTHER: [RegExp, string][] = [
  [/\be\.g\.\s*/gi, 'for example, '],
  [/\bi\.e\.\s*/gi, 'that is, '],
  [/\betc\./gi, 'and so on.'],
  [/\bvs\.?(?=\s)/gi, 'versus'],
]

export function speakable(text: string): string {
  let out = text
  for (const [re, said] of TITLES) out = out.replace(re, said)
  for (const [re, said] of OTHER) out = out.replace(re, said)
  return out.replace(/\s{2,}/g, ' ').trim()
}

/**
 * Used for the greeting only (unit target phrases like "How long have you...?" are quoted on purpose when taught).
 * Note-style fragments must never reach a student: a quoted phrase stem ending in an ellipsis ('"I'm into…"') comes
 * from lesson notes ('New phrase: "I'm into…"'), not from natural speech. Removes such fragments (with a leading
 * "and"/"or"/comma) from a teacher sentence, and tidies the spacing and punctuation left behind.
 */
export function dropTemplateFragments(text: string): string {
  const out = text
    .replace(/\s*(?:,\s*)?(?:\b(?:and|or)\s+)?["“][^"”]{0,60}?(?:…|\.\.\.)\s*\??["”]/gi, '')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return out
}

/** A lesson-notes summary made safe to give the model as context: drop "New phrase: …" stems and stray ellipses. */
export function summaryForPrompt(summary: string): string {
  return summary
    .replace(/\s*New phrase:\s*["“][^"”]*["”]\.?/gi, '')
    .replace(/["“][^"”]{0,60}?(?:…|\.\.\.)\s*\??["”]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
