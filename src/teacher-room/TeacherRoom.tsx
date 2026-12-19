import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { DAY, addLocalDays, label } from '../../functions/src/kst'
import { db } from '../lib/firebase'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'
import { TEACHERS, isTeacherId } from '../../functions/src/teachers'
import { ScoreChart, SkillMap } from '../progress/SkillMap'
import { RoleHowTo } from '../ui/RoleHowTo'
import { useSession } from '../lib/session'

type Doc = DocumentData & { id: string }
// Dates arrive as Firestore Timestamps; the roster carries them as milliseconds (see roster below).
const ms = (v: unknown) => toMillis(v)
const asDocs = (s: { docs: { id: string; data: () => DocumentData }[] }) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as Doc)

import { needsLook, toMillis, type TeacherRosterRow } from '../lib/boardMetrics'

/** The human teacher's room (SPEC Phase 8): classes, every AI lesson with transcripts, the AI teacher's notes,
 *  practice minutes, flagged moments; notes for the AI teacher; corrections to its notes. */
export function TeacherRoom({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT()
  const { teacherName, timezone: tz } = useAcademy()
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const [classes, setClasses] = useState<Doc[]>([])
  const [students, setStudents] = useState<Doc[]>([])
  const [lessons, setLessons] = useState<Doc[]>([])
  const [memories, setMemories] = useState<Doc[]>([])
  const [notes, setNotes] = useState<Doc[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadErr, setLoadErr] = useState(false)
  const [tick, setTick] = useState(0)
  const [classId, setClassId] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  // Unsaved drafts are kept per student, so switching students never carries text into another student's record.
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!a) return
    setLoadErr(false)
    const q = (c: string, ...w: ReturnType<typeof where>[]) => query(collection(db, c), where('academyId', '==', a), ...w)
    const onErr = (e: unknown) => { console.error(e); setLoadErr(true) }
    let first = true
    const subs = [
      // Every lesson saved for this academy (no date cut-off), so older history stays readable.
      onSnapshot(q('classes'), (s) => {
        const list = asDocs(s).sort((x, y) => String(x.name).localeCompare(String(y.name)))
        setClasses(list)
        setClassId((cur) => (cur && list.some((c) => c.id === cur) ? cur : list[0]?.id ?? null))
        if (first) { first = false; setLoaded(true) }
      }, onErr),
      onSnapshot(q('students'), (s) => setStudents(asDocs(s)), onErr),
      onSnapshot(q('lessons'), (s) => setLessons(asDocs(s)), onErr),
      onSnapshot(q('memory'), (s) => setMemories(asDocs(s)), onErr),
      onSnapshot(q('teacherNotes'), (s) => setNotes(asDocs(s)), onErr),
    ]
    return () => subs.forEach((u) => u())
  }, [a, tz, tick])

  const now = Date.now()
  const last7 = addLocalDays(now, -7, tz)
  const classTeacher = useCallback((cid: string | null | undefined) => {
    const c = classes.find((x) => x.id === cid)
    const tid = c?.aiTeacherId as string | undefined
    return isTeacherId(tid) && tid !== 'ms-kim' ? TEACHERS[tid].name : teacherName
  }, [classes, teacherName])
  const roster = useMemo(
    () =>
      students
        .filter((s) => s.classId === classId)
        .map((s) => {
          // Normalise every lesson date to milliseconds once (the raw Timestamp is kept as rawDate for any reader
          // that needs it), so "days since", "this week" and sorting all use the same numbers.
          const ls = lessons
            .filter((l) => l.studentId === s.id)
            .map((l) => ({ ...l, rawDate: l.date, date: ms(l.date) }) as Doc & { date: number })
            .sort((x, y) => y.date - x.date)
          return {
            ...s,
            id: s.id,
            classId: (s.classId as string | null) ?? null,
            name: String(s.name ?? ''),
            firstName: String(s.firstName ?? s.name ?? ''),
            joinedAt: s.joinedAt ? ms(s.joinedAt) : null,
            lessons: ls,
            minutesWeek: ls.filter((l) => ms(l.date) >= last7).reduce((n, l) => n + (Number(l.minutes) || 0), 0),
            flags: ls.filter((l) => l.flagged).length,
            last: ls[0],
          }
        })
        .sort((x, y) => String(x.name).localeCompare(String(y.name))),
    [students, lessons, classId, last7],
  )
  const flagged = lessons.filter((l) => l.flagged && students.find((s) => s.id === l.studentId)?.classId === classId).sort((x, y) => ms(y.date) - ms(x.date))
  const student = roster.find((s) => s.id === sel)
  const memory = memories.find((m) => m.id === sel)
  const studentNotes = notes.filter((n) => n.studentId === sel && n.active !== false).sort((x, y) => ms(y.createdAt) - ms(x.createdAt))
  const classTeacherName = classTeacher(classId)

  return (
    <div data-testid="teacher-room" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 flex flex-col overflow-hidden rounded-2xl bg-slate-50 text-slate-800 shadow-2xl">
      <div className="flex items-center justify-between border-b bg-white px-4 py-3">
        <div>
          <div className="text-xl font-extrabold">🧑‍🏫 {t('teacherRoom')}</div>
          <div className="text-xs text-slate-500">{t('teacherRoomSub')}</div>
        </div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      {loadErr && (
        <div data-testid="teacher-error" role="alert" className="flex flex-wrap items-center gap-2 border-b bg-red-50 px-4 py-2 text-sm text-red-800">
          <span>{t('loadFailed')} {t('offlineNote')}</span>
          <button onClick={() => setTick((n) => n + 1)} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">{t('retry')}</button>
        </div>
      )}
      <div className="no-scrollbar flex gap-2 overflow-x-auto border-b bg-white px-4 py-2 [&>button]:shrink-0">
        {classes.length === 0 && loaded && <span className="text-xs text-slate-400">{t('noClassesYet')}</span>}
        {classes.map((c) => (
          <button key={c.id} data-testid={`tr-class-${c.id}`} onClick={() => { setClassId(c.id); setSel(null) }}
            className={`rounded-full px-3 py-1 text-sm font-semibold ${c.id === classId ? 'bg-emerald-600 text-white' : 'bg-slate-100'}`}>
            {c.name} <span className="font-normal opacity-75">· {levelName(c.level, lang)}</span>
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-4 md:grid-cols-[320px_1fr]">
        <div className="md:col-span-2"><RoleHowTo role="teacher" /></div>
        {/* Phones: the class overview (or the picked student) comes first; the list hides while reading a student. */}
        <div className={`space-y-3 max-md:order-2 ${student ? 'max-md:hidden' : ''}`}>
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-2 text-sm font-bold">{t('students')} ({roster.length})</div>
            {!loaded && <div className="h-12 animate-pulse rounded bg-slate-100" />}
            {loaded && roster.length === 0 && <div className="text-sm text-slate-400">{lang === 'ko' ? '이 반에 아직 학생이 없어요.' : 'No students in this class yet.'}</div>}
            {roster.map((s) => (
              <button key={s.id} data-testid="tr-student" onClick={() => { setSel(s.id); setOpen(null) }}
                className={`mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${s.id === sel ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'hover:bg-slate-50'}`}>
                <span>{s.name}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {s.flags > 0 && <span className="rounded bg-red-500 px-1.5 font-bold text-white">⚑ {s.flags}</span>}
                  {s.minutesWeek} {t('minShort')}
                  {s.last && typeof s.last.score === 'number' && s.last.source !== 'group' && <span>· {s.last.score} {lang === 'ko' ? '점' : 'pts'}</span>}
                </span>
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-2 text-sm font-bold">⚑ {t('flaggedMoments')}</div>
            {flagged.length === 0 && <div className="text-sm text-slate-400">—</div>}
            {flagged.map((l) => (
              <button key={l.id} onClick={() => { setSel(l.studentId as string); setOpen(l.id) }} data-testid="tr-flag" className="mb-1 block w-full rounded-lg bg-red-50 px-2 py-1.5 text-left text-xs hover:bg-red-100">
                <span className="font-semibold">{students.find((s) => s.id === l.studentId)?.name}</span> · {label(ms(l.date), tz).split(',')[0]}
                <div className="text-red-800">{l.flagReason}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 max-md:order-1">
          {student && (
            <button data-testid="tr-back" onClick={() => setSel(null)} className="flex items-center gap-1 rounded-lg px-1 py-1 text-sm font-semibold text-emerald-700 md:hidden">
              ← {lang === 'ko' ? '반 전체 보기' : 'All students'}
            </button>
          )}
          {!student ? (
            <ClassOverview roster={roster} className={String(classes.find((c) => c.id === classId)?.name ?? '')} teacherName={classTeacherName} onPick={setSel} now={now} tz={tz} />
          ) : (
            <>
              <NoteForKim key={`note-${student.id}`} studentId={student.id} firstName={student.firstName} notes={studentNotes} authorName={profile?.displayName ?? 'Teacher'} academyId={a}
                draft={noteDrafts[student.id] ?? ''} setDraft={(v) => setNoteDrafts((d) => ({ ...d, [student.id]: v }))} />
              <SkillMap key={`skills-${student.id}`} studentId={student.id} />
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <div className="mb-1 text-sm font-bold">📈 {t('progress')}</div>
                <ScoreChart lessons={[...student.lessons].reverse().filter((l) => l.source !== 'group' && typeof l.score === 'number')} />
              </div>
              {memory && <KimNotesEditor key={`mem-${student.id}`} studentId={student.id} memory={memory} />}
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">📚 {t('aiLessons')} · {student.name}</div>
                {student.lessons.length === 0 && <div className="text-sm text-slate-400">{lang === 'ko' ? '아직 저장된 수업이 없어요.' : 'No lessons saved yet.'}</div>}
                {student.lessons.map((l: Doc) => (
                  <div key={l.id} className="border-b border-slate-100 py-1.5 last:border-0">
                    <button onClick={() => setOpen(open === l.id ? null : l.id)} className="flex w-full items-start justify-between gap-2 text-left text-sm" data-testid="tr-lesson">
                      <span className="w-24 shrink-0 text-slate-500">{label(ms(l.date), tz).split(',')[0]}</span>
                      <span className="flex-1">
                        {l.flagged && <span className="mr-1 rounded bg-red-500 px-1 text-[10px] font-bold text-white">⚑</span>}
                        {l.source === 'group' && <span className="mr-1 rounded bg-sky-50 px-1 text-[11px] text-sky-700">{lang === 'ko' ? '그룹' : 'group'}</span>}
                        {l.unitTitle && <span className="mr-1 rounded bg-indigo-50 px-1 text-[11px] text-indigo-700">{l.unitTitle}</span>}
                        {l.summary}
                      </span>
                      <span className="font-semibold">{typeof l.score === 'number' ? `${l.score} ${lang === 'ko' ? '점' : 'pts'}` : l.source === 'group' ? `${Number(l.participationPoints) || 0} ${lang === 'ko' ? '참여' : 'part.'}` : ''}</span>
                    </button>
                    {open === l.id && (
                      <div data-testid="tr-transcript" className="mt-1 space-y-1 rounded-lg bg-slate-50 p-2 text-xs">
                        {l.flagged && <div className="font-semibold text-red-700">⚑ {l.flagReason}</div>}
                        {(l.turns ?? []).map((tn: { who: string; text: string; fix?: { better: string } }, i: number) => (
                          <div key={i}>
                            <span className="font-semibold">{tn.who === 'teacher' ? classTeacher(student.classId as string) : student.firstName}:</span> {tn.text}
                            {tn.fix && <span className="ml-1 text-amber-700">✏️ {tn.fix.better}</span>}
                          </div>
                        ))}
                        {l.improved && <div className="pt-1 text-emerald-700">+ {l.improved}</div>}
                        {l.needsWork && <div className="text-amber-700">→ {l.needsWork}</div>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function NoteForKim({ studentId, firstName, notes, authorName, academyId, draft, setDraft }: { studentId: string; firstName: string; notes: Doc[]; authorName: string; academyId: string; draft: string; setDraft: (v: string) => void }) {
  const { t } = useT()
  const { timezone: tz } = useAcademy()
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(false)
  const text = draft
  const add = async () => {
    if (!text.trim() || saving) return
    setSaving(true)
    setErr(false)
    try {
      // The note is written for this student only (the id is fixed for this editor instance).
      await addDoc(collection(db, 'teacherNotes'), { academyId, studentId, text: text.trim(), authorName, active: true, createdAt: serverTimestamp() })
      setDraft('')
      setSaved(true)
    } catch (e) {
      console.error(e)
      setErr(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
      <div className="mb-1 text-sm font-bold">✉️ {t('noteForKim')}</div>
      <div className="mb-2 text-xs text-slate-500">{t('noteForKimHelp')}</div>
      <div className="flex gap-2">
        <input data-testid="tr-note-input" value={text} onChange={(e) => (setDraft(e.target.value), setSaved(false))} placeholder={`${t('noteExample')} ${firstName}`}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-400" />
        <button data-testid="tr-note-save" onClick={() => void add()} disabled={!text.trim() || saving} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{t('send')}</button>
      </div>
      {err && <div role="alert" className="mt-1 text-xs text-red-700">{t('sendFailed')}</div>}
      {saved && <div className="mt-1 text-xs text-emerald-700">{t('noteSaved')}</div>}
      {notes.map((n) => (
        <div key={n.id} data-testid="tr-note" className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1.5 text-sm">
          <span>
            “{n.text}”
            <span className="ml-1 text-xs text-slate-500">{n.lastUsedAt ? `· ${t('usedInLesson')} ${label(ms(n.lastUsedAt), tz)}` : `· ${t('waitingNextLesson')}`}</span>
          </span>
          <button data-testid="tr-note-done" onClick={() => void updateDoc(doc(db, 'teacherNotes', n.id), { active: false }).catch(() => undefined)} className="shrink-0 px-1 py-1 text-xs text-slate-500 underline">{t('done')}</button>
        </div>
      ))}
    </div>
  )
}

/** The teacher can correct the AI teacher's notes (the student's memory). State belongs to one student only. */
function KimNotesEditor({ studentId, memory }: { studentId: string; memory: Doc }) {
  const { t } = useT()
  const [edit, setEdit] = useState(false)
  const [nextGoal, setNextGoal] = useState(memory.nextGoal ?? '')
  const [mistakes, setMistakes] = useState((memory.mistakes ?? []).join('\n'))
  const [interests, setInterests] = useState((memory.interests ?? []).join(', '))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(false)
  useEffect(() => {
    if (!edit) {
      setNextGoal(memory.nextGoal ?? '')
      setMistakes((memory.mistakes ?? []).join('\n'))
      setInterests((memory.interests ?? []).join(', '))
    }
  }, [memory, edit])
  const save = async () => {
    // Never write into another student's record.
    if (memory.id !== studentId || saving) return
    setSaving(true)
    setErr(false)
    try {
      await updateDoc(doc(db, 'memory', memory.id), {
        nextGoal: nextGoal.trim(),
        mistakes: mistakes.split('\n').map((x: string) => x.trim()).filter(Boolean),
        interests: interests.split(',').map((x: string) => x.trim()).filter(Boolean),
        editedByTeacherAt: serverTimestamp(),
      })
      setEdit(false)
    } catch (e) {
      console.error(e)
      setErr(true)
    } finally {
      setSaving(false)
    }
  }
  const field = 'w-full rounded-lg border border-slate-300 px-2 py-1 text-base outline-none focus:border-indigo-400'
  return (
    <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <div className="font-bold">📝 {t('teacherNotes')}</div>
        {!edit ? (
          <button data-testid="tr-edit-memory" onClick={() => setEdit(true)} className="text-xs font-semibold text-indigo-700 underline">{t('correctNotes')}</button>
        ) : (
          <button data-testid="tr-save-memory" disabled={saving} onClick={() => void save()} className="rounded bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white disabled:opacity-50">{t('save')}</button>
        )}
      </div>
      {err && <div role="alert" className="mb-1 text-xs text-red-700">{t('sendFailed')}</div>}
      {!edit ? (
        <div className="space-y-1">
          <div><span className="font-semibold text-indigo-700">{t('notesNextGoal')}:</span> {memory.nextGoal}</div>
          <div><span className="font-semibold text-amber-700">{t('workingOn')}:</span> {(memory.mistakes ?? []).join(' · ')}</div>
          <div><span className="font-semibold text-emerald-700">{t('interests')}:</span> {(memory.interests ?? []).join(', ')}</div>
          <div className="text-xs text-slate-500">{t('practiceTotal')}: {memory.practiceMinutesTotal ?? 0} min</div>
        </div>
      ) : (
        <div className="grid gap-1">
          {edit && <div className="text-xs font-semibold text-amber-700">{t('noteUnsaved')}</div>}
          <label className="text-xs font-semibold">{t('notesNextGoal')}<input data-testid="tr-goal" className={field} value={nextGoal} onChange={(e) => setNextGoal(e.target.value)} /></label>
          <label className="text-xs font-semibold">{t('workingOn')}<textarea rows={3} className={field} value={mistakes} onChange={(e) => setMistakes(e.target.value)} /></label>
          <label className="text-xs font-semibold">{t('interests')}<input className={field} value={interests} onChange={(e) => setInterests(e.target.value)} /></label>
        </div>
      )}
    </div>
  )
}

/** What a teacher wants first: how the class did over the last 7 days and who needs a look. */
function ClassOverview({ roster, className, teacherName, onPick, now, tz }: { roster: TeacherRosterRow[]; className: string; teacherName: string; onPick: (id: string) => void; now: number; tz: string }) {
  const { t, lang } = useT()
  const ko = lang === 'ko'
  const since = addLocalDays(now, -7, tz)
  const week = roster.flatMap((s) => s.lessons.filter((l) => ms(l.date) >= since))
  const scored = week.filter((l) => l.source !== 'group' && (Number(l.minutes) || 0) >= 2 && typeof l.score === 'number')
  const minutes = roster.reduce((n, s) => n + (Number(s.minutesWeek) || 0), 0)
  const avg = scored.length ? Math.round(scored.reduce((n, l) => n + (Number(l.score) || 0), 0) / scored.length) : null
  const needs = needsLook(roster.map((s) => ({ ...s })), now, lang).filter((x) => x.why)
  return (
    <div data-testid="tr-overview" className="space-y-3">
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">{ko ? `${className} · 최근 7일` : `${className} · last 7 days`}</div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            [roster.length, t('students')],
            [week.filter((l) => l.source !== 'group').length, ko ? `${teacherName} 1:1 수업` : `one-on-one lessons with ${teacherName}`],
            [minutes, ko ? '분 말하기' : 'minutes spoken'],
            [avg ?? '—', ko ? '평균 포인트' : 'average points'],
          ].map(([n, l]) => (
            <div key={String(l)} className="rounded-lg bg-slate-50 p-3">
              <div className="text-2xl font-extrabold text-slate-900">{n}</div>
              <div className="text-xs text-slate-500">{l}</div>
            </div>
          ))}
        </div>
        <div className="mt-2 text-[11px] text-slate-400">{t('allLessonsNote')} {ko ? '포인트는 백분율이 아니에요.' : 'Points are not a percentage.'}</div>
      </div>
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="text-sm font-bold">{ko ? '살펴볼 학생' : 'Who needs a look'}</div>
        {needs.length === 0 && <div className="mt-2 text-sm text-emerald-700">{ko ? '최근 7일 동안 모두 연습했고 주의가 필요한 학생이 없어요.' : 'Everyone has practised in the last 7 days and nobody needs a look.'}</div>}
        <ul className="mt-2 space-y-1.5">
          {needs.map(({ s, why, rank }) => (
            <li key={s.id}>
              <button onClick={() => onPick(s.id)} className="flex w-full items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5 text-left text-sm hover:bg-emerald-50">
                <span className="font-semibold text-slate-900">{s.name}</span>
                <span className={`text-xs font-semibold ${rank === 0 ? 'text-rose-600' : rank === 1 ? 'text-amber-700' : 'text-slate-500'}`}>{why} →</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">{t('pickStudent')}</p>
      </div>
    </div>
  )
}
