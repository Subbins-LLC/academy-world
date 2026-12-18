import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, Timestamp, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import { DAY, dayStart, label, weekStart as tzWeekStart } from '../../functions/src/kst'
import { db } from '../lib/firebase'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'
import { ScoreChart, SkillMap } from '../progress/SkillMap'
import { RoleHowTo } from '../ui/RoleHowTo'
import { useSession } from '../lib/session'

type Doc = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0)
const asDocs = (s: { docs: { id: string; data: () => DocumentData }[] }) => s.docs.map((d) => ({ id: d.id, ...d.data() }) as Doc)

/** The human teacher's room (SPEC Phase 8): classes, each student's AI lessons and transcripts, Ms. Kim's notes,
 *  practice minutes, flagged moments; notes for Ms. Kim; corrections to Ms. Kim's notes. */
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
  const [classId, setClassId] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    if (!a) return
    const q = (c: string, ...w: ReturnType<typeof where>[]) => query(collection(db, c), where('academyId', '==', a), ...w)
    const since = Timestamp.fromMillis(dayStart(Date.now(), tz) - 28 * DAY)
    const subs = [
      onSnapshot(q('classes'), (s) => {
        const list = asDocs(s).sort((x, y) => String(x.name).localeCompare(String(y.name)))
        setClasses(list)
        setClassId((cur) => cur ?? list[0]?.id ?? null)
      }),
      onSnapshot(q('students'), (s) => setStudents(asDocs(s))),
      onSnapshot(q('lessons', where('date', '>=', since)), (s) => setLessons(asDocs(s))),
      onSnapshot(q('memory'), (s) => setMemories(asDocs(s))),
      onSnapshot(q('teacherNotes'), (s) => setNotes(asDocs(s))),
    ]
    return () => subs.forEach((u) => u())
  }, [a, tz])

  const weekStart = tzWeekStart(Date.now(), tz)
  const roster = useMemo(
    () =>
      students
        .filter((s) => s.classId === classId)
        .map((s) => {
          const ls = lessons.filter((l) => l.studentId === s.id).sort((x, y) => ms(y.date) - ms(x.date))
          return {
            ...s,
            name: String(s.name ?? ''),
            firstName: String(s.firstName ?? s.name ?? ''),
            lessons: ls,
            minutesWeek: ls.filter((l) => ms(l.date) >= weekStart).reduce((n, l) => n + (Number(l.minutes) || 0), 0),
            flags: ls.filter((l) => l.flagged).length,
            last: ls[0],
          }
        })
        .sort((x, y) => String(x.name).localeCompare(String(y.name))),
    [students, lessons, classId, weekStart],
  )
  const flagged = lessons.filter((l) => l.flagged && students.find((s) => s.id === l.studentId)?.classId === classId).sort((x, y) => ms(y.date) - ms(x.date))
  const student = roster.find((s) => s.id === sel)
  const memory = memories.find((m) => m.id === sel)
  const studentNotes = notes.filter((n) => n.studentId === sel && n.active !== false).sort((x, y) => ms(y.createdAt) - ms(x.createdAt))

  return (
    <div data-testid="teacher-room" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 flex flex-col overflow-hidden rounded-2xl bg-slate-50 text-slate-800 shadow-2xl">
      <div className="flex items-center justify-between border-b bg-white px-4 py-3">
        <div>
          <div className="text-xl font-extrabold">🧑‍🏫 {t('teacherRoom')}</div>
          <div className="text-xs text-slate-500">{t('teacherRoomSub')}</div>
        </div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto border-b bg-white px-4 py-2 [&>button]:shrink-0">
        {classes.map((c) => (
          <button key={c.id} data-testid={`tr-class-${c.id}`} onClick={() => (setClassId(c.id), setSel(null))}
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
            {roster.map((s) => (
              <button key={s.id} data-testid="tr-student" onClick={() => setSel(s.id)}
                className={`mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${s.id === sel ? 'bg-emerald-50 ring-1 ring-emerald-300' : 'hover:bg-slate-50'}`}>
                <span>{s.name}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {s.flags > 0 && <span className="rounded bg-red-500 px-1.5 font-bold text-white">⚑ {s.flags}</span>}
                  {s.minutesWeek} {t('minShort')}
                  {s.last && <span>· {s.last.score}</span>}
                </span>
              </button>
            ))}
          </div>
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-2 text-sm font-bold">⚑ {t('flaggedMoments')}</div>
            {flagged.length === 0 && <div className="text-sm text-slate-400">—</div>}
            {flagged.map((l) => (
              <button key={l.id} onClick={() => (setSel(l.studentId), setOpen(l.id))} data-testid="tr-flag" className="mb-1 block w-full rounded-lg bg-red-50 px-2 py-1.5 text-left text-xs hover:bg-red-100">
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
            <ClassOverview roster={roster} weekStart={weekStart} className={String(classes.find((c) => c.id === classId)?.name ?? '')} teacherName={teacherName} onPick={setSel} />
          ) : (
            <>
              <NoteForKim studentId={student.id} firstName={student.firstName} notes={studentNotes} authorName={profile?.displayName ?? 'Teacher'} academyId={a} />
              {student && <SkillMap studentId={student.id} />}
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <div className="mb-1 text-sm font-bold">📈 {t('progress')}</div>
                <ScoreChart lessons={[...student.lessons].reverse()} />
              </div>
              {memory && <KimNotesEditor memory={memory} />}
              <div className="rounded-xl bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">📚 {t('aiLessons')} · {student.name}</div>
                {student.lessons.length === 0 && <div className="text-sm text-slate-400">—</div>}
                {student.lessons.map((l: Doc) => (
                  <div key={l.id} className="border-b border-slate-100 py-1.5 last:border-0">
                    <button onClick={() => setOpen(open === l.id ? null : l.id)} className="flex w-full items-start justify-between gap-2 text-left text-sm" data-testid="tr-lesson">
                      <span className="w-24 shrink-0 text-slate-500">{label(ms(l.date), tz).split(',')[0]}</span>
                      <span className="flex-1">
                        {l.flagged && <span className="mr-1 rounded bg-red-500 px-1 text-[10px] font-bold text-white">⚑</span>}
                        {l.unitTitle && <span className="mr-1 rounded bg-indigo-50 px-1 text-[11px] text-indigo-700">{l.unitTitle}</span>}
                        {l.summary}
                      </span>
                      <span className="font-semibold">{l.score}</span>
                    </button>
                    {open === l.id && (
                      <div data-testid="tr-transcript" className="mt-1 space-y-1 rounded-lg bg-slate-50 p-2 text-xs">
                        {l.flagged && <div className="font-semibold text-red-700">⚑ {l.flagReason}</div>}
                        {(l.turns ?? []).map((tn: { who: string; text: string; fix?: { better: string } }, i: number) => (
                          <div key={i}>
                            <span className="font-semibold">{tn.who === 'teacher' ? teacherName : student.firstName}:</span> {tn.text}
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

function NoteForKim({ studentId, firstName, notes, authorName, academyId }: { studentId: string; firstName: string; notes: Doc[]; authorName: string; academyId: string }) {
  const { t } = useT()
  const { timezone: tz } = useAcademy()
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)
  const add = async () => {
    if (!text.trim()) return
    await addDoc(collection(db, 'teacherNotes'), { academyId, studentId, text: text.trim(), authorName, active: true, createdAt: serverTimestamp() })
    setText('')
    setSaved(true)
  }
  return (
    <div className="rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
      <div className="mb-1 text-sm font-bold">✉️ {t('noteForKim')}</div>
      <div className="mb-2 text-xs text-slate-500">{t('noteForKimHelp')}</div>
      <div className="flex gap-2">
        <input data-testid="tr-note-input" value={text} onChange={(e) => (setText(e.target.value), setSaved(false))} placeholder={`${t('noteExample')} ${firstName}`}
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-emerald-400" />
        <button data-testid="tr-note-save" onClick={() => void add()} disabled={!text.trim()} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">{t('send')}</button>
      </div>
      {saved && <div className="mt-1 text-xs text-emerald-700">{t('noteSaved')}</div>}
      {notes.map((n) => (
        <div key={n.id} data-testid="tr-note" className="mt-2 flex items-start justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1.5 text-sm">
          <span>
            “{n.text}”
            <span className="ml-1 text-xs text-slate-500">{n.lastUsedAt ? `· ${t('usedInLesson')} ${label(ms(n.lastUsedAt), tz)}` : `· ${t('waitingNextLesson')}`}</span>
          </span>
          <button data-testid="tr-note-done" onClick={() => void updateDoc(doc(db, 'teacherNotes', n.id), { active: false })} className="shrink-0 px-1 py-1 text-xs text-slate-500 underline">{t('done')}</button>
        </div>
      ))}
    </div>
  )
}

/** The teacher can correct Ms. Kim's notes (the student's memory). */
function KimNotesEditor({ memory }: { memory: Doc }) {
  const { t } = useT()
  const [edit, setEdit] = useState(false)
  const [nextGoal, setNextGoal] = useState(memory.nextGoal ?? '')
  const [mistakes, setMistakes] = useState((memory.mistakes ?? []).join('\n'))
  const [interests, setInterests] = useState((memory.interests ?? []).join(', '))
  useEffect(() => {
    if (!edit) {
      setNextGoal(memory.nextGoal ?? '')
      setMistakes((memory.mistakes ?? []).join('\n'))
      setInterests((memory.interests ?? []).join(', '))
    }
  }, [memory, edit])
  const save = async () => {
    await updateDoc(doc(db, 'memory', memory.id), {
      nextGoal: nextGoal.trim(),
      mistakes: mistakes.split('\n').map((x: string) => x.trim()).filter(Boolean),
      interests: interests.split(',').map((x: string) => x.trim()).filter(Boolean),
      editedByTeacherAt: serverTimestamp(),
    })
    setEdit(false)
  }
  const field = 'w-full rounded-lg border border-slate-300 px-2 py-1 text-base outline-none focus:border-indigo-400'
  return (
    <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <div className="font-bold">📝 {t('teacherNotes')}</div>
        {!edit ? (
          <button data-testid="tr-edit-memory" onClick={() => setEdit(true)} className="text-xs font-semibold text-indigo-700 underline">{t('correctNotes')}</button>
        ) : (
          <button data-testid="tr-save-memory" onClick={() => void save()} className="rounded bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">{t('save')}</button>
        )}
      </div>
      {!edit ? (
        <div className="space-y-1">
          <div><span className="font-semibold text-indigo-700">{t('notesNextGoal')}:</span> {memory.nextGoal}</div>
          <div><span className="font-semibold text-amber-700">{t('workingOn')}:</span> {(memory.mistakes ?? []).join(' · ')}</div>
          <div><span className="font-semibold text-emerald-700">{t('interests')}:</span> {(memory.interests ?? []).join(', ')}</div>
          <div className="text-xs text-slate-500">{t('practiceTotal')}: {memory.practiceMinutesTotal ?? 0} min</div>
        </div>
      ) : (
        <div className="grid gap-1">
          <label className="text-xs font-semibold">{t('notesNextGoal')}<input data-testid="tr-goal" className={field} value={nextGoal} onChange={(e) => setNextGoal(e.target.value)} /></label>
          <label className="text-xs font-semibold">{t('workingOn')}<textarea rows={3} className={field} value={mistakes} onChange={(e) => setMistakes(e.target.value)} /></label>
          <label className="text-xs font-semibold">{t('interests')}<input className={field} value={interests} onChange={(e) => setInterests(e.target.value)} /></label>
        </div>
      )}
    </div>
  )
}

type RosterRow = { id: string; name: string; firstName: string; lessons: Doc[]; minutesWeek: number; flags: number; last?: Doc }

/** What a teacher wants first: how the class did this week and who needs a look. Shown until a student is picked. */
function ClassOverview({ roster, weekStart, className, teacherName, onPick }: { roster: RosterRow[]; weekStart: number; className: string; teacherName: string; onPick: (id: string) => void }) {
  const { t, lang } = useT()
  const ko = lang === 'ko'
  const week = roster.flatMap((s) => s.lessons.filter((l) => ms(l.date) >= weekStart))
  const minutes = roster.reduce((n, s) => n + s.minutesWeek, 0)
  const avg = week.length ? Math.round(week.reduce((n, l) => n + (Number(l.score) || 0), 0) / week.length) : 0
  // Who needs a look: no lesson this week first, then flagged moments, then the lowest latest score.
  const needs = roster
    .map((s) => {
      const thisWeek = s.lessons.filter((l) => ms(l.date) >= weekStart).length
      const days = s.last ? Math.floor((Date.now() - ms(s.last.date)) / 86400000) : null
      const why = thisWeek === 0
        ? (days === null ? (ko ? '아직 수업 없음' : 'no lessons yet') : ko ? `${days}일째 수업 없음` : `no lesson for ${days} days`)
        : s.flags > 0 ? (ko ? `표시된 순간 ${s.flags}개` : `${s.flags} flagged moment${s.flags > 1 ? 's' : ''}`)
        : Number(s.last?.score ?? 100) < 70 ? (ko ? `최근 점수 ${s.last?.score}` : `latest score ${s.last?.score}`) : ''
      const rank = thisWeek === 0 ? 0 : s.flags > 0 ? 1 : 2
      return { s, why, rank, score: Number(s.last?.score ?? 100) }
    })
    .filter((x) => x.why)
    .sort((a, b) => a.rank - b.rank || a.score - b.score)
    .slice(0, 4)
  return (
    <div data-testid="tr-overview" className="space-y-3">
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">{ko ? `${className} · 이번 주` : `${className} · this week`}</div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            [roster.length, t('students')],
            [week.length, ko ? `${teacherName} 수업` : `lessons with ${teacherName}`],
            [minutes, ko ? '분 말하기' : 'minutes spoken'],
            [week.length ? avg : '—', ko ? '평균 점수' : 'average score'],
          ].map(([n, l]) => (
            <div key={String(l)} className="rounded-lg bg-slate-50 p-3">
              <div className="text-2xl font-extrabold text-slate-900">{n}</div>
              <div className="text-xs text-slate-500">{l}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl bg-white p-4 shadow-sm">
        <div className="text-sm font-bold">{ko ? '살펴볼 학생' : 'Who needs a look'}</div>
        {needs.length === 0 && <div className="mt-2 text-sm text-emerald-700">{ko ? '모든 학생이 이번 주 수업을 잘 했어요.' : 'Everyone practised this week and is on track.'}</div>}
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
