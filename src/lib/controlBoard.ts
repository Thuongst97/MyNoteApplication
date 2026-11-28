/**
 * Control boards: a set of buttons, each running a hidden command, with one shared output area.
 * Everything here is plain data (stored in the page), checked whenever it is read.
 */
import { ICON_COLORS, type IconColor } from './techIcons'
import { MAX_COMMAND, isShell, type ShellId } from './terminal'
import { newId } from './utils'

export const BUTTON_STYLES = {
  raised: { label: 'Raised 3D', hint: 'Glossy and colourful; sinks when pressed' },
  keycap: { label: 'Keycap', hint: 'Calm, like a keyboard key' },
  round: { label: 'Round', hint: 'Big round arcade button' },
  pill: { label: 'Pill', hint: 'Small and compact' },
} as const
export type ButtonStyle = keyof typeof BUTTON_STYLES
export const isButtonStyle = (v: unknown): v is ButtonStyle => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BUTTON_STYLES, v)

/** 3D views, like PowerPoint's 3-D rotation presets; "flat" has no depth at all. */
export const BUTTON_VIEWS = {
  flat: 'Flat (no 3D)',
  front: 'Front',
  'perspective-above': 'Perspective above',
  'perspective-below': 'Perspective below',
  'perspective-left': 'Perspective left',
  'perspective-right': 'Perspective right',
  'isometric-left': 'Isometric left',
  'isometric-right': 'Isometric right',
  'oblique-left': 'Oblique left',
  'oblique-right': 'Oblique right',
} as const
export type ButtonView = keyof typeof BUTTON_VIEWS
export const isButtonView = (v: unknown): v is ButtonView => typeof v === 'string' && Object.prototype.hasOwnProperty.call(BUTTON_VIEWS, v)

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
  /** null: the board's 3D view. */
  view: ButtonView | null
  command: string
  /** null: the board's shell. */
  shell: ShellId | null
  /** Empty: the board's folder. */
  cwd: string
  /** Ask "Run …?" before running (for risky commands). */
  confirm: boolean
}

export const MAX_BUTTONS = 60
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
    view: isButtonView(b.view) ? b.view : null,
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
  return { id: newId(), label: `Button ${index + 1}`, icon: '▶️', color: NEW_COLORS[index % NEW_COLORS.length], style: null, view: null, command: '', shell: null, cwd: '', confirm: false }
}

/** Plain text of a board (search, copy as text): title, then each button's label and command. */
export function boardText(title: string, buttons: BoardButton[], output = ''): string {
  return [title, ...buttons.map((b) => `${b.label}\n${b.command}`), output].filter((s) => s.trim()).join('\n')
}
