import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { collection, doc, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dateId } from '../../functions/src/kst'
import { missionLimitOf, missionsDoneToday } from '../../functions/src/habitsData'
import { TEACHERS } from '../../functions/src/teachers'
import { httpsCallable } from 'firebase/functions'
import { db, functions } from '../lib/firebase'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { FrontDeskChat, warmFrontDesk } from '../office/FrontDeskChat'
import { handoff, useOffice } from '../office/officeBus'
import { OfficeStaff, STAFF_HEIGHT } from '../office/OfficeStaff'
import { OwnerBoard } from '../owner/OwnerBoard'
import { ParentView } from '../parent/ParentView'
import { UnitsPanel } from '../units/UnitsPanel'
import { TeacherRoom } from '../teacher-room/TeacherRoom'
import { SetupPanel } from '../setup/SetupPanel'
import { useLaunchSteps } from '../setup/LaunchChecklist'
import { usePhone, useTouch } from '../lib/useMedia'
import { endLesson, leaveLesson, startLesson, useLesson, warmTeacher } from '../teacher/lesson'
import { LessonUI } from '../teacher/LessonUI'
import { LessonChooser } from '../teacher/LessonChooser'
import { MissionCard, setCosmetic } from '../habits/Habits'
import { GroupClass } from '../group/GroupClass'
import { TouchControls } from './TouchControls'
import { TEACHER_HEIGHT, TeacherCharacter } from '../teacher/TeacherCharacter'
import { Campus, doorState } from './Campus'
import { FurnitureView } from './FurnitureView'
import { LabelLayer, LabelProjector, type LabelSpec } from './labels'
import { DOORS, STAFF, TEACHER_STATIONS, WALL_HEIGHT, type RoomId, type TeacherId, type Vec2 } from './layout'
import { setStageTeacher, stage } from './stage'
import { intro, isInteractiveTarget, Player, playerState } from './Player'
import { Sky } from './Sky'
import { Effects, lowerQuality, maxDpr, pickQuality, rememberQuality, SceneEnvironment, type Quality } from './Effects'
import { Beacon } from './Beacon'
import { GuideCard } from './GuideCard'
import { LoadingScreen, SceneReady } from './LoadingScreen'
import { ChildWall, MissionWall, OwnerWall, TeacherWall } from './WallScreens'
import { CHILD_WALL, MISSION_WALL, otherTeacherAt, placeAt, placesFor, ROLE_PLACES, type PlaceId } from './guide'
import { PraiseSparkles, sparkleStats } from './Sparkles'
import { teacherBody } from '../teacher/body'
import { startMusic, stopMusic, useMuted, setMuted, useMusicOn, setMusicOn } from '../sound/sound'
import { localGet, localSet, sessionGet, sessionRemove } from '../lib/storage'

type Spot = PlaceId | null
type Panel = 'desk' | 'owner' | 'parent' | 'units' | 'teacherRoom' | 'setup' | 'group' | null
// Panels that cover the whole campus (the front desk chat and group class sit beside it, so the scene keeps moving).
const COVERING: Panel[] = ['owner', 'parent', 'units', 'teacherRoom', 'setup']

/** Inside the Canvas: reports which place the player is standing at, and another class's teacher they're next to. */
function Proximity({ onChange, onOther }: { onChange: (s: Spot) => void; onOther: (t: TeacherId | null) => void }) {
  const cur = useRef<Spot>(null)
  const other = useRef<TeacherId | null>(null)
  useFrame(() => {
    const [x, z] = playerState.pos
    const r = playerState.room
    const s = placeAt(r, x, z, stage.teacherId)
    const o = s ? null : otherTeacherAt(r, x, z, stage.teacherId)
    if (s !== cur.current) {
      cur.current = s
      onChange(s)
    }
    if (o !== other.current) {
      other.current = o
      onOther(o)
    }
  })
  return null
}

