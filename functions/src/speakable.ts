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
