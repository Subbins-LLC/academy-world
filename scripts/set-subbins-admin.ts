// Give (or remove) the Subbins staff flag that unlocks the admin list of paid-activation requests at /admin.
//   npx tsx scripts/set-subbins-admin.ts you@example.com           -> local emulators
//   npx tsx scripts/set-subbins-admin.ts you@example.com --live    -> live project (uses your gcloud login)
//   add --remove to take the flag away. The account must already exist (sign up with email first).
// Keeps the account's other claims (role, academyId) as they are. The person signs out and in again to pick it up.
import { execSync } from 'node:child_process'
import { initializeApp, type Credential } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const live = process.argv.includes('--live')
const remove = process.argv.includes('--remove')
const email = process.argv.slice(2).find((a) => a.includes('@'))
if (!email) throw new Error('Usage: npx tsx scripts/set-subbins-admin.ts <email> [--live] [--remove]')

if (live) {
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST
} else {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
}
const gcloudCredential: Credential = {
  async getAccessToken() {
    return { access_token: execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim(), expires_in: 3000 }
  },
}
initializeApp(live ? { projectId: 'academy-world-subbins', credential: gcloudCredential } : { projectId: 'demo-academy-world' })

const user = await getAuth().getUserByEmail(email)
const claims = { ...(user.customClaims ?? {}) }
if (remove) delete claims.subbinsAdmin
else claims.subbinsAdmin = true
await getAuth().setCustomUserClaims(user.uid, claims)
console.log(`${remove ? 'Removed' : 'Set'} subbinsAdmin for ${email} (${live ? 'live' : 'emulator'}).`)
