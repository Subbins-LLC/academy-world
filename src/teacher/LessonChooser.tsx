import { useT } from '../lib/i18n'
import { PICTURE_IDS } from './pictures'

export const LESSON_CHOICES = [
  { type: 'unit', icon: '📘' },
  { type: 'free', icon: '💬' },
  { type: 'roleplay-cafe', icon: '☕' },
  { type: 'roleplay-doctor', icon: '🩺' },
  { type: 'roleplay-club', icon: '🎤' },
  { type: 'picture', icon: '🖼️' },
  { type: 'story', icon: '📖' },
] as const

/** Pick the kind of lesson (SPEC Phase 11). A student who hasn't been placed yet does the placement chat first. */
export function LessonChooser({ needsPlacement, onPick, onClose }: { needsPlacement: boolean; onPick: (type: string, pictureId: string | null) => void; onClose: () => void }) {
  const { t } = useT()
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
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {LESSON_CHOICES.map((c) => (
            <button key={c.type} data-testid={`lt-${c.type}`}
              onClick={() => onPick(c.type, c.type === 'picture' ? PICTURE_IDS[Math.floor(Math.random() * PICTURE_IDS.length)] : null)}
              className={`rounded-xl px-3 py-3 text-sm font-semibold shadow-sm ${c.type === 'unit' ? 'bg-indigo-600 text-white' : 'bg-slate-50 hover:bg-slate-100'}`}>
              <div className="text-xl">{c.icon}</div>
              {t(`lt.${c.type}` as 'lt.unit')}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
