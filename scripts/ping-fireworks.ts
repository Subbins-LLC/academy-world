// Calls the `ping` Cloud Function on the local emulators as the demo student, the same way the app will.
// Prints which model answered and how long it took. Never prints the API key.
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)

await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS.student.email, DEMO_PASSWORD)
const t0 = Date.now()
try {
  const r = await httpsCallable(fns, 'ping')()
  console.log({ ...(r.data as object), roundTripMs: Date.now() - t0 })
  process.exit(0)
} catch (e) {
  const err = e as { code?: string; message?: string }
  console.error(`ping failed: ${err.code} ${err.message}`)
  process.exit(1)
}
