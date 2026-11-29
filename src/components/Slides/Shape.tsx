import { isDarkColor, shapePath, type ShapeKind, type SlideBox } from '@/lib/presentation'

/** CSS colour of a shape colour value ('accent' follows the deck theme). */
export const shapeCss = (v: string | undefined, fallback: string) => (!v ? fallback : v === 'accent' ? 'var(--st-accent, #2383e2)' : v)

/** Text colour class for text on a shape's fill: light on dark fills, dark on light ones. */
export function shapeInkClass(box: Pick<SlideBox, 'fill' | 'shape'>, accent?: string | null): string {
  const fill = box.fill ?? 'accent'
  if (box.shape === 'line' || fill === 'none') return ''
  const color = fill === 'accent' ? (accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#2383e2') : fill
  return isDarkColor(color) ? 'slide-shape-ink-light' : 'slide-shape-ink-dark'
}

/**
 * The drawing of a shape, filling its box. It's drawn for the box's saved size; while the
 * box is being resized it stretches (outline width kept) until the new size is saved.
 */
export function ShapeSvg({ box }: { box: SlideBox }) {
  if (!box.shape) return null
  const w = box.w
  const h = box.h ?? 200
  const line = box.shape === 'line'
  const sw = box.stroke && box.stroke !== 'none' ? (box.strokeWidth ?? 3) : 0
  return (
    <svg className="slide-shape-svg" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden data-shape={box.shape}>
      <path
        d={shapePath(box.shape, w, h, line ? 0 : sw / 2)}
        fill={line ? 'none' : shapeCss(box.fill, 'var(--st-accent, #2383e2)')}
        stroke={sw ? shapeCss(box.stroke, 'none') : 'none'}
        strokeWidth={sw}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** A small picture of a shape (menus). */
export function ShapeIcon({ kind, size = 22 }: { kind: ShapeKind; size?: number }) {
  const w = size + 6
  const h = size
  const line = kind === 'line'
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={shapePath(kind, w, h, 1.5)} fill={line ? 'none' : 'currentColor'} fillOpacity={0.18} stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  )
}
