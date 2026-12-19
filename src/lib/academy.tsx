import { doc, onSnapshot } from 'firebase/firestore'
import { TEACHERS, isTeacherId } from '../../functions/src/teachers'
import { tzOf } from '../../functions/src/kst'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { db } from './firebase'
import { useSession } from './session'

/** Academy settings (SPEC Phase 9): name, color, lesson length, and the AI teacher's name, look and voice. */
export interface AcademyInfo {
  academyId: string | null
  name: string
  demo: boolean
  /** The shared live demo academy: name, teacher settings, people and class add/remove are view-only. */
  demoLocked?: boolean
  teacherName: string
  teacherNameKo: string
  teacherLook: string
  teacherVoice: string
  lessonLength: 'short' | 'normal' | 'long'
  color: string
  /** The academy's own calendar time zone (IANA name): its day, week and month boundaries and class times. */
  timezone: string
  /** Phase 13: 0 or missing = no daily limit; whether the class practice board is shown */
  dailyPracticeLimit?: number
  showPracticeBoard?: boolean
  /** Facts the front desk and billing use for this academy. Missing = the AI staff say they don't have that information. */
  tuitionMonthly?: number
  currency?: string
  lessonMinutes?: number
  ageRange?: string
  trialPolicy?: string
  /** The signed-in student's own AI teacher ('ms-kim' for everyone else); each teaches in their own classroom. */
  myTeacherId?: 'ms-kim' | 'luna' | 'max'
  /** The academy's default AI teacher (the 'ms-kim' slot), as the owner set it up: shown in that classroom. */
  homeTeacher?: { name: string; nameKo: string; look: string }
  /** The signed-in member's academy record has arrived (until then nothing may assume demo or real). */
  loaded?: boolean
  /** The academy record could not be read (offer a retry). */
  loadError?: boolean
}

/**
 * The academy's currency: what the owner chose, otherwise KRW for the Korean demo and USD for everyone else. One
 * rule for Settings, the plan and billing, so saving an unrelated setting can never reprice an academy.
 */
export function effectiveCurrency(a: { currency?: string | null; demo?: boolean }): string {
  return a.currency && /^[A-Z]{3}$/.test(a.currency) ? a.currency : a.demo ? 'KRW' : 'USD'
}

export const DEFAULT_ACADEMY: AcademyInfo = {
  academyId: null, name: 'Sunshine English Academy', demo: true,
  teacherName: 'Ms. Kim', teacherNameKo: '김 선생님', teacherLook: 'ms-kim', teacherVoice: 'cgSgspJ2msm6clMCkdW9',
  lessonLength: 'normal', color: '#f97316', timezone: 'Asia/Seoul',
}

/** A member's academy whose record hasn't arrived yet: no demo name, not the demo, not loaded. */
const PENDING_ACADEMY: AcademyInfo = { ...DEFAULT_ACADEMY, name: '', demo: false, loaded: false }

export const AcademyContext = createContext<AcademyInfo>(DEFAULT_ACADEMY)

export function AcademyProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession()
  const [info, setInfo] = useState<AcademyInfo>(DEFAULT_ACADEMY)
  // The AI teacher can differ per class (Phase 16): a student's class picks their teacher.
  const [classTeacher, setClassTeacher] = useState<{ id: string; name: string; nameKo: string; look: string; voice: string } | null>(null)
  useEffect(() => {
    if (profile?.role !== 'student' || !profile.studentId) return setClassTeacher(null)
    let unsubClass: (() => void) | undefined
    setClassTeacher(null)
    const unsubStudent = onSnapshot(doc(db, 'students', profile.studentId), (s) => {
      unsubClass?.()
      unsubClass = undefined
      const classId = s.get('classId')
      // No class (or it was removed): back to the academy's own teacher, never the previous class's teacher.
      if (!classId) return setClassTeacher(null)
      unsubClass = onSnapshot(doc(db, 'classes', classId), (c) => {
        const id = c.exists() ? c.get('aiTeacherId') : null
        if (isTeacherId(id)) setClassTeacher(TEACHERS[id])
        else setClassTeacher(null)
      }, () => setClassTeacher(null))
    }, () => setClassTeacher(null))
    return () => (unsubStudent(), unsubClass?.())
  }, [profile?.role, profile?.studentId])

  useEffect(() => {
    if (!profile?.academyId) {
      setInfo(DEFAULT_ACADEMY)
      return
    }
    setInfo(PENDING_ACADEMY)
    return onSnapshot(doc(db, 'academies', profile.academyId), (d) => {
      const v = d.data() ?? {}
      const st = (v.settings ?? {}) as Partial<AcademyInfo>
      setInfo({
        ...DEFAULT_ACADEMY,
        ...st,
        academyId: d.id,
        name: v.name ?? DEFAULT_ACADEMY.name,
        demo: Boolean(v.demo),
        demoLocked: v.demoLocked === true,
        teacherNameKo: st.teacherNameKo || st.teacherName || DEFAULT_ACADEMY.teacherNameKo,
        timezone: tzOf(st.timezone ?? (v as { timezone?: unknown }).timezone),
        loaded: true,
        loadError: false,
      })
    }, (e) => {
      console.error(e)
      setInfo((cur) => ({ ...cur, loadError: true }))
    })
  }, [profile?.academyId])
  // A class teacher (Luna, Max) overrides the academy's default teacher for that student. The default teacher
  // (ms-kim) keeps the academy's own name, look and voice, which the owner can change in Setup.
  const isDefault = !classTeacher || classTeacher.id === 'ms-kim'
  const base = { ...info, myTeacherId: (isDefault ? 'ms-kim' : classTeacher!.id) as AcademyInfo['myTeacherId'], homeTeacher: { name: info.teacherName, nameKo: info.teacherNameKo, look: info.teacherLook } }
  const shown = isDefault
    ? base
    : { ...base, teacherName: classTeacher!.name, teacherNameKo: classTeacher!.nameKo, teacherLook: classTeacher!.look, teacherVoice: classTeacher!.voice }
  return <AcademyContext.Provider value={shown}>{children}</AcademyContext.Provider>
}

export const useAcademy = () => useContext(AcademyContext)
