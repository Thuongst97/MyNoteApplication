import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { api } from '@/lib/api'
import { ControlBoardNode } from '@/components/Editor/controlBoard/ControlBoardNode'
import { splitKeys } from '@/components/Editor/controlBoard/ControlBoardView'
import { filterSlashCommands } from '@/components/Editor/slashCommands'
import { clampSize, dropIndex, moveButtonTo, normalizeButton, normalizeButtons, newButton, MAX_BUTTONS } from '@/lib/controlBoard'
import { docToMarkdown } from '@/lib/toMarkdown'
import { docToText } from '@/lib/docText'
import { untrustScripts } from '@/lib/untrust'
import type { TerminalExit, TerminalStream } from '@/lib/terminal'
import { makeEditor } from '../editor/helpers'

let emitData: (runId: string, stream: TerminalStream, text: string) => void = () => {}
let emitExit: (x: TerminalExit) => void = () => {}
beforeEach(() => {
  vi.spyOn(api.terminal, 'onData').mockImplementation((cb) => ((emitData = cb), () => {}))
  vi.spyOn(api.terminal, 'onExit').mockImplementation((cb) => ((emitExit = cb), () => {}))
})

const btn = (id: string, label: string, extra: object = {}) => ({ id, label, icon: '📱', color: 'green', style: null, command: `echo ${id}`, shell: null, cwd: '', confirm: false, ...extra })
let editor: Editor | null = null
function Harness({ attrs }: { attrs: object }) {
  // The same content object on every render (a new one would reset the editor).
  const [content] = useState(() => ({ type: 'doc', content: [{ type: 'controlBoard', attrs: { title: 'Tools', trusted: true, ...attrs } }, { type: 'paragraph' }] }))
  const e = useEditor({ extensions: [StarterKit, ControlBoardNode], content, immediatelyRender: true })
  editor = e
  return <EditorContent editor={e} />
}
const attrs = () => editor!.getJSON().content![0].attrs!
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('control board data', () => {
  it('reads buttons safely: unknown values replaced, bad ids renewed, duplicates split, at most 60', () => {
    expect(normalizeButton({ label: 'X', color: 'hotpink', style: 'huge', shell: 'python', icon: '<b>', confirm: 'yes' })).toMatchObject({ label: 'X', color: 'blue', style: null, shell: null, icon: 'b', confirm: false })
    expect(normalizeButton({ id: '../evil' })!.id).not.toBe('../evil')
    const twins = normalizeButtons([{ id: 'a' }, { id: 'a' }])
    expect(twins[0].id).not.toBe(twins[1].id)
    expect(normalizeButtons(Array.from({ length: 80 }, (_, i) => ({ id: `b${i}` })))).toHaveLength(MAX_BUTTONS)
    expect(normalizeButtons('nope')).toEqual([])
    expect(newButton(1)).toMatchObject({ label: 'Button 2', color: 'green', command: '', view: null })
    expect(normalizeButton({ view: 'upside-down' })!.view).toBe('top')
    expect(normalizeButton({})!.view).toBeNull()
  })
})