export function Game() {
  const { t, toggle, lang } = useT()
  const { profile, leave } = useSession()
  const academy = useAcademy()
  const role = profile?.role
  const [target, setTarget] = useState<Vec2 | null>(null)
  const [room, setRoom] = useState<RoomId>('courtyard')
  const [spot, setSpot] = useState<Spot>(null)
  const [otherTeacher, setOtherTeacher] = useState<TeacherId | null>(null)
  const touchScreen = useTouch()
  const phone = usePhone()
  const [quality, setQuality] = useState(pickQuality)
  const [dpr, setDpr] = useState(() => maxDpr(quality))
  const launch = useLaunchSteps() // a new academy's setup progress (null for the demo academy)
  const launchLeft = launch ? launch.filter((s) => !s.done).length : 0
  // Each class has its own AI teacher in their own classroom; a student's lessons happen with theirs.
  const myTeacherId: TeacherId = academy.myTeacherId ?? 'ms-kim'
  useEffect(() => setStageTeacher(myTeacherId), [myTeacherId])
  // Campus music: wanted while the campus is open; it starts at the first click or key (browsers need a gesture).
  useEffect(() => {
    if (location.search.includes('e2e')) return
    const go = () => startMusic()
    window.addEventListener('keydown', go, { once: true })
    window.addEventListener('pointerdown', go, { once: true })
    return () => {
      window.removeEventListener('keydown', go)
      window.removeEventListener('pointerdown', go)
      stopMusic()
    }
  }, [])
  const places = useMemo(() => placesFor(myTeacherId), [myTeacherId])
  const myStation = TEACHER_STATIONS[myTeacherId]
  const home = academy.homeTeacher ?? { name: academy.teacherName, nameKo: academy.teacherNameKo, look: academy.teacherLook }
  // The default teacher's classroom carries the academy's own teacher name, like "Ms. Luna's room" next door.
  const roomName = (id: RoomId) => (id === 'classroom' ? (lang === 'ko' ? `${home.nameKo} 교실` : `${home.name}'s classroom`) : t(`room.${id}`))
  const teacherShown = (id: TeacherId) => (id === 'ms-kim' ? { name: home.name, look: home.look } : { name: TEACHERS[id].name, look: TEACHERS[id].look })
  const [panel, setPanel] = useState<Panel>(null)
  const lessonActive = useLesson((s) => s.active)
  const lessonDone = useLesson((s) => s.phase === 'done')
  const bubbles = useOffice((s) => s.bubbles)
  const canLesson = role === 'student'
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-hud-menu]')) setMenu(false) }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])
  const [chooser, setChooser] = useState(false)
  // Weekly units opened from Setup's launch checklist offers a way back to it.
  const [unitsFromSetup, setUnitsFromSetup] = useState(false)
  // Escape closes whatever is open on top of the campus: the phone menu, the lesson chooser, or a panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (menu) setMenu(false)
      else if (chooser) setChooser(false)
      else if (panel) setPanel(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu, chooser, panel])
  const praise = useRef(0)
  const muted = useMuted()
  const musicOn = useMusicOn()
  // Practice habits (Phase 13): the student's weakest point becomes today's mission focus; their cosmetic shows on the avatar.
  const [focus, setFocus] = useState<string>('')
  const [cosmetic, setCosmeticState] = useState<string>('none')
  const [streakDoc, setStreakDoc] = useState<{ missionLog?: unknown; days?: unknown } | null>(null)
  // Re-evaluated at the academy's local midnight (a tab left open overnight gets tomorrow's mission back).
  const [dayTick, setDayTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setDayTick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  const missionDoneToday = useMemo(
    () => !!streakDoc && missionsDoneToday(streakDoc, dateId(Date.now(), academy.timezone)) >= missionLimitOf({ dailyPracticeLimit: academy.dailyPracticeLimit }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [streakDoc, academy.timezone, academy.dailyPracticeLimit, dayTick],
  )
  useEffect(() => {
    if (!canLesson || !profile?.studentId) return
    const un1 = onSnapshot(doc(db, 'skills', profile.studentId), (d) => {
      const items = ((d.get('items') ?? []) as { label: string; status: string; attempts: number }[]).filter((i) => i.attempts > 0 && i.status !== 'mastered')
      if (items.length) setFocus(items[items.length - 1].label)
    })
    const un2 = onSnapshot(doc(db, 'streaks', profile.studentId), (d) => {
      setCosmeticState(String(d.get('cosmetic') ?? 'none'))
      setStreakDoc(d.exists() ? (d.data() as { missionLog?: unknown; days?: unknown }) : null)
    }, () => setStreakDoc(null))
    return () => (un1(), un2())
  }, [canLesson, profile?.studentId])
  // A student who hasn't had a placement chat yet does that first (Phase 11).
  const [needsPlacement, setNeedsPlacement] = useState(false)
  useEffect(() => {
    if (!canLesson || !profile?.studentId) return
    return onSnapshot(doc(db, 'students', profile.studentId), (d) => setNeedsPlacement(d.exists() && !d.get('placedAt')))
  }, [canLesson, profile?.studentId])
  // Wayfinding: the place this role should head to (a beacon marks it), and "Take me there" walks the avatar.
  const [goal, setGoal] = useState<PlaceId | null>(null)
  const [sceneReady, setSceneReady] = useState(false)
  const markReady = useCallback(() => setSceneReady(true), [])
  useEffect(() => {
    if (role) setGoal(ROLE_PLACES[role]?.[0] ?? null)
  }, [role])
  const goTo = (id: PlaceId) => {
    setGoal(id)
    setTarget([...places[id].walkTo])
  }
  // "Try a lesson now" on the landing page: once the fly-over ends, the demo student is walked to their teacher
  // (the beacon and "Where to go" card stay, and walking anywhere else still works).
  useEffect(() => {
    if (!sceneReady || role !== 'student') return
    if (sessionGet('aw:autoGuide') !== '1') return
    const id = setInterval(() => {
      if (intro.on) return
      clearInterval(id)
      sessionRemove('aw:autoGuide')
      goTo('teacher')
    }, 250)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneReady, role, places])
  const begin = (type: string, pictureId: string | null) => {
    setChooser(false)
    void startLesson(type, pictureId, type === 'mission' ? focus || null : null)
  }

  // Parents talk to Sunny: wake her server as soon as a parent is on campus (a cold start takes ~25 s).
  // Students: wake Ms. Kim's server on arrival too, not only at the classroom door, so the first greeting is quick.
  // Owners: wake the speed check behind "Measure now".
  useEffect(() => {
    if (role === 'parent' || role === 'owner') warmFrontDesk()
    if (role === 'student') warmTeacher()
    if (role === 'owner') void httpsCallable(functions, 'ping')({ warm: true }).catch(() => undefined)
  }, [role])

  // Wake the teacher's server as soon as the student walks into their teacher's classroom.
  useEffect(() => {
    if (room === myStation.room && canLesson) warmTeacher()
  }, [room, canLesson, myStation.room])

  // Press Space near the teacher to start the lesson: only on the open campus (no chooser, panel or menu on top),
  // never from a focused control (a lesson card, a link, a form field keeps its own Space), never on a repeat.
  useEffect(() => {
    if (spot !== 'teacher' || lessonActive || !canLesson || chooser || panel || menu) return
    const kd = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.defaultPrevented) return
      if (isInteractiveTarget(e.target)) return
      e.preventDefault()
      void startLesson(needsPlacement ? 'placement' : 'unit')
    }
    window.addEventListener('keydown', kd)
    return () => window.removeEventListener('keydown', kd)
  }, [spot, lessonActive, canLesson, needsPlacement, chooser, panel, menu])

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
    if (!localGet(key)) {
      localSet(key, '1')
      setPanel('setup')
    }
  }, [role, academy.demo, academy.academyId])

  // Each role's home screen opens on arrival, once the welcome fly-over ends: parents see their child, owners the
  // board, teachers the teacher's room. Students stay on the campus (walking in is their experience). Closing it
  // shows the campus. Skipped in automated checks (they open panels themselves) unless the URL has ?home=1.
  const homeOpened = useRef(false)
  useEffect(() => {
    if (homeOpened.current || !sceneReady || !role) return
    const q = new URLSearchParams(location.search)
    if (q.has('e2e') && !q.has('home')) return
    const home: Panel = role === 'parent' ? 'parent' : role === 'owner' ? 'owner' : role === 'teacher-admin' ? 'teacherRoom' : null
    if (!home) return
    const id = setInterval(() => {
      if (intro.on) return
      clearInterval(id)
      homeOpened.current = true
      setPanel((p) => p ?? home) // never replaces a panel that is already open (a new owner's setup)
    }, 250)
    return () => clearInterval(id)
  }, [sceneReady, role])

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
    ...(Object.keys(DOORS) as (keyof typeof DOORS)[]).map((id) => ({
      id: `room-${id}`,
      // Doors in the near (south) wall face away from the camera: a label above them would float in the middle of
      // the courtyard, right under the avatar. Those labels sit on the door itself instead.
      at: (DOORS[id].inside[1] > DOORS[id].outside[1] + 1
        ? [DOORS[id].outside[0], 1.25, DOORS[id].outside[1] + 0.9]
        : [(DOORS[id].inside[0] + DOORS[id].outside[0]) / 2, WALL_HEIGHT + 0.9, (DOORS[id].inside[1] + DOORS[id].outside[1]) / 2]) as [number, number, number],
      hidden: room === id, // no need to label the room you're standing in
      content: <div className={pill}>{roomName(id)}</div>,
    })),
    // "AI teacher" badge on each teacher (the close-up shows its own label instead). The student's own teacher stands out.
    ...(Object.keys(TEACHER_STATIONS) as TeacherId[]).map((id) => ({
      id: id === myTeacherId ? 'teacher-badge' : `teacher-badge-${id}`,
      // Anchored at the top edge of the classroom board behind the teacher: at the same depth as the board, so the
      // badge never projects over the chalk writing (a badge above her head did, by perspective).
      at: [TEACHER_STATIONS[id].pos[0], 2.3, -17.62] as [number, number, number],
      hidden: lessonActive,
      maxDistance: 30,
      content: (
        <div className={`rounded-full px-3 py-1 text-sm font-bold text-white shadow-lg ${id === myTeacherId && canLesson ? 'bg-indigo-600' : 'bg-slate-600/90'}`}>
          🤖 {teacherShown(id).name} · {t('aiTeacherBadge')}
        </div>
      ),
    })),
    staffLabel('frontDesk', 'Sunny', t('aiFrontDesk'), 'bg-sky-600'),
    staffLabel('billing', 'Ben', t('aiBilling'), 'bg-violet-600'),
  ]

  const prompt =
    lessonActive || panel ? null
    : chooser ? null
    : spot === 'teacher' && canLesson ? { id: 'start-lesson', text: `🎤 ${t('talkToTeacher')}`, hint: phone ? t('pressToStartPhone') : t('pressToStart'), go: () => setChooser(true), color: 'bg-indigo-600 hover:bg-indigo-700' }
    : spot === 'desk' && (role === 'parent' || role === 'owner') ? { id: 'open-desk', text: `💬 ${t('chatWithSunny')}`, hint: '', go: () => setPanel('desk'), color: 'bg-sky-600 hover:bg-sky-700' }
    : spot === 'teacherDesk' && (role === 'teacher-admin' || role === 'owner') ? { id: 'open-teacher-room', text: `🧑‍🏫 ${t('openTeacherRoom')}`, hint: '', go: () => setPanel('teacherRoom'), color: 'bg-emerald-600 hover:bg-emerald-700' }
    : spot === 'ownerBoard' && role === 'owner' ? { id: 'open-board', text: `📋 ${t('openOwnerBoard')}`, hint: '', go: () => setPanel('owner'), color: 'bg-slate-800 hover:bg-slate-700' }
    : spot === 'missionBoard' && canLesson && missionDoneToday ? { id: 'mission-done-here', text: `✅ ${t('missionDoneToday')}`, hint: '', go: () => undefined, color: 'bg-emerald-600 cursor-default' }
    : spot === 'missionBoard' && canLesson ? { id: 'start-mission-here', text: t('startMissionHere'), hint: '', go: () => begin('mission', null), color: 'bg-orange-500 hover:bg-orange-600' }
    : spot === 'childWall' && role === 'parent' ? { id: 'open-child-report', text: t('seeChildReport'), hint: '', go: () => setPanel('parent'), color: 'bg-violet-600 hover:bg-violet-700' }
    : otherTeacher && canLesson ? { id: 'go-my-teacher', text: `🎤 ${teacherShown(myTeacherId).name} →`, hint: `${teacherShown(otherTeacher).name} ${t('notYourTeacher')} ${teacherShown(myTeacherId).name}.`, go: () => goTo('teacher'), color: 'bg-indigo-600 hover:bg-indigo-700' }
    : null

  return (
    <div className={`relative h-full w-full ${role && role !== 'student' ? 'has-dock' : ''}`}>
      {/* While a full-screen panel covers the campus, the 3D view holds its last frame (saves battery on tablets). */}
      <Canvas frameloop={COVERING.includes(panel) ? 'demand' : 'always'} shadows camera={{ fov: 50, near: 0.25, far: 200 }} dpr={dpr}
        // Anti-aliasing comes from the SMAA pass in <Effects>; tone mapping happens there too (the composer turns it off here).
        gl={{ antialias: quality === 'off', toneMapping: 4, toneMappingExposure: 0.92, powerPreference: 'high-performance' }} onCreated={({ gl }) => { gl.shadowMap.type = 2 /* PCFSoftShadowMap */ }}>
        <SceneStats />
        <AdaptiveQuality quality={quality} dpr={dpr} paused={COVERING.includes(panel)}
          onLower={(q, d) => { setQuality(q); setDpr(d); rememberQuality(q) }} />
        <Sky />
        {/* Soft distance haze in the sky's horizon colour: the forest fades into the landscape instead of ending. */}
        <fog attach="fog" args={['#e4eef6', 42, 120]} />
        {quality !== 'off' && <SceneEnvironment />}
        <hemisphereLight args={['#fff8ec', '#9fb69a', 0.75]} />
        <ambientLight intensity={0.1} />
        {/* warm fill light on the AI teacher, so her face reads well in the close-up */}
        <pointLight position={[myStation.pos[0] + 0.6, 2.4, myStation.pos[1] + 2.2]} intensity={6} distance={7} decay={1.6} color="#fff1dc" />
        <directionalLight position={[18, 26, 14]} intensity={1.85} color="#ffe9c9" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004}>
          <orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 1, 80]} />
        </directionalLight>
        <Campus onGroundClick={(x, z) => setTarget([x, z])} academyName={academy.name || 'Academy World'} academyColor={academy.color} />
        <Suspense fallback={null}>
          <FurnitureView />
          <TeacherCharacter look={teacherShown(myTeacherId).look} pos={myStation.pos} room={myStation.room} active={canLesson} />
          <PraiseSparkles at={[myStation.pos[0], 1.45, myStation.pos[1] + 0.15]} burstAt={praise} />
          <Player target={target} onRoomChange={setRoom} closeup={lessonActive} paused={chooser || !!panel} cosmetic={cosmetic} />
          <SceneReady onReady={markReady} />
          {/* Live wall screens: the owner's room and the teacher's room are worth walking into. */}
          <OwnerWall lang={lang} academyId={profile?.academyId ?? ''} academyName={academy.name || 'Academy World'} teacherName={academy.teacherName} isStaff={role === 'owner'}
            position={[-15, 1.36, -3.58]} rotY={0} width={6.4} />
          <TeacherWall lang={lang} academyId={profile?.academyId ?? ''} academyName={academy.name || ''} teacherName={academy.teacherName} isStaff={role === 'owner' || role === 'teacher-admin'}
            position={[3.65, 1.5, 10.17]} rotY={0} width={3.9} />
          <MissionWall lang={lang} studentId={canLesson ? profile?.studentId ?? null : null} firstName={(profile?.displayName ?? '').split(' ')[0]} focus={focus || t('lt.unit')}
            position={[MISSION_WALL.x, 1.5, 10.17]} rotY={0} width={MISSION_WALL.width} />
          <ChildWall lang={lang} academyId={profile?.academyId ?? ''} parentUid={role === 'parent' ? profile?.uid ?? null : null}
            position={[CHILD_WALL.x, 1.5, 10.17]} rotY={0} width={CHILD_WALL.width} />
        </Suspense>
        {/* Everyone else (front desk, billing, the other classes' teachers) loads after the campus is already on screen,
            so the first view only waits for the student, her own teacher and the furniture. */}
        {sceneReady && (
          <Suspense fallback={null}>
            <OfficeStaff />
          </Suspense>
        )}
        {sceneReady && (Object.keys(TEACHER_STATIONS) as TeacherId[]).filter((id) => id !== myTeacherId).map((id) => (
          <Suspense key={id} fallback={null}>
            <TeacherCharacter look={teacherShown(id).look} pos={TEACHER_STATIONS[id].pos} room={TEACHER_STATIONS[id].room} active={false} />
          </Suspense>
        ))}
        {goal && spot !== goal && !lessonActive && !panel && <Beacon at={places[goal].beacon} tall={room !== places[goal].room} />}
        <Proximity onChange={setSpot} onOther={setOtherTeacher} />
        <LabelProjector />
        <FramePraise praise={praise} />
        <Effects quality={quality} />
      </Canvas>
      <LabelLayer labels={labels} />
      <LoadingScreen ready={sceneReady} />
      {sceneReady && <WelcomeCaption name={academy.name || 'Academy World'} />}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-4">
        <div data-testid="room" data-room={room} data-hud-block className="shrink-0 rounded-xl bg-white/90 px-3 py-1.5 shadow sm:px-4 sm:py-2">
          <div className="text-[11px] text-slate-500 sm:text-xs">{t('youAreIn')}</div>
          <div className="text-base font-bold text-slate-800 sm:text-lg">{roomName(room)}</div>
        </div>
        <div data-hud-block className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          {lessonActive && !lessonDone && (
            <button data-testid="end-lesson" onClick={endLesson} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white shadow hover:bg-slate-700">
              {t('endLesson')}
            </button>
          )}
          {/* Role buttons: inline at the top on tablets and laptops; a labelled dock along the bottom on phones. */}
          {role && role !== 'student' && (
          <div data-hud-block className="contents max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(0.6rem+env(safe-area-inset-bottom))] max-sm:z-20 max-sm:flex max-sm:gap-1.5 max-sm:rounded-2xl max-sm:bg-white/92 max-sm:p-1.5 max-sm:shadow-xl max-sm:ring-1 max-sm:ring-black/5 max-sm:backdrop-blur [&>button]:max-sm:flex [&>button]:max-sm:min-h-[52px] [&>button]:max-sm:flex-1 [&>button]:max-sm:flex-col [&>button]:max-sm:items-center [&>button]:max-sm:justify-center [&>button]:max-sm:gap-0.5 [&>button]:max-sm:px-1 [&>button]:max-sm:py-1.5 [&>button]:max-sm:shadow-none">
          {role === 'owner' && (
            <button data-testid="hud-setup" aria-label={t('setupBtn')} title={t('setupBtn')} onClick={() => setPanel(panel === 'setup' ? null : 'setup')} className="rounded-xl bg-white/90 px-3 py-2 text-sm font-semibold shadow">
              ⚙️<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('setupBtn')}</span>
              {launchLeft > 0 && launch && (
                <span data-testid="setup-progress" className="ml-1.5 rounded-full bg-orange-500 px-1.5 py-0.5 text-xs font-bold text-white">
                  {launch.length - launchLeft}/{launch.length}
                </span>
              )}
            </button>
          )}
          {role === 'owner' && (
            <button data-testid="hud-owner-board" aria-label={t('ownerBoard')} title={t('ownerBoard')} onClick={() => setPanel(panel === 'owner' ? null : 'owner')} className="rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white shadow">
              📋<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('ownerBoard')}</span>
            </button>
          )}
          {(role === 'owner' || role === 'teacher-admin') && (
            <button data-testid="hud-teacher-room" aria-label={t('teacherRoom')} title={t('teacherRoom')} onClick={() => setPanel(panel === 'teacherRoom' ? null : 'teacherRoom')} className="rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white shadow">
              🧑‍🏫<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('teacherRoom')}</span>
            </button>
          )}
          {(role === 'owner' || role === 'teacher-admin') && (
            <button data-testid="hud-units" aria-label={t('weeklyUnits')} title={t('weeklyUnits')} onClick={() => setPanel(panel === 'units' ? null : 'units')} className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow">
              📚<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('weeklyUnits')}</span>
            </button>
          )}
          {role === 'parent' && (
            <>
              <button data-testid="hud-parent-view" aria-label={t('myChild')} title={t('myChild')} onClick={() => setPanel(panel === 'parent' ? null : 'parent')} className="rounded-xl bg-orange-500 px-3 py-2 text-sm font-semibold text-white shadow">
                👪<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('myChild')}</span>
              </button>
              <button data-testid="hud-front-desk" aria-label={t('chatFrontDesk')} title={t('chatFrontDesk')} onClick={() => setPanel(panel === 'desk' ? null : 'desk')} className="rounded-xl bg-sky-600 px-3 py-2 text-sm font-semibold text-white shadow">
                💬<span className="hidden sm:inline short:!hidden max-sm:!block max-sm:text-[11px] max-sm:leading-tight"> {t('chatFrontDesk')}</span>
              </button>
            </>
          )}
          </div>
          )}
          {profile && (
            <div className="hidden rounded-xl bg-white/90 px-3 py-2 text-sm shadow lg:block short:!hidden">
              <span className="font-semibold">{profile.displayName}</span>
              <span className="ml-2 text-slate-500">{t(`role.${profile.role}`)}</span>
            </div>
          )}
          <div className="hidden items-center gap-2 lg:flex short:!hidden">
            <button data-testid="mute" onClick={() => setMuted(!muted)} title={muted ? t('unmute') : t('mute')} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
              {muted ? '🔇' : '🔊'}
            </button>
            <button data-testid="music-toggle" onClick={() => setMusicOn(!musicOn)} title={musicOn ? t('musicOff') : t('musicOn')} aria-pressed={musicOn} className={`rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white ${musicOn && !muted ? '' : 'opacity-45'}`}>
              🎵
            </button>
            <button onClick={toggle} aria-label={t('language')} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
              {t('language')}
            </button>
            <button data-testid="sign-out" onClick={leave} aria-label={t('signOut')} title={t('signOut')} className="rounded-xl bg-white/90 px-3 py-2 text-sm shadow hover:bg-white">
              {t('signOut')}
            </button>
          </div>
          {/* Phones: sound, language and sign out live in one menu, so the role buttons fit on a single row. */}
          <div data-hud-menu className="relative block lg:hidden short:!block">
            <button data-testid="hud-menu" onClick={() => setMenu(!menu)} aria-label={t('menu')} aria-expanded={menu} className="min-h-[40px] min-w-[40px] rounded-xl bg-white/90 px-3 py-2 text-sm font-bold shadow">
              {muted ? '🔇' : '⋯'}
            </button>
            {menu && (
              <div data-testid="hud-menu-list" className="absolute right-0 top-12 z-30 w-48 overflow-hidden rounded-2xl bg-white text-sm text-slate-800 shadow-xl ring-1 ring-black/5">
                {profile && (
                  <div className="border-b border-slate-100 px-4 py-2.5">
                    <div className="font-semibold">{profile.displayName}</div>
                    <div className="text-xs text-slate-500">{t(`role.${profile.role}`)}</div>
                  </div>
                )}
                <button data-testid="mute-phone" onClick={() => { setMuted(!muted); setMenu(false) }} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
                  {muted ? `🔊 ${t('unmute')}` : `🔇 ${t('mute')}`}
                </button>
                <button data-testid="music-phone" onClick={() => { setMusicOn(!musicOn); setMenu(false) }} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
                  🎵 {musicOn ? t('musicOff') : t('musicOn')}
                </button>
                <button data-testid="menu-lang" onClick={() => { toggle(); setMenu(false) }} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
                  🌐 {lang === 'en' ? '한국어' : 'English'}
                </button>
                <button data-testid="menu-signout" onClick={leave} className="block w-full px-4 py-3 text-left text-rose-600 hover:bg-rose-50">
                  🚪 {t('signOut')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {prompt && (
        <div className="absolute inset-x-0 bottom-16 flex flex-col items-center gap-2 max-sm:bottom-[calc(17rem+var(--dock,0px)+env(safe-area-inset-bottom))] short:bottom-3">
          <button data-testid={prompt.id} onClick={prompt.go} className={`rounded-2xl px-6 py-3 text-lg font-bold text-white shadow-xl ${prompt.color}`}>
            {prompt.text}
          </button>
          {prompt.id === 'start-lesson' && (
            <button data-testid="group-class-open" onClick={() => setPanel('group')} className="rounded-xl bg-white/95 px-4 py-2 text-sm font-semibold text-indigo-700 shadow hover:bg-white">
              👥 {t('groupClass')}
            </button>
          )}
          {prompt.hint && !(touchScreen && prompt.id === 'start-lesson') && <span className="rounded-full bg-black/50 px-3 py-1 text-sm text-white">{prompt.hint}</span>}
        </div>
      )}

      {canLesson && !lessonActive && !panel && !chooser && profile?.studentId && (
        <MissionCard studentId={profile.studentId} focus={focus || t('lt.unit')} onStart={() => begin('mission', null)} onCosmetic={(id) => void setCosmetic(profile.studentId!, id)} />
      )}
      {role && !lessonActive && !panel && !chooser && <GuideCard role={role} goal={goal} here={spot} places={places} onGo={goTo} actionShown={Boolean(prompt)} />}
      {chooser && !lessonActive && <LessonChooser needsPlacement={needsPlacement} onPick={begin} onClose={() => setChooser(false)} />}
      {!lessonActive && !panel && !chooser && <TouchControls />}
      <LessonUI />
      {panel === 'desk' && <FrontDeskChat onClose={() => setPanel(null)} />}
      {panel === 'owner' && <OwnerBoard onClose={() => setPanel(null)} onOpenSetup={() => setPanel('setup')} />}
      {panel === 'units' && <UnitsPanel onClose={() => (setPanel(null), setUnitsFromSetup(false))} onBack={unitsFromSetup ? () => (setPanel('setup'), setUnitsFromSetup(false)) : undefined} />}
      {panel === 'teacherRoom' && <TeacherRoom onClose={() => setPanel(null)} />}
      {panel === 'setup' && <SetupPanel onClose={() => setPanel(null)} onOpenUnits={() => (setUnitsFromSetup(true), setPanel('units'))} />}
      {panel === 'group' && <GroupClass onClose={() => setPanel(null)} />}
      {panel === 'parent' && <ParentView onClose={() => setPanel(null)} onChat={() => setPanel('desk')} />}

      {!lessonActive && !panel && !chooser && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(1rem+var(--dock,0px)+env(safe-area-inset-bottom))] text-center">
          <span className="rounded-full bg-black/50 px-4 py-1.5 text-sm text-white">{t(touchScreen ? 'controlsTouch' : 'controls')}</span>
        </div>
      )}
    </div>
  )
}

