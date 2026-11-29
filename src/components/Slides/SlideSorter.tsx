import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy, EyeOff, Trash2 } from 'lucide-react'
import { slideTitle, type SlideData } from '@/lib/presentation'
import { cn } from '@/lib/utils'
import { SlideView } from './SlideCanvas'

/**
 * Grid view of the whole deck (PowerPoint's slide sorter): drag to reorder, Delete removes,
 * Ctrl+D duplicates, Enter or double-click opens the slide for editing.
 */
export function SlideSorter({
  slides,
  currentId,
  font,
  onSelect,
  onOpen,
  onMove,
  onDuplicate,
  onDelete,
}: {
  slides: SlideData[]
  currentId: string
  font?: string | null
  onSelect: (id: string) => void
  /** Leave the grid and edit this slide. */
  onOpen: (id: string) => void
  onMove: (id: string, to: number) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [drag, setDrag] = useState<{ id: string; over: number | null } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const index = Math.max(0, slides.findIndex((s) => s.id === currentId))
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-slide-id="${currentId}"]`)?.focus({ preventScroll: false })
  }, [currentId])

  const onKeyDown = (e: React.KeyboardEvent) => {
    const cols = Math.max(1, Math.round((ref.current?.clientWidth ?? 1000) / 280))
    const go = (i: number) => {
      e.preventDefault()
      const s = slides[Math.max(0, Math.min(slides.length - 1, i))]
      if (s) onSelect(s.id)
    }
    if (e.key === 'ArrowRight') go(index + 1)
    else if (e.key === 'ArrowLeft') go(index - 1)
    else if (e.key === 'ArrowDown') go(index + cols)
    else if (e.key === 'ArrowUp') go(index - cols)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(slides.length - 1)
    else if (e.key === 'Enter') {
      e.preventDefault()
      onOpen(currentId)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      onDelete(currentId)
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      onDuplicate(currentId)
    }
  }

  return (
    <div ref={ref} role="listbox" aria-label="All slides" data-testid="slide-sorter" className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(250px,1fr))] content-start gap-x-6 gap-y-7 overflow-auto bg-black/[0.025] p-8 dark:bg-white/[0.02]" onKeyDown={onKeyDown}>
      {slides.map((s, i) => (
        <div
          key={s.id}
          role="option"
          tabIndex={s.id === currentId ? 0 : -1}
          aria-selected={s.id === currentId}
          aria-label={`Slide ${i + 1}: ${slideTitle(s, i)}${s.hidden ? ' (hidden)' : ''}`}
          data-slide-id={s.id}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', s.id)
            setDrag({ id: s.id, over: null })
          }}
          onDragOver={(e) => {
            if (!drag) return
            e.preventDefault()
            const r = e.currentTarget.getBoundingClientRect()
            const after = e.clientX > r.left + r.width / 2
            setDrag({ ...drag, over: i + (after ? 1 : 0) })
          }}
          onDrop={(e) => {
            e.preventDefault()
            if (drag && drag.over !== null) {
              const from = slides.findIndex((x) => x.id === drag.id)
              onMove(drag.id, drag.over > from ? drag.over - 1 : drag.over)
            }
            setDrag(null)
          }}
          onDragEnd={() => setDrag(null)}
          onClick={() => onSelect(s.id)}
          onDoubleClick={() => onOpen(s.id)}
          className="group relative cursor-pointer outline-none"
        >
          {drag && drag.id !== s.id && drag.over === i && <span className="absolute -left-[14px] bottom-6 top-0 w-[3px] rounded bg-[#2383e2]" />}
          {drag && drag.id !== s.id && drag.over === i + 1 && i === slides.length - 1 && <span className="absolute -right-[14px] bottom-6 top-0 w-[3px] rounded bg-[#2383e2]" />}
          <div
            className={cn(
              'overflow-hidden rounded-lg shadow-sm ring-1 ring-black/10 transition dark:ring-white/10',
              s.id === currentId && 'ring-[3px] ring-[#2383e2] dark:ring-[#2383e2]',
              s.hidden && 'opacity-45',
              drag?.id === s.id && 'opacity-40',
            )}
          >
            <SlideView slide={s} font={font} still />
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className="tabular-nums opacity-50">{i + 1}</span>
            <span className="truncate opacity-75">{slideTitle(s, i)}</span>
            {s.hidden && <EyeOff size={12} className="shrink-0 opacity-50" aria-label="Hidden" />}
            <span className="flex-1" />
            <span className="flex gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
              <button type="button" aria-label="Duplicate slide" title="Duplicate (Ctrl+D)" className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={(e) => (e.stopPropagation(), onDuplicate(s.id))}>
                <Copy size={13} />
              </button>
              <button type="button" aria-label="Delete slide" title="Delete (Delete)" disabled={slides.length <= 1} className="rounded p-1 hover:bg-black/5 hover:text-red-600 disabled:opacity-30 dark:hover:bg-white/10" onClick={(e) => (e.stopPropagation(), onDelete(s.id))}>
                <Trash2 size={13} />
              </button>
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * The slides laid out for print (one 1280×720 page each), drawn off screen. While it's shown
 * the page prints only it (see .pn-print-root in index.css).
 */
export function PrintDeck({ slides, font }: { slides: SlideData[]; font?: string | null }) {
  return createPortal(
    <div className="pn-print-root" data-testid="print-deck" aria-hidden>
      {slides.map((s) => (
        <div key={s.id} className="pn-print-page">
          <SlideView slide={s} font={font} width={1280} still />
        </div>
      ))}
    </div>,
    document.body,
  )
}
