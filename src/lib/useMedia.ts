import { useEffect, useState } from 'react'

/** True while the media query matches (e.g. a phone-width screen), updating on resize and rotation. */
export function useMedia(q: string): boolean {
  const get = () => typeof window !== 'undefined' && window.matchMedia(q).matches
  const [on, setOn] = useState(get)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    f()
    return () => m.removeEventListener('change', f)
  }, [q])
  return on
}

/** A phone in either orientation: narrow, or wide but short (held sideways). */
export const usePhone = () => useMedia('(max-width: 639px), (max-height: 500px)')
export const useTouch = () => useMedia('(pointer: coarse)')
