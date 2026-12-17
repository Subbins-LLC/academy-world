// "Contact us": academies and visitors reach Subbins LLC. Messages are stored in contactRequests (no client access;
// read in the Firebase console). Nothing is emailed. Public, but App Check and 5 messages per hour per IP.
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { APP_CHECK } from './guard.js'
import { RATE_LIMITS, rateLimit } from './rateLimit.js'

const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)
const TOPICS = ['pilot', 'ceiling', 'data', 'billing', 'other'] as const

export const contactUs = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 15 }, async (req) => {
  const email = clip(req.data?.email, 120)
  const message = clip(req.data?.message, 2000)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpsError('invalid-argument', 'Please type an email address we can reply to. · 답장을 받을 이메일 주소를 입력해 주세요.')
  if (message.length < 5) throw new HttpsError('invalid-argument', 'Please write a short message. · 짧은 메시지를 써 주세요.')
  await rateLimit(req, RATE_LIMITS.contact)
  const topic = (TOPICS as readonly string[]).includes(String(req.data?.topic)) ? String(req.data?.topic) : 'other'
  await getFirestore().collection('contactRequests').add({
    at: Timestamp.now(), topic, email, message,
    name: clip(req.data?.name, 80), academy: clip(req.data?.academy, 120), lang: req.data?.lang === 'ko' ? 'ko' : 'en',
    uid: req.auth?.uid ?? null, academyId: (req.auth?.token.academyId as string | undefined) ?? null, role: (req.auth?.token.role as string | undefined) ?? null,
    status: 'new',
  })
  return { ok: true }
})