describe('control board: use', () => {
  it('a button runs its hidden command; its output shows in its own tab and is kept with the page', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness attrs={{ buttons: [btn('a', 'List devices', { cwd: '/tmp', shell: 'sh' }), btn('b', 'Reboot')] }} />)
    expect(screen.queryByText('echo a')).toBeNull() // commands stay hidden
    press('List devices')
    await waitFor(() => expect(run).toHaveBeenCalledWith(expect.objectContaining({ command: 'echo a', shell: 'sh', cwd: '/tmp' })))
    const { runId } = run.mock.calls[0][0]
    // Other buttons don't wait (several commands can run at once).
    expect(screen.getByRole('button', { name: 'Reboot' })).not.toBeDisabled()
    expect(document.querySelector('[data-board-button="a"]')!.className).toMatch(/cb-running/)
    expect(screen.getByRole('tab', { name: 'List devices' })).toHaveAttribute('aria-selected', 'true')
    act(() => emitData(runId, 'stdout', 'emulator-5554 device\n'))
    act(() => emitExit({ runId, code: 0, signal: null }))
    await waitFor(() => expect(screen.getByText(/Done/)).toBeInTheDocument())
    expect(attrs().results.a).toMatchObject({ output: 'emulator-5554 device\n', exitCode: 0, shell: 'sh', cwd: '/tmp' })
    // Results are saved outside Undo: undoing doesn't bring back or remove output.
    act(() => void editor!.commands.undo())
    expect(attrs().results.a).toBeDefined()
  })

  it('several buttons run at the same time, each with its own output tab', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness attrs={{ buttons: [btn('a', 'Send 100 commands'), btn('b', 'Quick check')] }} />)
    press('Send 100 commands')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    press('Quick check')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    const [ida, idb] = run.mock.calls.map((c) => c[0].runId)
    expect(ida).not.toBe(idb)
    act(() => emitData(ida, 'stdout', 'command 1 sent\n'))
    act(() => emitData(idb, 'stdout', 'all good\n'))
    act(() => emitExit({ runId: idb, code: 0, signal: null }))
    // The tab shown is the last button pressed; the first is still running.
    expect(await screen.findByText('all good')).toBeInTheDocument()
    expect(document.querySelector('[data-board-button="a"]')!.className).toMatch(/cb-running/)
    fireEvent.click(screen.getByRole('tab', { name: 'Send 100 commands' }))
    expect(await screen.findByText('command 1 sent')).toBeInTheDocument()
    expect(screen.queryByText('all good')).toBeNull()
    // Pressing a running button again shows its output; it isn't started twice.
    press('Send 100 commands')
    expect(run).toHaveBeenCalledTimes(2)
    act(() => emitExit({ runId: ida, code: 0, signal: null }))
    await waitFor(() => expect(Object.keys(attrs().results).sort()).toEqual(['a', 'b']))
  })

  it('a new run of a button starts with an empty output; a clear screen in the output clears it', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness attrs={{ buttons: [btn('a', 'Build')], results: { a: { output: 'old output\n', exitCode: 0, ranAt: 1, durationMs: 5 } } }} />)
    expect(screen.getByText('old output')).toBeInTheDocument()
    press('Build')
    await waitFor(() => expect(run).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText('old output')).toBeNull())
    const { runId } = run.mock.calls[0][0]
    act(() => emitData(runId, 'stdout', 'step 1\nstep 2\n\u001b[H\u001b[2J\u001b[3Jafter clear\n'))
    act(() => emitData(runId, 'stdout', 'more\f'))
    act(() => emitData(runId, 'stdout', 'final\n'))
    act(() => emitExit({ runId, code: 0, signal: null }))
    await waitFor(() => expect(document.querySelector('[data-terminal-output]')!.textContent).toBe('final\n'))
    expect(attrs().results.a.output).toBe('final\n')
  })

  it('a button with no command says so (it doesn\'t open edit mode)', () => {
    const run = vi.spyOn(api.terminal, 'run')
    render(<Harness attrs={{ buttons: [btn('a', 'Button 7', { command: '' })] }} />)
    press('Button 7')
    expect(screen.getByText(/No command set for “Button 7”/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Board button style')).toBeNull()
    expect(run).not.toHaveBeenCalled()
  })

  it('"Run at folder" boxes say what an empty folder means', () => {
    render(<Harness attrs={{ cwd: '~/work', buttons: [btn('a', 'A')] }} />)
    press('Edit board')
    expect(screen.getByLabelText('Board folder')).toHaveAttribute('placeholder', 'Run at folder (empty: home folder)')
    press('A')
    expect(screen.getByLabelText('Button folder')).toHaveAttribute('placeholder', "Run at folder (empty: board's ~/work)")
  })

  it('board shell and folder apply to buttons without their own; Stop ends a run', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    const kill = vi.spyOn(api.terminal, 'kill').mockResolvedValue(true)
    render(<Harness attrs={{ shell: 'zsh', cwd: '~/work', buttons: [btn('a', 'Logcat')] }} />)
    press('Logcat')
    await waitFor(() => expect(run).toHaveBeenCalledWith(expect.objectContaining({ shell: 'zsh', cwd: '~/work' })))
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }))
    expect(kill).toHaveBeenCalledWith(run.mock.calls[0][0].runId)
  })

  it('"ask first" buttons show the command and run only after Run', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness attrs={{ buttons: [btn('r', 'Reboot', { confirm: true, command: 'adb reboot' })] }} />)
    press('Reboot')
    // A pop-up in the middle of the window, with the command and Run focused.
    const dialog = screen.getByRole('alertdialog', { name: 'Run “Reboot”?' })
    expect(dialog.closest('[data-control-board]')).toBeNull()
    expect(within(dialog).getByText('adb reboot')).toBeInTheDocument()
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Run' }))
    expect(run).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    press('Reboot')
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /Cancel/ }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    press('Reboot')
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith(expect.objectContaining({ command: 'adb reboot' })))
  })

  it('a board from an imported or pasted page asks before running, then is trusted', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness attrs={{ trusted: false, buttons: [btn('a', 'Clean', { command: 'rm -rf ~/tmp/x' })] }} />)
    press('Clean')
    expect(screen.getByRole('alertdialog', { name: 'Run commands from this board?' })).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Trust and run' }))
    await waitFor(() => expect(run).toHaveBeenCalled())
    expect(attrs().trusted).toBe(true)
  })

  it('a command that cannot start says why and frees the board', async () => {
    vi.spyOn(api.terminal, 'run').mockResolvedValue({ error: 'Folder not found: /x' })
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('A')
    await waitFor(() => expect(screen.getByText(/Folder not found/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'B' })).not.toBeDisabled()
  })
})

