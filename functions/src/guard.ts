// App Check: every callable requires a valid App Check token from our own web app (reCAPTCHA Enterprise score key,
// free tier), so other sites and scripts cannot call the functions even with a leaked login. The flag is compiled
// into the deployed function (the Firebase CLI evaluates it at deploy time, where FUNCTIONS_EMULATOR is not set);
// the local Functions emulator sets FUNCTIONS_EMULATOR=true, so the automated checks run without tokens.
export const APP_CHECK = process.env.FUNCTIONS_EMULATOR !== 'true'
