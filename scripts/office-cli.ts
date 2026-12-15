// Exercises the office functions on the emulators: the demo parent chats with the front desk, then the owner runs billing and reports.
// Usage: npm run office -- "parent message 1" "parent message 2" ...   (OWNER=1 to also run billing + reports)
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)

await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS.parent.email, DEMO_PASSWORD)
const desk = httpsCallable(fns, 'frontDesk')
const history: { from: 'parent' | 'desk'; text: string }[] = []
for (const text of process.argv.slice(2)) {
  const t0 = Date.now()
  const r = (await desk({ text, history })).data as { reply: string; done: unknown; handoff: unknown }
  console.log(`PARENT: ${text}\n  DESK (${Date.now() - t0} ms): ${r.reply}${r.done ? `\n  DONE: ${JSON.stringify(r.done)}` : ''}${r.handoff ? `\n  HANDOFF: ${JSON.stringify(r.handoff)}` : ''}`)
  history.push({ from: 'parent', text }, { from: 'desk', text: r.reply })
}
if (process.env.OWNER) {
  await signOut(auth)
  await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD)
  let t0 = Date.now()
  console.log('BILLING', JSON.stringify((await httpsCallable(fns, 'billingRun')()).data), `${Date.now() - t0} ms`)
  t0 = Date.now()
  console.log('REPORTS', JSON.stringify((await httpsCallable(fns, 'writeReports', { timeout: 180000 })()).data), `${Date.now() - t0} ms`)
}
process.exit(0)