describe('control board: remote commands (ssh)', () => {
  it('a button with a multi-line ssh command sends it exactly as written', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    const command = "ssh build 'bash -s' <<'EOF'\nset -e\ncd ~/project\ngit pull\nmake build\nEOF"
    render(<Harness attrs={{ shell: 'zsh', buttons: [btn('a', 'Remote build', { command })] }} />)
    press('Remote build')
    await waitFor(() => expect(run).toHaveBeenCalledWith(expect.objectContaining({ command, shell: 'zsh' })))
    const { runId } = run.mock.calls[0][0]
    act(() => emitData(runId, 'stdout', 'Already up to date.\nbuild ok\n'))
    act(() => emitData(runId, 'stderr', 'make: *** [build] Error 2\n'))
    act(() => emitExit({ runId, code: 2, signal: null }))
    await waitFor(() => expect(screen.getByText(/Exit code 2/)).toBeInTheDocument())
    expect(screen.getByText('make: *** [build] Error 2', { exact: false }).closest('[class^="term-tone"]')!.className).toBe('term-tone-error')
  })

  it('Stop on an ssh run shows "Stopped" (even though ssh exits by itself with 255)', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    vi.spyOn(api.terminal, 'kill').mockResolvedValue(true)
    render(<Harness attrs={{ buttons: [btn('a', 'Tail logs', { command: 'ssh -tt build "tail -f /var/log/app.log"' })] }} />)
    press('Tail logs')
    await waitFor(() => expect(run).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }))
    act(() => emitExit({ runId: run.mock.calls[0][0].runId, code: 255, signal: 'SIGTERM' }))
    await waitFor(() => expect(screen.getByText(/Stopped/)).toBeInTheDocument())
  })
})

describe('control board: memory', () => {
  it('runs leave no listeners behind: after they end, and when the board closes mid-run', async () => {
    const { followedRuns } = await import('@/components/Editor/terminal/useCommandRun')
    const before = followedRuns()
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    const kill = vi.spyOn(api.terminal, 'kill').mockResolvedValue(true)
    const { unmount } = render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('A')
    press('B')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    expect(followedRuns()).toBe(before + 2)
    act(() => emitExit({ runId: run.mock.calls[0][0].runId, code: 0, signal: null }))
    expect(followedRuns()).toBe(before + 1)
    // Closing the page while B still runs stops following it.
    unmount()
    expect(followedRuns()).toBe(before)
    expect(kill).not.toHaveBeenCalled() // the command itself keeps going in the main process until it ends
  })
})

