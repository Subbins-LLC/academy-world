// Pure helpers for Setup > People and Classes (unit-tested): CSV import rows and class times.

export interface PersonIn { role: 'student' | 'parent' | 'teacher'; name: string; classId?: string; children?: string[] }

/** A 24-hour "HH:mm" clock time (what a time input gives; blank or malformed times are refused). */
export const isClockTime = (v: unknown) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/** Split one CSV line: commas inside "double quotes" stay in the field, and "" is a literal quote. */
export function csvFields(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"', i++)
      else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') (out.push(cur.trim()), (cur = ''))
    else cur += ch
  }
  out.push(cur.trim())
  return out
}

const CSV_ROLES: Record<string, PersonIn['role']> = {
  student: 'student', students: 'student', 학생: 'student',
  parent: 'parent', parents: 'parent', guardian: 'parent', 학부모: 'parent', 부모: 'parent',
  teacher: 'teacher', teachers: 'teacher', 선생님: 'teacher', 교사: 'teacher',
}
export const CSV_MAX_ROWS = 200

/**
 * CSV: role,name,class or child (one person per line; header optional). Every row needs a known role and a name;
 * anything else is reported with its line number instead of being guessed.
 */
export function parseCsv(text: string): { people: PersonIn[]; errors: { line: number; text: string; why: 'role' | 'name' | 'tooMany' }[] } {
  const people: PersonIn[] = []
  const errors: { line: number; text: string; why: 'role' | 'name' | 'tooMany' }[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return
    const [role = '', name = '', extra = ''] = csvFields(raw)
    if (i === 0 && /^role$/i.test(role)) return // header
    const r = CSV_ROLES[role.toLowerCase()]
    if (!r) return void errors.push({ line: i + 1, text: raw, why: 'role' })
    if (!name) return void errors.push({ line: i + 1, text: raw, why: 'name' })
    if (people.length >= CSV_MAX_ROWS) return void errors.push({ line: i + 1, text: raw, why: 'tooMany' })
    people.push(r === 'student' ? { role: r, name, classId: extra } : r === 'parent' ? { role: r, name, children: extra.split(';').map((x) => x.trim()).filter(Boolean) } : { role: r, name })
  })
  return { people, errors }
}

