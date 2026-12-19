import { useT } from '../lib/i18n'
import { PublicFooter, PublicHeader, usePageTitle } from './PublicShell'

/** Any address that isn't a page: say so in both languages and offer the way home (never the landing page in disguise). */
export function NotFound() {
  const { lang } = useT()
  const ko = lang === 'ko'
  usePageTitle('Page not found · Academy World', '페이지를 찾을 수 없어요 · 아카데미 월드')
  return (
    <div className="flex min-h-full flex-col bg-slate-50">
      <PublicHeader />
      <main id="main" data-testid="not-found" className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="text-4xl" aria-hidden="true">🧭</div>
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900">{ko ? '페이지를 찾을 수 없어요' : 'Page not found'}</h1>
        <p className="mt-2 text-slate-600">{ko ? '주소가 바뀌었거나 잘못 입력되었을 수 있어요.' : 'The address may have changed or been mistyped.'}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <a href="/" data-testid="not-found-home" className="rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white hover:bg-orange-600">{ko ? '홈으로' : 'Home'}</a>
          <a href="/pricing" className="rounded-xl bg-white px-5 py-2.5 font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">{ko ? '요금' : 'Pricing'}</a>
          <a href="/contact" className="rounded-xl bg-white px-5 py-2.5 font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100">{ko ? '문의하기' : 'Contact'}</a>
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}