describe('control board: edit', () => {
  it('a new board opens in edit mode; Add button creates one to fill in', async () => {
    render(<Harness attrs={{ buttons: [] }} />)
    expect(screen.getByLabelText('Board title')).toBeInTheDocument()
    press('Add button')
    expect(attrs().buttons).toHaveLength(1)
    fireEvent.change(await screen.findByLabelText('Button label'), { target: { value: 'Build' } })
    fireEvent.change(screen.getByLabelText('Button command'), { target: { value: 'npm run build' } })
    expect(attrs().buttons[0]).toMatchObject({ label: 'Build', command: 'npm run build' })
  })

  it('choose each button’s type, colour, shell, folder and "ask first" (quick edits all stick)', async () => {
    render(<Harness attrs={{ trusted: false, buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('Edit board')
    press('A')
    fireEvent.click(screen.getByRole('radio', { name: 'Round' }))
    // Colour: one button that opens a grid of colours.
    fireEvent.click(screen.getByRole('button', { name: 'Button colour' }))
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Button colour' })).getByRole('radio', { name: 'purple' }))
    expect(screen.queryByRole('radiogroup', { name: 'Button colour' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Button shell'), { target: { value: 'sh' } })
    fireEvent.change(screen.getByLabelText('Button folder'), { target: { value: '/opt' } })
    fireEvent.click(screen.getByLabelText('Ask before running'))
    expect(attrs().buttons[0]).toMatchObject({ style: 'round', color: 'purple', shell: 'sh', cwd: '/opt', confirm: true })
    expect(attrs().trusted).toBe(true) // edited by the user
    await waitFor(() => expect(document.querySelector('[data-board-button="a"]')!.getAttribute('data-style')).toBe('round'))
    // The board style applies to buttons without their own.
    fireEvent.change(screen.getByLabelText('Board button style'), { target: { value: 'pill' } })
    await waitFor(() => expect(document.querySelector('[data-board-button="b"]')!.getAttribute('data-style')).toBe('pill'))
    expect(document.querySelector('[data-board-button="a"]')!.getAttribute('data-style')).toBe('round')
  })

  it('move, duplicate and delete buttons; Done returns to use mode', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('Edit board')
    press('B')
    press('Move left')
    expect(attrs().buttons.map((b: { id: string }) => b.id)).toEqual(['b', 'a'])
    fireEvent.click(screen.getByRole('button', { name: /Duplicate/ }))
    expect(attrs().buttons.map((b: { label: string }) => b.label)).toEqual(['B', 'B copy', 'A'])
    await screen.findByDisplayValue('B copy')
    fireEvent.click(screen.getByRole('button', { name: /Delete button/ }))
    expect(attrs().buttons.map((b: { label: string }) => b.label)).toEqual(['B', 'A'])
    press('Done')
    expect(screen.queryByLabelText('Board button style')).toBeNull()
  })
})

describe('control board: arranging buttons', () => {
  const ids = (l: Array<{ id: string }>) => l.map((b) => b.id).join('')
  it('moveButtonTo and dropIndex', () => {
    const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
    expect(ids(moveButtonTo(l, 'a', 2))).toBe('bcad')
    expect(ids(moveButtonTo(l, 'd', 0))).toBe('dabc')
    expect(ids(moveButtonTo(l, 'x', 0))).toBe('abcd')
    // Two rows of two 100×50 slots: a b / c d.
    const rects = [
      { left: 0, top: 0, width: 100, height: 50 },
      { left: 110, top: 0, width: 100, height: 50 },
      { left: 0, top: 60, width: 100, height: 50 },
      { left: 110, top: 60, width: 100, height: 50 },
    ]
    expect(dropIndex(rects, 190, 20, 0)).toBe(1) // a dropped on b's right half → after b
    expect(dropIndex(rects, 120, 20, 0)).toBe(0) // on b's left half → stays first
    expect(dropIndex(rects, 10, 80, 3)).toBe(2) // d onto c's left half → before c
    expect(dropIndex(rects, 200, 80, 0)).toBe(3) // a to the very end
  })

  function slotRects() {
    // jsdom has no layout: give the slots a row of 100 px wide boxes.
    document.querySelectorAll<HTMLElement>('.cb-grid > .cb-slot').forEach((el, i) => {
      el.getBoundingClientRect = () => ({ left: i * 110, top: 0, width: 100, height: 50, right: i * 110 + 100, bottom: 50, x: i * 110, y: 0, toJSON: () => ({}) }) as DOMRect
    })
  }
  const slot = (id: string) => document.querySelector(`[data-board-button="${id}"]`)!.closest('.cb-slot')!

  it('drag a button to a new place in edit mode (a click still selects)', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B'), btn('c', 'C')] }} />)
    press('Edit board')
    slotRects()
    fireEvent.pointerDown(slot('a'), { button: 0, clientX: 50, clientY: 25 })
    fireEvent.pointerMove(window, { clientX: 300, clientY: 25 })
    await waitFor(() => expect(slot('a')).toHaveClass('cb-slot-dragged'))
    expect(slot('c')).toHaveClass('cb-drop-after')
    fireEvent.pointerUp(window, { clientX: 300, clientY: 25 })
    expect(ids(attrs().buttons)).toBe('bca')
    // A plain click (no movement) doesn't move anything.
    fireEvent.pointerDown(slot('b'), { button: 0, clientX: 160, clientY: 25 })
    fireEvent.pointerUp(window, { clientX: 161, clientY: 25 })
    expect(ids(attrs().buttons)).toBe('bca')
  })

  it('Alt+arrows move a button; dragging does nothing outside edit mode', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    slotRects()
    fireEvent.pointerDown(slot('a'), { button: 0, clientX: 50, clientY: 25 })
    fireEvent.pointerMove(window, { clientX: 200, clientY: 25 })
    fireEvent.pointerUp(window, { clientX: 200, clientY: 25 })
    expect(ids(attrs().buttons)).toBe('ab')
    press('Edit board')
    fireEvent.keyDown(screen.getByRole('button', { name: 'A' }), { key: 'ArrowRight', altKey: true })
    expect(ids(attrs().buttons)).toBe('ba')
  })
})

describe('control board: 3D top view, flat, and card buttons', () => {
  it('buttons are 3D (top view) unless the button or the board is set to Flat', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    expect(document.querySelector('[data-board-button="a"]')!.getAttribute('data-view')).toBe('top')
    press('Edit board')
    press('A')
    const look = screen.getByRole('radiogroup', { name: 'Button look' })
    expect(within(look).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Board (3D (top view))', '3D (top view)', 'Flat'])
    fireEvent.click(within(look).getByRole('radio', { name: 'Flat' }))
    expect(attrs().buttons[0].view).toBe('flat')
    await waitFor(() => expect(document.querySelector('[data-board-button="a"]')!.getAttribute('data-view')).toBe('flat'))
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Board look' })).getByRole('radio', { name: 'Flat' }))
    expect(attrs().view).toBe('flat')
    await waitFor(() => expect(document.querySelector('[data-board-button="b"]')!.getAttribute('data-view')).toBe('flat'))
  })

  it('card buttons show their keys on keycaps (or the icon), then the label', async () => {
    render(<Harness attrs={{ style: 'card', buttons: [btn('a', 'Format cells', { keys: 'Ctrl+1' }), btn('b', 'Build', { icon: '📦' })] }} />)
    const a = document.querySelector('[data-board-button="a"]')!
    expect([...a.querySelectorAll('.cb-key .cb-legend')].map((k) => k.textContent)).toEqual(['Ctrl', '1'])
    expect(a.textContent).toContain('Format cells')
    expect(document.querySelector('[data-board-button="b"] .cb-key-icon')!.textContent).toBe('📦')
    press('Edit board')
    press('Build')
    fireEvent.change(screen.getByLabelText('Key text'), { target: { value: 'Ctrl+Shift+B' } })
    expect(attrs().buttons[1].keys).toBe('Ctrl+Shift+B')
    await waitFor(() => expect(document.querySelectorAll('[data-board-button="b"] .cb-key').length).toBe(3))
  })

  it('splits key text like a shortcut', () => {
    expect(splitKeys('Ctrl+1')).toEqual(['Ctrl', '1'])
    expect(splitKeys(' Ctrl + Shift + F ')).toEqual(['Ctrl', 'Shift', 'F'])
    expect(splitKeys('Ctrl++')).toEqual(['Ctrl', '+'])
    expect(splitKeys('')).toEqual([])
    expect(splitKeys('a+b+c+d+e+f')).toHaveLength(4)
  })

  it('views from older versions read as 3D; flat is kept when copied', () => {
    expect(normalizeButton({ view: 'isometric-left' })!.view).toBe('top')
    expect(normalizeButton({ view: 'flat' })!.view).toBe('flat')
    const e = makeEditor({ type: 'doc', content: [{ type: 'controlBoard', attrs: { view: 'flat', buttons: [btn('a', 'A', { view: 'flat', keys: 'F5' })] } }] })
    const copy = makeEditor(e.getHTML()).getJSON().content![0].attrs!
    expect(copy.view).toBe('flat')
    expect(copy.buttons[0]).toMatchObject({ view: 'flat', keys: 'F5' })
    expect(makeEditor('<div data-type="control-board" data-view="perspective-left"></div>').getJSON().content![0].attrs!.view).toBe('top')
  })
})

describe('control board: button size', () => {
  it('sizes are kept between 50% and 250% in 5% steps', () => {
    expect(clampSize(0.1)).toBe(0.5)
    expect(clampSize(9)).toBe(2.5)
    expect(clampSize(1.234)).toBe(1.25)
    expect(normalizeButton({ size: 'big' })!.size).toBeNull()
    expect(normalizeButton({ size: 1.5 })!.size).toBe(1.5)
  })

  it('drag the corner handle to resize the selected button; saved when released', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('Edit board')
    press('A')
    const handle = screen.getByRole('slider', { name: 'Resize button' })
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100 })
    act(() => void window.dispatchEvent(new MouseEvent('pointermove', { clientX: 165, clientY: 165 })))
    // Live preview while dragging, nothing saved yet.
    expect(document.querySelector('[data-board-button="a"]')!.parentElement!.getAttribute('data-size')).toBe('1.5')
    expect(attrs().buttons[0].size ?? null).toBeNull()
    act(() => void window.dispatchEvent(new MouseEvent('pointerup')))
    expect(attrs().buttons[0].size).toBe(1.5)
    // Arrow keys on the handle resize in 10% steps.
    fireEvent.keyDown(await screen.findByRole('slider', { name: 'Resize button' }), { key: 'ArrowDown' })
    expect(attrs().buttons[0].size).toBe(1.4)
  })

  it('size sliders: per button (with "Use board size") and for the whole board', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A'), btn('b', 'B')] }} />)
    press('Edit board')
    fireEvent.change(screen.getByLabelText('Board button size'), { target: { value: '80' } })
    expect(attrs().size).toBe(0.8)
    await waitFor(() => expect(document.querySelector('[data-board-button="b"]')!.parentElement!.getAttribute('data-size')).toBe('0.8'))
    press('A')
    fireEvent.change(screen.getByLabelText('Button size'), { target: { value: '200' } })
    expect(attrs().buttons[0].size).toBe(2)
    fireEvent.click(await screen.findByRole('button', { name: 'Use board size' }))
    expect(attrs().buttons[0].size).toBeNull()
  })

  it('sizes survive copy and paste', () => {
    const e = makeEditor({ type: 'doc', content: [{ type: 'controlBoard', attrs: { size: 1.3, buttons: [btn('a', 'A', { size: 0.7 })] } }] })
    const copy = makeEditor(e.getHTML()).getJSON().content![0].attrs!
    expect(copy.size).toBe(1.3)
    expect(copy.buttons[0].size).toBe(0.7)
  })
})

