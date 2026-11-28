import { describe, expect, it } from 'vitest'
import { TextSelection } from '@tiptap/pm/state'
import { docToMarkdown } from '@/lib/toMarkdown'
import { filterSlashCommands } from '@/components/Editor/slashCommands'
import { makeEditor } from './helpers'

const cell = (type: string, text: string) => ({ type, content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }] })
const row = (type: string, ...texts: string[]) => ({ type: 'tableRow', content: texts.map((t) => cell(type, t)) })
const tableDoc = (numbered: boolean, headed = true) => ({
  type: 'doc',
  content: [{ type: 'table', attrs: { numbered }, content: [headed ? row('tableHeader', 'Step', 'Result') : row('tableCell', 'Open', 'OK'), row('tableCell', 'Save', 'OK'), row('tableCell', 'Close', 'Fail')] }],
})
/** Puts the cursor in the first cell's text. */
const intoTable = (e: ReturnType<typeof makeEditor>) => e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, 4)))

describe('tables: auto-numbered rows', () => {
  it('Number rows turns numbering on and off for the table around the cursor', () => {
    const e = makeEditor(tableDoc(false))
    intoTable(e)
    expect(e.commands.toggleTableNumbers()).toBe(true)
    expect(e.getJSON().content![0].attrs!.numbered).toBe(true)
    expect(e.view.dom.querySelector('.table-numbered')).not.toBeNull()
    e.commands.toggleTableNumbers()
    expect(e.getJSON().content![0].attrs!.numbered).toBe(false)
    expect(e.view.dom.querySelector('.table-numbered')).toBeNull()
  })

  it('does nothing outside a table', () => {
    const e = makeEditor('<p>Hello</p>')
    expect(e.commands.toggleTableNumbers()).toBe(false)
  })

  it('numbering is kept when copied as HTML; numbers are not stored in the cells', () => {
    const e = makeEditor(tableDoc(true))
    expect(e.getHTML()).toContain('data-numbered="true"')
    expect(makeEditor(e.getHTML()).getJSON().content![0].attrs!.numbered).toBe(true)
    expect(e.getText()).not.toMatch(/\b1\b/)
  })

  it('Markdown gets a "#" column: header row "#", then 1, 2, 3…', () => {
    expect(docToMarkdown(tableDoc(true))).toBe('| # | Step | Result |\n| --- | --- | --- |\n| 1 | Save | OK |\n| 2 | Close | Fail |\n')
    // Without a header row every row is numbered, under a "#" heading.
    expect(docToMarkdown(tableDoc(true, false))).toBe('| # |  |  |\n| --- | --- | --- |\n| 1 | Open | OK |\n| 2 | Save | OK |\n| 3 | Close | Fail |\n')
    expect(docToMarkdown(tableDoc(false))).toBe('| Step | Result |\n| --- | --- |\n| Save | OK |\n| Close | Fail |\n')
  })

  it('/numbered table inserts a table that is already numbered', () => {
    const cmd = filterSlashCommands('numbered table')[0]
    expect(cmd.title).toBe('Numbered table')
    const e = makeEditor('<p></p>')
    cmd.run(e, { from: 1, to: 1 })
    const table = e.getJSON().content!.find((n) => n.type === 'table')!
    expect(table.attrs!.numbered).toBe(true)
    expect(table.content).toHaveLength(4)
  })
})
