// Weekly units (SPEC Phase 7): paste a textbook page or word list and the AI drafts a unit; the teacher edits and publishes it.
import { APP_CHECK } from './guard.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS } from './llm.js'
import { checkCap, estimateTokens, meter } from './usage.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const list = (a: unknown, max: number, n = 160) => (Array.isArray(a) ? a.map((x) => clip(x, n)).filter(Boolean).slice(0, max) : [])

export const draftUnit = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60, minInstances: 0 }, async (req) => {
  const t0 = Date.now()
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const role = req.auth.token.role as string
  if (role !== 'owner' && role !== 'teacher-admin') throw new HttpsError('permission-denied', 'Only staff can draft units.')
  await rateLimit(req, RATE_LIMITS.unit)
  const academyId = req.auth.token.academyId as string
  const classId = clip(req.data?.classId, 60)
  let source = String(req.data?.sourceText ?? '').slice(0, 6000).trim()
  // Or a photo of a textbook page (Stretch: textbook photo import), sent as a downscaled JPEG/PNG/WebP data URL.
  const image = typeof req.data?.imageDataUrl === 'string' ? req.data.imageDataUrl : ''
  if (image && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 6_000_000))
    throw new HttpsError('invalid-argument', 'That photo could not be read. Try a JPEG or PNG under 4 MB.')
  if (!image && source.length < 3) throw new HttpsError('invalid-argument', 'Paste a word list or a textbook page first.')

  await checkCap(academyId)
  const db = getFirestore()
  const cls = await db.doc(`classes/${classId}`).get()
  if (!cls.exists || cls.get('academyId') !== academyId) throw new HttpsError('not-found', 'Class not found')
  const level = (cls.get('level') as string) ?? 'Elementary'

  const system = 'You are an experienced English teacher at an academy for children aged 7 to 14. You turn source material into a one-week speaking unit. Keep everything short, child-friendly and right for the level. Reply with JSON only.'
  const keys = `Return JSON with exactly these keys:
{${image ? '"sourceText": "the English text you can read on the page, word for word (up to 120 words)",\n ' : ''}"title": "short unit title (2 to 4 words)",
 "grammarPoint": {"name": "the one grammar point", "explanation": "one simple sentence", "examples": ["example 1", "example 2"]},
 "targetPhrases": ["3 useful phrases from or for this material"],
 "vocabulary": ["5 to 8 words from the material"],
 "practicePrompts": ["3 questions a teacher can ask so the child speaks using the grammar point and words"]}`
  const tUnit = Date.now()
  const r = image
    ? await chat(
        'VISION_MODEL',
        [
          { role: 'system', content: system },
          {
            role: 'user',
            content: [
              { type: 'text', text: `Class level: ${level}\nThe photo is a textbook page or a word list. Read it carefully and build the unit only from what is on it. If people's names, phone numbers or addresses appear, leave them out.\n\n${keys}` },
              { type: 'image_url', image_url: { url: image } },
            ],
          },
        ],
        { maxTokens: 900, temperature: 0.3, json: true },
      )
    : await chat(
        'STAFF_MODEL',
        [
          { role: 'system', content: system },
          { role: 'user', content: `Class level: ${level}\nSource material (a word list or a textbook page):\n"""\n${source}\n"""\n\n${keys}` },
        ],
        { maxTokens: 600, temperature: 0.4, json: true },
      )
  void meter(academyId, { kind: 'unit', provider: r.providerId, tokensIn: r.usage?.prompt_tokens ?? estimateTokens(source) + (image ? 1500 : 300), tokensOut: r.usage?.completion_tokens ?? estimateTokens(r.text), firstMs: Date.now() - tUnit })
  let j: Record<string, unknown>
  try {
    j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1))
  } catch {
    throw new HttpsError('internal', 'The draft came back unreadable. Try again.')
  }
  if (image) source = clip(j.sourceText, 2000) || '(from a photo)'
  const gp = (j.grammarPoint ?? {}) as Record<string, unknown>
  const unit = {
    title: clip(j.title, 60) || 'New unit',
    grammarPoint: { name: clip(gp.name, 100), explanation: clip(gp.explanation, 240), examples: list(gp.examples, 3) },
    targetPhrases: list(j.targetPhrases, 5, 80),
    vocabulary: list(j.vocabulary, 10, 40),
    practicePrompts: list(j.practicePrompts, 5),
  }
  if (!unit.grammarPoint.name || unit.practicePrompts.length === 0) throw new HttpsError('internal', 'The draft was incomplete. Try again.')

  const existing = await db.collection('units').where('academyId', '==', academyId).where('classId', '==', classId).get()
  const week = Math.max(0, ...existing.docs.map((d) => Number(d.get('week')) || 0)) + 1
  const ref = db.collection('units').doc()
  await ref.set({
    academyId, classId, week, ...unit, status: 'draft', source: image ? 'ai-photo' : 'ai-draft', sourceText: source.slice(0, 2000),
    createdBy: req.auth.uid, createdAt: Timestamp.now(),
  })
  return { unitId: ref.id, unit: { ...unit, week, status: 'draft' }, ms: Date.now() - t0 }
})
