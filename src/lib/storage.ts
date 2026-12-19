// Browser storage that never throws: private modes, strict privacy settings and embedded browsers can refuse
// localStorage/sessionStorage entirely (even reading it). Values then live in memory for this visit.
const memory = { local: new Map<string, string>(), session: new Map<string, string>() }

function area(kind: 'local' | 'session'): Storage | null {
  try {
    const g = globalThis as { localStorage?: Storage; sessionStorage?: Storage }
    const s = kind === 'local' ? g.localStorage : g.sessionStorage
    return s ?? null
  } catch {
    return null
  }
}
function get(kind: 'local' | 'session', key: string): string | null {
  try {
    const s = area(kind)
    if (s) return s.getItem(key)
  } catch {
    /* refused */
  }
  return memory[kind].get(key) ?? null
}
function set(kind: 'local' | 'session', key: string, value: string) {
  memory[kind].set(key, value)
  try {
    area(kind)?.setItem(key, value)
  } catch {
    /* refused or full: kept in memory */
  }
}
function remove(kind: 'local' | 'session', key: string) {
  memory[kind].delete(key)
  try {
    area(kind)?.removeItem(key)
  } catch {
    /* refused */
  }
}

export const localGet = (k: string) => get('local', k)
export const localSet = (k: string, v: string) => set('local', k, v)
export const localRemove = (k: string) => remove('local', k)
export const sessionGet = (k: string) => get('session', k)
export const sessionSet = (k: string, v: string) => set('session', k, v)
export const sessionRemove = (k: string) => remove('session', k)
/** True when this browser kept a value across a write and read (used to decide whether a one-time guard can hold). */
export function sessionPersists(): boolean {
  try {
    const s = area('session')
    if (!s) return false
    s.setItem('aw-probe', '1')
    const ok = s.getItem('aw-probe') === '1'
    s.removeItem('aw-probe')
    return ok
  } catch {
    return false
  }
}
