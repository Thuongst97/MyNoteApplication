import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { EmojiPicker } from './EmojiPicker'
import { PageIcon } from './PageIcon'
import { BADGES, ICON_COLORS, TECH_ICON_GROUPS, badgeValue, iconValue, searchTechIcons, type IconColor } from '@/lib/techIcons'
import { cn } from '@/lib/utils'

type Mode = 'emoji' | 'icons'
const MODE_KEY = 'premiumnote:icon-picker-mode'
const RECENT_KEY = 'premiumnote:recent-icons'

const readMode = (): Mode => {
  try {
    return localStorage.getItem(MODE_KEY) === 'icons' ? 'icons' : 'emoji'
  } catch {
    return 'emoji'
  }
}
export function recentIcons(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^(icon|badge):/.test(x)).slice(0, 18) : []
  } catch {
    return []
  }
}
function rememberIcon(v: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([v, ...recentIcons().filter((x) => x !== v)].slice(0, 18)))
  } catch {
    /* convenience only */
  }
}

interface IconChooserProps {
  /** An emoji, "icon:…" or "badge:…". */
  onPick: (value: string) => void
  onRemove?: () => void
}

/** Emoji or tech icons (vector icons and protocol badges), with one search box per tab. */
export function IconChooser({ onPick, onRemove }: IconChooserProps) {
  const [mode, setModeState] = useState<Mode>(readMode)
  const setMode = (m: Mode) => {
    setModeState(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      /* convenience only */
    }
  }
  return (
    <div className="flex flex-col">
      <div className="mb-1.5 flex gap-0.5 rounded-md bg-black/5 p-0.5 text-xs dark:bg-white/10" role="tablist" aria-label="Icon type">
        {(['emoji', 'icons'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn('flex-1 rounded px-2 py-1 font-medium', mode === m ? 'bg-white shadow-sm dark:bg-[#3a3a3a]' : 'opacity-60 hover:opacity-100')}
          >
            {m === 'emoji' ? 'Emoji' : 'Tech icons'}
          </button>
        ))}
      </div>
      {mode === 'emoji' ? <EmojiPicker onPick={onPick} onRemove={onRemove} /> : <TechIconPanel onPick={onPick} onRemove={onRemove} />}
    </div>
  )
}

/** Vector icons and protocol badges in groups, with a color for the next pick. */
export function TechIconPanel({ onPick, onRemove }: IconChooserProps) {
  const [query, setQuery] = useState('')
  const [color, setColor] = useState<IconColor | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [recent] = useState(recentIcons)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => searchRef.current?.focus(), [])

  const hits = useMemo(() => searchTechIcons(query, color), [query, color])
  const pick = (v: string) => {
    rememberIcon(v)
    onPick(v)
  }
  const cell = (value: string, label: string, wide = false) => (
    <button
      key={value}
      type="button"
      title={label}
      aria-label={label}
      onMouseEnter={() => setHover(label)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => pick(value)}
      className={cn('flex h-9 items-center justify-center rounded hover:bg-black/5 dark:hover:bg-white/10', wide && 'px-0.5')}
    >
      <PageIcon icon={value} size={wide ? 26 : 20} />
    </button>
  )
  // Colour the badges/icons with the chosen colour, keeping each item's own identity.
  const recolor = (v: string) => {
    if (v.startsWith('badge:')) return badgeValue(v.slice(6).replace(/:[a-z]+$/, ''), color)
    return iconValue(v.split(':')[1], color)
  }

  return (
    <div className="flex w-[340px] flex-col">
      <div className="flex items-center gap-1.5 px-1 pb-1.5">
        <div className="flex flex-1 items-center gap-1.5 rounded-md border border-black/10 px-2 py-1 dark:border-white/15">
          <Search size={13} className="shrink-0 opacity-50" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits[0]) {
                e.preventDefault()
                pick(hits[0].value)
              }
            }}
            placeholder="Search icons (e.g. CAN, database, usb, app)"
            aria-label="Search icons"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
          />
        </div>
        {onRemove && (
          <button type="button" onClick={onRemove} className="rounded px-1.5 py-1 text-xs opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
            Remove
          </button>
        )}
      </div>
      <div className="flex items-center gap-1 px-1.5 pb-1.5" role="radiogroup" aria-label="Icon color">
        <span className="mr-1 text-[11px] opacity-50">Color</span>
        <button
          type="button"
          role="radio"
          aria-checked={color === null}
          aria-label="Default color"
          title="Default"
          onClick={() => setColor(null)}
          className={cn('h-4 w-4 rounded-full border border-black/20 bg-gradient-to-br from-[#37352f] to-[#9b9a97] dark:border-white/30', color === null && 'ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-[#252525]')}
        />
        {(Object.keys(ICON_COLORS) as IconColor[]).map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={c}
            title={c}
            onClick={() => setColor(c)}
            style={{ background: ICON_COLORS[c] }}
            className={cn('h-4 w-4 rounded-full', color === c && 'ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-[#252525]')}
          />
        ))}
      </div>
      <div className="h-[264px] overflow-y-auto px-1" onMouseLeave={() => setHover(null)}>
        {query.trim() ? (
          hits.length ? (
            <Section name="Results">
              <div className="grid grid-cols-6">{hits.map((h) => cell(h.value, h.label, h.value.startsWith('badge:')))}</div>
            </Section>
          ) : (
            <div className="px-1 py-6 text-center text-xs opacity-50">No icons found</div>
          )
        ) : (
          <>
            {recent.length > 0 && (
              <Section name="Recently used">
                <div className="grid grid-cols-6">{recent.map((v) => cell(recolor(v), v.split(':')[1], v.startsWith('badge:')))}</div>
              </Section>
            )}
            <Section name="Protocols & formats">
              <div className="grid grid-cols-6">{BADGES.map(([text]) => cell(badgeValue(text, color), text, true))}</div>
            </Section>
            {TECH_ICON_GROUPS.map((g) => (
              <Section key={g.name} name={g.name}>
                <div className="grid grid-cols-9">{g.icons.map((i) => cell(iconValue(i.key, color), i.label))}</div>
              </Section>
            ))}
          </>
        )}
      </div>
      <div className="flex h-8 items-center border-t border-black/5 px-2 text-xs opacity-70 dark:border-white/10">
        {hover ?? <span className="opacity-70">Vector icons and badges stay sharp at any size</span>}
      </div>
    </div>
  )
}

function Section({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="sticky top-0 z-[1] bg-white/95 px-1 py-1 text-[11px] font-medium opacity-60 dark:bg-[#252525]/95">{name}</div>
      {children}
    </div>
  )
}
