import { useT } from '../lib/i18n'
import { usePhone } from '../lib/useMedia'
import { PICTURE_IDS } from './pictures'

export const LESSON_CHOICES = [
  { type: 'unit', icon: '📘', en: 'Practise this week’s class unit', ko: '이번 주 반 단원 연습' },
  { type: 'free', icon: '💬', en: 'Chat about anything you like', ko: '좋아하는 것 아무거나 대화' },
  { type: 'roleplay-cafe', icon: '☕', en: 'Order a drink and a snack', ko: '음료와 간식 주문하기' },
  { type: 'roleplay-doctor', icon: '🩺', en: 'Tell the doctor what hurts', ko: '의사에게 아픈 곳 말하기' },
  { type: 'roleplay-club', icon: '🎤', en: 'Answer a club leader’s questions', ko: '동아리 면접 질문에 답하기' },
  { type: 'picture', icon: '🖼️', en: 'Describe a picture on the board', ko: '칠판의 그림 설명하기' },
  { type: 'story', icon: '📖', en: 'Hear a short story, tell it back', ko: '짧은 이야기 듣고 다시 말하기' },
] as const

/** Pick the kind of lesson (SPEC Phase 11). A student who hasn't been placed yet does the placement chat first. */
export function LessonChooser({ needsPlacement, onPick, onClose }: { needsPlacement: boolean; onPick: (type: string, pictureId: string | null) => void; onClose: () => void }) {
  const { t, lang } = useT()
  const phone = usePhone()
  return (
    <div data-testid="lesson-chooser" className="absolute inset-x-0 bottom-16 mx-auto w-[min(640px,94vw)] rounded-2xl bg-white p-4 text-slate-800 shadow-2xl">
      <div className="mb-2 flex items-center justify-between">
        <div className="font-bold">{needsPlacement ? t('placementTitle') : t('chooseLesson')}</div>
        <button data-testid="chooser-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm">✕</button>
      </div>
      {needsPlacement ? (
        <>
          <div className="mb-3 text-sm text-slate-600">{t('placementHelp')}</div>
          <button data-testid="lt-placement" onClick={() => onPick('placement', null)} className="w-full rounded-xl bg-indigo-600 px-4 py-3 font-bold text-white">🧭 {t('lt.placement')}</button>
        </>
      ) : (
        <>
        <div className="mb-2 text-xs leading-snug text-slate-500">
          {lang === 'ko'
            ? phone
              ? '연습할 것을 고르세요. 김 선생님이 지난 수업을 기억하며 시작해요. 말하기 버튼을 누르고 말하거나 입력하세요.'
              : '연습할 것을 고르세요. 김 선생님이 지난 수업을 기억하며 시작해요. 스페이스를 누른 채(또는 입력해서) 대답하세요.'
            : phone
              ? 'Pick what to practise. Ms. Kim starts by remembering your last lesson; tap Talk and speak (or type).'
              : 'Pick what to practise. Ms. Kim starts by remembering your last lesson; hold Space (or type) to answer.'}
        </div>
        <div data-testid="try-sentence" className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
          💬 {t('trySentence')}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LESSON_CHOICES.map((c) => (
            <button key={c.type} data-testid={`lt-${c.type}`}
              onClick={() => onPick(c.type, c.type === 'picture' ? PICTURE_IDS[Math.floor(Math.random() * PICTURE_IDS.length)] : null)}
              className={`rounded-xl px-3 py-3 text-sm font-semibold shadow-sm ${c.type === 'unit' ? 'bg-indigo-600 text-white sm:col-span-2' : 'bg-slate-50 hover:bg-slate-100'}`}>
              <div className="text-xl">{c.icon}</div>
              {t(`lt.${c.type}` as 'lt.unit')}
              <div className={`mt-0.5 text-[11px] font-normal leading-snug ${c.type === 'unit' ? 'text-indigo-100' : 'text-slate-500'}`}>{c[lang]}</div>
            </button>
          ))}
        </div>
        </>
      )}
    </div>
  )
}
