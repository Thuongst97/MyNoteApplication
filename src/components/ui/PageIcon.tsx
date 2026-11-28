import { ICON_COLORS, parseIcon } from '@/lib/techIcons'
import { cn } from '@/lib/utils'

/**
 * A page or callout icon: an emoji (drawn as text, so it takes the surrounding font size),
 * a vector tech icon, or a protocol badge such as "CAN". `size` is the icon's box in px.
 */
export function PageIcon({ icon, size, className }: { icon: string; size: number; className?: string }) {
  const p = parseIcon(icon)
  if (p.kind === 'emoji') return <>{p.text}</>
  if (p.kind === 'icon') {
    const { Icon } = p.icon
    return (
      <Icon
        data-page-icon={p.icon.key}
        aria-label={p.icon.label}
        size={size}
        strokeWidth={size >= 32 ? 1.5 : 1.9}
        className={cn('inline-block shrink-0 align-[-0.15em]', className)}
        style={p.color ? { color: ICON_COLORS[p.color] } : undefined}
      />
    )
  }
  const long = p.text.length
  return (
    <span
      data-page-badge={p.text}
      aria-label={p.text}
      className={cn('inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded font-bold leading-none tracking-tight text-white', className)}
      style={{
        background: ICON_COLORS[p.color],
        height: Math.round(size * 0.78),
        minWidth: size,
        padding: `0 ${Math.max(2, Math.round(size * 0.12))}px`,
        fontSize: Math.max(7, Math.round(size * (long <= 3 ? 0.42 : long <= 5 ? 0.34 : 0.28))),
        borderRadius: Math.max(3, Math.round(size * 0.16)),
        verticalAlign: '-0.1em',
      }}
    >
      {p.text}
    </span>
  )
}
