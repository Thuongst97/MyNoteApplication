import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

/**
 * A small pop-up in the middle of the window asking to confirm something (Enter confirms,
 * Esc or a click outside cancels). Used where the question must be seen wherever the user is
 * scrolled, e.g. "Run this command?".
 */
export function ConfirmDialog({
  title,
  icon,
  children,
  confirmLabel,
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  title: ReactNode
  icon?: ReactNode
  children?: ReactNode
  confirmLabel: string
  tone?: 'danger' | 'warning'
  onConfirm: () => void
  onCancel: () => void
}) {
  const confirmRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    confirmRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return createPortal(
    <div className="fixed inset-0 z-[500] flex animate-fade-in items-center justify-center bg-black/35 p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="w-full max-w-[460px] animate-pop-in rounded-xl border border-black/10 bg-white p-4 text-ink-light shadow-2xl dark:border-white/10 dark:bg-[#252525] dark:text-ink-dark">
        <div className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
          {icon}
          {title}
        </div>
        {children}
        <div className="mt-4 flex justify-end gap-2 text-sm">
          <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/10">
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className={cn('rounded-md px-3.5 py-1.5 font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-offset-2', tone === 'danger' ? 'bg-[#e03e3e] hover:bg-[#c93535] focus-visible:ring-red-300' : 'bg-[#d9730d] hover:bg-[#bf650b] focus-visible:ring-amber-300')}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
