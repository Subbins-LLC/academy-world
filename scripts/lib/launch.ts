// Chrome launch options shared by the browser checks.
// The live site enforces App Check (reCAPTCHA Enterprise), which refuses automated headless Chrome with a 403
// (appCheck/initial-throttle). HEADED=1 opens a normal visible Chrome window instead, which gets a real token,
// so the same checks can run against the live site. Local emulator runs stay headless by default.
export const HEADED = process.env.HEADED === '1'
export const headless = !HEADED
export const chromeArgs = [
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--autoplay-policy=no-user-gesture-required',
  ...(HEADED ? ['--disable-blink-features=AutomationControlled'] : []),
]

// Live App Check refuses automated headless Chrome (reCAPTCHA Enterprise scores it low: 403 appCheck/initial-throttle).
// A registered App Check debug token lets the same headless checks run against the live site: put it in the
// APPCHECK_DEBUG_TOKEN environment variable (never commit it). Leave it unset for local emulator runs.
// The token can be revoked in the Firebase console or with the App Check API after judging.
type Launchable = { newPage: (...a: never[]) => Promise<unknown>; newContext: (...a: never[]) => Promise<unknown> }
export function withDebugToken<B extends Launchable>(b: B): B {
  const tok = process.env.APPCHECK_DEBUG_TOKEN
  if (!tok) return b
  const init = async (ctx: unknown) => {
    await (ctx as { addInitScript: (fn: (t: string) => void, arg: string) => Promise<void> }).addInitScript((t) => {
      ;(self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = t
    }, tok)
  }
  const np = b.newPage.bind(b)
  const nc = b.newContext.bind(b)
  b.newPage = (async (...a: never[]) => {
    const p = (await np(...a)) as { context: () => unknown }
    await init(p.context())
    return p
  }) as B['newPage']
  b.newContext = (async (...a: never[]) => {
    const c = await nc(...a)
    await init(c)
    return c
  }) as B['newContext']
  return b
}