/** "Welcome to …" over the first-visit fly-over; fades out as the camera reaches the avatar. */
function WelcomeCaption({ name }: { name: string }) {
  const { t } = useT()
  const [show, setShow] = useState(intro.on)
  useEffect(() => {
    if (!show) return
    const id = setInterval(() => !intro.on && setShow(false), 200)
    return () => clearInterval(id)
  }, [show])
  if (!show) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[16%] flex justify-center">
      <div className="animate-[fadein_0.6s_ease-out] rounded-3xl bg-white/85 px-8 py-4 text-center shadow-2xl backdrop-blur">
        <div className="text-sm font-bold uppercase tracking-widest text-orange-600">{t('welcomeTo')}</div>
        <div className="text-3xl font-extrabold text-slate-800">{name}</div>
      </div>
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

/**
 * Keeps the campus smooth on any device: measures real frame times and, while they stay under ~40 fps, steps down
 * one notch at a time (lower pixel ratio first, then fewer effects). It never steps back up within a visit, and the
 * tier reached is remembered for the next visit. Paused while a panel covers the scene or the tab is hidden.
 */
function AdaptiveQuality({ quality, dpr, paused, onLower }: { quality: Quality; dpr: number; paused: boolean; onLower: (q: Quality, dpr: number) => void }) {
  const win = useRef({ t: 0, n: 0, since: performance.now() })
  useEffect(() => {
    ;(window as unknown as { __gfx?: unknown }).__gfx = { quality, dpr }
  }, [quality, dpr])
  useFrame((_, dt) => {
    const w = win.current
    const now = performance.now()
    // (A very slow device has long frames too: only a gap over 3 s means the tab was hidden or switched.)
    if (paused || document.hidden || dt > 3) { w.t = 0; w.n = 0; w.since = now; return }
    if (now - w.since < 800 && w.n === 0) return // let a change settle before measuring
    w.t += dt
    w.n++
    if (w.t < 1.2) return
    const fps = w.n / w.t
    w.t = 0
    w.n = 0
    w.since = now
    if (fps >= 40) return
    // Badly struggling (under 15 fps): straight to the light tier at 1×, not one notch at a time.
    if (fps < 15 && (quality === 'high' || quality === 'medium')) return onLower('low', Math.min(dpr, 1))
    // Sharpness first down to 1×, then effects, and below 1× only as the last resort.
    if (dpr > 1) return onLower(quality, 1)
    if (quality !== 'off') return onLower(lowerQuality(quality), dpr)
    if (dpr > 0.75) return onLower(quality, 0.75)
  })
  return null
}

/** Read-only stats for the automated look/performance check (draw calls, triangles, door openness, praise). */
function SceneStats() {
  const { gl, camera } = useThree()
  // Rolling record of the last few hundred frame times, for the graphics audit (fps, long frames).
  const frames = useRef<number[]>([])
  // The post-processing composer renders several passes a frame, and three.js would reset its counters on each one.
  // Count a whole frame instead (shadow pass + scene + effects): snapshot at the start of the next frame, then reset.
  const last = useRef({ calls: 0, triangles: 0 })
  useEffect(() => {
    gl.info.autoReset = false
    return () => { gl.info.autoReset = true }
  }, [gl])
  useFrame((_, dt) => {
    last.current = { calls: gl.info.render.calls, triangles: gl.info.render.triangles }
    gl.info.reset()
    const f = frames.current
    f.push(dt * 1000)
    if (f.length > 600) f.shift()
  })
  useEffect(() => {
    if (!import.meta.env.DEV && !location.search.includes('e2e')) return
    ;(window as unknown as { __scene: unknown }).__scene = {
      info: () => ({ ...last.current }),
      doors: () => ({ ...doorState }),
      praised: () => teacherBody.praisedAt,
      sparkles: () => ({ ...sparkleStats }),
      cam: () => camera.position.toArray(),
      frames: () => {
        const f = [...frames.current].sort((a, b) => a - b)
        if (!f.length) return null
        const avg = f.reduce((s, x) => s + x, 0) / f.length
        return {
          n: f.length,
          fps: 1000 / avg,
          p50: f[Math.floor(f.length * 0.5)],
          p95: f[Math.floor(f.length * 0.95)],
          worst: f[f.length - 1],
          long: f.filter((x) => x > 33.4).length, // frames slower than 30 fps
          clear: () => frames.current.splice(0, frames.current.length),
        }
      },
      resetFrames: () => frames.current.splice(0, frames.current.length),
    }
  }, [gl, camera])
  return null
}
