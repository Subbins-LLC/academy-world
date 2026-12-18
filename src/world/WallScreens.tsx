// Live screens on the campus walls, so the owner's room and the teacher's room are worth walking into:
// the owner sees today's numbers and the AI staff's latest work; teachers see flagged moments and notes.
// Drawn onto a canvas texture (one mesh each, redrawn only when the data changes). Staff only: other roles see a sign.
import { collection, doc, limit, onSnapshot, orderBy, query, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { DAY, addLocalDays, dayStart, weekStart } from '../../functions/src/kst'
import { useAcademy } from '../lib/academy'
import { db } from '../lib/firebase'
import { WALL_TEXT, type WallLang } from './wallText'

type D = DocumentData & { id: string }
const ms = (v: unknown) => (v as { toMillis?: () => number })?.toMillis?.() ?? 0

function useDocs(q: ReturnType<typeof query> | null, key: string): D[] {
  const [docs, setDocs] = useState<D[]>([])
  useEffect(() => {
    if (!q) return
    return onSnapshot(q, (s) => setDocs(s.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) }))), () => setDocs([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return docs
}

// ---------- drawing ----------
const W = 1600
function makeCanvas(h: number) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = h
  return c
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
}
function fit(g: CanvasRenderingContext2D, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text
  let s = text
  while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1)
  return s + '…'
}
const FONT = 'system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'

