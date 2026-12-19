// The one small interface the lesson talks to (SPEC 7b), so a better model or voice can plug in later.
import { playGesture, teacherBody, type Gesture, type Mood } from './body'
import { Speaker } from './voice'

export interface Teacher {
  /** Queue a sentence: with `audio` (base64 audio from the speech model) it plays that, otherwise the browser voice. */
  speak(input: string | { text: string; audio?: string | null; rate?: number }): void
  /** The browser can say a sentence aloud now (a voice exists and sound is not muted). */
  readonly canSpeakAloud: boolean
  /** Queue a streamed sentence: start with the text, then audio chunks (base64 PCM), then end. Each has an id. */
  streamStart(id: number, text: string): void
  streamChunk(id: number, b64: string): void
  streamClip(id: number, audio: string | null): void
  streamEnd(id: number): void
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
      else speaker.speak(input.text, input.audio, input.rate)
    },
    get canSpeakAloud() {
      return speaker.canSpeakAloud
    },
    streamStart: (id, text) => speaker.streamStart(id, text),
    streamChunk: (id, b64) => speaker.streamChunk(id, b64),
    streamClip: (id, audio) => speaker.streamClip(id, audio),
    streamEnd: (id) => speaker.streamEnd(id),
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
