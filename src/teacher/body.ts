// Shared, mutable animation state for the teacher's 3D body.
// The voice and lesson code write here; the 3D component reads it every frame (no React re-renders).

export type Mood = 'neutral' | 'happy' | 'thinking' | 'listening'
export type Gesture = 'wave' | 'point' | 'nod'

export const teacherBody = {
  /** 0..1 how open the mouth should be right now */
  mouth: 0,
  speaking: false,
  mood: 'neutral' as Mood,
  gesture: null as null | { name: Gesture; startedAt: number },
  /** world x/z the teacher should turn toward, or null to face the room */
  lookAt: null as null | [number, number],
  /** performance.now() of the last praise (sparkles), for the visual reaction */
  praisedAt: 0,
}

export function playGesture(name: Gesture) {
  teacherBody.gesture = { name, startedAt: performance.now() }
}
