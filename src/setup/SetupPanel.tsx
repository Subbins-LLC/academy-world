import { InviteCards, type InviteCard } from './InviteCards'
import { LaunchChecklist, useLaunchSteps, type LaunchStepId } from './LaunchChecklist'
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useRef, useState } from 'react'
import { effectiveCurrency, useAcademy } from '../lib/academy'
import { db, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { friendlyError } from '../lib/errors'
import { TEACHERS } from '../../functions/src/teachers'
import { LEVELS, levelName } from '../../functions/src/levels'
import { timeZones } from '../../functions/src/kst'
import { useSession } from '../lib/session'
import { PrivacySafety } from './PrivacySafety'
import { CSV_MAX_ROWS, isClockTime, parseCsv, type PersonIn } from './csv'

type Doc = DocumentData & { id: string }
interface PersonOut { role: string; name: string; code: string; error?: string }

const addPeopleFn = httpsCallable<{ people: PersonIn[] }, { people: PersonOut[] }>(functions, 'addPeople')
const reissueFn = httpsCallable<{ code: string }, { code: string; signedOut: number; failedSignOut?: number }>(functions, 'reissueInvite')

export const TEACHER_LOOKS = [
  { id: 'ms-kim', label: 'Long dark hair, navy outfit' },
  { id: 'teacher-b', label: 'Hair in buns, burgundy outfit' },
]
// The AI teacher's voice: ElevenLabs pre-made voices (the main voice provider since Dec 15).
// An academy still on an older Google voice name keeps working: the server uses the teacher's own ElevenLabs voice.
export const TEACHER_VOICES: { id: string; label: string }[] = [
  { id: 'cgSgspJ2msm6clMCkdW9', label: 'Jessica · playful, bright (default)' },
  { id: 'hpp4J3VqNfWAUOO0d1Us', label: 'Bella · bright, warm' },
  { id: 'FGY2WhTYpPnrIDTdsKH5', label: 'Laura · enthusiastic, quirky' },
  { id: 'XrExE9yKIg1WjnnlVkGX', label: 'Matilda · upbeat, professional' },
  { id: 'Xb7hH8MSUJpSbSDYk0k2', label: 'Alice · clear educator (British)' },
  { id: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah · reassuring, confident' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', label: 'Lily · velvety (British)' },
  { id: 'iP95p4xoKVk53GoZ742B', label: 'Chris · charming, down-to-earth' },
  { id: 'cjVigY5qzO86Huf0OWal', label: 'Eric · smooth, trustworthy' },
]
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const inviteLink = (code: string) => `${location.origin}/join/${code}`

/** Academy setup for the owner (SPEC Phase 9): settings, classes, people and invite links. */
export function SetupPanel({ onClose, onOpenUnits }: { onClose: () => void; onOpenUnits: () => void }) {
  const { t } = useT()
  const [tab, setTab] = useState<'settings' | 'classes' | 'people' | 'privacy'>('settings')
  const steps = useLaunchSteps()
  const academy = useAcademy()
  const go = (id: LaunchStepId) => (id === 'unit' ? onOpenUnits() : setTab(id === 'teacher' ? 'settings' : id === 'class' ? 'classes' : 'people'))
  return (
    <div data-testid="setup-panel" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 flex flex-col overflow-hidden rounded-2xl bg-slate-50 text-slate-800 shadow-2xl">
      <div className="flex items-center justify-between border-b bg-white px-4 py-3">
        <div className="text-xl font-extrabold">⚙️ {t('academySetup')}</div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      {/* The tab row scrolls on a narrow screen: an edge fade + a bigger scroll area make that discoverable. */}
      <div className="relative">
      <div className="flex gap-1.5 overflow-x-auto border-b bg-white px-4 py-2">
        {(['settings', 'classes', 'people', 'privacy'] as const).map((k) => (
          <button key={k} data-testid={`setup-tab-${k}`} onClick={() => setTab(k)} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold ${tab === k ? 'bg-slate-800 text-white' : 'bg-slate-100'}`}>
            {t(`setup.${k}`)}
          </button>
        ))}
        <span aria-hidden="true" className="pointer-events-none sticky right-0 ml-1 rounded-full bg-gradient-to-l from-white via-white/80 to-transparent py-1 pl-6 pr-1 text-slate-400">›</span>
      </div>
      </div>
      {academy.demoLocked && <DemoLockedNote />}
      {steps && <LaunchChecklist steps={steps} onGo={go} />}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === 'settings' && <Settings />}
        {tab === 'classes' && <Classes />}
        {tab === 'people' && <People />}
        {tab === 'privacy' && <PrivacySafety />}
      </div>
    </div>
  )
}

/** In the shared demo: a real way to a fresh pilot sign-up (leave the demo login first, then open the sheet). */
function DemoLockedNote() {
  const { t } = useT()
  const { leave } = useSession()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const start = async () => {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      await leave()
      location.assign('/?start=1')
    } catch (e) {
      setErr(friendlyError(e, t))
      setBusy(false)
    }
  }
  return (
    <div data-testid="demo-locked-note" className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
      🔒 {t('demoLockedNote')}{' '}
      <button data-testid="demo-start-pilot" disabled={busy} aria-busy={busy} onClick={() => void start()} className="font-semibold underline disabled:opacity-60">{busy ? t('loading') : t('startPilot')}</button>
      {err && <span role="alert" className="ml-2 text-red-700">{err} <button className="underline" onClick={() => void start()}>{t('tryAgain')}</button></span>}
    </div>
  )
}

function Settings() {
  const { t } = useT()
  const a = useAcademy()
  const [f, setFState] = useState(a)
  const [saved, setSaved] = useState(false)
  // The form follows the academy's live data only while the owner has no unsaved edits: an update arriving mid-edit
  // (e.g. the saved-at timestamp landing a moment after a save) must never wipe what they just typed.
  const dirty = useRef(false)
  const setF = (v: typeof f) => {
    dirty.current = true
    setFState(v)
  }
  useEffect(() => {
    if (!dirty.current) setFState(a)
  }, [a])
  const save = async () => {
    if (!a.academyId) return
    dirty.current = false
    // Field-by-field, so settings this form doesn't show (e.g. the AI cap) are kept.
    await updateDoc(doc(db, 'academies', a.academyId), {
      name: f.name.trim() || a.name,
      'settings.teacherName': f.teacherName.trim() || 'Ms. Kim',
      'settings.teacherNameKo': f.teacherNameKo.trim() || f.teacherName.trim(),
      'settings.teacherLook': f.teacherLook,
      'settings.teacherVoice': f.teacherVoice,
      'settings.lessonLength': f.lessonLength,
      'settings.color': f.color,
      'settings.savedAt': serverTimestamp(), // the launch checklist's "Name your AI teacher" step
      'settings.dailyPracticeLimit': Math.max(0, Math.floor(Number(f.dailyPracticeLimit) || 0)),
      'settings.showPracticeBoard': f.showPracticeBoard !== false,
      'settings.timezone': f.timezone || 'Asia/Seoul',
      // Academy facts for the front desk and billing. Blank = not set (the AI staff say they don't know).
      'settings.tuitionMonthly': Number(f.tuitionMonthly) > 0 ? Math.round(Number(f.tuitionMonthly)) : null,
      // The currency shown in the form (the owner's choice, or the academy's effective default): never a different
      // fallback, so saving a name or a time zone can't silently change the academy's currency.
      'settings.currency': effectiveCurrency(f),
      'settings.lessonMinutes': Number(f.lessonMinutes) > 0 ? Math.round(Number(f.lessonMinutes)) : null,
      'settings.ageRange': (f.ageRange ?? '').trim(),
      'settings.trialPolicy': (f.trialPolicy ?? '').trim(),
    })
    setSaved(true)
  }
  const [saveErr, setSaveErr] = useState(false)
  const saveSafe = async () => {
    setSaveErr(false)
    try { await save() } catch (e) { console.error(e); setSaveErr(true) }
  }
  const field = 'w-full rounded-lg border border-slate-300 px-2 py-1.5 text-base outline-none focus:border-orange-400'
  return (
    <div className="grid max-w-2xl gap-3 rounded-xl bg-white p-4 text-sm shadow-sm md:grid-cols-2">
      <label className="font-semibold">{t('academyName')}<input data-testid="set-name" className={field} value={f.name} onChange={(e) => (setF({ ...f, name: e.target.value }), setSaved(false))} /></label>
      <label className="font-semibold">{t('academyColor')}<input data-testid="set-color" type="color" className="h-9 w-full rounded-lg border" value={f.color} onChange={(e) => (setF({ ...f, color: e.target.value }), setSaved(false))} /></label>
      <label className="font-semibold">{t('lessonLength')}
        <select data-testid="set-length" className={field} value={f.lessonLength} onChange={(e) => (setF({ ...f, lessonLength: e.target.value as typeof f.lessonLength }), setSaved(false))}>
          <option value="short">{t('lengthShort')}</option><option value="normal">{t('lengthNormal')}</option><option value="long">{t('lengthLong')}</option>
        </select>
      </label>
      <div />
      <label className="font-semibold">{t('aiTeacherName')}<input data-testid="set-teacher-name" className={field} value={f.teacherName} onChange={(e) => (setF({ ...f, teacherName: e.target.value }), setSaved(false))} /></label>
      <label className="font-semibold">{t('aiTeacherNameKo')}<input data-testid="set-teacher-name-ko" className={field} value={f.teacherNameKo} onChange={(e) => (setF({ ...f, teacherNameKo: e.target.value }), setSaved(false))} /></label>
      <label className="font-semibold">{t('aiTeacherLook')}
        <select data-testid="set-look" className={field} value={f.teacherLook} onChange={(e) => (setF({ ...f, teacherLook: e.target.value }), setSaved(false))}>
          {TEACHER_LOOKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </label>
      <label className="font-semibold">{t('aiTeacherVoice')}
        <select data-testid="set-voice" className={field} value={f.teacherVoice} onChange={(e) => (setF({ ...f, teacherVoice: e.target.value }), setSaved(false))}>
          {!TEACHER_VOICES.some((v) => v.id === f.teacherVoice) && <option value={f.teacherVoice}>{TEACHER_VOICES[0].label}</option>}
          {TEACHER_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
      </label>
      <label className="font-semibold">{t('dailyLimit')}<input data-testid="set-daily-limit" type="number" min={0} className={field} value={f.dailyPracticeLimit ?? 0} onChange={(e) => (setF({ ...f, dailyPracticeLimit: Number(e.target.value) }), setSaved(false))} /></label>
      <label className="font-semibold">{t('timeZone')}
        <select data-testid="set-timezone" className={field} value={f.timezone} onChange={(e) => (setF({ ...f, timezone: e.target.value }), setSaved(false))}>
          {[...new Set([f.timezone, ...timeZones()])].map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
        </select>
        <span className="block pt-1 text-xs font-normal text-slate-500">{t('timeZoneHint')}</span>
      </label>
      <label className="flex items-center gap-2 font-semibold">
        <input data-testid="set-practice-board" type="checkbox" checked={f.showPracticeBoard !== false} onChange={(e) => (setF({ ...f, showPracticeBoard: e.target.checked }), setSaved(false))} />
        {t('showPracticeBoard')}
      </label>
      <label className="font-semibold">{t('tuitionMonthly')}
        <input data-testid="set-tuition" type="number" min={0} step={1} className={field} value={f.tuitionMonthly ?? ''} placeholder={t('tuitionMonthlyHint')} onChange={(e) => (setF({ ...f, tuitionMonthly: e.target.value === '' ? undefined : Number(e.target.value) }), setSaved(false))} />
        <span className="block pt-1 text-xs font-normal text-slate-500">{t('tuitionMonthlyHint')}</span>
      </label>
      <label className="font-semibold">{t('currency')}
        <select data-testid="set-currency" className={field} value={effectiveCurrency(f)} onChange={(e) => (setF({ ...f, currency: e.target.value }), setSaved(false))}>
          {['KRW', 'USD', 'JPY', 'CNY', 'EUR', 'GBP', 'AUD', 'CAD'].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="font-semibold">{t('classMinutes')}
        <input data-testid="set-minutes" type="number" min={0} step={5} className={field} value={f.lessonMinutes ?? ''} onChange={(e) => (setF({ ...f, lessonMinutes: e.target.value === '' ? undefined : Number(e.target.value) }), setSaved(false))} />
      </label>
      <label className="font-semibold">{t('ageRange')}
        <input data-testid="set-ages" className={field} value={f.ageRange ?? ''} onChange={(e) => (setF({ ...f, ageRange: e.target.value }), setSaved(false))} placeholder="7 to 14" />
      </label>
      <label className="font-semibold md:col-span-2">{t('trialPolicy')}
        <input data-testid="set-trial" className={field} value={f.trialPolicy ?? ''} onChange={(e) => (setF({ ...f, trialPolicy: e.target.value }), setSaved(false))} placeholder="free 50-minute trial class" />
      </label>
      <div className="flex items-center gap-3 md:col-span-2">
        <button data-testid="set-save" onClick={() => void saveSafe()} disabled={a.demoLocked} className="rounded-lg bg-orange-500 px-4 py-2 font-bold text-white disabled:opacity-50">{t('save')}</button>
        {saved && <span data-testid="set-saved" className="text-emerald-700">{t('saved')}</span>}
        {saveErr && <span role="alert" className="text-red-700">{t('sendFailed')}</span>}
        <span className="text-xs text-slate-500">{t('aiLabelNote')}</span>
      </div>
    </div>
  )
}

function Classes() {
  const { t, lang } = useT()
  const locked = useAcademy().demoLocked === true
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const [classes, setClasses] = useState<Doc[]>([])
  const [clsErr, setClsErr] = useState<string | null>(null)
  const lessonMinutes = useAcademy().lessonMinutes
  const [f, setF] = useState({ name: '', level: 'A1', days: [1, 3] as number[], time: '16:00', aiTeacherId: 'ms-kim' })
  const timeOk = isClockTime(f.time)
  const dupName = classes.some((c) => String(c.name ?? '').trim().toLowerCase() === f.name.trim().toLowerCase())
  useEffect(() => {
    if (!a) return
    return onSnapshot(query(collection(db, 'classes'), where('academyId', '==', a)), (s) => setClasses(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { console.error(e); setClsErr(t('loadFailed')) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a])
  const add = async () => {
    if (!f.name.trim() || f.days.length === 0 || !timeOk || dupName) return
    setClsErr(null)
    try {
      // One atomic batch: the class and all of its schedule entries are created together or not at all, so an
      // interrupted or failed write can never leave a class with no class days on the schedule.
      const ref = doc(collection(db, 'classes'))
      const batch = writeBatch(db)
      batch.set(ref, { academyId: a, name: f.name.trim(), level: f.level, days: f.days, time: f.time, aiTeacherId: f.aiTeacherId, currentUnitId: null, createdAt: serverTimestamp() })
      for (const day of f.days) batch.set(doc(collection(db, 'schedule')), { type: 'class', academyId: a, classId: ref.id, className: f.name.trim(), day, time: f.time, minutes: lessonMinutes && lessonMinutes > 0 ? lessonMinutes : 50 })
      await batch.commit()
      setF({ ...f, name: '' })
    } catch (e) {
      console.error(e)
      setClsErr(friendlyError(e, t))
    }
  }
  const setClassTeacher = async (id: string, aiTeacherId: string) => {
    setClsErr(null)
    try { await updateDoc(doc(db, 'classes', id), { aiTeacherId }) } catch (e) { console.error(e); setClsErr(friendlyError(e, t)) }
  }
  const field = 'rounded-lg border border-slate-300 px-2 py-1.5 text-base outline-none focus:border-orange-400'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl bg-white p-3 text-sm shadow-sm">
        <label className="font-semibold">{t('className')}<input data-testid="cls-name" className={`${field} block`} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Starfish" /></label>
        <label className="font-semibold">{t('level')}<select data-testid="cls-level" className={`${field} block`} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })}>{LEVELS.map((l) => <option key={l} value={l}>{levelName(l, lang)}</option>)}</select></label>
        <div className="font-semibold">{t('days')}<div className="flex gap-1">{DAYS.map((d, i) => (
          <button key={d} data-testid={`cls-day-${i}`} type="button" onClick={() => setF({ ...f, days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i].sort() })}
            className={`min-h-[32px] min-w-[32px] rounded px-1.5 py-1 text-xs ${f.days.includes(i) ? 'bg-slate-800 text-white' : 'bg-slate-100'}`}>{d}</button>
        ))}</div></div>
        <label className="font-semibold">{t('time')}<input data-testid="cls-time" type="time" className={`${field} block`} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></label>
        <label className="min-w-0 max-w-full font-semibold">{t('aiTeacher')}
          <select data-testid="cls-teacher" className={`${field} block w-full max-w-full`} value={f.aiTeacherId} onChange={(e) => setF({ ...f, aiTeacherId: e.target.value })}>
            {Object.values(TEACHERS).map((tch) => <option key={tch.id} value={tch.id}>{tch.name} — {tch.audience}</option>)}
          </select>
        </label>
        <button data-testid="cls-add" onClick={() => void add()} disabled={locked || !f.name.trim() || f.days.length === 0 || !timeOk || dupName} title={f.days.length === 0 ? t('pickADay') : !timeOk ? t('pickATime') : dupName ? t('classNameTaken') : undefined} className="rounded-lg bg-orange-500 px-4 py-2 font-bold text-white disabled:opacity-40">{t('addClass')}</button>
      </div>
      {(!timeOk || dupName) && f.name.trim() && <div data-testid="cls-hint" className="text-xs text-amber-800">{!timeOk ? t('pickATime') : t('classNameTaken')}</div>}
      {clsErr && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{clsErr}</div>}
      <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
        {classes.length === 0 && <div className="text-slate-400">{t('noClassesYet')}</div>}
        {classes.map((c) => (
          <div key={c.id} data-testid="cls-row" className="flex justify-between border-b border-slate-100 py-1.5 last:border-0">
            <span className="font-semibold">{c.name}</span>
            <span className="flex items-center gap-2 text-slate-500">{levelName(c.level, lang)} · {(c.days ?? []).map((d: number) => DAYS[d]).join(', ')} {c.time} ·
              <select data-testid="cls-row-teacher" aria-label={`${t('aiTeacher')}: ${c.name}`} value={c.aiTeacherId ?? 'ms-kim'}
                onChange={(e) => void setClassTeacher(c.id, e.target.value)}
                className="rounded border border-slate-200 bg-white px-1 py-0.5 text-base text-slate-700">
                {Object.values(TEACHERS).map((tch) => <option key={tch.id} value={tch.id}>{tch.name}</option>)}
              </select>
            </span>
          </div>
        ))}
        <div className="mt-2 text-xs text-slate-500">{t('unitsHint')}</div>
      </div>
    </div>
  )
}

function People() {
  const { t } = useT()
  const locked = useAcademy().demoLocked === true
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const [classes, setClasses] = useState<Doc[]>([])
  const [invites, setInvites] = useState<Doc[]>([])
  const [f, setF] = useState<PersonIn>({ role: 'student', name: '', classId: '' })
  const [csv, setCsv] = useState('')
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<PersonOut[]>([])
  const [sendErr, setSendErr] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [reissued, setReissued] = useState<{ code: string; failed: number } | null>(null)
  const [reissuing, setReissuing] = useState<string | null>(null)
  // A link that couldn't be copied stays on screen to select by hand.
  const [manual, setManual] = useState<string | null>(null)
  const [loadErr, setLoadErr] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  /** Copy a link; true only if the clipboard really took it. */
  const writeLink = async (code: string): Promise<boolean> => {
    try {
      if (!navigator.clipboard?.writeText) return false
      await navigator.clipboard.writeText(inviteLink(code))
      return true
    } catch {
      return false
    }
  }
  // A family lost the device they joined on: a new link for the same person, and the old device is signed out.
  // Making the link and copying it are separate steps: a copy that fails never makes another new link.
  const reissue = async (i: Doc) => {
    if (reissuing) return
    if (!window.confirm(t('reissueConfirm').replace('{name}', String(i.name ?? '')))) return
    setSendErr(null)
    setReissuing(i.id)
    try {
      const r = (await reissueFn({ code: i.id })).data
      setReissued({ code: r.code, failed: r.failedSignOut ?? 0 })
      if (await writeLink(r.code)) (setCopied(r.code), setManual(null))
      else (setCopied(null), setManual(r.code))
    } catch (e) {
      console.error(e)
      setSendErr(friendlyError(e, t))
    } finally {
      setReissuing(null)
    }
  }
  useEffect(() => {
    if (!a) return
    setLoadErr(false)
    const onErr = (e: unknown) => { console.error(e); setLoadErr(true) }
    const u1 = onSnapshot(query(collection(db, 'classes'), where('academyId', '==', a)), (s) => setClasses(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr)
    const u2 = onSnapshot(query(collection(db, 'invites'), where('academyId', '==', a)), (s) => setInvites(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr)
    return () => (u1(), u2())
  }, [a, loadTry])
  const send = async (people: PersonIn[]) => {
    if (!people.length) return
    setBusy(true)
    setSendErr(null)
    try {
      setLast((await addPeopleFn({ people })).data.people)
      setF({ ...f, name: '', children: [] })
      setCsv('')
    } catch (e) {
      console.error(e)
      setSendErr(friendlyError(e, t))
    } finally {
      setBusy(false)
    }
  }
  const [cards, setCards] = useState<InviteCard[] | null>(null)
  const copy = async (code: string) => {
    if (await writeLink(code)) (setCopied(code), setManual(null))
    else (setCopied(null), setManual(code))
  }
  const [csvErrors, setCsvErrors] = useState<string[]>([])
  const importCsv = () => {
    const { people, errors } = parseCsv(csv)
    const why = { role: t('csvBadRole'), name: t('csvNoName'), tooMany: t('csvTooMany').replace('{n}', String(CSV_MAX_ROWS)) }
    setCsvErrors(errors.map((e) => `${t('csvLine')} ${e.line}: ${why[e.why]} (${e.text.slice(0, 60)})`))
    // Nothing is sent while any line is wrong: fix the lines and import again (no half-imported list).
    if (errors.length === 0) void send(people)
  }
  const field = 'rounded-lg border border-slate-300 px-2 py-1.5 text-base outline-none focus:border-orange-400'
  // Replaced links are gone from the list: only each person's current link is shown.
  const sorted = [...invites].filter((i) => !i.replacedBy).sort((x, y) => (y.createdAt?.toMillis?.() ?? 0) - (x.createdAt?.toMillis?.() ?? 0))
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="space-y-3">
        <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
          <div className="mb-2 font-bold">{t('addPerson')}</div>
          <div className="flex flex-wrap items-end gap-2">
            <select data-testid="pp-role" aria-label={t('role')} className={field} value={f.role} onChange={(e) => setF({ role: e.target.value as PersonIn['role'], name: f.name, classId: '', children: [] })}>
              <option value="student">{t('role.student')}</option><option value="parent">{t('role.parent')}</option><option value="teacher">{t('role.teacher-admin')}</option>
            </select>
            <input data-testid="pp-name" className={`${field} flex-1`} placeholder={t('fullName')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            {f.role === 'student' && (
              <select data-testid="pp-class" aria-label={t('pickClass')} className={field} value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}>
                <option value="">{t('pickClass')}</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            {f.role === 'parent' && <input className={field} placeholder={t('childName')} title={t('inviteChildHint')} value={(f.children ?? []).join(';')} onChange={(e) => setF({ ...f, children: e.target.value.split(';') })} />}
            <button data-testid="pp-add" disabled={locked || busy || !f.name.trim()} onClick={() => void send([{ ...f, name: f.name.trim(), ...(f.children ? { children: f.children.map((x) => x.trim()).filter(Boolean) } : {}) }])} className="rounded-lg bg-orange-500 px-4 py-2 font-bold text-white disabled:opacity-40">{t('add')}</button>
          </div>
        </div>
        <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
          <div className="mb-1 font-bold">{t('importCsv')}</div>
          <div className="mb-1 text-xs text-slate-500">{t('csvHelp')}</div>
          <textarea data-testid="pp-csv" rows={5} className={`${field} w-full font-mono text-base sm:text-xs`} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'student, Jiho Kim, Starfish\nparent, Minji Kim, Jiho Kim\nteacher, Mr. Lee'} />
          <button data-testid="pp-import" disabled={locked || busy || !csv.trim()} onClick={importCsv} className="mt-1 rounded-lg bg-slate-800 px-4 py-2 font-bold text-white disabled:opacity-40">{t('import')}</button>
        </div>
        {csvErrors.length > 0 && (
          <div data-testid="csv-errors" role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
            <div className="font-semibold">{t('csvFix')}</div>
            <ul className="mt-1 list-disc pl-4">{csvErrors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}
        {loadErr && <div role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{t('loadFailed')} <button className="font-semibold underline" onClick={() => setLoadTry((n) => n + 1)}>{t('tryAgain')}</button></div>}
        {sendErr && <div role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-800">{sendErr}</div>}
        {last.some((p) => p.error) && <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{last.filter((p) => p.error).map((p) => `${p.name}: ${p.error}`).join(' · ')}</div>}
      </div>
      <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
        <div className="mb-1 flex items-center justify-between gap-2">
          <div className="font-bold">{t('inviteLinks')}</div>
          {sorted.some((i) => i.role === 'student' && !(i.acceptedUids ?? []).length) && (
            // Only links nobody has used yet: a joined student's card would only say "already used".
            <button data-testid="print-student-cards" onClick={() => setCards(sorted.filter((i) => i.role === 'student' && !(i.acceptedUids ?? []).length).map((i) => ({ code: i.id, name: i.name, role: i.role })))}
              className="rounded-lg bg-orange-500 px-2.5 py-1 text-xs font-bold text-white hover:bg-orange-600">
              {t('printAllCards')}
            </button>
          )}
        </div>
        <div className="mb-2 text-xs text-slate-500">{t('inviteHelp')}</div>
        {manual && (
          <div data-testid="pp-manual-link" role="status" className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
            {t('copyFailed')}
            <input readOnly value={inviteLink(manual)} onFocus={(e) => e.currentTarget.select()} aria-label={t('copyLink')} className="mt-1 block w-full rounded border border-amber-200 bg-white px-2 py-1 font-mono text-base sm:text-xs" />
          </div>
        )}
        {reissued && reissued.failed > 0 && (
          <div data-testid="pp-reissue-partial" role="alert" className="mb-2 rounded-lg bg-red-50 p-2 text-xs text-red-800">{t('reissuePartial')}</div>
        )}
        <div data-testid="invite-test-tip" className="mb-2 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">{t('inviteTestTip')}</div>
        {sorted.length === 0 && <div className="text-slate-400">—</div>}
        {sorted.map((i) => (
          <div key={i.id} data-testid="pp-invite" data-code={i.id} data-name={i.name} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 last:border-0">
            <span>
              <span className="font-semibold">{i.name}</span> <span className="text-xs text-slate-500">· {i.role === 'teacher-admin' ? t('role.teacher-admin') : t(`role.${i.role}` as 'role.student')}</span>
              {(i.acceptedUids ?? []).length > 0 && <span className="ml-1 rounded bg-emerald-100 px-1 text-[10px] font-bold text-emerald-800">{t('joined')}</span>}
              {reissued?.code === i.id && <span data-testid="pp-new-link" className="ml-1 rounded bg-orange-100 px-1 text-[10px] font-bold text-orange-800">{t('newLinkMade')}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <button data-testid="pp-copy" onClick={() => void copy(i.id)} title={inviteLink(i.id)} className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold hover:bg-slate-200">
                {copied === i.id ? `✓ ${t('copied')}` : `📋 ${t('copyLink')}`}
              </button>
              {(i.acceptedUids ?? []).length > 0 && (
                <button data-testid="pp-reissue" disabled={locked || !!reissuing} aria-busy={reissuing === i.id} onClick={() => void reissue(i)} title={t('reissueHint')} className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold hover:bg-slate-200 disabled:opacity-40">
                  🔁 {t('reissue')}
                </button>
              )}
              <button data-testid="pp-card" onClick={() => setCards([{ code: i.id, name: i.name, role: i.role }])} className="rounded bg-slate-100 px-2 py-1 text-xs font-semibold hover:bg-slate-200">
                🪪 {t('card')}
              </button>
            </span>
          </div>
        ))}
      </div>
      {cards && <InviteCards cards={cards} link={inviteLink} onClose={() => setCards(null)} />}
    </div>
  )
}