function useCanvasTexture(h: number, draw: (g: CanvasRenderingContext2D) => void, deps: unknown[]) {
  const canvas = useMemo(() => makeCanvas(h), [h])
  const tex = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [canvas])
  useEffect(() => {
    const g = canvas.getContext('2d')!
    g.clearRect(0, 0, W, h)
    draw(g)
    tex.needsUpdate = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

function staffOnly(g: CanvasRenderingContext2D, h: number, title: string, lang: WallLang) {
  g.fillStyle = '#1e293b'
  g.fillRect(0, 0, W, h)
  g.fillStyle = '#f8fafc'
  g.textAlign = 'center'
  g.font = `800 92px ${FONT}`
  g.fillText('🔒 ' + title, W / 2, h / 2 - 10)
  g.font = `500 52px ${FONT}`
  g.fillStyle = '#94a3b8'
  g.fillText(lang === 'ko' ? '교직원 전용 · Staff only' : 'Staff only · 교직원 전용', W / 2, h / 2 + 70)
  g.textAlign = 'left'
}

// ---------- owner's room ----------
export interface OwnerWallProps {
  lang: WallLang
  academyId: string
  academyName: string
  isStaff: boolean
  /** Centre of the screen on the wall, and which way it faces (rotation about y). */
  position: [number, number, number]
  rotY: number
  width: number
}

export function OwnerWall({ lang, academyId, academyName, teacherName, isStaff, position, rotY, width }: OwnerWallProps & { teacherName: string }) {
  const L = WALL_TEXT[lang]
  const { timezone: tz } = useAcademy()
  const H = 600
  const now = Date.now()
  const day = dayStart(now, tz)
  const week = weekStart(now, tz)
  const on = isStaff && academyId
  const lessons = useDocs(on ? query(collection(db, 'lessons'), where('academyId', '==', academyId), where('date', '>=', Timestamp.fromMillis(week))) : null, `l-${academyId}-${on}-${week}`)
  const trials = useDocs(on ? query(collection(db, 'trialBookings'), where('academyId', '==', academyId), orderBy('createdAt', 'desc'), limit(20)) : null, `t-${academyId}-${on}`)
  const log = useDocs(on ? query(collection(db, 'staffLog'), where('academyId', '==', academyId), orderBy('at', 'desc'), limit(6)) : null, `s-${academyId}-${on}`)

  const kpis = [
    { label: L.lessonsToday, value: lessons.filter((l) => ms(l.date) >= day).length, color: '#818cf8' },
    { label: L.practiceWeek, value: lessons.reduce((s, l) => s + (Number(l.minutes) || 0), 0), color: '#34d399' },
    { label: L.newTrials, value: trials.filter((x) => ms(x.createdAt) >= now - 7 * DAY).length, color: '#fbbf24' },
    { label: L.staffActions, value: log.filter((x) => ms(x.at) >= day).length + (log.length === 6 ? '+' : ''), color: '#f472b6' },
  ]
  const WHO: Record<string, string> = { teacher: `${teacherName} (AI)`, 'front-desk': 'Sunny (AI)', billing: 'Ben (AI)', owner: L.you, student: L.student }
  const feed = log.map((x) => `${new Date(ms(x.at)).toLocaleTimeString(lang === 'ko' ? 'ko-KR' : 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })}  ${WHO[String(x.who)] ?? String(x.who ?? '')}: ${String(x.what ?? '')}`)
  const sig = JSON.stringify([lang, isStaff, academyName, teacherName, kpis.map((k) => k.value), feed])

  const tex = useCanvasTexture(H, (g) => {
    if (!isStaff) return staffOnly(g, H, L.ownersBoard, lang)
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#0f172a')
    bg.addColorStop(1, '#1e1b4b')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    // Title + live dot
    g.fillStyle = '#f8fafc'
    g.font = `800 54px ${FONT}`
    g.fillText(fit(g, academyName, 1200), 48, 78)
    g.fillStyle = '#ef4444'
    g.beginPath()
    g.arc(W - 150, 62, 12, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#fca5a5'
    g.font = `800 36px ${FONT}`
    g.fillText(L.live, W - 126, 75)
    // KPI tiles
    const tw = (W - 48 * 2 - 24 * 3) / 4
    kpis.forEach((k, i) => {
      const x = 48 + i * (tw + 24)
      g.fillStyle = 'rgba(255,255,255,0.07)'
      roundRect(g, x, 112, tw, 190, 22)
      g.fill()
      g.fillStyle = k.color
      g.font = `800 96px ${FONT}`
      g.fillText(String(k.value), x + 28, 220)
      g.fillStyle = '#cbd5e1'
      g.font = `600 30px ${FONT}`
      g.fillText(fit(g, k.label, tw - 56), x + 28, 272)
    })
    // AI staff feed
    g.fillStyle = '#e2e8f0'
    g.font = `800 34px ${FONT}`
    g.fillText(L.feedTitle, 48, 360)
    g.font = `500 30px ${FONT}`
    feed.slice(0, 5).forEach((line, i) => {
      g.fillStyle = i === 0 ? '#f8fafc' : '#94a3b8'
      g.fillText(fit(g, line, W - 96), 48, 408 + i * 42)
    })
    if (!feed.length) {
      g.fillStyle = '#94a3b8'
      g.fillText(fit(g, L.feedEmpty, W - 96), 48, 408)
    }
  }, [sig])

  const height = (width * H) / W
  return (
    <mesh position={position} rotation-y={rotY}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  )
}

// ---------- teacher's room ----------
export function TeacherWall({ lang, academyId, teacherName, isStaff, position, rotY, width }: OwnerWallProps & { teacherName: string }) {
  const L = WALL_TEXT[lang]
  const { timezone: tz } = useAcademy()
  const H = 760
  const now = Date.now()
  const on = isStaff && academyId
  const since = addLocalDays(weekStart(now, tz), -7, tz)
  const lessons = useDocs(on ? query(collection(db, 'lessons'), where('academyId', '==', academyId), where('date', '>=', Timestamp.fromMillis(since))) : null, `tl-${academyId}-${on}`)
  const notes = useDocs(on ? query(collection(db, 'teacherNotes'), where('academyId', '==', academyId), where('active', '==', true)) : null, `tn-${academyId}-${on}`)
  const students = useDocs(on ? query(collection(db, 'students'), where('academyId', '==', academyId)) : null, `ts-${academyId}-${on}`)
  const names = new Map(students.map((s) => [s.id, String(s.name ?? '').split(' ')[0]]))
  const flagged = lessons.filter((l) => l.flagged).sort((a, b) => ms(b.date) - ms(a.date))
  const latest = [...lessons].sort((a, b) => ms(b.date) - ms(a.date)).slice(0, 4)
  const sig = JSON.stringify([lang, isStaff, flagged.length, notes.length, lessons.length, latest.map((l) => l.id), names.size])

  const tex = useCanvasTexture(H, (g) => {
    if (!isStaff) return staffOnly(g, H, L.teachersBoard, lang)
    // Cork
    g.fillStyle = '#c8955b'
    g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(90,50,20,0.10)'
    for (let i = 0; i < 900; i++) g.fillRect((i * 137) % W, (i * 89) % H, 4, 4)
    g.strokeStyle = '#7a4a22'
    g.lineWidth = 26
    g.strokeRect(13, 13, W - 26, H - 26)
    const card = (x: number, y: number, w: number, h: number, color: string, tilt: number, draw: () => void) => {
      g.save()
      g.translate(x + w / 2, y + h / 2)
      g.rotate(tilt)
      g.translate(-w / 2, -h / 2)
      g.fillStyle = 'rgba(0,0,0,0.18)'
      g.fillRect(8, 10, w, h)
      g.fillStyle = color
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#dc2626'
      g.beginPath()
      g.arc(w / 2, 18, 12, 0, Math.PI * 2)
      g.fill()
      draw()
      g.restore()
    }
    const big = (n: number | string, label: string, color: string) => () => {
      g.fillStyle = color
      g.font = `800 110px ${FONT}`
      g.fillText(String(n), 34, 150)
      g.fillStyle = '#334155'
      g.font = `700 32px ${FONT}`
      g.fillText(label, 34, 205)
    }
    card(60, 60, 440, 240, '#fef9c3', -0.03, big(flagged.length, L.flagged, '#dc2626'))
    card(560, 70, 440, 240, '#dbeafe', 0.02, big(notes.length, L.notesFor(teacherName), '#1d4ed8'))
    card(1060, 60, 480, 240, '#dcfce7', -0.015, big(lessons.length, L.aiLessons2w, '#15803d'))
    card(60, 360, 1480, 340, '#ffffff', 0.006, () => {
      g.fillStyle = '#0f172a'
      g.font = `800 38px ${FONT}`
      g.fillText(L.latestWith(teacherName), 34, 78)
      g.font = `500 34px ${FONT}`
      latest.forEach((l, i) => {
        const who = names.get(String(l.studentId)) ?? L.student
        const line = `${l.flagged ? '⚑ ' : ''}${who} · ${l.source === 'group' ? (lang === 'ko' ? '그룹 참여' : 'group') : `${L.score} ${l.score ?? '–'}`} · ${String(l.summary ?? '').replace(/\s+/g, ' ')}`
        g.fillStyle = l.flagged ? '#b91c1c' : '#334155'
        g.fillText(fit(g, line, 1400), 34, 138 + i * 50)
      })
      if (!latest.length) {
        g.fillStyle = '#64748b'
        g.fillText(L.noLessons, 34, 138)
      }
    })
  }, [sig, teacherName, lang])

  const height = (width * H) / W
  return (
    <mesh position={position} rotation-y={rotY}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  )
}

// ---------- library: the student's mission board ----------
const BADGE_LABEL: Record<string, string> = {
  'first-mission': '🌟 First mission', 'streak-3': '🔥 3-day streak', 'streak-7': '🔥 7-day streak',
  'missions-10': '🏅 10 missions', 'missions-30': '🏆 30 missions', 'first-mastered': '✅ First skill mastered',
}

function useDoc(path: string | null) {
  const [d, setD] = useState<DocumentData | null>(null)
  useEffect(() => {
    if (!path) return setD(null)
    return onSnapshot(doc(db, path), (s) => setD(s.exists() ? s.data() : null), () => setD(null))
  }, [path])
  return d
}

/** The library's mission board: today's mission focus, the streak and the student's badges, big on the wall. */
export function MissionWall({ lang, studentId, firstName, focus, position, rotY, width }: {
  lang: WallLang
  studentId: string | null
  firstName: string
  focus: string
  position: [number, number, number]
  rotY: number
  width: number
}) {
  const H = 700
  const L = WALL_TEXT[lang]
  const streak = useDoc(studentId ? `streaks/${studentId}` : null)
  const skills = useDoc(studentId ? `skills/${studentId}` : null)
  const current = Number(streak?.current ?? 0)
  const missions = Number(streak?.missions ?? 0)
  const badges = ((streak?.badges ?? []) as { id: string }[]).map((b) => BADGE_LABEL[b.id] ?? b.id)
  const mastered = ((skills?.items ?? []) as { status: string }[]).filter((i) => i.status === 'mastered').length
  const sig = JSON.stringify([lang, studentId, firstName, focus, current, missions, badges, mastered])

  const tex = useCanvasTexture(H, (g) => {
    const bg = g.createLinearGradient(0, 0, W, H)
    bg.addColorStop(0, '#fff7ed')
    bg.addColorStop(1, '#fde68a')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    g.strokeStyle = '#b45309'
    g.lineWidth = 22
    g.strokeRect(11, 11, W - 22, H - 22)
    g.fillStyle = '#7c2d12'
    g.font = `800 64px ${FONT}`
    g.fillText(studentId ? L.missionBoardOf(firstName) : L.missionBoard, 60, 110)
    if (!studentId) {
      g.font = `600 44px ${FONT}`
      g.fillStyle = '#92400e'
      g.fillText(L.missionPitch1, 60, 210)
      g.fillText(L.missionPitch2, 60, 280)
      return
    }
    // Three big numbers
    const tiles: [string, string, string][] = [[`🔥 ${current}`, L.dayStreak, '#ea580c'], [`${missions}`, L.missionsDone, '#0f766e'], [`${mastered}`, L.skillsMastered, '#4338ca']]
    tiles.forEach(([v, l, c], i) => {
      const x = 60 + i * 500
      g.fillStyle = 'rgba(255,255,255,0.85)'
      roundRect(g, x, 160, 460, 210, 26)
      g.fill()
      g.fillStyle = c
      g.font = `800 104px ${FONT}`
      g.fillText(v, x + 32, 280)
      g.fillStyle = '#44403c'
      g.font = `700 36px ${FONT}`
      g.fillText(l, x + 32, 340)
    })
    g.fillStyle = '#7c2d12'
    g.font = `800 44px ${FONT}`
    g.fillText(fit(g, L.todaysMission(focus), W - 120), 60, 450)
    g.font = `600 38px ${FONT}`
    g.fillStyle = '#57534e'
    g.fillText(badges.length ? fit(g, L.badges(badges.join('   ')), W - 120) : L.noBadges, 60, 530)
    g.fillStyle = '#9a3412'
    g.font = `700 36px ${FONT}`
    g.fillText(L.walkUp, 60, 620)
  }, [sig])

  const height = (width * H) / W
  return (
    <mesh position={position} rotation-y={rotY}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  )
}

// ---------- parent lounge: the child's week ----------
/** The parent lounge's wall: this week for the parent's child (lessons, minutes, latest note), readable from the sofa. */
export function ChildWall({ lang, academyId, parentUid, position, rotY, width }: {
  lang: WallLang
  academyId: string
  parentUid: string | null
  position: [number, number, number]
  rotY: number
  width: number
}) {
  const H = 700
  const L = WALL_TEXT[lang]
  const { timezone: tz } = useAcademy()
  const on = Boolean(parentUid && academyId)
  const week = weekStart(Date.now(), tz)
  const kids = useDocs(on ? query(collection(db, 'students'), where('academyId', '==', academyId), where('parentIds', 'array-contains', parentUid)) : null, `ck-${academyId}-${parentUid}`)
  const kid = kids[0]
  // Same query as the parent view (no date filter, so no extra index); this week is picked out here.
  const lessons = useDocs(on ? query(collection(db, 'lessons'), where('academyId', '==', academyId), where('parentIds', 'array-contains', parentUid)) : null, `cl-${academyId}-${parentUid}`)
  const memory = useDoc(on && kid ? `memory/${kid.id}` : null)
  const mine = lessons.filter((l) => (!kid || l.studentId === kid.id) && ms(l.date) >= week)
  const minutes = mine.reduce((s, l) => s + (Number(l.minutes) || 0), 0)
  const scores = mine.filter((l) => l.source !== 'group' && (Number(l.minutes) || 0) >= 2 && typeof l.score === 'number').map((l) => Number(l.score)).filter((n) => !Number.isNaN(n))
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
  const last = ((memory?.lastLessons ?? []) as { summary?: string }[]).slice(-1)[0]?.summary ?? ''
  const name = String(kid?.name ?? '').split(' ')[0]
  const sig = JSON.stringify([lang, on, name, mine.length, minutes, avg, last])

  const tex = useCanvasTexture(H, (g) => {
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, '#faf5ff')
    bg.addColorStop(1, '#ede9fe')
    g.fillStyle = bg
    g.fillRect(0, 0, W, H)
    g.strokeStyle = '#7c3aed'
    g.lineWidth = 18
    g.strokeRect(9, 9, W - 18, H - 18)
    g.fillStyle = '#4c1d95'
    g.font = `800 64px ${FONT}`
    if (!on || !kid) {
      g.fillText(L.lounge, 60, 110)
      g.font = `600 44px ${FONT}`
      g.fillStyle = '#5b21b6'
      g.fillText(fit(g, L.loungePitch1, W - 120), 60, 210)
      g.fillText(fit(g, L.loungePitch2, W - 120), 60, 280)
      return
    }
    g.fillText(L.childWeek(name), 60, 110)
    const tiles: [string, string, string][] = [[`${mine.length}`, L.aiLessons, '#7c3aed'], [`${minutes}`, L.minutesSpeaking, '#0f766e'], [avg === null ? '–' : `${avg}`, L.avgScore, '#ea580c']]
    tiles.forEach(([v, l, c], i) => {
      const x = 60 + i * 500
      g.fillStyle = 'rgba(255,255,255,0.9)'
      roundRect(g, x, 160, 460, 210, 26)
      g.fill()
      g.fillStyle = c
      g.font = `800 104px ${FONT}`
      g.fillText(v, x + 32, 280)
      g.fillStyle = '#44403c'
      g.font = `700 36px ${FONT}`
      g.fillText(l, x + 32, 340)
    })
    g.fillStyle = '#4c1d95'
    g.font = `800 40px ${FONT}`
    g.fillText(L.latestNote, 60, 450)
    g.fillStyle = '#44403c'
    g.font = `500 36px ${FONT}`
    const words = (last || L.noLessonWeek).split(' ')
    let line = ''
    let y = 510
    for (const w of words) {
      if (g.measureText(line + w).width > W - 140 && line) {
        g.fillText(line.trim(), 60, y)
        y += 50
        line = ''
        if (y > 620) break
      }
      line += w + ' '
    }
    if (y <= 620) g.fillText(line.trim(), 60, y)
  }, [sig])

  const height = (width * H) / W
  return (
    <mesh position={position} rotation-y={rotY}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  )
}
