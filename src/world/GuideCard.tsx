import { useState } from 'react'
import { useT } from '../lib/i18n'
import { useAcademy } from '../lib/academy'
import { useMedia, usePhone } from '../lib/useMedia'
import { ROLE_PLACES, type Place, type PlaceId } from './guide'
import { localGet, localSet } from '../lib/storage'

/**
 * "Where to go": the places that matter to this role, most important first, each with "Take me there".
 * The chosen place also gets a glowing beacon in the 3D world (see Beacon), so nobody wonders where to walk.
 */
export function GuideCard({ role, goal, here, places, onGo, actionShown = false }: { role: string; goal: PlaceId | null; here: PlaceId | null; places: Record<PlaceId, Place>; onGo: (id: PlaceId) => void; actionShown?: boolean }) {
  const { t, lang } = useT()
  const academy = useAcademy()
  const [stored, setOpen] = useState(() => localGet('guideClosed') !== '1')
  const phone = usePhone()
  // Below 960 px wide the open card reaches the centre, where "Talk to Ms. Kim" (or another action) appears: while an
  // action is on screen the card folds to its header, so the button is never covered. The visitor's choice is kept.
  const narrow = useMedia('(max-width: 959px)')
  const [force, setForce] = useState(false) // the visitor reopened it while folded
  const open = stored && (!(actionShown && narrow) || force)
  const [more, setMore] = useState(false)
  const all = ROLE_PLACES[role] ?? []
  // On a phone: just the place to go now (the goal, or the first one), and "More" for the rest.
  const first = all.find((id) => id === goal) ?? all[0]
  const ids = phone && !more ? all.filter((id) => id === first) : all
  if (!all.length) return null
  const toggle = () => {
    if (!open && stored) return setForce(true) // folded only because of the action: just reopen it
    setForce(false)
    localSet('guideClosed', open ? '1' : '0')
    setOpen(!open)
  }
  return (
    <div data-testid="guide" data-hud-block className="pointer-events-auto absolute left-3 top-[78px] w-[min(300px,calc(100vw-1.5rem))] sm:left-4 sm:top-[92px] overflow-hidden rounded-2xl bg-white/95 text-slate-800 shadow-xl ring-1 ring-black/5">
      <button data-testid="guide-toggle" aria-expanded={open} onClick={toggle} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-extrabold">
        <span>🧭 {t('whereToGo')}</span>
        <span className="text-slate-400">{open ? '–' : '+'}</span>
      </button>
      {open && (
        <>
        <p className="px-4 pb-2 text-xs leading-snug text-slate-500">
          {lang === 'ko'
            ? '이 3D 캠퍼스가 내 학원이에요. 갈 곳 옆의 “데려다 줘”를 누르거나 직접 걸어가세요.'
            : 'This 3D campus is your academy. Press “Take me there” to walk somewhere, or walk there yourself.'}
        </p>
        {academy.demo && <div data-testid="shared-demo-notice" className="mx-3 mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900 ring-1 ring-amber-200">{t('sharedDemoNotice')}</div>}
        <div className="space-y-1.5 px-2 pb-2">
          {ids.map((id, i) => {
            const p = places[id]
            const isHere = here === id
            const isGoal = goal === id
            return (
              <div key={id} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${isGoal ? 'bg-amber-50 ring-1 ring-amber-300' : ''}`}>
                <span className="text-xl">{p.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold leading-tight">{t(`place.${id}`)}</div>
                  <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-500">{i === 0 && !isHere ? `${t('startHere')} · ` : ''}{t(`place.${id}.sub`)}</div>
                </div>
                {isHere ? (
                  <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-700">✓ {t('youAreHere')}</span>
                ) : (
                  <button data-testid={`go-${id}`} onClick={() => onGo(id)}
                    className={`shrink-0 min-h-[34px] rounded-lg px-3 py-2 text-xs font-bold text-white shadow ${i === 0 ? 'bg-orange-500 hover:bg-orange-600' : 'bg-slate-700 hover:bg-slate-800'}`}>
                    {t('takeMeThere')}
                  </button>
                )}
              </div>
            )
          })}
          {phone && all.length > 1 && (
            <button data-testid="guide-more" onClick={() => setMore(!more)} className="w-full min-h-[36px] rounded-lg py-2 text-xs font-semibold text-slate-500">
              {more ? '−' : `+ ${t('morePlaces')} (${all.length - 1})`}
            </button>
          )}
        </div>
        </>
      )}
    </div>
  )
}
