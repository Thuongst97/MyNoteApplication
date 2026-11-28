/**
 * Coloured command output: the colours programs print (ANSI "SGR" codes: 16 colours, 256 colours,
 * true colour, bold, dim, italic, underline), and for lines without colours, a colour by meaning
 * (errors red, warnings orange, success green, Android logcat by level).
 */

export interface AnsiStyle {
  fg?: string
  bg?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}
export interface AnsiSpan {
  text: string
  style: AnsiStyle
}
export type LineTone = 'error' | 'warn' | 'ok' | 'info' | 'muted'
export interface AnsiLine {
  spans: AnsiSpan[]
  /** Set when the line has no colours of its own and its words say what it is. */
  tone: LineTone | null
}

// eslint-disable-next-line no-control-regex
const SGR = /\u001b\[([\d;]*)m/g
// eslint-disable-next-line no-control-regex
const OTHER_ESCAPES = /\u001b\[[0-?]*[ -/]*[@-ln-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g

/**
 * Keeps colour codes but drops everything else a terminal would act on (cursor moves, titles…);
 * a carriage return rewrites the line, so only what comes after the last one in a line is kept
 * (progress bars end up as their final state).
 */
export function cleanAnsi(text: string): string {
  return text
    .replace(OTHER_ESCAPES, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const i = line.lastIndexOf('\r', line.length - 2)
      return (i >= 0 ? line.slice(i + 1) : line).replace(/\r$/, '')
    })
    .join('\n')
}

// eslint-disable-next-line no-control-regex
const CLEAR_SCREEN = /\u001b\[[23]J|\u001bc|\f/g

/**
 * The text after the last "clear screen" in it (cls → form feed, clear / Clear-Host → ESC[2J or
 * ESC[3J, a terminal reset → ESC c), or null when it doesn't clear the screen.
 */
export function afterClear(text: string): string | null {
  let end = -1
  for (const m of text.matchAll(CLEAR_SCREEN)) end = m.index! + m[0].length
  return end < 0 ? null : text.slice(end)
}

/** Text without any terminal codes (copy, search, Markdown). */
export function plainText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return cleanAnsi(text).replace(/\u001b\[[\d;]*m/g, '')
}

/** The 16 standard colours, as CSS variables (so light and dark themes can tune them). */
const BASIC = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white']
const basic = (n: number, bright: boolean) => `var(--ansi-${bright ? 'bright-' : ''}${BASIC[n]})`
function color256(n: number): string {
  if (n < 8) return basic(n, false)
  if (n < 16) return basic(n - 8, true)
  if (n >= 232) {
    const v = 8 + (n - 232) * 10
    return `rgb(${v},${v},${v})`
  }
  const i = n - 16
  const c = (x: number) => (x === 0 ? 0 : 55 + x * 40)
  return `rgb(${c(Math.floor(i / 36))},${c(Math.floor(i / 6) % 6)},${c(i % 6)})`
}

function applySgr(style: AnsiStyle, params: number[]): AnsiStyle {
  const s = { ...style }
  for (let i = 0; i < params.length; i++) {
    const p = params[i]
    if (p === 0) Object.keys(s).forEach((k) => delete s[k as keyof AnsiStyle])
    else if (p === 1) s.bold = true
    else if (p === 2) s.dim = true
    else if (p === 3) s.italic = true
    else if (p === 4) s.underline = true
    else if (p === 22) s.bold = s.dim = false
    else if (p === 23) s.italic = false
    else if (p === 24) s.underline = false
    else if (p >= 30 && p <= 37) s.fg = basic(p - 30, false)
    else if (p >= 90 && p <= 97) s.fg = basic(p - 90, true)
    else if (p === 39) delete s.fg
    else if (p >= 40 && p <= 47) s.bg = basic(p - 40, false)
    else if (p >= 100 && p <= 107) s.bg = basic(p - 100, true)
    else if (p === 49) delete s.bg
    else if ((p === 38 || p === 48) && params[i + 1] === 5 && params[i + 2] !== undefined) {
      s[p === 38 ? 'fg' : 'bg'] = color256(params[i + 2])
      i += 2
    } else if ((p === 38 || p === 48) && params[i + 1] === 2 && params[i + 4] !== undefined) {
      const [r, g, b] = params.slice(i + 2, i + 5).map((v) => Math.max(0, Math.min(255, v)))
      s[p === 38 ? 'fg' : 'bg'] = `rgb(${r},${g},${b})`
      i += 4
    }
  }
  return s
}

const LOGCAT = /^(?:\d\d-\d\d\s+\d\d:\d\d:\d\d\.\d+\s+\d+\s+\d+\s+([VDIWEF])\s|([VDIWEF])\/[^(:]{1,80}(?:\(\s*\d+\))?:)/
const NO_ERRORS = /\b(?:0|no|zero)\s+(?:errors?|failures?|failed|problems?|vulnerabilities)\b/i
const ERROR = /\b(?:error|errors|err!|failed|failure|fatal|exception|traceback|panic|denied|refused|not found|not known|no such file|cannot|can't|couldn't|could not|unable to|timed out|unreachable|no route to host|is not recognized|categoryinfo|fullyqualifiederrorid)\b|^\s*(?:✗|✘|×)\s/i
const WARN = /\b(?:warn|warning|warnings|deprecated)\b|^\s*⚠/i
const OK = /\b(?:success|successful|successfully|succeeded|passed|pass|done|completed|up to date|up-to-date|ok)\b|^\s*(?:✓|✔)\s?/i

/** What a line without colours of its own is about, from its words. */
export function lineTone(line: string): LineTone | null {
  const t = line.trim()
  if (!t) return null
  const lc = LOGCAT.exec(t)
  if (lc) {
    const level = lc[1] ?? lc[2]
    return level === 'E' || level === 'F' ? 'error' : level === 'W' ? 'warn' : level === 'I' ? 'info' : 'muted'
  }
  if (NO_ERRORS.test(t)) return 'ok'
  if (ERROR.test(t)) return 'error'
  if (WARN.test(t)) return 'warn'
  if (OK.test(t)) return 'ok'
  return null
}

/** Splits output into lines of styled pieces (colour state carries across lines, as in a terminal). */
export function parseAnsi(text: string): AnsiLine[] {
  const lines: AnsiLine[] = []
  let style: AnsiStyle = {}
  for (const raw of cleanAnsi(text).split('\n')) {
    const spans: AnsiSpan[] = []
    let last = 0
    let colored = !!style.fg
    SGR.lastIndex = 0
    for (let m = SGR.exec(raw); m; m = SGR.exec(raw)) {
      if (m.index > last) spans.push({ text: raw.slice(last, m.index), style })
      style = applySgr(style, (m[1] || '0').split(';').map((n) => Number(n) || 0))
      if (style.fg) colored = true
      last = m.index + m[0].length
    }
    if (last < raw.length) spans.push({ text: raw.slice(last), style })
    const plain = spans.map((s) => s.text).join('')
    lines.push({ spans, tone: colored ? null : lineTone(plain) })
  }
  return lines
}
