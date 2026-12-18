import { doc, onSnapshot, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'

type Doc = DocumentData & { id: string }
interface Item { key: string; label: string; kind: 'grammar' | 'phrase'; status: 'new' | 'practising' | 'mastered'; attempts: number; correct: number; rate?: number }

/** A student's skill map: each grammar point and phrase, new -> practising -> mastered (SPEC Phase 12).
 *  Three groups of chips that wrap, so it reads on a phone as well as on a laptop. */
export function SkillMap({ studentId }: { studentId: string }) {
  const { t } = useT()
  const [items, setItems] = useState<Item[]>([])
  useEffect(() => {
    setItems([]) // never show the previous student's skills while the new map loads
    if (!studentId) return
    let cancelled = false
    const off = onSnapshot(doc(db, 'skills', studentId), (d) => { if (!cancelled) setItems(((d.get('items') ?? []) as Item[]).filter((i) => i.attempts > 0)) }, () => undefined)
    return () => { cancelled = true; off() }
  }, [studentId])
  const style = {
    mastered: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-900 ring-emerald-200', mark: '✓' },
    practising: { dot: 'bg-amber-400', chip: 'bg-amber-50 text-amber-900 ring-amber-200', mark: '↻' },
    new: { dot: 'bg-slate-300', chip: 'bg-slate-50 text-slate-700 ring-slate-200', mark: '•' },
  } as const
  const groups = (['mastered', 'practising', 'new'] as const).map((s) => ({ s, list: items.filter((i) => i.status === s) }))
  const mastered = groups[0].list.length
  return (
    <div data-testid="skill-map" className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-900/[0.05]">
      <div className="flex items-baseline justify-between gap-2">
        <div className="font-bold text-slate-900">{t('skillMap')}</div>
        {items.length > 0 && <div className="text-xs font-semibold text-slate-500">{mastered}/{items.length} {t('skill.mastered').toLowerCase()}</div>}
      </div>
      {items.length > 0 && (
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-slate-100">
          {groups.map(({ s, list }) => <div key={s} className={style[s].dot} style={{ width: `${(list.length / items.length) * 100}%` }} />)}
        </div>
      )}
      {items.length === 0 && <div className="mt-2 text-slate-400">{t('noSkillsYet')}</div>}
      <div className="mt-3 space-y-3">
        {groups.map(({ s, list }) => (
          <div key={s} data-testid={`skills-${s}`} className={list.length ? '' : 'hidden'}>
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <span className={`h-2 w-2 rounded-full ${style[s].dot}`} />{t(`skill.${s}` as 'skill.new')} ({list.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {list.map((i) => (
                <span key={i.key} data-testid="skill-item" data-label={i.label} title={`${i.correct}/${i.attempts}`}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${style[s].chip}`}>
                  <span aria-hidden="true" className="opacity-70">{style[s].mark}</span>{i.label}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Earned lesson points as bars, oldest left, each labelled with its points. Points are not percentages: the scale
 *  is the best lesson shown (at least 60 points, about one full lesson of sentences right first time). */
export function ScoreChart({ lessons }: { lessons: object[] }) {
  const { t, lang } = useT()
  const pts = lessons.map((l) => Number((l as { score?: unknown }).score) || 0).slice(-12)
  if (!pts.length) return null
  const w = 240
  const h = 60
  const top = 12 // room for the points above each bar
  const bw = w / pts.length
  const maxPts = Math.max(60, ...pts)
  const color = (v: number) => (v >= maxPts * 0.7 ? '#10b981' : v >= maxPts * 0.4 ? '#f59e0b' : '#ef4444')
  return (
    <div>
      <svg data-testid="score-chart" viewBox={`0 0 ${w} ${h + top + 2}`} className="h-24 w-full" role="img" aria-label={`${lang === 'ko' ? '수업 포인트' : 'Lesson points'}: ${pts.join(', ')}`}>
        <line x1="0" x2={w} y1={top + h + 0.5} y2={top + h + 0.5} stroke="#e2e8f0" />
        {pts.map((v, i) => {
          const bh = Math.max(2, (Math.min(maxPts, v) / maxPts) * h)
          return (
            <g key={i}>
              <rect x={i * bw + 2} y={top + h - bh} width={Math.max(2, bw - 4)} height={bh} rx="2" fill={color(v)} />
              <text x={i * bw + bw / 2} y={top + h - bh - 2} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{v}</text>
            </g>
          )
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-slate-400"><span>{t('chartEarlier')}</span><span>{lang === 'ko' ? '수업 포인트' : 'Lesson points'} · {t('chartLatest')}</span></div>
    </div>
  )
}

/** Printable monthly certificate (SPEC Phase 12), English or Korean. */
export function Certificate({ name, level, skills, minutes, lang, academy, teacher, timeZone }: { name: string; level: string; skills: string[]; minutes: number; lang: 'en' | 'ko'; academy: string; teacher: { en: string; ko: string }; timeZone?: string }) {
  const month = new Date().toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', year: 'numeric', ...(timeZone ? { timeZone } : {}) })
  return (
    <div data-testid="certificate" className="print-cert mx-auto w-full max-w-[720px] rounded-xl border-8 border-double border-amber-600 bg-[#fffdf5] p-6 text-center sm:p-10 text-slate-900">
      <div className="text-xs uppercase tracking-[0.3em] text-amber-700">{academy}</div>
      <h1 className="mt-2 text-3xl font-extrabold">{lang === 'ko' ? '성장 수료증' : 'Certificate of Progress'}</h1>
      <div className="mt-1 text-sm text-slate-500">{month}</div>
      <div className="mt-6 text-2xl font-bold">{name}</div>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed">
        {lang === 'ko' ? `AI 선생님인 ${teacher.ko}과 영어를 연습했고, 다음을 익혔습니다:` : `has practised English with ${teacher.en}, an AI teacher, and worked on:`}
      </p>
      <div className="mx-auto mt-2 flex max-w-lg flex-wrap justify-center gap-1">
        {skills.slice(0, 8).map((s) => <span key={s} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs">{s}</span>)}
      </div>
      <div className="mt-3 text-sm text-slate-600">{lang === 'ko' ? `말하기 연습 ${minutes}분 · 레벨 ${levelName(level, 'ko')}` : `${minutes} minutes of speaking practice · Level ${levelName(level, 'en')}`}</div>
      <div className="mt-8 text-lg" style={{ fontFamily: 'cursive' }}>{lang === 'ko' ? teacher.ko : teacher.en}</div>
      <div className="text-xs text-slate-500">{lang === 'ko' ? `${teacher.ko} (AI 선생님)` : `${teacher.en} (AI teacher)`}</div>
    </div>
  )
}
