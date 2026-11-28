import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { api } from '@/lib/api'
import { cn, newId } from '@/lib/utils'
import { MAX_LIVE_OUTPUT, MAX_SAVED_OUTPUT, formatDuration, keepTail, type ShellId, type TerminalExit, type TerminalStream } from '@/lib/terminal'
import { afterClear, parseAnsi, plainText, type AnsiStyle } from '@/lib/ansi'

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

/** Runs being followed right now (tests check nothing is left behind). */
export const followedRuns = () => listeners.size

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

/** Live state of one run (or of the last run, until cleared). */
export interface LiveRun {
  runId: string | null
  /** Output so far; null until the first output arrives (the previous output stays shown). */
  chunks: Chunk[] | null
  status: RunStatus | null
  running: boolean
  /** A message instead of output (e.g. "no command set"). */
  note?: string
}

/**
 * Runs commands on this computer, several at once (one per key, e.g. per board button), and
 * follows each one's output: live chunks while it runs (bounded), then `onFinish` with the output
 * to keep, the exit code and the timing. A "clear screen" in the output (cls, clear, Clear-Host)
 * clears what was shown before it, like a terminal.
 */
export function useCommandRuns(onFinish: (key: string, r: RunResult) => void) {
  const [runs, setRuns] = useState<Record<string, LiveRun>>({})
  const stops = useRef(new Map<string, () => void>())
  const ids = useRef(new Map<string, string>())
  const finish = useRef(onFinish)
  finish.current = onFinish
  // Leaving the page stops listening (the commands' last saved output stays).
  useEffect(() => () => stops.current.forEach((stop) => stop()), [])

  const empty: LiveRun = { runId: null, chunks: null, status: null, running: false }
  const patch = (key: string, p: Partial<LiveRun>) => setRuns((r) => ({ ...r, [key]: { ...empty, ...r[key], ...p } }))

  /** Starts a command under `key`; false when it couldn't start (the reason is in its status). */
  const start = async (key: string, { command, shell, cwd }: { command: string; shell: ShellId; cwd: string }): Promise<boolean> => {
    if (ids.current.has(key) || !command.trim()) return false
    const id = newId()
    ids.current.set(key, id)
    const started = Date.now()
    let all: Chunk[] = []
    let size = 0
    let frame = 0
    let got = false
    const flush = () => {
      frame = 0
      patch(key, { chunks: [...all] })
    }
    // A new run starts with an empty output (only its own result is shown).
    patch(key, { runId: id, status: null, running: true, note: undefined, chunks: [] })
    stops.current.set(
      key,
      listen(id, {
        data: (stream, raw) => {
          got = true
          let text = raw
          // Clear screen: forget what came before.
          const cleared = afterClear(text)
          if (cleared !== null) {
            all = []
            size = 0
            text = cleared
          }
          if (text) {
            const last = all[all.length - 1]
            if (last?.stream === stream) last.text += text
            else all.push({ stream, text })
            size += text.length
          }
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
          const text = all.map((c) => c.text).join('')
          ids.current.delete(key)
          stops.current.delete(key)
          patch(key, {
            runId: null,
            running: false,
            chunks: got || x.error ? [...all] : [],
            status: x.error ? { kind: 'error', text: x.error } : x.signal ? { kind: 'stopped', text: 'Stopped' } : (statusFromExitCode(x.code) ?? { kind: 'fail', text: 'Ended' }),
          })
          finish.current(key, { output: keepTail(x.error ? `${text}${x.error}\n` : text, MAX_SAVED_OUTPUT), exitCode: x.error ? -1 : x.code, ranAt: started, durationMs: Date.now() - started })
        },
      }),
    )
    const res = await api.terminal.run({ runId: id, command, shell, cwd })
    if ('error' in res) {
      stops.current.get(key)?.()
      stops.current.delete(key)
      ids.current.delete(key)
      patch(key, { runId: null, running: false, chunks: null, status: { kind: 'error', text: res.error } })
      return false
    }
    return true
  }

  return {
    runs,
    start,
    stop: (key: string) => {
      const id = ids.current.get(key)
      if (id) void api.terminal.kill(id)
    },
    clear: (key: string) =>
      setRuns((r) => {
        const { [key]: gone, ...rest } = r
        return gone?.running ? r : rest
      }),
    /** Shows a message for a key instead of running anything (e.g. a button with no command). */
    say: (key: string, note: string, status: RunStatus) => patch(key, { note, status, chunks: null, running: false, runId: null }),
  }
}

/** One command at a time (terminal blocks): the same engine with a single key. */
export function useCommandRun(onFinish: (r: RunResult) => void) {
  const multi = useCommandRuns((_key, r) => onFinish(r))
  const run = multi.runs.main
  return {
    running: !!run?.running,
    chunks: run?.chunks ?? null,
    status: run?.status ?? null,
    start: (opts: { command: string; shell: ShellId; cwd: string }) => multi.start('main', opts),
    stop: () => multi.stop('main'),
    clear: () => multi.clear('main'),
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
  note,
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
  /** A message shown instead of output. */
  note?: string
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
  if (!live && !saved && !status && !running && !note) return null
  const hasText = live ? chunks.length > 0 : !!saved
  const copy = async () => {
    const text = plainText(live ? chunks.map((c) => c.text).join('') : saved)
    await navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1200)
  }
  const pill = running
    ? { cls: 'term-pill-running', text: 'Running…' }
    : status
      ? { cls: `term-pill-${status.kind}`, text: `${status.kind === 'ok' ? '✓' : status.kind === 'stopped' ? '■' : '✗'} ${status.text}` }
      : null
  const meta = [!running && durationMs !== null ? formatDuration(durationMs) : null, !running ? ranWith : null, !running && ranAt ? new Date(ranAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : null].filter(Boolean).join(' · ')
  const silent = !note && !hasText && !running ? silentRunNote(exitCode) : null
  return (
    // A small terminal window: a header (status, name, timing, actions) over dark output.
    <div contentEditable={false} className="term-panel">
      <div className="term-head">
        {pill && (
          <span className={cn('term-pill', pill.cls)}>
            {running && <span className="term-pulse" />}
            {pill.text}
          </span>
        )}
        {heading}
        <span className="min-w-0 flex-1 truncate text-right opacity-60" title={meta}>
          {meta}
        </span>
        {hasText && (
          <button type="button" onClick={() => void copy()} title="Copy output" aria-label="Copy output" className="term-act">
            {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        {actions}
      </div>
      {hasText ? (
        <pre ref={outRef} data-terminal-output="" style={{ maxHeight }} className="term-output term-body selectable-text overflow-auto font-mono">
          {live ? chunks.map((c, i) => <AnsiChunk key={i} text={c.text} stream={c.stream} />) : <AnsiChunk text={saved} stream="stdout" />}
        </pre>
      ) : note || silent ? (
        <div data-terminal-note="" className={cn('term-note', exitCode === 0 && !note && 'term-note-quiet')}>
          {note ?? silent}
        </div>
      ) : running ? (
        <div className="term-note term-note-quiet">Waiting for output…</div>
      ) : null}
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
