import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/react'
import { IconChooser } from '@/components/ui/IconChooser'
import { insertIconOrEmoji, registerEmojiPicker } from './EmojiInsert'

/** The emoji / tech icon picker, opened at the cursor by Ctrl+; or /emoji; the pick goes into the text. */
export function EmojiInsertPicker({ editor }: { editor: Editor }) {
  const [at, setAt] = useState<{ x: number; y: number; bottom: number } | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(
    () =>
      registerEmojiPicker(editor, () => {
        const c = editor.view.coordsAtPos(editor.state.selection.from)
        setPos(null)
        setAt({ x: c.left, y: c.top, bottom: c.bottom })
      }),
    [editor],
  )

  // Below the cursor, or above it when there's no room; always inside the window.
  useLayoutEffect(() => {
    if (!at || !ref.current) return
    const { offsetWidth: w, offsetHeight: h } = ref.current
    const top = at.bottom + 6 + h <= window.innerHeight - 8 ? at.bottom + 6 : Math.max(8, at.y - 6 - h)
    setPos({ left: Math.min(Math.max(8, at.x), window.innerWidth - w - 8), top })
  }, [at])

  useEffect(() => {
    if (!at) return
    const close = () => {
      setAt(null)
      editor.commands.focus()
    }
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setAt(null)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), close())
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [at, editor])

  if (!at) return null
  return createPortal(
    <div
      ref={ref}
      data-testid="emoji-insert-picker"
      style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
      className="no-drag z-[400] animate-pop-in rounded-lg border border-black/10 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#252525]"
    >
      <IconChooser
        onPick={(v) => {
          setAt(null)
          insertIconOrEmoji(editor, v)
        }}
      />
    </div>,
    document.body,
  )
}
