// Academy World Cloud Functions. All model calls happen here (never in the browser); provider and model names come from env vars.
//   ping           one quick call to check the model provider connection
//   teacherTurn    Ms. Kim's lesson replies, streamed (also the classroom warm-up)
//   finishLesson   save a lesson and write notes back to the student's memory
//   frontDesk      the AI front desk chat: questions, trial bookings, moving/cancelling classes, hand-off to billing
//   billingRun     the AI billing clerk: next month's invoice drafts (test mode), unpaid flags, reminder drafts
//   writeReports   one click: every student's weekly parent report in English and Korean
//   draftUnit      paste a word list or textbook page; the AI drafts a weekly unit for the teacher to edit
//   createAcademy / addPeople / inviteInfo / acceptInvite   sign-up from empty, people and invite links (Phase 9)
//   exportStudent / deleteStudent   per-student data export and delete (Phase 10)
//   groupJoin / groupLeave / groupTurn / groupEnd   the live group class (Phase 15)

import { initializeApp } from 'firebase-admin/app'
import { setGlobalOptions } from 'firebase-functions/v2'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS, provider } from './llm.js'
import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'

initializeApp()

// No always-on instances (SPEC section 7): scale to zero, wake on demand.
setGlobalOptions({ region: 'us-central1', minInstances: 0, maxInstances: 10 })

const withKey = { enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 60 }

function requireRole(req: CallableRequest, roles: string[]) {
  const role = req.auth?.token.role as string | undefined
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (!role || !roles.includes(role)) throw new HttpsError('permission-denied', 'Not allowed for this role.')
  return { uid: req.auth.uid, role, academyId: req.auth.token.academyId as string, studentId: req.auth.token.studentId as string | undefined }
}

const TEACHER_SYSTEM =
  "You are an AI English teacher at an English academy. Keep replies short (1 to 2 sentences), warm and simple. Stay on English-lesson topics and never ask for personal details."

/** One quick model call: a short hello from the teacher model, with timing and provider name. */
export const ping = onCall(withKey, async (req) => {
  requireRole(req, ['owner', 'teacher-admin', 'student', 'parent'])
  // Warm-up when an owner arrives on campus: boots this instance so "Measure now" answers in seconds. No AI call.
  if (req.data?.warm) {
    await rateLimit(req, RATE_LIMITS.warm)
    return { warm: true }
  }
  await rateLimit(req, RATE_LIMITS.ping)
  const r = await chat('TEACHER_MODEL', [
    { role: 'system', content: TEACHER_SYSTEM },
    { role: 'user', content: 'Say hello to a new student in one short sentence.' },
  ], { maxTokens: 60 })
  return { ok: true, provider: provider('TEACHER_MODEL').name, model: r.model, reply: r.text, ms: r.ms }
})

// The teacher (streaming, with memory). Warm-up is teacherTurn({ warm: true }) so it wakes the same instance.
export { teacherTurn, saySlower } from './teacher.js'
export { finishLesson } from './memory.js'
export { billingRun, frontDesk } from './office.js'
export { writeReports } from './reports.js'
export { draftUnit } from './units.js'
export { acceptInvite, addPeople, createAcademy, inviteInfo, reissueInvite } from './accounts.js'
export { deleteAcademy, deleteStudent, exportStudent } from './privacy.js'
export { contactUs } from './contact.js'
export { groupEnd, groupJoin, groupLeave, groupTurn } from './group.js'
export { demoDailyReset } from './demoReset.js'
export { requestActivation } from './activation.js'
