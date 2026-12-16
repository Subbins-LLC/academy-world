// App Check: when ENFORCE_APP_CHECK=1 (set in functions/.env for the live project), every callable requires a valid
// App Check token from our own web app (reCAPTCHA v3, free), so other sites and scripts cannot call the functions
// even with a leaked login. Local emulator runs leave it unset (functions/.env.local), so the checks need no token.
export const APP_CHECK = process.env.ENFORCE_APP_CHECK === '1'
