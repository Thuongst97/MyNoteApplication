import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { cn, newId } from '@/lib/utils'
import { MAX_LIVE_OUTPUT, MAX_SAVED_OUTPUT, formatDuration, keepTail, stripAnsi, type ShellId, type TerminalExit, type TerminalStream } from '@/lib/terminal'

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
  maxHeight?: number
}) {
  const outRef = useRef<HTMLPreElement>(null)
  const live = chunks !== null
  // Follow the output while it arrives.
  useEffect(() => {
    const el = outRef.current
    if (el && running) el.scrollTop = el.scrollHeight
  }, [chunks, running])
  if (!live && !saved && !status && !running) return null
  return (
    <div contentEditable={false} className="border-t border-black/5 dark:border-white/10">
      {(live ? chunks.length > 0 : !!saved) && (
        <pre ref={outRef} data-terminal-output="" style={{ maxHeight }} className="selectable-text overflow-auto font-mono">
          {live ? chunks.map((c, i) => (c.stream === 'stderr' ? <span key={i} className="text-[#c4323a] dark:text-[#ff7b72]">{c.text}</span> : <span key={i}>{c.text}</span>)) : saved}
        </pre>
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
        {!running && ranAt ? <span className="opacity-50">{new Date(ranAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</span> : null}
        {actions}
      </div>
    </div>
  )
}
