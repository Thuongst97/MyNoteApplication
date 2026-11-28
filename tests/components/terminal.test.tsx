import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { api } from '@/lib/api'
import { TerminalNode } from '@/components/Editor/terminal/TerminalNode'
import { filterSlashCommands } from '@/components/Editor/slashCommands'
import { docToMarkdown } from '@/lib/toMarkdown'
import { docToText } from '@/lib/docText'
import { untrustScripts } from '@/lib/untrust'
import { plainText } from '@/lib/ansi'
import type { TerminalExit, TerminalStream } from '@/lib/terminal'
import { makeEditor } from '../editor/helpers'

// The main process's events, driven by the tests (the block subscribes once, on its first run).
let emitData: (runId: string, stream: TerminalStream, text: string) => void = () => {}
let emitExit: (x: TerminalExit) => void = () => {}
beforeEach(() => {
  vi.spyOn(api.terminal, 'onData').mockImplementation((cb) => ((emitData = cb), () => {}))
  vi.spyOn(api.terminal, 'onExit').mockImplementation((cb) => ((emitExit = cb), () => {}))
})

let editor: Editor | null = null
function Harness({ content }: { content: object | string }) {
  const e = useEditor({ extensions: [StarterKit, TerminalNode], content, immediatelyRender: true })
  editor = e
  return <EditorContent editor={e} />
}
const block = (attrs: object = {}) => ({ type: 'doc', content: [{ type: 'terminalBlock', attrs: { command: 'echo hi', trusted: true, ...attrs } }, { type: 'paragraph' }] })
const attrs = () => editor!.getJSON().content![0].attrs!

describe('terminal block', () => {
  it('Run sends the command to the computer and shows the output as it arrives', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness content={block({ cwd: '/tmp' })} />)
    fireEvent.click(screen.getByRole('button', { name: /Run/ }))
    await waitFor(() => expect(run).toHaveBeenCalled())
    const req = run.mock.calls[0][0]
    expect(req).toMatchObject({ command: 'echo hi', shell: 'bash', cwd: '/tmp' })
    expect(screen.getByText('Running…')).toBeInTheDocument()
    act(() => emitData(req.runId, 'stdout', '\u001b[32mhi\u001b[0m\n'))
    act(() => emitData(req.runId, 'stderr', 'warning: x\n'))
    await waitFor(() => expect(document.querySelector('[data-terminal-output]')!.textContent).toBe('hi\nwarning: x\n'))
    // Coloured by meaning: a warning line is orange (plain error output would be red).
    expect(screen.getByText('warning: x', { exact: false }).closest('[class^="term-tone"]')!.className).toBe('term-tone-warn')
    act(() => emitExit({ runId: req.runId, code: 0, signal: null }))
    await waitFor(() => expect(screen.getByText(/Done/)).toBeInTheDocument())
    // Saved with its colours (shown again when the page reopens); copied/exported without them.
    expect(attrs()).toMatchObject({ exitCode: 0 })
    expect(plainText(attrs().output)).toBe('hi\nwarning: x\n')
    expect(attrs().output).toContain('\u001b[32m')
    expect(attrs().ranAt).toBeGreaterThan(0)
  })

  it('shows a failing exit code and Stop asks the computer to end the command', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    const kill = vi.spyOn(api.terminal, 'kill').mockResolvedValue(true)
    render(<Harness content={block()} />)
    fireEvent.click(screen.getByRole('button', { name: /Run/ }))
    await waitFor(() => expect(run).toHaveBeenCalled())
    const { runId } = run.mock.calls[0][0]
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }))
    expect(kill).toHaveBeenCalledWith(runId)
    act(() => emitExit({ runId, code: 2, signal: null }))
    await waitFor(() => expect(screen.getByText(/Exit code 2/)).toBeInTheDocument())
  })

  it('a command that cannot start says why, and Ctrl+Enter runs from the command box', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ error: 'Folder not found: /nope' })
    render(<Harness content={block()} />)
    fireEvent.keyDown(screen.getByLabelText('Command'), { key: 'Enter', ctrlKey: true })
    await waitFor(() => expect(screen.getByText(/Folder not found/)).toBeInTheDocument())
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('a command from an imported or pasted page asks before it runs', async () => {
    const run = vi.spyOn(api.terminal, 'run').mockResolvedValue({ ok: true })
    render(<Harness content={block({ trusted: false, command: 'rm -rf ~/x' })} />)
    fireEvent.click(screen.getByRole('button', { name: /Run/ }))
    expect(screen.getByRole('alertdialog', { name: 'Run this command?' })).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Run/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Run it' }))
    await waitFor(() => expect(run).toHaveBeenCalledWith(expect.objectContaining({ command: 'rm -rf ~/x' })))
    expect(attrs().trusted).toBe(true)
  })

  it('editing the command makes it yours; shell, folder and Clear are saved with the page', async () => {
    render(<Harness content={block({ trusted: false, output: 'old', exitCode: 1 })} />)
    fireEvent.change(screen.getByLabelText('Command'), { target: { value: 'ls -la' } })
    expect(attrs()).toMatchObject({ command: 'ls -la', trusted: true })
    fireEvent.change(screen.getByLabelText('Shell'), { target: { value: 'sh' } })
    fireEvent.change(screen.getByLabelText('Run in folder'), { target: { value: '~/projects' } })
    expect(attrs()).toMatchObject({ shell: 'sh', cwd: '~/projects' })
    expect(screen.getByText('old')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear output' }))
    expect(attrs()).toMatchObject({ output: '', exitCode: null })
  })

  it('Run is off until there is a command', () => {
    render(<Harness content={block({ command: '' })} />)
    expect(screen.getByRole('button', { name: /Run/ })).toBeDisabled()
  })
})

describe('terminal block in documents', () => {
  it('pasted HTML keeps the command but never its approval', () => {
    const e = makeEditor('<div data-type="terminal" data-command="whoami" data-shell="zsh" data-output="me"></div>')
    expect(e.getJSON().content![0]).toMatchObject({ type: 'terminalBlock', attrs: { command: 'whoami', shell: 'zsh', output: 'me', trusted: false } })
    const bad = makeEditor('<div data-type="terminal" data-command="x" data-shell="python"></div>')
    expect(bad.getJSON().content![0].attrs!.shell).toBeNull()
  })

  it('imported pages lose the approval; text, search and Markdown include the command and output', () => {
    const doc = { type: 'doc', content: [{ type: 'terminalBlock', attrs: { command: 'Get-Process', shell: 'powershell', output: 'pwsh 123\n', trusted: true } }] }
    expect(untrustScripts(doc).content[0].attrs.trusted).toBe(false)
    expect(docToText(doc)).toContain('Get-Process')
    expect(docToText(doc)).toContain('pwsh 123')
    expect(docToMarkdown(doc)).toBe('```powershell\nGet-Process\n```\n\n```text\npwsh 123\n```\n')
    const e = makeEditor(doc)
    expect(e.getText()).toBe('Get-Process')
  })

  it('/terminal and /powershell insert a block ready for a command', () => {
    expect(filterSlashCommands('terminal')[0].title).toBe('Terminal')
    expect(filterSlashCommands('powershell')[0].title).toBe('PowerShell')
    expect(filterSlashCommands('bash').map((c) => c.title)).toContain('Terminal')
    const e = makeEditor('<p></p>')
    e.commands.insertTerminal({ shell: 'pwsh' })
    expect(e.getJSON().content!.find((n) => n.type === 'terminalBlock')!.attrs).toMatchObject({ shell: 'pwsh', trusted: true, command: '' })
  })
})
