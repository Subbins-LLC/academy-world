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
    // Height-bounded by the window (phones held either way, short laptop windows): the header with the close button
    // always stays on screen and the choices scroll inside.
    <div data-testid="lesson-chooser" role="dialog" aria-modal="false" aria-labelledby="lesson-chooser-title"
      className="absolute inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] top-[max(4.5rem,env(safe-area-inset-top))] pointer-events-none mx-auto flex w-[min(640px,94vw)] flex-col justify-end sm:bottom-16 short:top-2 short:bottom-2"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="pointer-events-auto flex max-h-full min-h-0 flex-col rounded-2xl bg-white text-slate-800 shadow-2xl">
      <div className="flex shrink-0 items-center justify-between px-4 pb-2 pt-3">
        <div id="lesson-chooser-title" className="font-bold">{needsPlacement ? t('placementTitle') : t('chooseLesson')}</div>
        <button data-testid="chooser-close" aria-label={lang === 'ko' ? '닫기' : 'Close'} onClick={onClose} className="min-h-[40px] min-w-[44px] rounded-lg bg-slate-100 px-3 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">✕</button>
      </div>
      <div data-testid="lesson-chooser-body" className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">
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
              ? '연습할 것을 고르세요. 김 선생님이 지난 수업을 기억하며 시작해요. 말하기 버튼을 누른 채 말하거나 입력하세요.'
              : '연습할 것을 고르세요. 김 선생님이 지난 수업을 기억하며 시작해요. 스페이스를 누른 채(또는 입력해서) 대답하세요.'
            : phone
              ? 'Pick what to practise. Ms. Kim starts by remembering your last lesson; hold Talk and speak (or type).'
              : 'Pick what to practise. Ms. Kim starts by remembering your last lesson; hold Space (or type) to answer.'}
        </div>
        <div data-testid="try-sentence" className="mb-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
          💬 {t('trySentence')}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LESSON_CHOICES.map((c) => (
            <button key={c.type} data-testid={`lt-${c.type}`}
              onClick={() => onPick(c.type, c.type === 'picture' ? PICTURE_IDS[Math.floor(Math.random() * PICTURE_IDS.length)] : null)}
              className={`rounded-xl px-3 py-3 text-sm font-semibold shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${c.type === 'unit' ? 'bg-indigo-600 text-white sm:col-span-2' : 'bg-slate-50 hover:bg-slate-100'}`}>
              <div className="text-xl">{c.icon}</div>
              {t(`lt.${c.type}` as 'lt.unit')}
              <div className={`mt-0.5 text-[11px] font-normal leading-snug ${c.type === 'unit' ? 'text-indigo-100' : 'text-slate-500'}`}>{c[lang]}</div>
            </button>
          ))}
        </div>
        </>
      )}
      </div>
      </div>
    </div>
  )
}
