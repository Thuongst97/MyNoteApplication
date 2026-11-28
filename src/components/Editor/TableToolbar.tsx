import { useEffect } from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import { CellSelection } from '@tiptap/pm/tables'
import { BubbleMenu } from '@tiptap/react/menus'
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Columns3,
  Heading,
  ListOrdered,
  Rows3,
  TableCellsMerge,
  Trash2,
} from 'lucide-react'
import { cn } from '@/lib/utils'

/** The <table> element around the cursor, if any. */
function currentTable(editor: Editor): HTMLElement | null {
  const { view, state } = editor
  try {
    const at = view.domAtPos(state.selection.from).node
    const el = at instanceof HTMLElement ? at : at.parentElement
    return el?.closest('table') ?? null
  } catch {
    return null
  }
}

/** Floating toolbar under a table while the cursor is inside it: add/remove rows & columns, header, delete. */
/** `appendTo`: where the menu element lives (e.g. document.body when the editor is zoomed). */
export function TableToolbar({ editor, appendTo }: { editor: Editor; appendTo?: HTMLElement }) {
  const run = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => fn(editor.chain().focus()).run()
  // When this editor loses focus (e.g. another box on a slide is clicked), re-check the
  // toolbar so it doesn't stay up next to a table nobody is editing.
  useEffect(() => {
    const onBlur = () =>
      setTimeout(() => {
        if (!editor.isDestroyed && !editor.isFocused) editor.view.dispatch(editor.state.tr.setMeta('tableToolbar', 'hide').setMeta('addToHistory', false))
      })
    editor.on('blur', onBlur)
    return () => void editor.off('blur', onBlur)
  }, [editor])
  // Re-evaluated on every transaction so buttons enable/disable as the cursor moves.
  const can = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      if (!e.isActive('table')) return null
      const c = e.can()
      return {
        addRowBefore: c.addRowBefore(),
        addRowAfter: c.addRowAfter(),
        deleteRow: c.deleteRow(),
        addColumnBefore: c.addColumnBefore(),
        addColumnAfter: c.addColumnAfter(),
        deleteColumn: c.deleteColumn(),
        toggleHeaderRow: c.toggleHeaderRow(),
        mergeOrSplit: c.mergeOrSplit(),
        deleteTable: c.deleteTable(),
        numbered: !!e.getAttributes('table').numbered,
      }
    },
  }) ?? {
    addRowBefore: false,
    addRowAfter: false,
    deleteRow: false,
    addColumnBefore: false,
    addColumnAfter: false,
    deleteColumn: false,
    toggleHeaderRow: false,
    mergeOrSplit: false,
    deleteTable: false,
    numbered: false,
  }
  return (
    <BubbleMenu
      editor={editor}
      appendTo={appendTo}
      pluginKey="tableToolbar"
      options={{ placement: 'bottom-start', offset: 6, flip: true, shift: { padding: 8 } }}
      // Hidden while text is selected inside a cell, where the formatting toolbar shows instead.
      // Only in the editor being typed in (slides have one editor per box, each keeps its cursor).
      shouldShow={({ editor: e, state }) => e.isEditable && e.isFocused && e.isActive('table') && (state.selection.empty || state.selection instanceof CellSelection)}
      getReferencedVirtualElement={() => {
        const table = currentTable(editor)
        return table ? { getBoundingClientRect: () => table.getBoundingClientRect() } : null
      }}
      className="no-drag z-40"
    >
      <div
        role="toolbar"
        aria-label="Table"
        className="flex items-center gap-0.5 rounded-lg border border-black/10 bg-white p-1 text-ink-light shadow-lg dark:border-white/10 dark:bg-[#252525] dark:text-ink-dark"
        onMouseDown={(e) => e.preventDefault()}
      >
        <Btn label="Add row above" onClick={() => run((c) => c.addRowBefore())} disabled={!can.addRowBefore}>
          <ArrowUpToLine size={15} />
        </Btn>
        <Btn label="Add row below" onClick={() => run((c) => c.addRowAfter())} disabled={!can.addRowAfter}>
          <ArrowDownToLine size={15} />
        </Btn>
        <Btn label="Delete row" onClick={() => run((c) => c.deleteRow())} disabled={!can.deleteRow} danger>
          <Rows3 size={15} />
        </Btn>
        <Sep />
        <Btn label="Add column left" onClick={() => run((c) => c.addColumnBefore())} disabled={!can.addColumnBefore}>
          <ArrowLeftToLine size={15} />
        </Btn>
        <Btn label="Add column right" onClick={() => run((c) => c.addColumnAfter())} disabled={!can.addColumnAfter}>
          <ArrowRightToLine size={15} />
        </Btn>
        <Btn label="Delete column" onClick={() => run((c) => c.deleteColumn())} disabled={!can.deleteColumn} danger>
          <Columns3 size={15} />
        </Btn>
        <Sep />
        <Btn label="Header row on/off" onClick={() => run((c) => c.toggleHeaderRow())} disabled={!can.toggleHeaderRow}>
          <Heading size={15} />
        </Btn>
        <Btn label={can.numbered ? 'Row numbers: on' : 'Number rows'} onClick={() => run((c) => c.toggleTableNumbers())} active={can.numbered}>
          <ListOrdered size={15} />
        </Btn>
        <Btn label="Merge or split cells" onClick={() => run((c) => c.mergeOrSplit())} disabled={!can.mergeOrSplit}>
          <TableCellsMerge size={15} />
        </Btn>
        <Sep />
        <Btn label="Delete table" onClick={() => run((c) => c.deleteTable())} disabled={!can.deleteTable} danger>
          <Trash2 size={15} />
        </Btn>
      </div>
    </BubbleMenu>
  )
}

function Btn({ children, label, onClick, disabled, danger, active }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-md p-1.5 hover:bg-black/5 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-white/10',
        active && 'bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-500/20 dark:text-blue-300',
        danger && 'hover:text-red-600 dark:hover:text-red-400',
      )}
    >
      {children}
    </button>
  )
}

const Sep = () => <span className="mx-0.5 h-5 w-px bg-black/10 dark:bg-white/10" />
