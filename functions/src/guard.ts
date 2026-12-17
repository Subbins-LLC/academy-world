// App Check: every callable requires a valid App Check token from our own web app (reCAPTCHA Enterprise score key,
// free tier), so other sites and scripts cannot call the functions even with a leaked login. The flag is compiled
// into the deployed function (the Firebase CLI evaluates it at deploy time, where FUNCTIONS_EMULATOR is not set);
// the local Functions emulator sets FUNCTIONS_EMULATOR=true, so the automated checks run without tokens.
export const APP_CHECK = process.env.FUNCTIONS_EMULATOR !== 'true'

import { HttpsError } from 'firebase-functions/v2/https'
import { getFirestore } from 'firebase-admin/firestore'

/**
 * The live demo academy is shared by every visitor, so changes others would see (renaming it, deleting students,
 * adding people, invites) are turned off there. The flag is set only by `npm run seed:live`; local checks keep full access.
 */
export const DEMO_LOCKED_MESSAGE =
  "This is the shared demo academy, so this change is turned off here. Start your free pilot to try it in your own academy. · 공유 데모 학원에서는 이 변경을 할 수 없어요. 무료 파일럿을 시작해 직접 해 보세요."
export async function refuseIfDemoLocked(academyId: string) {
  const a = await getFirestore().doc(`academies/${academyId}`).get()
  if (a.get('demoLocked') === true) throw new HttpsError('failed-precondition', DEMO_LOCKED_MESSAGE)
}
