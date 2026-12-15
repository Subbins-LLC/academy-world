import { Canvas, useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useRef, useState } from 'react'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { endLesson, leaveLesson, startLesson, useLesson, warmTeacher } from '../teacher/lesson'
import { LessonUI } from '../teacher/LessonUI'
import { TEACHER_HEIGHT, TEACHER_POS, TeacherCharacter } from '../teacher/TeacherCharacter'
import { Campus } from './Campus'
import { FurnitureView } from './FurnitureView'
import { LabelLayer, LabelProjector, type LabelSpec } from './labels'
import { DOORS, WALL_HEIGHT, type RoomId, type Vec2 } from './layout'
import { Player, playerState } from './Player'

const TALK_DISTANCE = 4.2

/** Inside the Canvas: reports when the student is close enough to the teacher to start a lesson. */
function Proximity({ onChange }: { onChange: (near: boolean) => void }) {
  const near = useRef(false)
  useFrame(() => {
    const [x, z] = playerState.pos
    const n = playerState.room === 'classroom' && Math.hypot(x - TEACHER_POS[0], z - TEACHER_POS[2]) < TALK_DISTANCE
    if (n !== near.current) {
      near.current = n
      onChange(n)
    }
  })
  return null
}

export function Game() {
  const { t, toggle } = useT()
  const { profile, leave } = useSession()
  const [target, setTarget] = useState<Vec2 | null>(null)
  const [room, setRoom] = useState<RoomId>('courtyard')
  const [nearTeacher, setNearTeacher] = useState(false)
  const lessonActive = useLesson((s) => s.active)
  const lessonDone = useLesson((s) => s.phase === 'done')
  const canLesson = profile?.role === 'student'

  // Wake the teacher's server as soon as the student walks into the classroom.
  useEffect(() => {
    if (room === 'classroom' && canLesson) warmTeacher()
  }, [room, canLesson])

  // Press Space near the teacher to start the lesson.
  useEffect(() => {
    if (!nearTeacher || lessonActive || !canLesson) return
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest?.('input, textarea')) {
        e.preventDefault()
        void startLesson()
      }
    }
    window.addEventListener('keydown', kd)
    return () => window.removeEventListener('keydown', kd)
  }, [nearTeacher, lessonActive, canLesson])

  useEffect(() => () => leaveLesson(), [])

  const pill = 'rounded-full bg-white/85 px-3 py-1 text-sm font-semibold text-slate-800 shadow'
  const labels: LabelSpec[] = [
    { id: 'room-courtyard', at: [0, WALL_HEIGHT + 0.8, 8.5], hidden: room === 'courtyard', content: <div className={pill}>{t('room.courtyard')}</div> },
    // Room names sit over each doorway, so they never cover the teacher.
    ...(['classroom', 'office', 'owner'] as const).map((id) => ({
      id: `room-${id}`,
      at: [(DOORS[id].inside[0] + DOORS[id].outside[0]) / 2, WALL_HEIGHT + 0.9, (DOORS[id].inside[1] + DOORS[id].outside[1]) / 2] as [number, number, number],
      hidden: room === id, // no need to label the room you're standing in
      content: <div className={pill}>{t(`room.${id}`)}</div>,
    })),
    // "AI teacher" badge on the character (the close-up shows its own label instead).
    {
      id: 'teacher-badge',
      at: [TEACHER_POS[0], TEACHER_HEIGHT + 0.45, TEACHER_POS[2]],
      hidden: lessonActive,
      maxDistance: 30,
      content: <div className="rounded-full bg-indigo-600 px-3 py-1 text-sm font-bold text-white shadow-lg">🤖 Ms. Kim · {t('aiTeacherBadge')}</div>,
    },
  ]

  return (
    <div className="relative h-full w-full">
      <Canvas shadows camera={{ fov: 50, near: 0.1, far: 200 }} dpr={[1, 2]}>
        <color attach="background" args={['#bfe3f5']} />
        <hemisphereLight args={['#ffffff', '#88aa77', 0.9]} />
        <directionalLight position={[15, 25, 10]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]}>
          <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 80]} />
        </directionalLight>
        <Campus onGroundClick={(x, z) => setTarget([x, z])} />
        <Suspense fallback={null}>
          <FurnitureView />
          <TeacherCharacter />
          <Player target={target} onRoomChange={setRoom} closeup={lessonActive} />
        </Suspense>
        <Proximity onChange={setNearTeacher} />
        <LabelProjector />
      </Canvas>
      <LabelLayer labels={labels} />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div data-testid="room" data-room={room} className="rounded-xl bg-white/90 px-4 py-2 shadow">
          <div className="text-xs text-slate-500">{t('youAreIn')}</div>
          <div className="text-lg font-bold text-slate-800">{t(`room.${room}`)}</div>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {lessonActive && !lessonDone && (
            <button data-testid="end-lesson" onClick={endLesson} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white shadow hover:bg-slate-700">
              {t('endLesson')}
            </button>
          )}
          {profile && (
            <div className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow">
              <span className="font-semibold">{profile.displayName}</span>
              <span className="ml-2 text-slate-500">{t(`role.${profile.role}`)}</span>
            </div>
          )}
          <button onClick={toggle} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('language')}
          </button>
          <button onClick={leave} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('signOut')}
          </button>
        </div>
      </div>

      {!lessonActive && nearTeacher && canLesson && (
        <div className="absolute inset-x-0 bottom-16 flex flex-col items-center gap-2">
          <button
            data-testid="start-lesson"
            onClick={() => void startLesson()}
            className="rounded-2xl bg-indigo-600 px-6 py-3 text-lg font-bold text-white shadow-xl hover:bg-indigo-700"
          >
            🎤 {t('talkToTeacher')}
          </button>
          <span className="rounded-full bg-black/50 px-3 py-1 text-sm text-white">{t('pressToStart')}</span>
        </div>
      )}

      <LessonUI />

      {!lessonActive && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
          <span className="rounded-full bg-black/50 px-4 py-1.5 text-sm text-white">{t('controls')}</span>
        </div>
      )}
    </div>
  )
}
