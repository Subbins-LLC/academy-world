import { collection, doc, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { useAcademy } from '../lib/academy'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'

export type LaunchStepId = 'teacher' | 'class' | 'students' | 'unit' | 'joined'
export interface LaunchStep {
  id: LaunchStepId
  done: boolean
}

/** A new academy's road to its first lesson, from live data. Null for the demo academy (it's already set up). */
export function useLaunchSteps(): LaunchStep[] | null {
  const a = useAcademy()
  const id = a.academyId
  const [st, setSt] = useState({ teacher: false, classes: 0, unit: false, students: 0, joined: false })
  useEffect(() => {
    if (!id || a.demo) return
    const subs = [
      onSnapshot(doc(db, 'academies', id), (d) => setSt((s) => ({ ...s, teacher: Boolean(d.get('settings.savedAt')) }))),
      onSnapshot(query(collection(db, 'classes'), where('academyId', '==', id)), (q) =>
        setSt((s) => ({ ...s, classes: q.size, unit: q.docs.some((c) => Boolean(c.get('currentUnitId'))) })),
      ),
      onSnapshot(query(collection(db, 'students'), where('academyId', '==', id)), (q) => setSt((s) => ({ ...s, students: q.size }))),
      onSnapshot(query(collection(db, 'invites'), where('academyId', '==', id)), (q) =>
        setSt((s) => ({ ...s, joined: q.docs.some((i) => i.get('role') === 'student' && (i.get('acceptedUids') ?? []).length > 0) })),
      ),
    ]
    return () => subs.forEach((u) => u())
  }, [id, a.demo])
  if (!id || a.demo) return null
  return [
    { id: 'teacher', done: st.teacher },
    { id: 'class', done: st.classes > 0 },
    { id: 'students', done: st.students > 0 },
    { id: 'unit', done: st.unit },
    { id: 'joined', done: st.joined },
  ]
}

/** The checklist at the top of Setup: what's left before students can take lessons, each step one click away. */
export function LaunchChecklist({ steps, onGo }: { steps: LaunchStep[]; onGo: (id: LaunchStepId) => void }) {
  const { t } = useT()
  const done = steps.filter((s) => s.done).length
  const next = steps.find((s) => !s.done)
  return (
    <div data-testid="launch-checklist" className="border-b bg-gradient-to-r from-orange-50 to-amber-50 px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-extrabold">{next ? `🚀 ${t('launchTitle')}` : `🎉 ${t('launchDone')}`}</div>
        <div data-testid="launch-progress" className="text-xs font-bold text-orange-700">{done} / {steps.length}</div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-orange-100">
        <div className="h-full rounded-full bg-orange-500 transition-all duration-500" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {steps.map((s, i) => (
          <button key={s.id} data-testid={`launch-${s.id}`} data-done={s.done} onClick={() => onGo(s.id)}
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${s.done ? 'bg-emerald-100 text-emerald-800' : s === next ? 'bg-orange-500 text-white shadow hover:bg-orange-600' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
            <span aria-hidden="true">{s.done ? '✓' : i + 1}</span>
            {t(`launch.${s.id}`)}
          </button>
        ))}
      </div>
    </div>
  )
}
