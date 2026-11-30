import { useEffect, useRef, useState } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement

/**
 * Props for a text box whose value is saved in a block (node attributes). The block's value
 * comes back a moment after each key press, so binding the box to it directly makes React
 * rewrite the box and the cursor jumps to the end. The box keeps its own text while focused
 * and follows the block's value otherwise (undo, another device, a different item selected).
 */
export function useDraftText(value: string, onChange: (text: string) => void) {
  const [draft, setDraft] = useState(value)
  const focused = useRef(false)
  const latest = useRef(value)
  latest.current = value
  useEffect(() => {
    if (!focused.current) setDraft(value)
  }, [value])
  return {
    value: draft,
    onChange: (e: React.ChangeEvent<Field>) => {
      setDraft(e.target.value)
      onChange(e.target.value)
    },
    onFocus: () => {
      focused.current = true
    },
    onBlur: () => {
      focused.current = false
      setDraft(latest.current)
    },
  }
}
