import { friendlyError } from '../lib/errors'
import { collection, doc, onSnapshot, query, updateDoc, where, writeBatch, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useMemo, useState } from 'react'
import { db, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'
import { useSession } from '../lib/session'

type Doc = DocumentData & { id: string }
interface UnitForm { title: string; grammarName: string; explanation: string; examples: string; phrases: string; vocabulary: string; prompts: string }

const draftUnitFn = httpsCallable<{ classId: string; sourceText?: string; imageDataUrl?: string }, { unitId: string; ms: number }>(functions, 'draftUnit', { timeout: 90000 })

/** Phone photos are large: scale to at most 1600 px on the long side and re-encode as JPEG (well under the 4 MB cap). */
async function photoToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

const toForm = (u: Doc): UnitForm => ({
  title: u.title ?? '',
  grammarName: u.grammarPoint?.name ?? '',
  explanation: u.grammarPoint?.explanation ?? '',
  examples: (u.grammarPoint?.examples ?? []).join('\n'),
  phrases: (u.targetPhrases ?? []).join('\n'),
  vocabulary: (u.vocabulary ?? []).join(', '),
  prompts: (u.practicePrompts ?? []).join('\n'),
})
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

/** Weekly units (SPEC Phase 7): pick this week's unit per class, edit units, draft one with AI from pasted text or a photo of a page. */
/** onBack: shown when Weekly units was opened from Setup's launch checklist, so the owner can return to it. */
export function UnitsPanel({ onClose, onBack }: { onClose: () => void; onBack?: () => void }) {
  const { t, lang } = useT()
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const [classes, setClasses] = useState<Doc[]>([])
  const [units, setUnits] = useState<Doc[]>([])
  const [classId, setClassId] = useState<string | null>(null)
  const [unitId, setUnitId] = useState<string | null>(null)
  const [form, setForm] = useState<UnitForm | null>(null)
  const [source, setSource] = useState('')
  const [busy, setBusy] = useState<'draft' | 'photo' | 'save' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [msgErr, setMsgErr] = useState(false)
  const [loadErr, setLoadErr] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!a) return
    setLoadErr(false)
    const onErr = (e: unknown) => { console.error(e); setLoadErr(true) }
    const u1 = onSnapshot(query(collection(db, 'classes'), where('academyId', '==', a)), (s) => {
      const list: Doc[] = s.docs.map((d) => ({ id: d.id, ...d.data() }) as Doc).sort((x, y) => String(x.name).localeCompare(String(y.name)))
      setClasses(list)
      setClassId((cur) => cur ?? list[0]?.id ?? null)
    }, onErr)
    const u2 = onSnapshot(query(collection(db, 'units'), where('academyId', '==', a)), (s) => setUnits(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr)
    return () => (u1(), u2())
  }, [a, tick])

  const cls = classes.find((c) => c.id === classId)
  const classUnits = useMemo(() => units.filter((u) => u.classId === classId).sort((x, y) => (x.week ?? 0) - (y.week ?? 0)), [units, classId])
  const unit = units.find((u) => u.id === unitId)

  const open = (u: Doc) => {
    setUnitId(u.id)
    setForm(toForm(u))
    setMsg(null)
  }

  // Laptops and tablets: open this week's unit instead of an empty "pick a unit" pane (once per class).
  const [autoOpened, setAutoOpened] = useState<string | null>(null)
  useEffect(() => {
    if (!cls || autoOpened === cls.id || unitId || !window.matchMedia('(min-width: 768px)').matches) return
    const current = classUnits.find((u) => u.id === cls.currentUnitId) ?? classUnits[0]
    if (!current) return
    setAutoOpened(cls.id)
    open(current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cls, classUnits, unitId, autoOpened])

  const unitFields = () => (form ? {
    title: form.title.trim(),
    grammarPoint: { name: form.grammarName.trim(), explanation: form.explanation.trim(), examples: lines(form.examples) },
    targetPhrases: lines(form.phrases),
    vocabulary: form.vocabulary.split(',').map((x) => x.trim()).filter(Boolean),
    practicePrompts: lines(form.prompts),
  } : {})
  const save = async (patch: Record<string, unknown> = {}) => {
    if (!unit || !form) return false
    setBusy('save')
    setMsgErr(false)
    try {
      await updateDoc(doc(db, 'units', unit.id), { ...unitFields(), ...patch })
      setMsg(t('saved'))
      return true
    } catch (e) {
      console.error(e)
      setMsgErr(true)
      setMsg(friendlyError(e, t))
      return false
    } finally {
      setBusy(null)
    }
  }

  // Publish + assign in one atomic batch: either both happen or neither does, so a partial failure can never leave
  // a draft assigned as this week's unit (or a published unit that was never assigned).
  const makeCurrent = async () => {
    if (!unit || !cls || !form) return
    setBusy('save')
    setMsgErr(false)
    try {
      const batch = writeBatch(db)
      batch.update(doc(db, 'units', unit.id), { ...unitFields(), ...(unit.status !== 'published' ? { status: 'published' } : {}) })
      batch.update(doc(db, 'classes', cls.id), { currentUnitId: unit.id })
      await batch.commit()
      setMsg(t('nowCurrent'))
    } catch (e) {
      console.error(e)
      setMsgErr(true)
      setMsg(friendlyError(e, t))
    } finally {
      setBusy(null)
    }
  }

  const draft = async (photo?: File) => {
    if (!classId || (!photo && !source.trim())) return
    setBusy(photo ? 'photo' : 'draft')
    setMsg(null)
    const t0 = performance.now()
    try {
      let imageDataUrl: string | undefined
      if (photo) {
        try {
          imageDataUrl = await photoToDataUrl(photo)
        } catch {
          setMsg(t('photoTooBig'))
          return
        }
      }
      const r = (await draftUnitFn(imageDataUrl ? { classId, imageDataUrl } : { classId, sourceText: source })).data
      if (!photo) setSource('')
      setUnitId(r.unitId)
      setForm(null)
      setMsgErr(false)
      setMsg(`${t('drafted')} ${((performance.now() - t0) / 1000).toFixed(1)}s. ${t('reviewThenPublish')}`)
    } catch (e) {
      console.error(e)
      setMsgErr(true)
      setMsg(friendlyError(e, t))
    } finally {
      setBusy(null)
    }
  }

  // When a new draft arrives through the listener, open it in the editor.
  useEffect(() => {
    if (unitId && !form && unit) setForm(toForm(unit))
  }, [unitId, form, unit])

  const field = 'w-full rounded-lg border border-slate-300 px-2 py-1 text-base outline-none focus:border-indigo-400'
  return (
    <div data-testid="units-panel" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 flex flex-col overflow-hidden rounded-2xl bg-slate-50 text-slate-800 shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b bg-white px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button data-testid="units-back-to-setup" onClick={onBack} className="shrink-0 rounded-lg bg-orange-100 px-2.5 py-1.5 text-sm font-semibold text-orange-800 hover:bg-orange-200">
              ← {lang === 'ko' ? '설정으로' : 'Back to setup'}
            </button>
          )}
          <div className="truncate text-xl font-extrabold">📚 {t('weeklyUnits')}</div>
        </div>
        <button data-testid="panel-close" aria-label={lang === 'ko' ? '닫기' : 'Close'} onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      {onBack && cls?.currentUnitId && (
        <div data-testid="units-next-step" className="flex flex-wrap items-center gap-2 border-b bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          <span>✓ {lang === 'ko' ? '이번 주 단원이 정해졌어요. 다음: 학생이 초대 링크로 들어오면 준비 끝이에요.' : 'This week’s unit is set. Next: a student joins with their invite link.'}</span>
          <button onClick={onBack} className="rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700">{lang === 'ko' ? '설정으로 돌아가기' : 'Back to setup'}</button>
        </div>
      )}
      {loadErr && <div role="alert" className="flex flex-wrap items-center gap-2 border-b bg-red-50 px-4 py-2 text-sm text-red-800"><span>{t('loadFailed')}</span><button onClick={() => setTick((n) => n + 1)} className="rounded bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{t('retry')}</button></div>}
      <div className="flex gap-2 border-b bg-white px-4 py-2">
        {classes.map((c) => (
          <button key={c.id} data-testid={`class-tab-${c.id}`} onClick={() => (setClassId(c.id), setUnitId(null), setForm(null))}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${c.id === classId ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>
            {c.name} <span className="font-normal opacity-75">· {levelName(c.level, lang)}</span>
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 md:grid-cols-[280px_1fr]">
        <div className="space-y-3">
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-2 text-sm font-bold">{t('units')}</div>
            {classUnits.map((u) => (
              <button key={u.id} data-testid="unit-row" onClick={() => open(u)}
                className={`mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${u.id === unitId ? 'bg-indigo-50 ring-1 ring-indigo-300' : 'hover:bg-slate-50'}`}>
                <span><span className="text-slate-400">W{u.week}</span> {u.title}</span>
                <span className="flex gap-1">
                  {cls?.currentUnitId === u.id && <span className="rounded bg-emerald-500 px-1.5 text-[10px] font-bold text-white">{t('thisWeek')}</span>}
                  {u.status === 'draft' && <span className="rounded bg-amber-400 px-1.5 text-[10px] font-bold text-white">{t('draft')}</span>}
                </span>
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-1 text-sm font-bold">✨ {t('draftFromText')}</div>
            <div className="mb-2 text-xs text-slate-500">{t('draftHelp')}</div>
            <textarea data-testid="unit-source" value={source} onChange={(e) => setSource(e.target.value)} rows={6} placeholder={t('draftPlaceholder')} className={field} />
            <button data-testid="draft-unit" disabled={busy !== null || !source.trim()} onClick={() => draft()}
              className="mt-2 w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
              {busy === 'draft' ? t('drafting') : t('draftWithAi')}
            </button>
            <div className="mt-3 border-t pt-3">
              <div className="mb-1 text-sm font-bold">{t('draftFromPhoto')}</div>
              <div className="mb-2 text-xs text-slate-500">{t('draftPhotoHelp')}</div>
              <label className={`flex w-full cursor-pointer items-center justify-center rounded-lg border-2 border-dashed border-indigo-300 px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50 ${busy !== null ? 'pointer-events-none opacity-50' : ''}`}>
                {busy === 'photo' ? t('readingPhoto') : t('choosePhoto')}
                <input data-testid="unit-photo" type="file" accept="image/*" capture="environment" className="hidden" disabled={busy !== null}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void draft(f) }} />
              </label>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-sm">
          {msg && <div data-testid="units-msg" role={msgErr ? 'alert' : 'status'} className={`mb-2 rounded-lg px-3 py-2 text-sm ${msgErr ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{msg}</div>}
          {!unit || !form ? (
            <div className="text-sm text-slate-400">{t('pickUnit')}</div>
          ) : (
            <div data-testid="unit-editor" className="grid gap-2 text-sm">
              <label className="font-semibold">{t('unitTitle')}<input data-testid="unit-title" className={field} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label className="font-semibold">{t('grammarPoint')}<input data-testid="unit-grammar" className={field} value={form.grammarName} onChange={(e) => setForm({ ...form, grammarName: e.target.value })} /></label>
              <label className="font-semibold">{t('explanation')}<input className={field} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} /></label>
              <label className="font-semibold">{t('examples')}<textarea rows={2} className={field} value={form.examples} onChange={(e) => setForm({ ...form, examples: e.target.value })} /></label>
              <label className="font-semibold">{t('targetPhrases')}<textarea rows={3} className={field} value={form.phrases} onChange={(e) => setForm({ ...form, phrases: e.target.value })} /></label>
              <label className="font-semibold">{t('vocabulary')}<input data-testid="unit-vocab" className={field} value={form.vocabulary} onChange={(e) => setForm({ ...form, vocabulary: e.target.value })} /></label>
              <label className="font-semibold">{t('practicePrompts')}<textarea data-testid="unit-prompts" rows={3} className={field} value={form.prompts} onChange={(e) => setForm({ ...form, prompts: e.target.value })} /></label>
              <div className="mt-1 flex flex-wrap gap-2">
                <button data-testid="save-unit" disabled={busy !== null} onClick={() => void save()} className="rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-white disabled:opacity-50">{t('save')}</button>
                {unit.status === 'draft' && (
                  <button data-testid="publish-unit" disabled={busy !== null} onClick={() => void save({ status: 'published' })} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">{t('publish')}</button>
                )}
                {cls?.currentUnitId !== unit.id && (
                  <button data-testid="make-current" disabled={busy !== null} onClick={() => void makeCurrent()} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">{t('makeThisWeek')}</button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
