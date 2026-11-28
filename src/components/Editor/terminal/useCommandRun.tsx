import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { api } from '@/lib/api'
import { cn, newId } from '@/lib/utils'
import { MAX_LIVE_OUTPUT, MAX_SAVED_OUTPUT, formatDuration, keepTail, type ShellId, type TerminalExit, type TerminalStream } from '@/lib/terminal'
import { parseAnsi, plainText, type AnsiStyle } from '@/lib/ansi'

export type Chunk = { stream: TerminalStream; text: string }
export type RunStatus = { kind: 'ok' | 'fail' | 'stopped' | 'error'; text: string }
export interface RunResult {
  output: string
  exitCode: number | null
  ranAt: number
  durationMs: number
}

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

/**
 * What to say when a run ended without printing anything: otherwise a failure with an empty
 * output area leaves the user guessing.
 */
export function silentRunNote(code: number | null | undefined): string | null {
  if (code === null || code === undefined || code === -1) return null
  if (code === 0) return 'Done, no output.'
  if (code === 127) return 'Command not found (exit code 127). Check the spelling, and that the program is installed and on your PATH. On a Mac, restart PremiumNote after installing a tool so it sees the new PATH.'
  if (code === 126) return 'Permission denied (exit code 126): this file can’t be run. Check it’s a program or script you’re allowed to run.'
  return `The command printed nothing and ended with exit code ${code}, which usually means it failed. Some programs only show their errors in a real terminal window: try the command there, or add an option that makes it explain (like --verbose).`
}

/** The status of a saved run (exit code -1: the command couldn't start). */
export function statusFromExitCode(code: number | null | undefined): RunStatus | null {
  if (code === null || code === undefined) return null
  if (code === 0) return { kind: 'ok', text: 'Done' }
  if (code === -1) return { kind: 'error', text: 'Could not run' }
  return { kind: 'fail', text: `Exit code ${code}` }
}

/**
 * Runs one command at a time on this computer and follows its output: live chunks while it runs
 * (bounded), then `onFinish` with the output to keep, the exit code and the timing.
 */
export function useCommandRun(onFinish: (r: RunResult) => void) {
  const [runId, setRunId] = useState<string | null>(null)
  const [chunks, setChunks] = useState<Chunk[] | null>(null)
  const [status, setStatus] = useState<RunStatus | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const finish = useRef(onFinish)
  finish.current = onFinish
  // Leaving the page stops listening (the block keeps its last saved output).
  useEffect(() => () => stopRef.current?.(), [])

  /** Starts the command; false when it couldn't start (the reason is in `status`). */
  const start = async ({ command, shell, cwd }: { command: string; shell: ShellId; cwd: string }): Promise<boolean> => {
    if (runId || !command.trim()) return false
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
        // Colour codes are kept (drawn as colours); other terminal codes go when drawn.
        const text = raw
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
        const text = all.map((c) => c.text).join('')
        setRunId(null)
        stopRef.current = null
        setStatus(x.error ? { kind: 'error', text: x.error } : x.signal ? { kind: 'stopped', text: 'Stopped' } : (statusFromExitCode(x.code) ?? { kind: 'fail', text: 'Ended' }))
        finish.current({ output: keepTail(x.error ? `${text}${x.error}\n` : text, MAX_SAVED_OUTPUT), exitCode: x.error ? -1 : x.code, ranAt: started, durationMs: Date.now() - started })
      },
    })
    const res = await api.terminal.run({ runId: id, command, shell, cwd })
    if ('error' in res) {
      stopRef.current?.()
      stopRef.current = null
      setRunId(null)
      setChunks(null)
      setStatus({ kind: 'error', text: res.error })
      return false
    }
    return true
  }

  return {
    running: runId !== null,
    chunks,
    status,
    start,
    stop: () => runId && void api.terminal.kill(runId),
    clear: () => {
      setChunks(null)
      setStatus(null)
    },
  }
}

