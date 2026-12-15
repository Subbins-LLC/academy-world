import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'

export interface InviteCard {
  code: string
  name: string
  role: string
}

/**
 * Printable invite cards: one per person, with a QR code that opens their own sign-in link. Kids at an academy often
 * have no email, so the academy prints these and hands them out (nothing is ever emailed).
 */
export function InviteCards({ cards, link, onClose }: { cards: InviteCard[]; link: (code: string) => string; onClose: () => void }) {
  const { t } = useT()
  const academy = useAcademy()
  const [qr, setQr] = useState<Record<string, string>>({})
  useEffect(() => {
    let live = true
    void Promise.all(cards.map(async (c) => [c.code, await QRCode.toDataURL(link(c.code), { margin: 1, width: 360, color: { dark: '#0f172a' } })] as const)).then(
      (pairs) => live && setQr(Object.fromEntries(pairs)),
    )
    return () => {
      live = false
    }
  }, [cards, link])

  // A portal to the page root: a full-screen overlay that nothing in the campus HUD can clip or cover.
  return createPortal(
    <div data-testid="invite-cards" className="fixed inset-0 z-[100] flex flex-col items-center gap-3 overflow-y-auto bg-slate-900/70 p-6 backdrop-blur-sm print:static print:bg-white print:p-0">
      <div className="flex gap-2 print:hidden">
        <button data-testid="print-cards" onClick={() => window.print()} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white">🖨 {t('printCards')}</button>
        <button data-testid="cards-close" onClick={onClose} className="rounded-lg bg-white px-4 py-2 text-sm font-bold">{t('close')}</button>
      </div>
      <div className="print-cards grid w-full max-w-3xl grid-cols-1 gap-4 sm:grid-cols-2 print:max-w-none print:gap-3">
        {cards.map((c) => (
          <div key={c.code} data-testid="invite-card" className="flex break-inside-avoid gap-4 rounded-2xl border-2 border-orange-300 bg-white p-4 text-slate-800 shadow-lg print:shadow-none">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="text-xs font-bold uppercase tracking-wider text-orange-600">{academy.name}</div>
              <div className="mt-1 text-2xl font-extrabold leading-tight">{c.name}</div>
              <div className="mt-1 text-sm text-slate-600">
                {c.role === 'student' ? t('cardStudent') : c.role === 'parent' ? t('cardParent') : t('cardTeacher')}
              </div>
              <div className="mt-auto pt-3 font-mono text-[11px] text-slate-500">{link(c.code).replace(/^https?:\/\//, '')}</div>
            </div>
            {qr[c.code] ? <img src={qr[c.code]} alt="" className="h-32 w-32 shrink-0 rounded-lg" /> : <div className="h-32 w-32 shrink-0 animate-pulse rounded-lg bg-slate-100" />}
          </div>
        ))}
      </div>
    </div>,
    document.body,
  )
}
