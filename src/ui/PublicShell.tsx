import { useEffect, useId, useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { hashId } from '../lib/urls'

export { hashId } from '../lib/urls'

/** The Academy World mark: the favicon's schoolhouse on an orange tile, drawn as SVG (crisp at any size). */
export function Logo({ size = 36 }: { size?: number }) {
  // Each logo on a page needs its own gradient id (two logos sharing one id break when one is hidden).
  const grad = `aw-tile-${useId().replace(/:/g, '')}`
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0 drop-shadow-[0_4px_10px_rgba(249,115,22,0.35)]">
      <defs>
        <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="1" stopColor="#ea580c" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${grad})`} />
      <path d="M32 12 12 26h40z" fill="#fff" />
      <rect x="16" y="26" width="32" height="24" fill="#fff" />
      <rect x="28" y="36" width="8" height="14" rx="1.5" fill="#ea580c" />
      <rect x="19.5" y="30" width="6" height="6" rx="1" fill="#fdba74" />
      <rect x="38.5" y="30" width="6" height="6" rx="1" fill="#fdba74" />
      <circle cx="32" cy="21" r="2.6" fill="#ea580c" />
    </svg>
  )
}

/**
 * Public pages (landing, pricing, privacy, how it was built) scroll the document itself, not an inner box:
 * on iPhone that lets Safari shrink its toolbars, tap-the-clock scrolls to the top, and the page bounces naturally.
 * The 3D campus keeps the fixed, non-bouncing layout.
 */
export function useDocumentScroll(bg = '#fbf9f5') {
  useEffect(() => {
    const html = document.documentElement
    html.classList.add('doc-scroll')
    const prev = document.body.style.background
    document.body.style.background = bg
    const meta = document.querySelector('meta[name=theme-color]')
    const prevTheme = meta?.getAttribute('content')
    meta?.setAttribute('content', bg)
    // A link like /#demo or /pricing#roi: the browser tried to jump before the page could scroll (the class above
    // only now makes it scrollable), so jump to the section here, and again as images above it load and shift it.
    // scroll-padding-top in index.css keeps it clear of the sticky header.
    const timers: number[] = []
    const id = hashId(location.hash)
    let stop = () => {}
    if (id) {
      let userScrolled = false
      stop = () => { userScrolled = true }
      window.addEventListener('wheel', stop, { passive: true, once: true })
      window.addEventListener('touchstart', stop, { passive: true, once: true })
      window.addEventListener('keydown', stop, { once: true })
      for (const delay of [0, 150, 500, 1200]) {
        timers.push(window.setTimeout(() => {
          if (userScrolled || hashId(location.hash) !== id) return
          document.getElementById(id)?.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' })
        }, delay))
      }
      timers.push(window.setTimeout(() => {
        window.removeEventListener('wheel', stop)
        window.removeEventListener('touchstart', stop)
        window.removeEventListener('keydown', stop)
      }, 1500))
    }
    return () => {
      timers.forEach((t) => clearTimeout(t))
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
      window.removeEventListener('keydown', stop)
      html.classList.remove('doc-scroll')
      document.body.style.background = prev
      if (prevTheme) meta?.setAttribute('content', prevTheme)
    }
  }, [bg])
}

/** Each public page has its own browser-tab title (bookmarks, history and search results tell them apart). */
export function usePageTitle(en: string, ko: string) {
  const { lang } = useT()
  const title = lang === 'ko' ? ko : en
  useEffect(() => {
    const prev = document.title
    document.title = title
    return () => { document.title = prev }
  }, [title])
}

type NavItem = { href: string; label: string; testId?: string }

/** Sticky top bar: logo + name on every screen size, a few links, language, and one call to action. */
export function PublicHeader({ dark = false, extra, cta }: { dark?: boolean; extra?: ReactNode; cta?: ReactNode }) {
  const { t, toggle, lang } = useT()
  const [scrolled, setScrolled] = useState(false)
  const [menu, setMenu] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    const onDown = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-public-menu]')) setMenu(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown) }
  }, [menu])
  const mobileLinks: NavItem[] = [
    { href: '/#how', label: lang === 'ko' ? '기능' : 'Product' },
    { href: '/#demo', label: lang === 'ko' ? '라이브 데모' : 'Live demo' },
    { href: '/pricing', label: t('pricing') },
    { href: '/built', label: lang === 'ko' ? '만든 과정' : 'How it was built' },
    { href: '/privacy', label: lang === 'ko' ? '개인정보 처리방침' : 'Privacy' },
    { href: '/terms', label: lang === 'ko' ? '이용약관' : 'Terms' },
    { href: '/contact', label: lang === 'ko' ? '문의하기' : 'Contact' },
  ]
  const links: NavItem[] = [
    { href: '/#how', label: lang === 'ko' ? '기능' : 'Product' },
    { href: '/pricing', label: t('pricing') },
    { href: '/built', label: lang === 'ko' ? '만든 과정' : 'How it was built' },
  ]
  const fg = dark ? 'text-white' : 'text-slate-900'
  const muted = dark ? 'text-slate-300 hover:text-white hover:bg-white/10' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-900/5'
  return (
    <header className={`sticky top-0 z-30 pt-[env(safe-area-inset-top)] transition-colors ${scrolled ? (dark ? 'bg-[#0f1430]/85 shadow-[0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl' : 'bg-[#fbf9f5]/85 shadow-[0_1px_0_rgba(15,23,42,0.06)] backdrop-blur-xl') : 'bg-transparent'}`}>
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1 px-4 max-[380px]:px-3 sm:h-16 sm:gap-2 sm:px-6 [&_a]:whitespace-nowrap [&_button]:whitespace-nowrap">
        <a data-testid="back-home" href="/" className={`flex min-w-0 items-center gap-2.5 text-[17px] font-extrabold tracking-tight max-[380px]:gap-2 max-[380px]:text-[15px] ${fg}`}>
          <Logo size={32} />
          <span className="truncate">Academy World</span>
        </a>
        <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {links.map((l, i) => (
            <a key={l.href} href={l.href} className={`hidden rounded-lg px-3 py-2 text-sm font-semibold ${i === links.length - 1 ? 'lg:inline-block' : 'md:inline-block'} ${muted}`}>{l.label}</a>
          ))}
          {extra}
          <button data-testid="lang-toggle" onClick={toggle} lang={lang === 'en' ? 'ko' : 'en'}
            className={`rounded-lg px-2.5 py-2 text-sm font-semibold max-[380px]:px-2 ${muted}`}>
            {lang === 'en' ? '한국어' : 'English'}
          </button>
          {cta}
          {/* Phones: one menu button keeps Product, Pricing, How it was built and the legal pages reachable. */}
          <div data-public-menu className="relative lg:hidden">
            <button data-testid="public-menu" aria-label={t('menu')} aria-expanded={menu} onClick={() => setMenu(!menu)}
              className={`rounded-lg px-2.5 py-2 text-base font-bold ${muted}`}>☰</button>
            {menu && (
              <div data-testid="public-menu-list" className={`absolute right-0 top-11 z-40 max-h-[calc(100dvh-4.5rem)] w-56 overflow-y-auto overscroll-contain rounded-2xl shadow-xl ring-1 ${dark ? 'bg-[#131a3d] text-white ring-white/15' : 'bg-white text-slate-800 ring-slate-900/10'}`}>
                {mobileLinks.map((l) => (
                  <a key={l.href} href={l.href} onClick={() => setMenu(false)} className={`block px-4 py-3 text-sm font-semibold ${dark ? 'hover:bg-white/10' : 'hover:bg-slate-50'}`}>{l.label}</a>
                ))}
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  )
}

/** Footer shared by every public page. */
export function PublicFooter({ dark = false }: { dark?: boolean }) {
  const { lang } = useT()
  const ko = lang === 'ko'
  const muted = dark ? 'text-slate-400' : 'text-slate-500'
  const link = dark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-slate-900'
  return (
    <footer className={`border-t pb-[calc(2rem+env(safe-area-inset-bottom))] pt-10 ${dark ? 'border-white/10' : 'border-slate-900/5'}`}>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className={`flex items-center gap-2.5 font-extrabold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}><Logo size={28} /> Academy World</div>
          <p className={`mt-3 max-w-sm text-sm leading-relaxed ${muted}`}>
            {ko
              ? '영어 학원을 위한 AI 말하기 선생님, AI 안내 데스크, 주간 학부모 리포트. 모든 AI 캐릭터는 항상 AI로 표시돼요.'
              : 'AI speaking lessons, an AI front desk and weekly parent reports for English academies. Every AI character is always labelled as AI.'}
          </p>
          <p className={`mt-3 text-xs ${muted}`}>© 2026 Subbins LLC · {ko ? '데모에는 실제 학생 정보가 없어요.' : 'The demo uses made-up students only.'}</p>
        </div>
        <div className="text-sm">
          <div className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{ko ? '제품' : 'Product'}</div>
          <ul className="mt-3 space-y-2">
            <li><a className={link} href="/#demo">{ko ? '라이브 데모' : 'Live demo'}</a></li>
            <li><a className={link} href="/#how">{ko ? '기능' : 'What it does'}</a></li>
            {/* Not called "Pricing": the header already has that link, and the checks look it up by name. */}
            <li><a className={link} href="/pricing#roi">{ko ? '비용 대비 효과 계산' : 'Does it pay for itself?'}</a></li>
          </ul>
        </div>
        <div className="text-sm">
          <div className={`font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>{ko ? '신뢰' : 'Trust'}</div>
          <ul className="mt-3 space-y-2">
            <li><a className={link} href="/privacy">{ko ? '개인정보 처리방침' : 'Privacy'}</a></li>
            <li><a className={link} href="/terms">{ko ? '이용약관' : 'Terms'}</a></li>
            <li><a className={link} href="/contact">{ko ? '문의하기' : 'Contact'}</a></li>
            <li><a className={link} href="/built">{ko ? '만든 과정 (Fireworks Nexus의 Claude Code)' : 'How it was built (Claude Code on Fireworks Nexus)'}</a></li>
          </ul>
        </div>
      </div>
    </footer>
  )
}