/** Output area: live output (errors in red) or the saved output, then status, time and date. */
export function RunOutput({
  chunks,
  saved,
  status,
  running,
  durationMs,
  ranAt,
  heading,
  actions,
  exitCode,
  ranWith,
  maxHeight = 320,
}: {
  chunks: Chunk[] | null
  saved: string
  status: RunStatus | null
  running: boolean
  durationMs: number | null
  ranAt: number | null
  heading?: ReactNode
  /** Buttons at the end of the status line (Stop, Clear…). */
  actions?: ReactNode
  /** Exit code of the last run (to explain a run that printed nothing). */
  exitCode?: number | null
  /** Where the last run ran, e.g. "Bash · ~/projects" (shown on hover of the status). */
  ranWith?: string
  maxHeight?: number
}) {
  const outRef = useRef<HTMLPreElement>(null)
  const live = chunks !== null
  // Follow the output while it arrives.
  useEffect(() => {
    const el = outRef.current
    if (el && running) el.scrollTop = el.scrollHeight
  }, [chunks, running])
  const [copied, setCopied] = useState(false)
  if (!live && !saved && !status && !running) return null
  const hasText = live ? chunks.length > 0 : !!saved
  const copy = async () => {
    const text = plainText(live ? chunks.map((c) => c.text).join('') : saved)
    await navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  return (
    <div contentEditable={false} className="border-t border-black/5 dark:border-white/10">
      {hasText && (
        <div className="group/out relative">
          <pre ref={outRef} data-terminal-output="" style={{ maxHeight }} className="term-output selectable-text overflow-auto font-mono">
            {live ? chunks.map((c, i) => <AnsiChunk key={i} text={c.text} stream={c.stream} />) : <AnsiChunk text={saved} stream="stdout" />}
          </pre>
          <button
            type="button"
            onClick={() => void copy()}
            title="Copy output"
            aria-label="Copy output"
            className="absolute right-2 top-1.5 flex items-center gap-1 rounded-md border border-black/10 bg-white/90 px-1.5 py-0.5 text-[11px] opacity-0 shadow-sm transition-opacity hover:bg-white focus-visible:opacity-100 group-hover/out:opacity-100 dark:border-white/15 dark:bg-[#2a2a2a]/90"
          >
            {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      {!hasText && !running && silentRunNote(exitCode) && (
        <div data-terminal-note="" className={cn('px-3 pt-2 text-[12px] leading-snug', exitCode === 0 ? 'opacity-60' : 'text-[#9a3412] dark:text-[#fdba74]')}>
          {silentRunNote(exitCode)}
        </div>
      )}
      <div className="flex min-w-0 items-center gap-2 px-3 py-1 text-[11px]">
        {heading}
        {running ? (
          <span className="flex items-center gap-1.5 opacity-70">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#2f9e5b]" /> Running…
          </span>
        ) : (
          status && (
            <span className={cn('font-medium', status.kind === 'ok' ? 'text-[#2f9e5b]' : status.kind === 'stopped' ? 'opacity-60' : 'text-[#c4323a] dark:text-[#ff7b72]')}>
              {status.kind === 'ok' ? '✓ ' : status.kind === 'stopped' ? '■ ' : '✗ '}
              {status.text}
            </span>
          )
        )}
        {!running && durationMs !== null && <span className="opacity-50">{formatDuration(durationMs)}</span>}
        {!running && ranWith && <span className="truncate opacity-50">{ranWith}</span>}
        {!running && ranAt ? <span className="opacity-50">{new Date(ranAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span> : null}
        {actions}
      </div>
    </div>
  )
}

const styleOf = (s: AnsiStyle): React.CSSProperties | undefined =>
  s.fg || s.bg || s.bold || s.dim || s.italic || s.underline
    ? { color: s.fg, background: s.bg, fontWeight: s.bold ? 600 : undefined, opacity: s.dim ? 0.7 : undefined, fontStyle: s.italic ? 'italic' : undefined, textDecoration: s.underline ? 'underline' : undefined }
    : undefined

/**
 * One piece of output: the program's own colours, or for plain lines a colour by meaning
 * (errors, warnings, success, logcat levels); plain error output (stderr) is red.
 * Memoised: while a command runs only the newest piece is drawn again.
 */
const AnsiChunk = memo(function AnsiChunk({ text, stream }: { text: string; stream: TerminalStream }) {
  const lines = parseAnsi(text)
  return (
    <>
      {lines.map((line, i) => (
        <span key={i} className={line.tone ? `term-tone-${line.tone}` : stream === 'stderr' ? 'term-tone-stderr' : undefined}>
          {line.spans.map((sp, j) => (
            <span key={j} style={styleOf(sp.style)}>
              {sp.text}
            </span>
          ))}
          {i < lines.length - 1 ? '\n' : ''}
        </span>
      ))}
    </>
  )
})
