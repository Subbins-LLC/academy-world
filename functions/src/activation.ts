// "Request paid activation" on the owner's board: saves a request that Subbins LLC follows up by hand.
// No payment is taken, no card is stored and no email is sent; the request appears in an admin-only list.
import { APP_CHECK } from './guard.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { planFor } from './plan.js'

export const requestActivation = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 20 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (req.auth.token.role !== 'owner') throw new HttpsError('permission-denied', 'Only the academy owner can do this.')
  await rateLimit(req, RATE_LIMITS.contact)
  const academyId = String(req.auth.token.academyId ?? '')
  const db = getFirestore()
  const [academy, students, owner] = await Promise.all([
    db.doc(`academies/${academyId}`).get(),
    db.collection('students').where('academyId', '==', academyId).count().get(),
    db.doc(`users/${req.auth.uid}`).get(),
  ])
  if (!academy.exists) throw new HttpsError('not-found', 'Academy not found.')
  const now = Date.now()
  const plan = planFor(academy.get('createdAt')?.toMillis?.() ?? 0, now, students.data().count, academy.get('settings.currency') ?? (academy.get('demo') ? 'KRW' : 'USD'))
  const ref = db.doc(`activationRequests/${academyId}`)
  // One open request per academy: asking again keeps the first request (and its date) and just says it's received.
  const result = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    if (cur.exists) return { requestedAt: cur.get('requestedAt')?.toMillis?.() ?? now, already: true }
    tx.set(ref, {
      academyId, academyName: String(academy.get('name') ?? ''), demo: academy.get('demo') === true,
      ownerUid: req.auth!.uid, ownerName: String(owner.get('displayName') ?? ''), ownerEmail: req.auth!.token.email ?? null,
      students: plan.students, currency: plan.currency, pricePerStudent: plan.pricePerStudent, monthly: plan.monthlyAfterPilot,
      pilotDaysLeft: plan.daysLeft, status: 'received', requestedAt: Timestamp.fromMillis(now),
    })
    tx.set(db.collection('staffLog').doc(), { academyId, at: Timestamp.fromMillis(now), who: 'owner', what: `Requested paid activation of the Academy World subscription (${plan.students} students)` })
    return { requestedAt: now, already: false }
  })
  return { status: 'received', ...result }
})