describe('control board: name, background, output', () => {
  it('the board can be renamed any time by typing in its name (no edit mode needed)', () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A')] }} />)
    expect(screen.queryByLabelText('Board button style')).toBeNull()
    fireEvent.change(screen.getByLabelText('Board title'), { target: { value: 'Android tools' } })
    expect(attrs().title).toBe('Android tools')
  })

  it('background colour for the whole board', async () => {
    render(<Harness attrs={{ buttons: [btn('a', 'A')] }} />)
    press('Edit board')
    expect(screen.queryByRole('radiogroup', { name: 'Board background' })).toBeNull() // only the colour button shows
    fireEvent.click(screen.getByRole('button', { name: 'Board background' }))
    expect(within(screen.getByRole('radiogroup', { name: 'Board background' })).getAllByRole('radio')).toHaveLength(10)
    fireEvent.click(screen.getByRole('radio', { name: 'blue' }))
    expect(attrs().color).toBe('blue')
    await waitFor(() => expect(document.querySelector('[data-control-board]')!.className).toMatch(/cb-tinted/))
    fireEvent.click(screen.getByRole('button', { name: 'Board background' }))
    fireEvent.click(screen.getByRole('radio', { name: 'No colour' }))
    expect(attrs().color).toBe('')
    expect(makeEditor({ type: 'doc', content: [{ type: 'controlBoard', attrs: { color: 'pink' } }] }).getHTML()).toContain('data-color="pink"')
  })

  it('"ask first" is a badge on the corner, not text over the label', () => {
    render(<Harness attrs={{ buttons: [btn('a', 'Reboot', { confirm: true })] }} />)
    const tag = document.querySelector('[data-board-button="a"] .cb-tag')!
    expect(tag.getAttribute('aria-label')).toBe('asks first')
    expect(tag.textContent).toBe('')
  })

  it('a run that prints nothing explains its exit code; output can be copied without colour codes', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    const write = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
    render(<Harness attrs={{ buttons: [btn('a', 'Check'), btn('b', 'Build')] }} />)
    press('Check')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    act(() => emitExit({ runId: run.mock.calls[0][0].runId, code: 1, signal: null }))
    expect(await screen.findByText(/printed nothing and ended with exit code 1/)).toBeInTheDocument()
    press('Build')
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    const id = run.mock.calls[1][0].runId
    act(() => emitData(id, 'stdout', '\u001b[32m✓ built\u001b[0m\n'))
    act(() => emitExit({ runId: id, code: 0, signal: null }))
    await waitFor(() => expect(screen.queryByText(/printed nothing/)).toBeNull())
    expect(screen.getByText('✓ built').getAttribute('style')).toContain('--ansi-green')
    fireEvent.click(screen.getByRole('button', { name: 'Copy output' }))
    await waitFor(() => expect(write).toHaveBeenCalledWith('✓ built\n'))
  })
})

