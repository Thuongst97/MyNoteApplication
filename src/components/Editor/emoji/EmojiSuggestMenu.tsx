import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import type { Emoji } from '@/lib/emoji'
import { cn } from '@/lib/utils'

export interface EmojiSuggestMenuProps {
  items: Emoji[]
  command: (item: Emoji) => void
}
export interface EmojiSuggestMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean
}

/** The small list shown while typing ":word". */
export const EmojiSuggestMenu = forwardRef<EmojiSuggestMenuHandle, EmojiSuggestMenuProps>(({ items, command }, ref) => {
  const [selected, setSelected] = useState(0)
  useEffect(() => setSelected(0), [items])

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (!items.length) return false
      if (event.key === 'ArrowDown') return setSelected((s) => (s + 1) % items.length), true
      if (event.key === 'ArrowUp') return setSelected((s) => (s + items.length - 1) % items.length), true
      if (event.key === 'Enter' || event.key === 'Tab') {
        command(items[selected])
        return true
      }
      return false
    },
  }))

  return (
    <div role="listbox" aria-label="Emoji" className="w-64 animate-pop-in rounded-lg border border-black/10 bg-white p-1 shadow-xl dark:border-white/10 dark:bg-[#252525]">
      {items.map((item, i) => (
        <button
          key={item.e}
          type="button"
          role="option"
          aria-selected={i === selected}
          onMouseEnter={() => setSelected(i)}
          onMouseDown={(e) => {
            e.preventDefault()
            command(item)
          }}
          className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-sm', i === selected && 'bg-black/5 dark:bg-white/10')}
        >
          <span className="text-lg leading-none">{item.e}</span>
          <span className="truncate">{item.name}</span>
        </button>
      ))}
    </div>
  )
})
EmojiSuggestMenu.displayName = 'EmojiSuggestMenu'
