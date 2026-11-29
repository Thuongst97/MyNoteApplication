import { useEffect, useRef, useState } from 'react'
import type { Editor as TiptapEditor } from '@tiptap/react'
import { ChevronDown, Plus, SquareDashedMousePointer, Type } from 'lucide-react'
import { SHAPES, type ShapeKind } from '@/lib/presentation'
import { ShapeIcon } from './Shape'
import { SLASH_COMMANDS } from '@/components/Editor/slashCommands'

/** Things that can be put on a slide as their own box (titles of slash commands). */
export const INSERTABLE: Array<{ title: string; label?: string; width: number }> = [
  { title: 'Text', label: 'Text box', width: 480 },
  { title: 'Chart', width: 760 },
  { title: 'Table', width: 640 },
  { title: 'Image', width: 560 },
  { title: 'Code', width: 680 },
  { title: 'Mermaid diagram', width: 720 },
  { title: 'PlantUML', width: 720 },
  { title: 'Drawing', width: 640 },
  { title: 'Mind map', width: 720 },
  { title: 'Block equation', label: 'Equation', width: 520 },
  { title: 'Callout', width: 560 },
  { title: 'HTML', width: 640 },
  { title: 'Interactive HTML', width: 640 },
]

/** Fills a new box's empty editor with the block of a slash command (e.g. a chart). */
export function runInsert(editor: TiptapEditor, title: string) {
  const item = SLASH_COMMANDS.find((c) => c.title === title)
  if (!item || title === 'Text') {
    editor.commands.focus('start')
    return
  }
  item.run(editor, { from: 1, to: 1 })
  // The block is added after the box's empty first line: drop that line.
  const doc = editor.state.doc
  const first = doc.firstChild
  if (doc.childCount > 1 && first?.type.name === 'paragraph' && first.content.size === 0) {
    editor.view.dispatch(editor.state.tr.delete(0, first.nodeSize))
  }
}

/** "Insert" menu: shapes and blocks (each becomes its own box), and "Detach block". */
export function InsertMenu({
  onInsert,
  onShape,
  canDetach,
  onDetach,
}: {
  onInsert: (title: string, width: number) => void
  onShape: (kind: ShapeKind) => void
  canDetach: boolean
  onDetach: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  const btn = 'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm hover:bg-black/5 disabled:opacity-35 dark:hover:bg-white/10'

  return (
    <>
      <div ref={ref} className="relative">
        <button aria-label="Insert" type="button" className={btn} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
          <Plus size={15} className="opacity-70" /> <span className="tb-label">Insert</span> <ChevronDown size={13} className="opacity-60" />
        </button>
        {open && (
          <div role="menu" aria-label="Insert" className="absolute left-0 top-full z-50 mt-1 w-[372px] animate-pop-in rounded-lg border border-black/10 bg-white p-1.5 shadow-lg dark:border-white/10 dark:bg-[#252525]">
            <div className="px-1.5 pb-1 pt-0.5 text-[11px] font-medium uppercase tracking-wide opacity-50">Shapes</div>
            <div className="grid grid-cols-5 gap-0.5" role="group" aria-label="Shapes">
              {SHAPES.map((sh) => (
                <button
                  key={sh.id}
                  type="button"
                  role="menuitem"
                  title={sh.label}
                  aria-label={sh.label}
                  onClick={() => {
                    setOpen(false)
                    onShape(sh.id)
                  }}
                  className="flex h-10 items-center justify-center rounded-md text-[#2383e2] hover:bg-black/5 dark:text-[#6aa7ec] dark:hover:bg-white/10"
                >
                  <ShapeIcon kind={sh.id} />
                </button>
              ))}
            </div>
            <div className="mx-1 my-1.5 border-t border-black/5 dark:border-white/10" />
            <div className="px-1.5 pb-1 text-[11px] font-medium uppercase tracking-wide opacity-50">Blocks</div>
            <div className="grid grid-cols-2 gap-0.5">
              {INSERTABLE.map((it) => {
                const cmd = SLASH_COMMANDS.find((c) => c.title === it.title)
                const Icon = it.title === 'Text' ? Type : (cmd?.icon ?? Type)
                return (
                  <button
                    key={it.title}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false)
                      onInsert(it.title, it.width)
                    }}
                    className="flex h-8 items-center gap-2 whitespace-nowrap rounded-md px-2 text-left text-sm hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Icon size={15} className="shrink-0 opacity-70" /> {it.label ?? it.title}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
      <button
        aria-label="Detach block"
        type="button"
        className={btn}
        disabled={!canDetach}
        onMouseDown={(e) => e.preventDefault() /* keep the cursor in the block */}
        onClick={onDetach}
        title="Put the block with the cursor (chart, code, image…) in its own box you can move anywhere"
      >
        <SquareDashedMousePointer size={15} className="opacity-70" /> <span className="tb-label">Detach block</span>
      </button>
    </>
  )
}
