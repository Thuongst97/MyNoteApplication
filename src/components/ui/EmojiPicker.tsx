import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { emojiGroups, loadEmoji, recentEmoji, rememberEmoji, searchEmoji, type Emoji, type EmojiGroup } from '@/lib/emoji'
import { cn } from '@/lib/utils'

interface EmojiPickerProps {
  onPick: (emoji: string) => void
  /** Shows a "Remove" button when set. */
  onRemove?: () => void
  className?: string
  /** Focus the search box when opened (default true). */
  autoFocus?: boolean
}

/**
 * The full emoji picker: search, recently used, hand-picked groups (tech, IELTS) and every
 * Unicode category. Arrow keys move through results, Enter picks.
 */
export function EmojiPicker({ onPick, onRemove, className, autoFocus = true }: EmojiPickerProps) {
  const [groups, setGroups] = useState<EmojiGroup[] | null>(emojiGroups())
  const [query, setQuery] = useState('')
  // The name bar has its own state, so hovering doesn't re-render ~1,900 buttons.
  const showName = useRef<(e: Emoji | null) => void>(() => {})
  const [active, setActive] = useState(0)
  const [recent] = useState(recentEmoji)
  const scrollRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!groups) void loadEmoji().then(setGroups)
  }, [groups])
  useEffect(() => {
    if (autoFocus) searchRef.current?.focus()
  }, [autoFocus])

  const sections = useMemo(() => {
    if (!groups) return []
    if (query.trim()) return [{ id: 'search', name: 'Results', icon: '🔍', emojis: searchEmoji(query) }]
    const byChar = new Map(groups.flatMap((g) => g.emojis.map((e) => [e.e, e] as const)))
    const recents = recent.map((e) => byChar.get(e) ?? { e, name: '', words: '' })
    return [...(recents.length ? [{ id: 'recent', name: 'Recently used', icon: '🕘', emojis: recents }] : []), ...groups]
  }, [groups, query, recent])
  const flat = useMemo(() => sections.flatMap((s) => s.emojis), [sections])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    scrollRef.current?.querySelector(`[data-flat="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const pick = (e: string) => {
    rememberEmoji(e)
    onPick(e)
  }
  const COLS = 9
  const onKeyDown = (ev: React.KeyboardEvent) => {
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLS, ArrowUp: -COLS }[ev.key]
    if (move !== undefined && flat.length) {
      ev.preventDefault()
      setActive((a) => Math.min(flat.length - 1, Math.max(0, a + move)))
    } else if (ev.key === 'Enter' && flat[active]) {
      ev.preventDefault()
      pick(flat[active].e)
    }
  }
  const jump = (id: string) => {
    setQuery('')
    requestAnimationFrame(() => scrollRef.current?.querySelector(`[data-section="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' }))
  }

  let index = 0
  return (
    <div className={cn('flex w-[340px] flex-col', className)} onKeyDown={onKeyDown}>
      <div className="flex items-center gap-1.5 px-1 pb-1.5">
        <div className="flex flex-1 items-center gap-1.5 rounded-md border border-black/10 px-2 py-1 dark:border-white/15">
          <Search size={13} className="shrink-0 opacity-50" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emoji (e.g. car, battery, listening)"
            aria-label="Search emoji"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
          />
        </div>
        {onRemove && (
          <button type="button" onClick={onRemove} className="rounded px-1.5 py-1 text-xs opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
            Remove
          </button>
        )}
      </div>
      {!query && groups && (
        <div className="flex gap-0.5 border-b border-black/5 px-1 pb-1 dark:border-white/10" role="tablist" aria-label="Emoji categories">
          {sections.map((s) => (
            <button key={s.id} type="button" role="tab" title={s.name} aria-label={s.name} onClick={() => jump(s.id)} className="flex h-7 flex-1 items-center justify-center rounded text-base hover:bg-black/5 dark:hover:bg-white/10">
              {s.icon}
            </button>
          ))}
        </div>
      )}
      <div ref={scrollRef} className="h-[264px] overflow-y-auto px-1 pt-1" onMouseLeave={() => showName.current(null)}>
        {!groups && <div className="px-1 py-6 text-center text-xs opacity-50">Loading…</div>}
        {groups && flat.length === 0 && <div className="px-1 py-6 text-center text-xs opacity-50">No emoji found</div>}
        {sections.map((s) =>
          s.emojis.length === 0 ? null : (
            <div key={s.id} data-section={s.id}>
              <div className="sticky top-0 z-[1] bg-white/95 px-1 py-1 text-[11px] font-medium opacity-60 dark:bg-[#252525]/95">{s.name}</div>
              <div className="grid grid-cols-9">
                {s.emojis.map((em) => {
                  const i = index++
                  return (
                    <button
                      key={`${s.id}-${em.e}`}
                      type="button"
                      data-flat={i}
                      title={em.name}
                      aria-label={em.name || em.e}
                      onMouseEnter={() => showName.current(em)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(em.e)}
                      className={cn('flex h-9 items-center justify-center rounded text-[22px] leading-none hover:bg-black/5 dark:hover:bg-white/10', i === active && 'bg-black/5 dark:bg-white/10')}
                    >
                      {em.e}
                    </button>
                  )
                })}
              </div>
            </div>
          ),
        )}
      </div>
      <NameBar fallback={query || active > 0 ? (flat[active] ?? null) : null} register={(fn) => (showName.current = fn)} />
    </div>
  )
}

function NameBar({ fallback, register }: { fallback: Emoji | null; register: (fn: (e: Emoji | null) => void) => void }) {
  const [hover, setHover] = useState<Emoji | null>(null)
  useEffect(() => register(setHover), [register])
  const shown = hover ?? fallback
  return (
    <div className="flex h-8 items-center gap-2 border-t border-black/5 px-2 text-xs dark:border-white/10">
      {shown ? (
        <>
          <span className="text-lg leading-none">{shown.e}</span>
          <span className="truncate capitalize opacity-70">{shown.name}</span>
        </>
      ) : (
        <span className="opacity-50">Tip: type : and a word in a page to add emoji</span>
      )}
    </div>
  )
}
