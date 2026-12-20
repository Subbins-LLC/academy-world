import { initializeApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

// A link with a stray "%" in its #section (like /#100%) makes Google's bot-check script throw while it starts, which
// could leave this visit unverified. Escape it once, before anything reads the address (the section stays the same).
if (typeof location !== 'undefined' && location.hash) {
  try {
    decodeURIComponent(location.hash)
  } catch {
    history.replaceState(history.state, '', location.pathname + location.search + location.hash.replace(/%(?![0-9a-fA-F]{2})/g, '%25'))
  }
}

const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true'

// With emulators we use a "demo-" project id: Firebase runs fully offline and no real project is touched.
const config = useEmulators
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-academy-world', appId: 'demo-app' }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    }

export const app = initializeApp(config)

// App Check (live site only): proves to the Cloud Functions that calls come from this site, with a reCAPTCHA
// Enterprise score key (free up to 10,000 assessments a month; one per hour per user). The site key is public web
// config (VITE_RECAPTCHA_SITE_KEY in .env.production). The emulators run without it.
const recaptchaKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined
if (!useEmulators && recaptchaKey) {
  initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaKey), isTokenAutoRefreshEnabled: true })
}
export const auth = getAuth(app)
export const db = getFirestore(app)
export const functions = getFunctions(app, 'us-central1')

if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}
