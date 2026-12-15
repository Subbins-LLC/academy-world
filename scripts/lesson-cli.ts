// Runs a full typed lesson through the teacherTurn Cloud Function on the emulators, as the demo student.
// Prints each streamed event and timing. Usage: npm run lesson -- "reply 1" "reply 2" ...
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
await signInWithEmailAndPassword(auth, process.env.STUDENT ?? DEMO_ACCOUNTS.student.email, DEMO_PASSWORD)

const turn = httpsCallable(fns, 'teacherTurn')
const replies = process.argv.slice(2)
const history: { role: 'teacher' | 'student'; text: string }[] = []
console.log('warm:', (await turn({ warm: true })).data)

async function step(payload: object) {
  const t0 = Date.now()
  let first = 0
  const { stream, data } = await turn.stream({ ...payload, voice: Boolean(process.env.VOICE), lessonType: process.env.TYPE ?? 'unit', pictureId: process.env.PICTURE })
  const said: string[] = []
  let audioBytes = 0
  for await (const ev of stream as AsyncIterable<{ type: string; text?: string; better?: string; why?: string; audio?: string | null }>) {
    if (ev.type === 'say') { if (!first) first = Date.now() - t0; said.push(ev.text!); audioBytes += ev.audio ? Math.round(ev.audio.length * 0.75) : 0 }
    if (ev.type === 'fix') console.log(`   FIX  -> "${ev.better}"  (${ev.why})`)
  }
  const r = (await data) as { end: boolean; turn: number; ms?: { first: number; firstText?: number; total: number } }
  if (process.env.TIMING && r.ms) console.log(`   [server: first text ${r.ms.firstText} ms, first text+voice ${r.ms.first} ms, total ${r.ms.total} ms]`)
  console.log(`   TEACHER [first sentence${process.env.VOICE ? ' + voice' : ''} ${first} ms, total ${Date.now() - t0} ms${process.env.VOICE ? `, ${Math.round(audioBytes / 1024)} KB audio` : ''}]: ${said.join(' ')}`)
  return { ...r, said: said.join(' ') }
}

console.log('START')
history.push({ role: 'teacher', text: (await step({ start: true })).said })
for (const text of replies) {
  console.log(`STUDENT: ${text}`)
  const r = await step({ text, history })
  history.push({ role: 'student', text }, { role: 'teacher', text: r.said })
}
// Save the lesson to memory, then start a new lesson to see what Ms. Kim remembers.
if (process.env.TWICE) {
  const turns = history.map((h) => ({ who: h.role, text: h.text }))
  const t0 = Date.now()
  const saved = (await httpsCallable(fns, 'finishLesson')({ turns, score: 40, startedAt: Date.now() - 150000 })).data as { notes: object }
  console.log(`SAVED to memory in ${Date.now() - t0} ms:`, JSON.stringify(saved.notes, null, 1))
  history.length = 0
  console.log('SECOND LESSON START')
  await step({ start: true })
}
process.exit(0)
