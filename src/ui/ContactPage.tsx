import { httpsCallable } from 'firebase/functions'
import { useState } from 'react'
import { friendlyError } from '../lib/errors'
import { auth, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { PublicFooter, PublicHeader, useDocumentScroll, usePageTitle } from './PublicShell'

const contactUs = httpsCallable<object, { ok: boolean }>(functions, 'contactUs')
const TOPICS = ['pilot', 'ceiling', 'data', 'billing', 'other'] as const
type Topic = (typeof TOPICS)[number]

const TEXT = {
  en: {
    title: 'Talk to us',
    sub: 'Questions about a pilot, a bigger AI allowance, student data or anything else. We reply by email.',
    name: 'Your name', email: 'Your email (we reply here)', academy: 'Academy (optional)', message: 'Your message', topic: 'About',
    topics: { pilot: 'Starting a pilot', ceiling: 'A bigger monthly AI allowance', data: 'Student data or privacy', billing: 'Price and billing', other: 'Something else' } as Record<Topic, string>,
    send: 'Send message', sending: 'Sending…',
    done: 'Thank you. Your message reached us, and we’ll reply to your email.', again: 'Send another message',
    note: 'Students and parents: for lessons, reports or invoices, please ask your academy first.',
  },
  ko: {
    title: '문의하기',
    sub: '파일럿, 더 큰 AI 사용 한도, 학생 데이터 등 무엇이든 물어보세요. 이메일로 답해 드려요.',
    name: '이름', email: '이메일 (여기로 답장해 드려요)', academy: '학원 이름 (선택)', message: '메시지', topic: '주제',
    topics: { pilot: '파일럿 시작', ceiling: '월 AI 사용 한도 늘리기', data: '학생 데이터·개인정보', billing: '요금과 결제', other: '기타' } as Record<Topic, string>,
    send: '보내기', sending: '보내는 중…',
    done: '감사합니다. 메시지가 잘 도착했어요. 이메일로 답해 드릴게요.', again: '다른 메시지 보내기',
    note: '학생·학부모님: 수업, 리포트, 청구서 문의는 먼저 다니는 학원에 해 주세요.',
  },
}

/** /contact: reach Subbins LLC (stored for the team; nothing is emailed from the app). */
export function ContactPage() {
  useDocumentScroll('#fbf9f5')
  usePageTitle('Contact · Academy World', '문의 · 아카데미 월드')
  const { t, lang } = useT()
  const c = TEXT[lang === 'ko' ? 'ko' : 'en']
  const q = new URLSearchParams(location.search).get('topic')
  const [f, setF] = useState({ name: '', email: auth.currentUser?.email ?? '', academy: '', topic: ((TOPICS as readonly string[]).includes(q ?? '') ? q : 'pilot') as Topic, message: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) && f.message.trim().length >= 5
  const send = async () => {
    setBusy(true)
    setErr(null)
    try {
      await contactUs({ ...f, lang })
      setSent(true)
      setF({ ...f, message: '' })
    } catch (e) {
      setErr(friendlyError(e, t))
    } finally {
      setBusy(false)
    }
  }
  const field = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-orange-400'
  const label = 'block text-sm font-semibold text-slate-700'
  return (
    <div data-testid="contact-page" className="min-h-full bg-[#fbf9f5] text-slate-800 antialiased">
      <PublicHeader />
      <div className="mx-auto max-w-xl px-5 pb-16 pt-8 sm:px-6 md:pt-12">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.title}</h1>
        <p className="mt-2 text-slate-600">{c.sub}</p>
        {sent ? (
          <div data-testid="contact-done" role="status" className="mt-6 rounded-2xl bg-emerald-50 p-5 text-emerald-900 ring-1 ring-emerald-200">
            <p className="font-semibold">{c.done}</p>
            <button onClick={() => setSent(false)} className="mt-3 text-sm font-semibold underline">{c.again}</button>
          </div>
        ) : (
          <form data-testid="contact-form" onSubmit={(e) => (e.preventDefault(), ok && !busy && void send())} className="mt-6 space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-900/[0.06]">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>{c.name}<input data-testid="contact-name" autoComplete="name" className={`${field} mt-1`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className={label}>{c.email}<input data-testid="contact-email" type="email" inputMode="email" autoComplete="email" required className={`${field} mt-1`} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>{c.academy}<input data-testid="contact-academy" autoComplete="organization" className={`${field} mt-1`} value={f.academy} onChange={(e) => setF({ ...f, academy: e.target.value })} /></label>
              <label className={label}>{c.topic}
                <select data-testid="contact-topic" className={`${field} mt-1`} value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value as Topic })}>
                  {TOPICS.map((k) => <option key={k} value={k}>{c.topics[k]}</option>)}
                </select>
              </label>
            </div>
            <label className={label}>{c.message}<textarea data-testid="contact-message" rows={5} maxLength={2000} className={`${field} mt-1 resize-y`} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label>
            {err && <div data-testid="contact-error" role="alert" className="text-sm text-red-600">{err}</div>}
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500">{c.note}</p>
              <button data-testid="contact-send" disabled={!ok || busy} className="shrink-0 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? c.sending : c.send}</button>
            </div>
          </form>
        )}
      </div>
      <PublicFooter />
    </div>
  )
}
