/**
 * Control boards: a set of buttons, each running a hidden command, with one shared output area.
 * Everything here is plain data (stored in the page), checked whenever it is read.
 */
import { ICON_COLORS, type IconColor } from './techIcons'
import { MAX_COMMAND, isShell, type ShellId } from './terminal'
import { newId } from './utils'

export const BUTTON_STYLES = {
  card: { label: 'Card', hint: 'A coloured card with keys, icon and label' },
  raised: { label: 'Colour key', hint: 'A big coloured key' },
  keycap: { label: 'Keycap', hint: 'A light key, like a keyboard key' },
  round: { label: 'Round', hint: 'Big round arcade button' },
  pill: { label: 'Pill', hint: 'Small and compact' },
} as const
export type ButtonStyle = keyof typeof BUTTON_STYLES
export const isButtonStyle = (v: unknown): v is ButtonStyle => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BUTTON_STYLES, v)

/** How buttons look: 3D keys seen from above (they press down), or flat. */
export const BUTTON_VIEWS = {
  top: '3D (top view)',
  flat: 'Flat',
} as const
export type ButtonView = keyof typeof BUTTON_VIEWS
export const isButtonView = (v: unknown): v is ButtonView => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BUTTON_VIEWS, v)
/** Stored views from older versions (perspective, isometric…) read as the 3D top view. */
export const readView = (v: unknown): ButtonView | null => (v === 'flat' ? 'flat' : typeof v === 'string' && v ? 'top' : null)

export const BUTTON_COLORS = Object.keys(ICON_COLORS) as IconColor[]
const isColor = (v: unknown): v is IconColor => typeof v === 'string' && (BUTTON_COLORS as string[]).includes(v)

export interface BoardButton {
  id: string
  label: string
  /** Emoji, "icon:…" or "badge:…" (see techIcons); empty for none. */
  icon: string
  color: IconColor
  /** null: the board's style. */
  style: ButtonStyle | null
  /** null: the board's look (3D or flat). */
  view: ButtonView | null
  /** Size (1 = normal, 0.5–2.5); null: the board's size. */
  size: number | null
  /** Card buttons: keys shown on the keycaps, "+" between keys (e.g. "Ctrl+1"); empty: the icon. */
  keys: string
  command: string
  /** null: the board's shell. */
  shell: ShellId | null
  /** Empty: the board's folder. */
  cwd: string
  /** Ask "Run …?" before running (for risky commands). */
  confirm: boolean
}

export const MAX_BUTTONS = 60
export const MIN_SIZE = 0.5
export const MAX_SIZE = 2.5
/** A size between 50% and 250%, in 5% steps; null when not a number. */
export function clampSize(n: number): number {
  return Math.round(Math.min(MAX_SIZE, Math.max(MIN_SIZE, n)) * 20) / 20
}
export const readSize = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? clampSize(v) : null)
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** A button read from stored or pasted data: unknown fields dropped, every value checked. */
export function normalizeButton(raw: unknown): BoardButton | null {
  if (!raw || typeof raw !== 'object') return null
  const b = raw as Record<string, unknown>
  return {
    id: typeof b.id === 'string' && /^[\w-]{1,64}$/.test(b.id) ? b.id : newId(),
    label: str(b.label, 80),
    icon: str(b.icon, 64).replace(/[<>"'`&\\\u0000-\u001f]/g, ''),
    color: isColor(b.color) ? b.color : 'blue',
    style: isButtonStyle(b.style) ? b.style : null,
    view: readView(b.view),
    keys: str(b.keys, 40),
    size: readSize(b.size),
    command: str(b.command, MAX_COMMAND),
    shell: isShell(b.shell) ? b.shell : null,
    cwd: str(b.cwd, 1000),
    confirm: b.confirm === true,
  }
}

export function normalizeButtons(raw: unknown): BoardButton[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw
    .slice(0, MAX_BUTTONS)
    .map(normalizeButton)
    .filter((b): b is BoardButton => !!b)
    .map((b) => (seen.has(b.id) ? { ...b, id: newId() } : (seen.add(b.id), b)))
}

/** Colours for new buttons, in turn, so a board starts colourful. */
const NEW_COLORS: IconColor[] = ['blue', 'green', 'teal', 'purple', 'orange', 'pink', 'gray', 'red']
export function newButton(index: number): BoardButton {
  return { id: newId(), label: `Button ${index + 1}`, icon: '▶️', color: NEW_COLORS[index % NEW_COLORS.length], style: null, view: null, size: null, keys: '', command: '', shell: null, cwd: '', confirm: false }
}

/** Plain text of a board (search, copy as text): title, then each button's label and command. */
export function boardText(title: string, buttons: BoardButton[], output = ''): string {
  return [title, ...buttons.map((b) => `${b.label}\n${b.command}`), output].filter((s) => s.trim()).join('\n')
}

/** The last run of a button, kept with the board. */
export interface ButtonResult {
  output: string
  exitCode: number | null
  ranAt: number
  durationMs: number
  shell?: string
  cwd?: string
}
const MAX_RESULT_OUTPUT = 20_000

/** Results read from stored or pasted data: only buttons that exist, every value checked. */
export function normalizeResults(raw: unknown, ids: Set<string>): Record<string, ButtonResult> {
  const out: Record<string, ButtonResult> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.has(id) || !v || typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
    out[id] = {
      output: typeof r.output === 'string' ? r.output.slice(-MAX_RESULT_OUTPUT) : '',
      exitCode: num(r.exitCode),
      ranAt: num(r.ranAt) ?? 0,
      durationMs: num(r.durationMs) ?? 0,
      ...(typeof r.shell === 'string' && { shell: r.shell.slice(0, 20) }),
      ...(typeof r.cwd === 'string' && { cwd: r.cwd.slice(0, 1000) }),
    }
  }
  return out
}

/** The list with button `id` moved to position `to` (in the list without it). */
export function moveButtonTo<T extends { id: string }>(list: T[], id: string, to: number): T[] {
  const from = list.findIndex((b) => b.id === id)
  if (from < 0) return list
  const next = [...list]
  const [b] = next.splice(from, 1)
  next.splice(Math.max(0, Math.min(next.length, to)), 0, b)
  return next
}

/**
 * Where a dragged button lands: the slot nearest the pointer decides, before it when the
 * pointer is on its left half, after it otherwise. `rects` are the slots in board order
 * (including the dragged one at `from`); returns the new position (in the list without it).
 */
export function dropIndex(rects: Array<{ left: number; top: number; width: number; height: number }>, x: number, y: number, from: number): number {
  let best = -1
  let bestD = Infinity
  rects.forEach((r, i) => {
    if (i === from) return
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    // Rows matter more than columns: a pointer level with a row picks from that row.
    const d = Math.abs(x - cx) + Math.abs(y - cy) * 2.5
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  if (best < 0) return from
  const r = rects[best]
  const pos = x < r.left + r.width / 2 ? best : best + 1
  return pos > from ? pos - 1 : pos
}
