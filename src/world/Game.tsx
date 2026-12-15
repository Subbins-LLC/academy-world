import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { Suspense, useEffect, useRef, useState } from 'react'
import { db } from '../lib/firebase'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { FrontDeskChat } from '../office/FrontDeskChat'
import { handoff, useOffice } from '../office/officeBus'
import { OfficeStaff, STAFF_HEIGHT } from '../office/OfficeStaff'
import { OwnerBoard } from '../owner/OwnerBoard'
import { ParentView } from '../parent/ParentView'
import { UnitsPanel } from '../units/UnitsPanel'
import { TeacherRoom } from '../teacher-room/TeacherRoom'
import { SetupPanel } from '../setup/SetupPanel'
import { endLesson, leaveLesson, startLesson, useLesson, warmTeacher } from '../teacher/lesson'
import { LessonUI } from '../teacher/LessonUI'
import { LessonChooser } from '../teacher/LessonChooser'
import { MissionCard, setCosmetic } from '../habits/Habits'
import { GroupClass } from '../group/GroupClass'
import { TouchControls } from './TouchControls'
import { TEACHER_HEIGHT, TEACHER_POS, TeacherCharacter } from '../teacher/TeacherCharacter'
import { Campus, doorState } from './Campus'
import { FurnitureView } from './FurnitureView'
import { LabelLayer, LabelProjector, type LabelSpec } from './labels'
import { DOORS, STAFF, WALL_HEIGHT, type RoomId, type Vec2 } from './layout'
import { Player, playerState } from './Player'
import { Sky } from './Sky'
import { PraiseSparkles } from './Sparkles'
import { teacherBody } from '../teacher/body'
import { useMuted, setMuted } from '../sound/sound'

type Spot = 'teacher' | 'desk' | 'ownerBoard' | 'teacherDesk' | null
type Panel = 'desk' | 'owner' | 'parent' | 'units' | 'teacherRoom' | 'setup' | 'group' | null

/** Inside the Canvas: reports which interactive spot (teacher, front desk, owner's board) the player is standing at. */
function Proximity({ onChange }: { onChange: (s: Spot) => void }) {
  const cur = useRef<Spot>(null)
  useFrame(() => {
    const [x, z] = playerState.pos
    const r = playerState.room
    const s: Spot =
      r === 'classroom' && Math.hypot(x - TEACHER_POS[0], z - TEACHER_POS[2]) < 4.2 ? 'teacher'
      : r === 'office' && Math.hypot(x - STAFF.frontDesk.pos[0], z - (STAFF.frontDesk.pos[1] + 2.4)) < 3.2 ? 'desk' // in front of the counter
      : r === 'owner' && x < -16.2 ? 'ownerBoard'
      : r === 'teachers' && z > 12 ? 'teacherDesk'
      : null
    if (s !== cur.current) {
      cur.current = s
      onChange(s)
    }
  })
  return null
}

