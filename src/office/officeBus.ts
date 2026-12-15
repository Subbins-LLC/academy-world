// Small shared state for the front office: speech bubbles and the hand-off animation.
import { useSyncExternalStore } from 'react'

export type StaffId = 'frontDesk' | 'billing'

interface OfficeState {
  bubbles: Record<StaffId, { text: string; until: number } | null>
  /** performance.now() when the last hand-off started, or 0 */
  handoffAt: number
}

let state: OfficeState = { bubbles: { frontDesk: null, billing: null }, handoffAt: 0 }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const getOffice = () => state

export function useOffice<T>(select: (s: OfficeState) => T): T {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => select(state),
  )
}

export function say(who: StaffId, text: string, ms = 6000) {
  const short = text.length > 90 ? `${text.slice(0, 87)}…` : text
  state = { ...state, bubbles: { ...state.bubbles, [who]: { text: short, until: Date.now() + ms } } }
  emit()
  setTimeout(() => {
    if ((state.bubbles[who]?.until ?? 0) <= Date.now()) {
      state = { ...state, bubbles: { ...state.bubbles, [who]: null } }
      emit()
    }
  }, ms + 50)
}

/** Front desk passes a job to billing: a paper flies across the office, then billing confirms. */
export function handoff(task: string, result: string) {
  say('frontDesk', `📄 → Ben: ${task}`, 4000)
  state = { ...state, handoffAt: performance.now() }
  emit()
  setTimeout(() => say('billing', `✅ ${result}`, 7000), 1400)
}
