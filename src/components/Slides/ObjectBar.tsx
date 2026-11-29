import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDownToLine, ArrowUpToLine, Ban, ChevronDown, Copy, PaintBucket, Square, Trash2 } from 'lucide-react'
import { OUTLINE_WIDTHS, SHAPE_COLORS, type AlignHow, type SlideBox } from '@/lib/presentation'
import { cn } from '@/lib/utils'

const ALIGNS: Array<[AlignHow, string, typeof Square]> = [
  ['left', 'Align left', AlignStartVertical],
  ['center', 'Align center', AlignCenterVertical],
  ['right', 'Align right', AlignEndVertical],
  ['top', 'Align top', AlignStartHorizontal],
  ['middle', 'Align middle', AlignCenterHorizontal],
  ['bottom', 'Align bottom', AlignEndHorizontal],
]

/** Where an element is on screen, followed every frame while `on` (it moves while dragged). */
function useScreenRect(selector: string | null) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  useLayoutEffect(() => {
    if (!selector) return setRect(null)
    let frame = 0
    let last = ''
    const tick = () => {
      const el = document.querySelector(selector)
      const r = el?.getBoundingClientRect() ?? null
      const key = r ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : ''
      if (key !== last) {
        last = key
        setRect(r)
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [selector])
  return rect
}

/**
 * A small toolbar floating above the selected object on the slide: fill and outline for
 * shapes, align, arrange, duplicate and delete. The top toolbar stays the same.
 */
export function ObjectBar({
  selected,
  box,
  onPatch,
  onAlign,
  onForward,
  onBackward,
  onDuplicate,
  onDelete,
  accent,
}: {
  /** The selected object ('main' = the text area). */
  selected: string
  /** The selected box (null for the text area). */
  box: SlideBox | null
  onPatch: (patch: Partial<SlideBox>) => void
  onAlign: (how: AlignHow) => void
  onForward: () => void
  onBackward: () => void
  onDuplicate: () => void
  onDelete: () => void
  /** The deck theme's accent (shown for "Theme colour"). */
  accent?: string
}) {
  const rect = useScreenRect(`[data-testid="slide-edit-surface"] [data-object-id="${CSS.escape(selected)}"]`)
  const [menu, setMenu] = useState<'fill' | 'outline' | 'align' | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => setMenu(null), [selected])
  useEffect(() => {
    if (!menu) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  // Above the object (12 px clear of its handles); below it when there's no room above.
  const H = 38
  const top = rect ? (rect.top - H - 18 < 50 ? rect.bottom + 16 : rect.top - H - 18) : 0
  const left = rect ? Math.max(8, Math.min(window.innerWidth - 380, rect.left)) : 0
  const shape = box?.shape
  const icon = 'flex h-8 w-8 items-center justify-center rounded-md hover:bg-black/[0.06] dark:hover:bg-white/10'
  const keep = (e: React.MouseEvent) => e.preventDefault() // keep the text cursor where it is

  return createPortal(
    <div
      ref={ref}
      role="toolbar"
      aria-label="Object"
      data-testid="object-bar"
      onMouseDown={(e) => {
        keep(e)
        e.stopPropagation()
      }}
      className="fixed z-[60] flex h-[38px] animate-pop-in items-center gap-0.5 rounded-lg border border-black/10 bg-white px-1 text-[#37352f] shadow-[0_6px_24px_rgba(0,0,0,0.14)] dark:border-white/10 dark:bg-[#2b2b2b] dark:text-[#e6e6e4]"
      style={{ top, left, visibility: rect ? 'visible' : 'hidden', ...(accent && { '--pn-accent-preview': accent }) } as React.CSSProperties}
    >
      {shape && shape !== 'line' && (
        <div className="relative">
          <button type="button" className={cn(icon, 'w-auto gap-1 px-1.5')} aria-label="Fill" title="Fill colour" aria-expanded={menu === 'fill'} onMouseDown={keep} onClick={() => setMenu((m) => (m === 'fill' ? null : 'fill'))}>
            <PaintBucket size={15} />
            <ColorDot value={box.fill ?? 'accent'} />
            <ChevronDown size={12} className="opacity-50" />
          </button>
          {menu === 'fill' && <ColorMenu label="Fill colour" value={box.fill ?? 'accent'} onPick={(fill) => onPatch({ fill: fill === 'accent' ? undefined : fill })} />}
        </div>
      )}
      {shape && (
        <div className="relative">
          <button type="button" className={cn(icon, 'w-auto gap-1 px-1.5')} aria-label="Outline" title="Outline" aria-expanded={menu === 'outline'} onMouseDown={keep} onClick={() => setMenu((m) => (m === 'outline' ? null : 'outline'))}>
            <Square size={15} />
            <ColorDot value={box.stroke ?? 'none'} />
            <ChevronDown size={12} className="opacity-50" />
          </button>
          {menu === 'outline' && (
            <ColorMenu
              label="Outline colour"
              value={box.stroke ?? 'none'}
              noNone={shape === 'line'}
              onPick={(stroke) => onPatch(stroke === 'none' ? { stroke: undefined, strokeWidth: undefined } : { stroke, strokeWidth: box.strokeWidth ?? 3 })}
            >
              {box.stroke && (
                <div className="mt-1.5 flex items-center gap-1 border-t border-black/5 pt-1.5 dark:border-white/10" role="radiogroup" aria-label="Outline width">
                  {OUTLINE_WIDTHS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      role="radio"
                      aria-checked={(box.strokeWidth ?? 3) === w}
                      aria-label={`Outline ${w} px`}
                      onClick={() => onPatch({ strokeWidth: w })}
                      className={cn('flex h-7 flex-1 items-center justify-center rounded hover:bg-black/5 dark:hover:bg-white/10', (box.strokeWidth ?? 3) === w && 'bg-blue-500/15')}
                    >
                      <span className="block w-8 rounded-full bg-current" style={{ height: Math.max(1, w / 2) }} />
                    </button>
                  ))}
                </div>
              )}
            </ColorMenu>
          )}
        </div>
      )}
      {shape && <div className="mx-0.5 h-5 w-px bg-black/10 dark:bg-white/10" />}
      <div className="relative">
        <button type="button" className={icon} title="Align on slide" aria-label="Align on slide" aria-expanded={menu === 'align'} onMouseDown={keep} onClick={() => setMenu((m) => (m === 'align' ? null : 'align'))}>
          <AlignCenterVertical size={15} />
        </button>
        {menu === 'align' && (
          <div role="menu" aria-label="Align" className="absolute left-0 top-full z-10 mt-1.5 grid w-[200px] animate-pop-in grid-cols-3 gap-0.5 rounded-lg border border-black/10 bg-white p-1 shadow-lg dark:border-white/10 dark:bg-[#252525]">
            {ALIGNS.map(([how, label, Icon]) => (
              <button
                key={how}
                type="button"
                role="menuitem"
                title={label}
                aria-label={label}
                onMouseDown={keep}
                onClick={() => {
                  onAlign(how)
                  setMenu(null)
                }}
                className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <Icon size={16} /> {label.replace('Align ', '')}
              </button>
            ))}
          </div>
        )}
      </div>
      {box && (
        <>
          <button type="button" className={icon} title="Bring forward" aria-label="Bring forward" onMouseDown={keep} onClick={onForward}>
            <ArrowUpToLine size={15} />
          </button>
          <button type="button" className={icon} title="Send backward" aria-label="Send backward" onMouseDown={keep} onClick={onBackward}>
            <ArrowDownToLine size={15} />
          </button>
          <button type="button" className={icon} title="Duplicate (Ctrl+D)" aria-label="Duplicate box" onMouseDown={keep} onClick={onDuplicate}>
            <Copy size={15} />
          </button>
          <div className="mx-0.5 h-5 w-px bg-black/10 dark:bg-white/10" />
          <button type="button" className={cn(icon, 'hover:text-red-600')} title="Delete (Delete)" aria-label="Delete box" onMouseDown={keep} onClick={onDelete}>
            <Trash2 size={15} />
          </button>
        </>
      )}
    </div>,
    document.body,
  )
}

function ColorDot({ value }: { value: string }) {
  if (value === 'none') return <Ban size={13} className="opacity-60" />
  return <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/15 dark:ring-white/25" style={{ background: value === 'accent' ? 'var(--pn-accent-preview, #2383e2)' : value }} />
}

function ColorMenu({ label, value, onPick, noNone, children }: { label: string; value: string; onPick: (v: string) => void; noNone?: boolean; children?: React.ReactNode }) {
  const options = ['accent', ...SHAPE_COLORS, ...(noNone ? [] : ['none'])]
  return (
    <div role="dialog" aria-label={label} className="absolute left-0 top-full z-10 mt-1.5 w-[212px] animate-pop-in rounded-lg border border-black/10 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#252525]">
      <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={c === 'accent' ? 'Theme colour' : c === 'none' ? 'None' : c}
            title={c === 'accent' ? 'Theme colour' : c === 'none' ? 'None' : c}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(c)}
            className={cn('flex h-7 w-7 items-center justify-center rounded-full ring-1 ring-black/15 dark:ring-white/20', value === c && 'ring-2 ring-[#2383e2] ring-offset-1 dark:ring-offset-[#252525]')}
            style={c === 'none' ? undefined : { background: c === 'accent' ? 'var(--pn-accent-preview, #2383e2)' : c }}
          >
            {c === 'none' && <Ban size={14} className="opacity-60" />}
            {c === 'accent' && <span className="text-[9px] font-bold text-white">A</span>}
          </button>
        ))}
      </div>
      {children}
    </div>
  )
}