describe('control board in documents', () => {
  const doc = { type: 'doc', content: [{ type: 'controlBoard', attrs: { title: 'Android tools', shell: 'powershell', trusted: true, buttons: [btn('a', 'List devices', { command: 'adb devices' }), btn('b', 'Reboot', { command: 'adb reboot', shell: 'cmd' })], output: 'emulator-5554' } }] }

  it('Markdown lists each button with its command; search finds labels, commands and output', () => {
    expect(docToMarkdown(doc)).toBe('**Android tools**\n\n- List devices\n\n```powershell\nadb devices\n```\n\n- Reboot\n\n```bat\nadb reboot\n```\n')
    const text = docToText(doc)
    for (const s of ['Android tools', 'List devices', 'adb reboot', 'emulator-5554']) expect(text).toContain(s)
  })

  it('imported or pasted boards keep their buttons but never their approval', () => {
    expect(untrustScripts(doc).content[0].attrs.trusted).toBe(false)
    const e = makeEditor(doc)
    const html = e.getHTML()
    const pasted = makeEditor(html)
    const a = pasted.getJSON().content![0].attrs!
    expect(a).toMatchObject({ title: 'Android tools', trusted: false })
    expect(a.buttons.map((b: { command: string }) => b.command)).toEqual(['adb devices', 'adb reboot'])
    expect(makeEditor('<div data-type="control-board" data-buttons="not json"></div>').getJSON().content![0].attrs!.buttons).toEqual([])
  })

  it('/control board inserts an empty board', () => {
    expect(filterSlashCommands('control board')[0].title).toBe('Control board')
    expect(filterSlashCommands('buttons')[0].title).toBe('Control board')
    const e = makeEditor('<p></p>')
    e.commands.insertControlBoard()
    expect(e.getJSON().content!.find((n) => n.type === 'controlBoard')!.attrs).toMatchObject({ buttons: [], trusted: true, style: 'card', view: 'top' })
  })
})
