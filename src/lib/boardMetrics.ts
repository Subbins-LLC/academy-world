// Pure calculations for the owner's board and the teacher's room, kept out of the components so edge cases
// (weekly rollover, group lessons, brand-new students, missing history) can be unit-tested.
import { DAY } from '../../functions/src/kst'

/** Milliseconds from a stored date: a number, a Firestore Timestamp (anything with toMillis) or nothing (0). */
export function toMillis(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  const f = (v as { toMillis?: () => number } | null | undefined)?.toMillis
  return typeof f === 'function' ? f.call(v) : 0
}

export interface SlippingRow { id: string; name: string; reason: string; daysSince: number }

export interface BoardLesson { studentId?: string; date?: number; score?: number | null; minutes?: number; source?: string }

/**
 * Who may need a look. Only completed one-on-one lessons count: group sessions (participation only) and very
 * short lessons are ignored, a score drop compares two completed one-on-one lessons, and a brand-new student with
 * no history yet is never flagged with an invented "99 days".
 */
export function slippingStudents(
  students: { id: string; name: string; joinedAt?: number | null }[],
  lessons: BoardLesson[],
  now: number,
  lang: 'en' | 'ko',
): SlippingRow[] {
  return students
    .map((s) => {
      const done = lessons
        .filter((l) => l.studentId === s.id && l.source !== 'group' && (Number(l.minutes) || 0) >= 2 && typeof l.score === 'number')
        .sort((a, b) => (a.date ?? 0) - (b.date ?? 0))
      const last = done[done.length - 1]
      const prev = done[done.length - 2]
      const base = last ? Number(last.date) : s.joinedAt ?? null
      // No lesson history and no join date: unknown, not "99 days".
      if (base === null) return { id: s.id, name: s.name, reason: '', daysSince: 0 }
      const daysSince = Math.max(0, Math.floor((now - base) / DAY))
      const drop = last && prev ? (Number(prev.score) || 0) - (Number(last.score) || 0) : 0
      const reason = daysSince >= 6
        ? (lang === 'ko' ? `${daysSince}일째 수업 없음` : `no lesson for ${daysSince} days`)
        : drop >= 5
          ? (lang === 'ko' ? `점수 ${drop}점 하락` : `score dropped ${drop} points`)
          : ''
      return { id: s.id, name: s.name, reason, daysSince }
    })
    .filter((x) => x.reason)
    .sort((x, y) => y.daysSince - x.daysSince)
}

export interface TeacherRosterRow { id: string; name: string; firstName: string; joinedAt?: number | null; lessons: ({ date?: unknown; score?: number | null; minutes?: number; source?: string; flagged?: boolean } & Record<string, unknown>)[]; flags: number; minutesWeek?: number }

/**
 * Teacher's "who needs a look" over a rolling seven days (never the calendar week, so Tuesday morning after the
 * weekly rollover does not flag the whole class). Brand-new students are not flagged; group lessons never count.
 */
export function needsLook(roster: TeacherRosterRow[], now: number, lang: 'en' | 'ko'): { s: TeacherRosterRow; why: string; rank: number }[] {
  const since = now - 7 * DAY
  const ko = lang === 'ko'
  return roster
    .map((s) => {
      // Completed one-on-one lessons only: group participation never clears (or causes) a one-on-one warning.
      const done = s.lessons
        .filter((l) => l.source !== 'group' && (Number(l.minutes) || 0) >= 2 && typeof l.score === 'number' && toMillis(l.date) > 0)
        .sort((a, b) => toMillis(b.date) - toMillis(a.date))
      const last = done[0]
      const recentCount = done.filter((l) => toMillis(l.date) >= since).length
      const base = last ? toMillis(last.date) : s.joinedAt ? toMillis(s.joinedAt) || null : null
      const days = base === null ? null : Math.max(0, Math.floor((now - base) / DAY))
      const lastScore = last ? Number(last.score) : null
      const why = recentCount === 0 && days !== null && days >= 3
        ? (last ? (ko ? `${days}일째 수업 없음` : `no lesson for ${days} days`) : (ko ? '아직 수업 없음' : 'no lessons yet'))
        : s.flags > 0 ? (ko ? `표시된 순간 ${s.flags}개` : `${s.flags} flagged moment${s.flags > 1 ? 's' : ''}`)
        : lastScore !== null && lastScore < 25 && done.length >= 2 ? (ko ? `최근 포인트 ${lastScore}` : `latest points ${lastScore}`) : ''
      const rank = recentCount === 0 ? 0 : s.flags > 0 ? 1 : 2
      return { s, why, rank, score: lastScore ?? 999 }
    })
    .filter((x) => x.why)
    .sort((a, b) => a.rank - b.rank || a.score - b.score)
    .slice(0, 4)
}
