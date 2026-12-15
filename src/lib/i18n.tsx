import { createContext, useContext, useState, type ReactNode } from 'react'

export type Lang = 'en' | 'ko'

const strings = {
  en: {
    title: 'Academy World',
    pitch: 'A whole academy run by AI staff who remember every student, and you can walk through it.',
    demoEnterAs: 'Demo, enter as:',
    demoStudent: 'Demo Student',
    demoParent: 'Parent',
    demoOwner: 'Academy Owner',
    signingIn: 'Signing in…',
    signInFailed: 'Sign-in failed. Are the Firebase emulators running?',
    signOut: 'Sign out',
    youAreIn: 'You are in',
    'room.courtyard': 'Courtyard',
    'room.classroom': 'Classroom',
    'room.office': 'Front Office',
    'room.owner': "Owner's Room",
    'role.owner': 'Owner',
    'role.teacher-admin': 'Teacher admin',
    'role.student': 'Student',
    'role.parent': 'Parent',
    controls: 'Click the ground to walk, or use WASD / arrow keys',
    language: '한국어',
    loading: 'Loading…',
  },
  ko: {
    title: '아카데미 월드',
    pitch: '모든 학생을 기억하는 AI 직원이 운영하는 학원, 직접 걸어서 둘러볼 수 있어요.',
    demoEnterAs: '데모로 입장:',
    demoStudent: '데모 학생',
    demoParent: '학부모',
    demoOwner: '학원 원장',
    signingIn: '로그인 중…',
    signInFailed: '로그인에 실패했어요. Firebase 에뮬레이터가 실행 중인가요?',
    signOut: '로그아웃',
    youAreIn: '현재 위치',
    'room.courtyard': '안뜰',
    'room.classroom': '교실',
    'room.office': '안내 데스크',
    'room.owner': '원장실',
    'role.owner': '원장',
    'role.teacher-admin': '교사 관리자',
    'role.student': '학생',
    'role.parent': '학부모',
    controls: '바닥을 클릭하거나 WASD / 방향키로 이동하세요',
    language: 'English',
    loading: '불러오는 중…',
  },
} as const

export type StringKey = keyof (typeof strings)['en']

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: 'en', setLang: () => {} })

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'en')
  const set = (l: Lang) => {
    localStorage.setItem('lang', l)
    document.documentElement.lang = l
    setLang(l)
  }
  return <LangContext.Provider value={{ lang, setLang: set }}>{children}</LangContext.Provider>
}

export function useT() {
  const { lang, setLang } = useContext(LangContext)
  const t = (key: StringKey) => strings[lang][key] ?? strings.en[key]
  return { t, lang, setLang, toggle: () => setLang(lang === 'en' ? 'ko' : 'en') }
}
