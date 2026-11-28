import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { Check, Copy, Eraser, FolderOpen, Play, ShieldAlert, Square, SquareTerminal, X } from 'lucide-react'
import { HighlightedTextarea } from '../code/HighlightedTextarea'
import { api } from '@/lib/api'
import { newId, cn } from '@/lib/utils'
import {
  MAX_LIVE_OUTPUT,
  MAX_SAVED_OUTPUT,
  SHELLS,
  effectiveShell,
  formatDuration,
  keepTail,
  shellsFor,
  stripAnsi,
  type ShellId,
  type TerminalExit,
  type TerminalStream,
} from '@/lib/terminal'

type Chunk = { stream: TerminalStream; text: string }

/** One subscription to the main process's terminal events, shared by every block. */
const listeners = new Map<string, { data: (s: TerminalStream, t: string) => void; exit: (x: TerminalExit) => void }>()
let subscribed = false
function listen(runId: string, l: { data: (s: TerminalStream, t: string) => void; exit: (x: TerminalExit) => void }) {
  if (!subscribed) {
    subscribed = true
    api.terminal.onData((id, stream, text) => listeners.get(id)?.data(stream, text))
    api.terminal.onExit((x) => {
      listeners.get(x.runId)?.exit(x)
      listeners.delete(x.runId)
    })
  }
  listeners.set(runId, l)
  return () => listeners.delete(runId)
}

const PROMPT: Record<ShellId, string> = { powershell: 'PS>', pwsh: 'PS>', cmd: '>', bash: '$', zsh: '%', sh: '$' }

