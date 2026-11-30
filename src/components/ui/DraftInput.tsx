import { forwardRef } from 'react'
import { useDraftText } from '@/hooks/useDraftText'
import { HighlightedTextarea } from '@/components/Editor/code/HighlightedTextarea'

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onValue: (text: string) => void }

/** A text input saved into a block: the cursor stays where you type (see useDraftText). */
export const DraftInput = forwardRef<HTMLInputElement, InputProps>(function DraftInput({ value, onValue, onFocus, onBlur, ...rest }, ref) {
  const d = useDraftText(value, onValue)
  return (
    <input
      ref={ref}
      {...rest}
      value={d.value}
      onChange={d.onChange}
      onFocus={(e) => (d.onFocus(), onFocus?.(e))}
      onBlur={(e) => (d.onBlur(), onBlur?.(e))}
    />
  )
})

type CodeProps = Omit<React.ComponentProps<typeof HighlightedTextarea>, 'value' | 'onChange'> & { value: string; onValue: (text: string) => void }

/** A code text area (syntax colours) saved into a block, keeping the cursor where you type. */
export const DraftCode = forwardRef<HTMLTextAreaElement, CodeProps>(function DraftCode({ value, onValue, onFocus, onBlur, ...rest }, ref) {
  const d = useDraftText(value, onValue)
  return (
    <HighlightedTextarea
      ref={ref}
      {...rest}
      value={d.value}
      onChange={d.onChange}
      onFocus={(e) => (d.onFocus(), onFocus?.(e))}
      onBlur={(e) => (d.onBlur(), onBlur?.(e))}
    />
  )
})
