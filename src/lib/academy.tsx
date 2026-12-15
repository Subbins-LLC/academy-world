import { doc, onSnapshot } from 'firebase/firestore'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { db } from './firebase'
import { useSession } from './session'

/** Academy settings (SPEC Phase 9): name, color, lesson length, and the AI teacher's name, look and voice. */
export interface AcademyInfo {
  academyId: string | null
  name: string
  demo: boolean
  teacherName: string
  teacherNameKo: string
  teacherLook: string
  teacherVoice: string
  lessonLength: 'short' | 'normal' | 'long'
  color: string
  /** Phase 13: 0 or missing = no daily limit; whether the class practice board is shown */
  dailyPracticeLimit?: number
  showPracticeBoard?: boolean
}

export const DEFAULT_ACADEMY: AcademyInfo = {
  academyId: null, name: 'Sunshine English Academy', demo: true,
  teacherName: 'Ms. Kim', teacherNameKo: '김 선생님', teacherLook: 'ms-kim', teacherVoice: 'en-US-Chirp3-HD-Sulafat',
  lessonLength: 'normal', color: '#f97316',
}

export const AcademyContext = createContext<AcademyInfo>(DEFAULT_ACADEMY)

export function AcademyProvider({ children }: { children: ReactNode }) {
  const { profile } = useSession()
  const [info, setInfo] = useState<AcademyInfo>(DEFAULT_ACADEMY)
  useEffect(() => {
    if (!profile?.academyId) {
      setInfo(DEFAULT_ACADEMY)
      return
    }
    return onSnapshot(doc(db, 'academies', profile.academyId), (d) => {
      const v = d.data() ?? {}
      const st = (v.settings ?? {}) as Partial<AcademyInfo>
      setInfo({
        ...DEFAULT_ACADEMY,
        ...st,
        academyId: d.id,
        name: v.name ?? DEFAULT_ACADEMY.name,
        demo: Boolean(v.demo),
        teacherNameKo: st.teacherNameKo || st.teacherName || DEFAULT_ACADEMY.teacherNameKo,
      })
    })
  }, [profile?.academyId])
  return <AcademyContext.Provider value={info}>{children}</AcademyContext.Provider>
}

export const useAcademy = () => useContext(AcademyContext)