/** Terminal block: a command, a Run button, and the output underneath. */
export function TerminalView({ node, updateAttributes, editor, selected }: NodeViewProps) {
  const { command, cwd, output, exitCode, ranAt, durationMs, trusted } = node.attrs as {
    command: string
    cwd: string
    output: string
    exitCode: number | null
    ranAt: number | null
    durationMs: number | null
    trusted: boolean
  }
  const platform = api.platform
  const shell = effectiveShell(node.attrs.shell, platform)
  const editable = editor.isEditable
  const [runId, setRunId] = useState<string | null>(null)
  const [chunks, setChunks] = useState<Chunk[] | null>(null)
  const [status, setStatus] = useState<{ kind: 'ok' | 'fail' | 'stopped' | 'error'; text: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [copied, setCopied] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const outRef = useRef<HTMLPreElement>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const runWhenTrusted = useRef(false)
  const latest = useRef({ updateAttributes })
  latest.current.updateAttributes = updateAttributes

  // A new, empty block: ready to type.
  useEffect(() => {
    if (editable && !command) textRef.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Leaving the page stops listening (the command keeps its last saved output).
  useEffect(() => () => stopRef.current?.(), [])
  // Follow the output while it arrives.
  useEffect(() => {
    const el = outRef.current
    if (el && runId) el.scrollTop = el.scrollHeight
  }, [chunks, runId])

  const start = async () => {
    if (runId || !command.trim()) return
    if (!trusted) return setConfirming(true)
    const id = newId()
    const started = Date.now()
    const all: Chunk[] = []
    let size = 0
    let frame = 0
    const flush = () => {
      frame = 0
      setChunks([...all])
    }
    setChunks([])
    setStatus(null)
    setRunId(id)
    stopRef.current = listen(id, {
      data: (stream, raw) => {
        const text = stripAnsi(raw)
        const last = all[all.length - 1]
        if (last?.stream === stream) last.text += text
        else all.push({ stream, text })
        size += text.length
        // Keep the live view bounded: drop the oldest output.
        while (size > MAX_LIVE_OUTPUT && all.length) {
          const extra = size - MAX_LIVE_OUTPUT
          if (all[0].text.length <= extra) size -= all.shift()!.text.length
          else {
            all[0].text = all[0].text.slice(extra)
            size -= extra
          }
        }
        frame ||= requestAnimationFrame(flush)
      },
      exit: (x) => {
        if (frame) cancelAnimationFrame(frame)
        flush()
        const ms = Date.now() - started
        const text = all.map((c) => c.text).join('')
        setRunId(null)
        stopRef.current = null
        setStatus(
          x.error
            ? { kind: 'error', text: x.error }
            : x.signal
              ? { kind: 'stopped', text: 'Stopped' }
              : x.code === 0
                ? { kind: 'ok', text: 'Done' }
                : { kind: 'fail', text: `Exit code ${x.code}` },
        )
        latest.current.updateAttributes({ output: keepTail(x.error ? `${text}${x.error}\n` : text, MAX_SAVED_OUTPUT), exitCode: x.error ? -1 : x.code, ranAt: started, durationMs: ms })
      },
    })
    const res = await api.terminal.run({ runId: id, command, shell, cwd })
    if ('error' in res) {
      stopRef.current?.()
      stopRef.current = null
      setRunId(null)
      setChunks(null)
      setStatus({ kind: 'error', text: res.error })
    }
  }
  // "Run it" after the warning: run as soon as the block is marked as approved.
  useEffect(() => {
    if (trusted && runWhenTrusted.current) {
      runWhenTrusted.current = false
      void start()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trusted])
  const stop = () => runId && void api.terminal.kill(runId)

  const copy = async () => {
    await navigator.clipboard?.writeText(command).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }

  const live = chunks !== null
  const shownStatus =
    status ?? (exitCode === null ? null : exitCode === 0 ? { kind: 'ok' as const, text: 'Done' } : exitCode === -1 ? { kind: 'error' as const, text: 'Could not run' } : { kind: 'fail' as const, text: `Exit code ${exitCode}` })
  const lines = Math.min(14, Math.max(1, command.split('\n').length))

  return (
    <NodeViewWrapper className={cn('terminal-block my-2 overflow-hidden rounded-lg border border-black/10 bg-[#f7f6f3] dark:border-white/10 dark:bg-[#1f1f1f]', selected && 'ring-2 ring-blue-400/60')} data-terminal="">
      <div contentEditable={false} className="no-drag flex flex-wrap items-center gap-1.5 border-b border-black/5 px-2 py-1 text-xs dark:border-white/10">
        <SquareTerminal size={14} className="opacity-60" />
        <select
          aria-label="Shell"
          value={shell}
          disabled={!editable || !!runId}
          onChange={(e) => updateAttributes({ shell: e.target.value })}
          className="rounded bg-transparent px-1 py-0.5 font-medium outline-none hover:bg-black/5 dark:hover:bg-white/10"
        >
          {shellsFor(platform).map((s) => (
            <option key={s} value={s}>
              {SHELLS[s].label}
            </option>
          ))}
        </select>
        <label className="flex min-w-[120px] flex-1 items-center gap-1 rounded px-1 py-0.5 hover:bg-black/5 dark:hover:bg-white/10" title="Folder the command runs in">
          <FolderOpen size={12} className="shrink-0 opacity-50" />
          <input
            aria-label="Run in folder"
            value={cwd}
            readOnly={!editable}
            onChange={(e) => updateAttributes({ cwd: e.target.value })}
            placeholder="Home folder"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] outline-none placeholder:opacity-50"
          />
        </label>
        <button type="button" onClick={copy} title="Copy command" aria-label="Copy command" className="rounded p-1 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </button>
        {editable && (live || output) && !runId && (
          <button
            type="button"
            title="Clear output"
            aria-label="Clear output"
            onClick={() => {
              setChunks(null)
              setStatus(null)
              updateAttributes({ output: '', exitCode: null, ranAt: null, durationMs: null })
            }}
            className="rounded p-1 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
          >
            <Eraser size={13} />
          </button>
        )}
        {editable &&
          (runId ? (
            <button type="button" onClick={stop} className="flex items-center gap-1 rounded-md bg-[#e03e3e] px-2 py-1 font-medium text-white hover:bg-[#c93535]">
              <Square size={11} fill="currentColor" /> Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void start()}
              disabled={!command.trim()}
              title="Run (Ctrl+Enter)"
              className="flex items-center gap-1 rounded-md bg-[#2f9e5b] px-2 py-1 font-medium text-white hover:bg-[#278a4e] disabled:opacity-40"
            >
              <Play size={11} fill="currentColor" /> Run
            </button>
          ))}
      </div>

      <div contentEditable={false} className="flex gap-2 px-3 py-2">
        <span className="select-none pt-[1px] font-mono text-[13px] leading-[1.5] text-[#2f9e5b]">{PROMPT[shell]}</span>
        <HighlightedTextarea
          ref={textRef}
          language={SHELLS[shell].language}
          value={command}
          readOnly={!editable}
          rows={lines}
          aria-label="Command"
          placeholder={shell === 'cmd' ? 'dir' : shell.startsWith('p') && shell !== 'pwsh' ? 'Get-ChildItem' : 'ls -la'}
          onChange={(e) => updateAttributes({ command: e.target.value, trusted: true })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              void start()
            }
            e.stopPropagation()
          }}
          wrapperClassName="terminal-command flex-1"
          className="w-full resize-none bg-transparent font-mono text-[13px] leading-[1.5] outline-none"
        />
      </div>

      {confirming && (
        <div contentEditable={false} role="alertdialog" aria-label="Run this command?" className="mx-3 mb-2 rounded-md border border-amber-500/40 bg-amber-50 p-2.5 text-xs text-[#5c4300] dark:bg-amber-500/10 dark:text-amber-200">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
            <ShieldAlert size={14} /> This command came from an imported or pasted page
          </div>
          <div className="mb-2 opacity-80">It runs on this computer with your permissions. Read it above and run it only if you trust it.</div>
          <div className="flex gap-1.5">
            <button
              type="button"
              className="rounded bg-[#d9730d] px-2 py-1 font-medium text-white hover:bg-[#bf650b]"
              onClick={() => {
                setConfirming(false)
                runWhenTrusted.current = true
                updateAttributes({ trusted: true })
              }}
            >
              Run it
            </button>
            <button type="button" className="flex items-center gap-1 rounded px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setConfirming(false)}>
              <X size={12} /> Cancel
            </button>
          </div>
        </div>
      )}

      {(live || output || shownStatus) && (
        <div contentEditable={false} className="border-t border-black/5 dark:border-white/10">
          {(live ? chunks!.length > 0 : !!output) && (
            <pre
              ref={outRef}
              data-terminal-output=""
              className="selectable-text m-0 max-h-[320px] overflow-auto whitespace-pre-wrap break-words bg-black/[0.03] px-3 py-2 font-mono text-[12.5px] leading-[1.5] dark:bg-black/25"
            >
              {live ? chunks!.map((c, i) => (c.stream === 'stderr' ? <span key={i} className="text-[#c4323a] dark:text-[#ff7b72]">{c.text}</span> : <span key={i}>{c.text}</span>)) : output}
            </pre>
          )}
          <div className="flex items-center gap-2 px-3 py-1 text-[11px]">
            {runId ? (
              <span className="flex items-center gap-1.5 opacity-70">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#2f9e5b]" /> Running…
              </span>
            ) : (
              shownStatus && (
                <span className={cn('font-medium', shownStatus.kind === 'ok' ? 'text-[#2f9e5b]' : shownStatus.kind === 'stopped' ? 'opacity-60' : 'text-[#c4323a] dark:text-[#ff7b72]')}>
                  {shownStatus.kind === 'ok' ? '✓ ' : shownStatus.kind === 'stopped' ? '■ ' : '✗ '}
                  {shownStatus.text}
                </span>
              )
            )}
            {!runId && durationMs !== null && <span className="opacity-50">{formatDuration(durationMs)}</span>}
            {!runId && ranAt && <span className="opacity-50">{new Date(ranAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span>}
          </div>
        </div>
      )}
    </NodeViewWrapper>
  )
}
