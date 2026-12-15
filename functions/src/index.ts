// Academy World Cloud Functions. Phase 1: stubs that prove the Fireworks call path works.
// Real prompts, streaming and memory updates come in Phases 2 to 4.

import { initializeApp } from 'firebase-admin/app'
import { setGlobalOptions } from 'firebase-functions/v2'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, FIREWORKS_API_KEY, type ChatMessage } from './fireworks.js'

initializeApp()

// No always-on instances (SPEC section 7): scale to zero, wake on demand.
setGlobalOptions({ region: 'us-central1', minInstances: 0, maxInstances: 10 })

const withKey = { secrets: [FIREWORKS_API_KEY], timeoutSeconds: 60 }

function requireRole(req: CallableRequest, roles: string[]) {
  const role = req.auth?.token.role as string | undefined
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (!role || !roles.includes(role)) throw new HttpsError('permission-denied', 'Not allowed for this role.')
  return { uid: req.auth.uid, role, academyId: req.auth.token.academyId as string, studentId: req.auth.token.studentId as string | undefined }
}

const TEACHER_SYSTEM =
  "You are Ms. Kim, an AI English teacher at Sunshine English Academy. Keep replies short (1 to 2 sentences), warm and simple. Stay on English-lesson topics and never ask for personal details."

/** One working Fireworks call: a short hello from the teacher model, with timing. */
export const ping = onCall(withKey, async (req) => {
  requireRole(req, ['owner', 'teacher-admin', 'student', 'parent'])
  const r = await chat('TEACHER_MODEL', [
    { role: 'system', content: TEACHER_SYSTEM },
    { role: 'user', content: 'Say hello to a new student in one short sentence.' },
  ], { maxTokens: 60 })
  return { ok: true, model: r.model, reply: r.text, ms: r.ms }
})

/** Phase 2 will use this to wake the teacher's server when the student walks into the classroom. */
export const warmTeacher = onCall(async (req) => {
  requireRole(req, ['student', 'owner', 'teacher-admin'])
  return { ok: true, at: Date.now() }
})

/** Stub: teacher reply to one student turn (Phase 2 adds streaming, corrections and memory). */
export const teacherReply = onCall(withKey, async (req) => {
  requireRole(req, ['student', 'owner', 'teacher-admin'])
  const text = String(req.data?.text ?? '').slice(0, 500)
  if (!text) throw new HttpsError('invalid-argument', 'text is required')
  const history = (Array.isArray(req.data?.history) ? req.data.history : []).slice(-8) as ChatMessage[]
  const r = await chat('TEACHER_MODEL', [{ role: 'system', content: TEACHER_SYSTEM }, ...history, { role: 'user', content: text }])
  return { reply: r.text, ms: r.ms }
})

/** Stub: front desk / billing staff reply (Phase 4). */
export const staffReply = onCall(withKey, async (req) => {
  requireRole(req, ['parent', 'owner', 'teacher-admin'])
  const text = String(req.data?.text ?? '').slice(0, 500)
  if (!text) throw new HttpsError('invalid-argument', 'text is required')
  const r = await chat('STAFF_MODEL', [
    { role: 'system', content: 'You are the AI front desk at Sunshine English Academy. Answer briefly and politely. You are an AI.' },
    { role: 'user', content: text },
  ])
  return { reply: r.text, ms: r.ms }
})

/** Stub: summarize a finished lesson into memory notes (Phase 3 writes them to memory/{studentId}). */
export const summarizeLesson = onCall(withKey, async (req) => {
  requireRole(req, ['student', 'owner', 'teacher-admin'])
  const transcript = String(req.data?.transcript ?? '').slice(0, 4000)
  const r = await chat('MEMORY_MODEL', [
    { role: 'system', content: 'Summarize this English lesson in 3 short lines: what improved, what still needs work, next goal.' },
    { role: 'user', content: transcript },
  ])
  return { summary: r.text, ms: r.ms }
})

/** Stub: one parent report (Phase 4 writes all 20, English and Korean). */
export const writeReport = onCall(withKey, async (req) => {
  requireRole(req, ['owner', 'teacher-admin'])
  const notes = String(req.data?.notes ?? '').slice(0, 4000)
  const r = await chat('REPORT_MODEL', [
    { role: 'system', content: "Write a short, kind weekly progress note for a parent from these lesson notes. Sign it 'Ms. Kim (AI teacher)'." },
    { role: 'user', content: notes },
  ], { maxTokens: 300 })
  return { report: r.text, ms: r.ms }
})
