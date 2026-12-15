// Parses the teacher model's streamed reply.
// The model is asked to answer in three labelled sections:
//   FIX: <the student's sentence, corrected> || <short reason>     (or "FIX: none")
//   SAY: <what the teacher says out loud>
//   HINTS: <sample reply> | <sample reply> | <sample reply>        (one-click replies for the student)
// FIX comes first on purpose: checking the sentence before speaking gives better corrections
// (tried SAY-first: ~200 ms faster but it praised wrong sentences). SAY is released one sentence at a time.
// FIX and HINTS are emitted as soon as their section is complete. Sections may come in any order.
// If the model ignores the format, everything is treated as spoken text.

export type TeacherEvent =
  | { type: 'fix'; better: string; why: string }
  | { type: 'ok' }
  | { type: 'say'; text: string }
  | { type: 'hints'; items: string[] }

type Section = 'none' | 'say' | 'fix' | 'hints'

// Words that end in a period without ending the sentence (checked on the text just before the period).
const NOT_AN_END = /(?:^|[\s("'])(?:Mr|Ms|Mrs|Dr|St|Prof|Jr|Sr|vs|etc|e\.g|i\.e|a\.m|p\.m)$/i
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim()
const MARKER = /(SAY|FIX|HINTS)\s*:/i
const MAYBE_MARKER = /^(S|SA|SAY|F|FI|FIX|H|HI|HIN|HINT|HINTS)\s*$/i

export class TeacherStreamParser {
  private buf = ''
  private section: Section = 'none'
  private fixDone = false
  constructor(private studentText = '') {}

  push(chunk: string): TeacherEvent[] {
    this.buf += chunk
    return this.drain(false)
  }

  end(): TeacherEvent[] {
    const out = this.drain(true)
    out.push(...this.closeSection(true))
    if (!this.fixDone) {
      this.fixDone = true
      out.push({ type: 'ok' })
    }
    return out
  }

  private drain(final: boolean): TeacherEvent[] {
    const out: TeacherEvent[] = []
    for (;;) {
      if (this.section === 'none') {
        const t = this.buf.trimStart()
        const m = t.match(MARKER)
        if (m && m.index === 0) {
          this.buf = t.slice(m[0].length)
          this.section = m[1].toUpperCase() === 'SAY' ? 'say' : m[1].toUpperCase() === 'FIX' ? 'fix' : 'hints'
          continue
        }
        // Could still be the start of a marker: wait for more text.
        if (!final && (t.length === 0 || MAYBE_MARKER.test(t.split(/\s/)[0] ?? '') && t.length < 7)) return out
        // No format at all: it's speech.
        this.section = 'say'
        continue
      }
      // Inside a section: look for the next marker at the start of a line (or anywhere for robustness).
      const m = this.buf.match(/(?:^|\n|\s)(SAY|FIX|HINTS)\s*:/i)
      if (m && m.index !== undefined) {
        const body = this.buf.slice(0, m.index)
        const rest = this.buf.slice(m.index + m[0].length)
        this.buf = body
        out.push(...this.closeSection(true))
        this.buf = rest
        this.section = m[1].toUpperCase() === 'SAY' ? 'say' : m[1].toUpperCase() === 'FIX' ? 'fix' : 'hints'
        continue
      }
      if (this.section === 'say') {
        // Hold back a trailing partial marker word (e.g. "\nFI") until we know.
        const tail = this.buf.match(/\n\s*[A-Z]{0,5}$/)
        const safe = tail && tail.index !== undefined && !final ? tail.index : this.buf.length
        const head = this.buf.slice(0, safe)
        const keep = this.buf.slice(safe)
        this.buf = head
        out.push(...this.releaseSentences(final))
        this.buf += keep
      }
      return out
    }
  }

  private closeSection(final: boolean): TeacherEvent[] {
    const body = this.buf
    this.buf = ''
    const s = this.section
    this.section = 'none'
    if (s === 'say' || s === 'none') {
      this.buf = body
      const out = this.releaseSentences(final)
      this.buf = ''
      return out
    }
    if (s === 'fix') return this.parseFix(body)
    const items = body
      .split(/\||\n/)
      .map((x) => x.trim().replace(/^[-*\d.)\s]+/, '').replace(/^["']|["']$/g, ''))
      .filter((x) => x.length > 1)
      .slice(0, 3)
    return items.length ? [{ type: 'hints', items }] : []
  }

  private parseFix(body: string): TeacherEvent[] {
    if (this.fixDone) return []
    this.fixDone = true
    const line = body.trim().split('\n')[0]?.trim() ?? ''
    if (!line || /^none\b/i.test(line)) return [{ type: 'ok' }]
    const [better, why = ''] = line.split('||').map((x) => x.trim())
    if (!better || (this.studentText && norm(better) === norm(this.studentText))) return [{ type: 'ok' }]
    return [{ type: 'fix', better: better.replace(/^["']|["']$/g, ''), why }]
  }

  private releaseSentences(final: boolean): TeacherEvent[] {
    const out: TeacherEvent[] = []
    // A sentence ends at . ! ? followed by whitespace (not inside numbers like 3.5).
    const re = /[.!?…]+["')\]]*\s+/g
    let last = 0
    let m: RegExpExecArray | null
    while ((m = re.exec(this.buf))) {
      // "I'm Ms. Kim": a period after a title or abbreviation is not the end of a sentence. Splitting there
      // sent "I'm Ms." to the voice on its own, and it spelled out "M S".
      if (m[0].startsWith('.') && NOT_AN_END.test(this.buf.slice(last, m.index))) continue
      const s = this.buf.slice(last, m.index + m[0].length).trim()
      if (s) out.push({ type: 'say', text: s })
      last = m.index + m[0].length
    }
    this.buf = this.buf.slice(last)
    if (final && this.buf.trim()) {
      out.push({ type: 'say', text: this.buf.trim() })
      this.buf = ''
    }
    return out
  }
}