export function Game() {
  const { t, toggle } = useT()
  const { profile, leave } = useSession()
  const academy = useAcademy()
  const role = profile?.role
  const [target, setTarget] = useState<Vec2 | null>(null)
  const [room, setRoom] = useState<RoomId>('courtyard')
  const [spot, setSpot] = useState<Spot>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const lessonActive = useLesson((s) => s.active)
  const lessonDone = useLesson((s) => s.phase === 'done')
  const bubbles = useOffice((s) => s.bubbles)
  const canLesson = role === 'student'
  const [chooser, setChooser] = useState(false)
  const praise = useRef(0)
  const muted = useMuted()
  // Practice habits (Phase 13): the student's weakest point becomes today's mission focus; their cosmetic shows on the avatar.
  const [focus, setFocus] = useState<string>('')
  const [cosmetic, setCosmeticState] = useState<string>('none')
  useEffect(() => {
    if (!canLesson || !profile?.studentId) return
    const un1 = onSnapshot(doc(db, 'skills', profile.studentId), (d) => {
      const items = ((d.get('items') ?? []) as { label: string; status: string; attempts: number }[]).filter((i) => i.attempts > 0 && i.status !== 'mastered')
      if (items.length) setFocus(items[items.length - 1].label)
    })
    const un2 = onSnapshot(doc(db, 'streaks', profile.studentId), (d) => setCosmeticState(String(d.get('cosmetic') ?? 'none')))
    return () => (un1(), un2())
  }, [canLesson, profile?.studentId])
  // A student who hasn't had a placement chat yet does that first (Phase 11).
  const [needsPlacement, setNeedsPlacement] = useState(false)
  useEffect(() => {
    if (!canLesson || !profile?.studentId) return
    return onSnapshot(doc(db, 'students', profile.studentId), (d) => setNeedsPlacement(d.exists() && !d.get('placedAt')))
  }, [canLesson, profile?.studentId])
  const begin = (type: string, pictureId: string | null) => {
    setChooser(false)
    void startLesson(type, pictureId, type === 'mission' ? focus || null : null)
  }

  // Wake the teacher's server as soon as the student walks into the classroom.
  useEffect(() => {
    if (room === 'classroom' && canLesson) warmTeacher()
  }, [room, canLesson])

  // Press Space near the teacher to start the lesson.
  useEffect(() => {
    if (spot !== 'teacher' || lessonActive || !canLesson) return
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest?.('input, textarea')) {
        e.preventDefault()
        void startLesson(needsPlacement ? 'placement' : 'unit')
      }
    }
    window.addEventListener('keydown', kd)
    return () => window.removeEventListener('keydown', kd)
  }, [spot, lessonActive, canLesson, needsPlacement])

  // The owner watches hand-offs happen in the office as they are logged.
  useEffect(() => {
    if (role !== 'owner' || !profile) return
    const mountedAt = Date.now()
    const seen = new Set<string>()
    return onSnapshot(
      query(collection(db, 'staffLog'), where('academyId', '==', profile.academyId), orderBy('at', 'desc'), limit(3)),
      (s) => {
        for (const d of s.docs) {
          const v = d.data()
          if (seen.has(d.id) || v.at?.toMillis?.() < mountedAt - 2000) continue
          seen.add(d.id)
          if (v.handoff === 'billing') handoff(String(v.what).replace(/^Handed off to billing: /, ''), 'Done (test mode)')
        }
      },
    )
  }, [role, profile])

  useEffect(() => () => leaveLesson(), [])

  // A brand-new academy's owner lands in setup the first time.
  useEffect(() => {
    if (role !== 'owner' || academy.demo || !academy.academyId) return
    const key = `setupSeen-${academy.academyId}`
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, '1')
      setPanel('setup')
    }
  }, [role, academy.demo, academy.academyId])

  const pill = 'rounded-full bg-white/85 px-3 py-1 text-sm font-semibold text-slate-800 shadow'
  const staffLabel = (id: 'frontDesk' | 'billing', name: string, title: string, color: string): LabelSpec => ({
    id: `staff-${id}`,
    at: [STAFF[id].pos[0], STAFF_HEIGHT + 0.4, STAFF[id].pos[1]],
    maxDistance: 26,
    content: (
      <div className="flex flex-col items-center gap-1">
        {bubbles[id] && (
          <div data-testid={`bubble-${id}`} className="max-w-[260px] whitespace-normal rounded-2xl bg-white px-3 py-1.5 text-center text-xs text-slate-800 shadow-lg">
            {bubbles[id]!.text}
          </div>
        )}
        <div className={`rounded-full px-2.5 py-0.5 text-xs font-bold text-white shadow ${color}`}>🤖 {name} · {title}</div>
      </div>
    ),
  })
  const labels: LabelSpec[] = [
    { id: 'room-courtyard', at: [-6, WALL_HEIGHT + 0.8, 8.5], hidden: room === 'courtyard', content: <div className={pill}>{t('room.courtyard')}</div> },
    // Room names sit over each doorway, so they never cover the teacher.
    ...(['classroom', 'office', 'owner', 'teachers'] as const).map((id) => ({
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
      content: <div className="rounded-full bg-indigo-600 px-3 py-1 text-sm font-bold text-white shadow-lg">🤖 {academy.teacherName} · {t('aiTeacherBadge')}</div>,
    },
    staffLabel('frontDesk', 'Sunny', t('aiFrontDesk'), 'bg-sky-600'),
    staffLabel('billing', 'Ben', t('aiBilling'), 'bg-violet-600'),
  ]

  const prompt =
    lessonActive || panel ? null
    : chooser ? null
    : spot === 'teacher' && canLesson ? { id: 'start-lesson', text: `🎤 ${t('talkToTeacher')}`, hint: t('pressToStart'), go: () => setChooser(true), color: 'bg-indigo-600 hover:bg-indigo-700' }
    : spot === 'desk' && role === 'parent' ? { id: 'open-desk', text: `💬 ${t('chatWithSunny')}`, hint: '', go: () => setPanel('desk'), color: 'bg-sky-600 hover:bg-sky-700' }
    : spot === 'teacherDesk' && (role === 'teacher-admin' || role === 'owner') ? { id: 'open-teacher-room', text: `🧑‍🏫 ${t('openTeacherRoom')}`, hint: '', go: () => setPanel('teacherRoom'), color: 'bg-emerald-600 hover:bg-emerald-700' }
    : spot === 'ownerBoard' && role === 'owner' ? { id: 'open-board', text: `📋 ${t('openOwnerBoard')}`, hint: '', go: () => setPanel('owner'), color: 'bg-slate-800 hover:bg-slate-700' }
    : null

  return (
    <div className="relative h-full w-full">
      <Canvas shadows camera={{ fov: 50, near: 0.1, far: 200 }} dpr={[1, 1.5]} gl={{ toneMapping: 4, toneMappingExposure: 1.05 }} onCreated={({ gl }) => { gl.shadowMap.type = 2 /* PCFSoftShadowMap */ }}>
        <SceneStats />
        <Sky />
        <hemisphereLight args={['#fff8ec', '#b8b0a0', 1.15]} />
        <ambientLight intensity={0.22} />
        {/* warm fill light on the AI teacher, so her face reads well in the close-up */}
        <pointLight position={[TEACHER_POS[0] + 0.6, 2.4, TEACHER_POS[2] + 2.2]} intensity={6} distance={7} decay={1.6} color="#fff1dc" />
        <directionalLight position={[18, 26, 14]} intensity={2.1} color="#ffe9c9" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 80]} />
        </directionalLight>
        <Campus onGroundClick={(x, z) => setTarget([x, z])} />
        <Suspense fallback={null}>
          <FurnitureView />
          <TeacherCharacter />
          <PraiseSparkles at={[TEACHER_POS[0], 1.55, TEACHER_POS[2] + 0.2]} burstAt={praise} />
          <OfficeStaff />
          <Player target={target} onRoomChange={setRoom} closeup={lessonActive} cosmetic={cosmetic} />
        </Suspense>
        <Proximity onChange={setSpot} />
        <LabelProjector />
        <FramePraise praise={praise} />
      </Canvas>
      <LabelLayer labels={labels} />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div data-testid="room" data-room={room} className="rounded-xl bg-white/90 px-4 py-2 shadow">
          <div className="text-xs text-slate-500">{t('youAreIn')}</div>
          <div className="text-lg font-bold text-slate-800">{t(`room.${room}`)}</div>
        </div>
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          {lessonActive && !lessonDone && (
            <button data-testid="end-lesson" onClick={endLesson} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white shadow hover:bg-slate-700">
              {t('endLesson')}
            </button>
          )}
          {role === 'owner' && (
            <button data-testid="hud-setup" onClick={() => setPanel(panel === 'setup' ? null : 'setup')} className="rounded-xl bg-white/90 px-3 py-2 text-sm font-semibold shadow">
              ⚙️ {t('setupBtn')}
            </button>
          )}
          {role === 'owner' && (
            <button data-testid="hud-owner-board" onClick={() => setPanel(panel === 'owner' ? null : 'owner')} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white shadow">
              📋 {t('ownerBoard')}
            </button>
          )}
          {(role === 'owner' || role === 'teacher-admin') && (
            <button data-testid="hud-teacher-room" onClick={() => setPanel(panel === 'teacherRoom' ? null : 'teacherRoom')} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white shadow">
              🧑‍🏫 {t('teacherRoom')}
            </button>
          )}
          {(role === 'owner' || role === 'teacher-admin') && (
            <button data-testid="hud-units" onClick={() => setPanel(panel === 'units' ? null : 'units')} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow">
              📚 {t('weeklyUnits')}
            </button>
          )}
          {role === 'parent' && (
            <>
              <button data-testid="hud-parent-view" onClick={() => setPanel(panel === 'parent' ? null : 'parent')} className="rounded-xl bg-orange-500 px-3 py-2 text-sm font-semibold text-white shadow">
                👪 {t('myChild')}
              </button>
              <button data-testid="hud-front-desk" onClick={() => setPanel(panel === 'desk' ? null : 'desk')} className="rounded-xl bg-sky-600 px-3 py-2 text-sm font-semibold text-white shadow">
                💬 {t('chatFrontDesk')}
              </button>
            </>
          )}
          {profile && (
            <div className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow">
              <span className="font-semibold">{profile.displayName}</span>
              <span className="ml-2 text-slate-500">{t(`role.${profile.role}`)}</span>
            </div>
          )}
          <button data-testid="mute" onClick={() => setMuted(!muted)} title={muted ? t('unmute') : t('mute')} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {muted ? '🔇' : '🔊'}
          </button>
          <button onClick={toggle} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('language')}
          </button>
          <button onClick={leave} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
            {t('signOut')}
          </button>
        </div>
      </div>

      {prompt && (
        <div className="absolute inset-x-0 bottom-16 flex flex-col items-center gap-2">
          <button data-testid={prompt.id} onClick={prompt.go} className={`rounded-2xl px-6 py-3 text-lg font-bold text-white shadow-xl ${prompt.color}`}>
            {prompt.text}
          </button>
          {prompt.id === 'start-lesson' && (
            <button data-testid="group-class-open" onClick={() => setPanel('group')} className="rounded-xl bg-white/95 px-4 py-2 text-sm font-semibold text-indigo-700 shadow hover:bg-white">
              👥 {t('groupClass')}
            </button>
          )}
          {prompt.hint && <span className="rounded-full bg-black/50 px-3 py-1 text-sm text-white">{prompt.hint}</span>}
        </div>
      )}

      {canLesson && !lessonActive && !panel && !chooser && profile?.studentId && (
        <MissionCard studentId={profile.studentId} focus={focus || t('lt.unit')} onStart={() => begin('mission', null)} onCosmetic={(id) => void setCosmetic(profile.studentId!, id)} />
      )}
      {chooser && !lessonActive && <LessonChooser needsPlacement={needsPlacement} onPick={begin} onClose={() => setChooser(false)} />}
      {!lessonActive && !panel && !chooser && <TouchControls />}
      <LessonUI />
      {panel === 'desk' && <FrontDeskChat onClose={() => setPanel(null)} />}
      {panel === 'owner' && <OwnerBoard onClose={() => setPanel(null)} />}
      {panel === 'units' && <UnitsPanel onClose={() => setPanel(null)} />}
      {panel === 'teacherRoom' && <TeacherRoom onClose={() => setPanel(null)} />}
      {panel === 'setup' && <SetupPanel onClose={() => setPanel(null)} />}
      {panel === 'group' && <GroupClass onClose={() => setPanel(null)} />}
      {panel === 'parent' && <ParentView onClose={() => setPanel(null)} onChat={() => setPanel('desk')} />}

      {!lessonActive && !panel && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
          <span className="rounded-full bg-black/50 px-4 py-1.5 text-sm text-white">{t('controls')}</span>
        </div>
      )}
    </div>
  )
}

/** Copies teacherBody.praisedAt into a ref each frame so the sparkles can animate without re-rendering. */
function FramePraise({ praise }: { praise: React.RefObject<number> }) {
  useFrame(() => {
    praise.current = teacherBody.praisedAt
  })
  return null
}

/** Read-only stats for the automated look/performance check (draw calls, triangles, door openness, praise). */
function SceneStats() {
  const { gl } = useThree()
  useEffect(() => {
    if (!import.meta.env.DEV && !location.search.includes('e2e')) return
    ;(window as unknown as { __scene: unknown }).__scene = {
      info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles }),
      doors: () => ({ ...doorState }),
      praised: () => teacherBody.praisedAt,
    }
  }, [gl])
  return null
}
