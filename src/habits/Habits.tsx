import { usePhone } from '../lib/useMedia'
import { doc, onSnapshot, Timestamp, updateDoc, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { dateId } from '../../functions/src/kst'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { db } from '../lib/firebase'
import { COSMETICS, dailyLimitOf, missionLimitOf, missionsDoneToday } from '../../functions/src/habitsData'

type Doc = DocumentData & { id: string }
const DAY_MS = 86400000

/** The student's daily mission card: streak, today's mission, badges and cosmetic (SPEC Phase 13). */
export function MissionCard({ studentId, focus, onStart, onCosmetic }: {
  studentId: string
  focus: string
  onStart: () => void
  onCosmetic: (id: string) => void
}) {
  const { t, lang } = useT()
  const { timezone: tz } = useAcademy()
  const [s, setS] = useState<Doc | null>(null)
  const academy = useAcademy()
  const phone = usePhone()
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!studentId) return
    return onSnapshot(doc(db, 'streaks', studentId), (d) => setS(d.exists() ? { id: d.id, ...d.data() } : null))
  }, [studentId])
  const today = dateId(Date.now(), tz)
  // One rule with the server and the Library board: off (0) = the standard one mission a day; N allows N a day.
  const configured = dailyLimitOf({ dailyPracticeLimit: academy.dailyPracticeLimit })
  const limit = missionLimitOf({ dailyPracticeLimit: academy.dailyPracticeLimit })
  const doneToday = missionsDoneToday((s ?? {}) as { missionLog?: unknown; days?: unknown }, today)
  const limitReached = doneToday >= limit
  const current = Number(s?.current ?? 0)
  const badges: { id: string }[] = s?.badges ?? []
  const unlocked = Math.max(1, Math.floor((current + Number(s?.missions ?? 0)) / 1)) // cosmetic unlock steps
  if (phone && !expanded)
    return (
      <button data-testid="mission-chip" data-hud-block onClick={() => setExpanded(true)}
        className="pointer-events-auto absolute bottom-[200px] right-3 short:bottom-3 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-sm font-bold text-slate-800 shadow-xl">
        🎯 {limitReached ? '✅' : t('todaysMission')} {current > 0 && <span className="rounded-full bg-orange-100 px-1.5 text-orange-700">🔥 {current}</span>}
      </button>
    )
  return (
    <div data-testid="mission-card" data-hud-block className="pointer-events-auto absolute right-3 top-auto bottom-[200px] max-sm:bottom-[calc(17.5rem+env(safe-area-inset-bottom))] short:bottom-2 short:max-h-[calc(100%-5.5rem)] short:overflow-y-auto w-[260px] rounded-2xl bg-white/95 p-3 text-slate-800 shadow-xl sm:bottom-auto sm:right-4 sm:top-24">
      {phone && <button data-testid="mission-close" onClick={() => setExpanded(false)} aria-label="Close" className="absolute right-1 top-1 grid h-8 w-8 place-items-center text-slate-400">✕</button>}
      <div className={`flex items-center justify-between ${phone ? 'pr-7' : ''}`}>
        <div className="font-bold">🎯 {t('todaysMission')}</div>
        <div data-testid="streak" className="rounded-full bg-orange-100 px-2 py-0.5 text-sm font-bold text-orange-700">🔥 {current}</div>
      </div>
      <div className="mt-1 text-xs text-slate-500">{t('missionFocus')}: <b>{focus}</b></div>
      <button data-testid="start-mission" disabled={limitReached} onClick={onStart}
        className="mt-2 w-full rounded-xl bg-orange-500 px-3 py-2 text-sm font-bold text-white disabled:bg-emerald-500">
        {limitReached ? `✅ ${t('missionDoneToday')}` : `▶ ${t('startMission')}`}
      </button>
      {configured > 0 && <div className="mt-1 text-[11px] text-slate-500">{lang === 'ko' ? `오늘 ${doneToday}/${limit} 미션 완료` : `${doneToday}/${limit} missions today`}</div>}
      {badges.length > 0 && (
        <div data-testid="badges" className="mt-2 flex flex-wrap gap-1">
          {badges.map((b) => <span key={b.id} title={t(`badge.${b.id}` as 'badge.first-mission')} className="rounded-full bg-amber-100 px-1.5 text-sm">{t(`badge.${b.id}` as 'badge.first-mission').split(' ')[0]}</span>)}
        </div>
      )}
      <div className="mt-2 border-t pt-2 text-xs">
        <div className="mb-1 font-semibold text-slate-600">{t('avatar')}</div>
        <div className="flex gap-1">
          {COSMETICS.map((c) => (
            <button key={c.id} data-testid={`cosmetic-${c.id}`} onClick={() => onCosmetic(c.id)}
              title={lang === 'ko' ? c.ko : c.en}
              className={`min-h-[36px] min-w-[36px] rounded-lg border px-1.5 py-1 ${(s?.cosmetic ?? 'none') === c.id ? 'border-orange-500 bg-orange-50' : 'border-slate-200'}`}>
              {c.id === 'none' ? '🚫' : c.id === 'cap-red' ? '🧢' : c.id === 'cap-blue' ? '🧢' : '⭐'}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export async function setCosmetic(studentId: string, id: string) {
  await updateDoc(doc(db, 'streaks', studentId), { cosmetic: id, updatedAt: Timestamp.now() })
}

/** Class practice-minutes board (the academy can turn it off). */
export function PracticeBoard({ rows, enabled, title }: { rows: { name: string; minutes: number }[]; enabled: boolean; title: string }) {
  const { t } = useT()
  if (!enabled) return null
  const max = Math.max(1, ...rows.map((r) => r.minutes))
  return (
    <div data-testid="practice-board" className={title ? 'rounded-xl bg-white p-3 text-sm shadow-sm' : 'text-sm'}>
      {title && <div className="mb-1 font-bold">🏃 {title}</div>}
      {rows.length === 0 && <div className="text-slate-400">—</div>}
      {rows.slice(0, 8).map((r) => (
        <div key={r.name} className="mb-1 flex items-center gap-2">
          <span className="w-24 truncate">{r.name}</span>
          <div className="h-2 flex-1 rounded bg-slate-100"><div className="h-full rounded bg-sky-500" style={{ width: `${(r.minutes / max) * 100}%` }} /></div>
          <span className="w-10 text-right text-xs text-slate-500">{r.minutes} {t('minShort')}</span>
        </div>
      ))}
    </div>
  )
}

void DAY_MS
