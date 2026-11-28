import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Popover } from './Popover'
import { cn } from '@/lib/utils'

export interface ColorOption {
  id: string
  /** CSS colour shown in the swatch (empty: "no colour"). */
  swatch: string
  label: string
}

/**
 * One compact colour button (the current colour + ▾); clicking it opens a grid of colours to pick
 * from. Keeps settings rows short instead of showing every colour all the time.
 */
export function ColorChoice({ value, options, onChange, label }: { value: string; options: ColorOption[]; onChange: (id: string) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const current = options.find((o) => o.id === value) ?? options[0]
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`${label}: ${current.label}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 items-center gap-1.5 rounded-md border border-black/10 bg-white px-1.5 text-xs hover:bg-black/[0.03] dark:border-white/15 dark:bg-[#2a2a2a] dark:hover:bg-white/5"
      >
        <Swatch color={current.swatch} />
        <span className="max-w-[80px] truncate capitalize opacity-80">{current.label}</span>
        <ChevronDown size={12} className="opacity-50" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} className="p-2">
        <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-1.5">
          {options.map((o) => (
            <button
              key={o.id || 'none'}
              type="button"
              role="radio"
              aria-checked={o.id === value}
              aria-label={o.label}
              title={o.label}
              onClick={() => {
                onChange(o.id)
                setOpen(false)
              }}
              className={cn('flex h-8 w-8 items-center justify-center rounded-md hover:bg-black/5 dark:hover:bg-white/10', o.id === value && 'bg-black/5 dark:bg-white/10')}
            >
              <Swatch color={o.swatch} big checked={o.id === value} />
            </button>
          ))}
        </div>
      </Popover>
    </>
  )
}

function Swatch({ color, big, checked }: { color: string; big?: boolean; checked?: boolean }) {
  return (
    <span
      className={cn('relative inline-flex shrink-0 items-center justify-center rounded-full border border-black/15 dark:border-white/20', big ? 'h-6 w-6' : 'h-4 w-4')}
      style={color ? { background: color } : { background: 'linear-gradient(135deg, transparent 45%, #e03e3e 46%, #e03e3e 54%, transparent 55%), #fff' }}
    >
      {checked && <Check size={13} strokeWidth={3} className="text-white drop-shadow-[0_0_1px_rgba(0,0,0,0.7)]" />}
    </span>
  )
}
