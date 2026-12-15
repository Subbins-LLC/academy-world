import { doc, onSnapshot, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'

type Doc = DocumentData & { id: string }
interface Item { key: string; label: string; kind: 'grammar' | 'phrase'; status: 'new' | 'practising' | 'mastered'; attempts: number; correct: number; rate?: number }

/** A student's skill map: each grammar point and phrase, new -> practising -> mastered (SPEC Phase 12). */
export function SkillMap({ studentId }: { studentId: string }) {
  const { t } = useT()
  const [items, setItems] = useState<Item[]>([])
  useEffect(() => {
    if (!studentId) return
    return onSnapshot(doc(db, 'skills', studentId), (d) => setItems(((d.get('items') ?? []) as Item[]).filter((i) => i.attempts > 0)))
  }, [studentId])
  const cols = (['mastered', 'practising', 'new'] as const).map((s) => ({ s, list: items.filter((i) => i.status === s) }))
  return (
    <div data-testid="skill-map" className="rounded-xl bg-white p-3 text-sm shadow-sm">
      <div className="mb-2 font-bold">🗺️ {t('skillMap')}</div>
      {items.length === 0 && <div className="text-slate-400">{t('noSkillsYet')}</div>}
      <div className="grid grid-cols-3 gap-2">
        {cols.map(({ s, list }) => (
          <div key={s} data-testid={`skills-${s}`} className="rounded-lg bg-slate-50 p-2">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">
              {s === 'mastered' ? '✅' : s === 'practising' ? '🔁' : '🆕'} {t(`skill.${s}` as 'skill.new')} ({list.length})
            </div>
            {list.map((i) => (
              <div key={i.key} data-testid="skill-item" data-label={i.label} className="mb-1 rounded bg-white px-1.5 py-1 text-xs shadow-sm">
                {i.label}
                <span className="ml-1 text-slate-400">{i.correct}/{i.attempts}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Lesson scores as bars, oldest left, each labelled with its score (green 70+, amber 40+, red below). */
export function ScoreChart({ lessons }: { lessons: object[] }) {
  const { t } = useT()
  const pts = lessons.map((l) => Number((l as { score?: unknown }).score) || 0).slice(-12)
  if (!pts.length) return null
  const w = 240
  const h = 60
  const top = 12 // room for the score above each bar
  const bw = w / pts.length
  const color = (v: number) => (v >= 70 ? '#10b981' : v >= 40 ? '#f59e0b' : '#ef4444')
  return (
    <div>
      <svg data-testid="score-chart" viewBox={`0 0 ${w} ${h + top + 2}`} className="h-24 w-full" role="img" aria-label={`Scores: ${pts.join(', ')}`}>
        <line x1="0" x2={w} y1={top + h + 0.5} y2={top + h + 0.5} stroke="#e2e8f0" />
        {pts.map((v, i) => {
          const bh = Math.max(2, (Math.min(100, v) / 100) * h)
          return (
            <g key={i}>
              <rect x={i * bw + 2} y={top + h - bh} width={Math.max(2, bw - 4)} height={bh} rx="2" fill={color(v)} />
              <text x={i * bw + bw / 2} y={top + h - bh - 2} textAnchor="middle" fontSize="8" fontWeight="700" fill="#334155">{v}</text>
            </g>
          )
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-slate-400"><span>{t('chartEarlier')}</span><span>{t('chartLatest')}</span></div>
    </div>
  )
}

/** Printable monthly certificate (SPEC Phase 12), English or Korean. */
export function Certificate({ name, level, skills, minutes, lang }: { name: string; level: string; skills: string[]; minutes: number; lang: 'en' | 'ko' }) {
  const month = new Date().toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', year: 'numeric' })
  return (
    <div data-testid="certificate" className="print-cert mx-auto w-[720px] rounded-xl border-8 border-double border-amber-600 bg-[#fffdf5] p-10 text-center text-slate-900">
      <div className="text-xs uppercase tracking-[0.3em] text-amber-700">Sunshine English Academy</div>
      <h1 className="mt-2 text-3xl font-extrabold">{lang === 'ko' ? '성장 수료증' : 'Certificate of Progress'}</h1>
      <div className="mt-1 text-sm text-slate-500">{month}</div>
      <div className="mt-6 text-2xl font-bold">{name}</div>
      <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed">
        {lang === 'ko' ? 'AI 선생님인 김 선생님과 영어를 연습했고, 다음을 익혔습니다:' : 'has practised English with Ms. Kim, an AI teacher, and worked on:'}
      </p>
      <div className="mx-auto mt-2 flex max-w-lg flex-wrap justify-center gap-1">
        {skills.slice(0, 8).map((s) => <span key={s} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs">{s}</span>)}
      </div>
      <div className="mt-3 text-sm text-slate-600">{lang === 'ko' ? `말하기 연습 ${minutes}분 · 레벨 ${level}` : `${minutes} minutes of speaking practice · Level ${level}`}</div>
      <div className="mt-8 text-lg" style={{ fontFamily: 'cursive' }}>{lang === 'ko' ? '김 선생님' : 'Ms. Kim'}</div>
      <div className="text-xs text-slate-500">{lang === 'ko' ? '김 선생님 (AI 선생님)' : 'Ms. Kim (AI teacher)'}</div>
    </div>
  )
}
