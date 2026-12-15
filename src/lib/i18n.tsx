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
    aiTeacherBadge: 'AI teacher',
    talkToTeacher: 'Talk to Ms. Kim',
    pressToStart: 'Press Talk or hold Space to start the lesson',
    'phase.idle': 'Ready',
    'phase.starting': 'Ms. Kim is getting ready…',
    'phase.listening': 'Your turn: hold Space or Talk',
    'phase.recording': 'Listening…',
    'phase.thinking': 'Ms. Kim is thinking…',
    'phase.speaking': 'Ms. Kim is talking',
    'phase.done': 'Lesson finished',
    replyIn: 'Reply in',
    board: 'Lesson board',
    score: 'Score',
    you: 'You',
    corrections: 'Corrections',
    listeningDots: 'listening…',
    holdToTalk: 'Hold to talk, release to send',
    noVoiceInput: "Voice input isn't available in this browser. Type instead.",
    talk: 'Talk',
    release: 'Release to send',
    typeOrSpace: 'Type an answer, or hold Space to talk',
    typeHere: 'Type your answer here',
    send: 'Send',
    micProblem: 'Microphone problem. You can type instead.',
    teacherError: "Ms. Kim couldn't answer. Try again.",
    lessonDone: 'Lesson complete!',
    goodSentences: 'Good sentences',
    avgReply: 'Average reply time',
    again: 'New lesson',
    close: 'Close',
    endLesson: 'End lesson',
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
    aiTeacherBadge: 'AI 선생님',
    talkToTeacher: '김 선생님과 대화하기',
    pressToStart: '말하기 버튼을 누르거나 스페이스바를 눌러 수업을 시작하세요',
    'phase.idle': '준비',
    'phase.starting': '김 선생님이 준비 중이에요…',
    'phase.listening': '내 차례: 스페이스바나 말하기 버튼을 누르고 말하세요',
    'phase.recording': '듣는 중…',
    'phase.thinking': '김 선생님이 생각 중이에요…',
    'phase.speaking': '김 선생님이 말하는 중',
    'phase.done': '수업 끝',
    replyIn: '응답',
    board: '수업 칠판',
    score: '점수',
    you: '나',
    corrections: '고친 문장',
    listeningDots: '듣는 중…',
    holdToTalk: '누르고 말한 뒤 떼면 보내져요',
    noVoiceInput: '이 브라우저에서는 음성 입력을 쓸 수 없어요. 입력해 주세요.',
    talk: '말하기',
    release: '떼면 보내져요',
    typeOrSpace: '답을 입력하거나 스페이스바를 누르고 말하세요',
    typeHere: '여기에 답을 입력하세요',
    send: '보내기',
    micProblem: '마이크에 문제가 있어요. 입력해도 돼요.',
    teacherError: '김 선생님이 답하지 못했어요. 다시 해 보세요.',
    lessonDone: '수업 완료!',
    goodSentences: '잘한 문장',
    avgReply: '평균 응답 시간',
    again: '새 수업',
    close: '닫기',
    endLesson: '수업 끝내기',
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
