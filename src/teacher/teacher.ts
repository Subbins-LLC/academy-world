// The one small interface the lesson talks to (SPEC 7b), so a better model or voice can plug in later.
import { playGesture, teacherBody, type Gesture, type Mood } from './body'
import { Speaker } from './voice'

export interface Teacher {
  /** Queue a sentence (browser voice) or an audio clip (a future speech model). */
  speak(input: string | { audio: string | Blob }): void
  setMood(mood: Mood): void
  gesture(name: Gesture): void
  /** Turn to face a point on the floor (x, z), or null for the room. */
  lookAt(target: [number, number] | null): void
  stop(): void
  readonly idle: boolean
  onSpeechStart?: () => void
  onIdle?: () => void
}

export function createBrowserTeacher(): Teacher {
  const speaker = new Speaker()
  const t: Teacher = {
    speak(input) {
      if (typeof input === 'string') speaker.speak(input)
      else void speaker.speakAudio(input.audio)
    },
    setMood: (m) => void (teacherBody.mood = m),
    gesture: (g) => playGesture(g),
    lookAt: (p) => void (teacherBody.lookAt = p),
    stop: () => speaker.stop(),
    get idle() {
      return speaker.idle
    },
  }
  speaker.onStart = () => t.onSpeechStart?.()
  speaker.onIdle = () => t.onIdle?.()
  return t
}
