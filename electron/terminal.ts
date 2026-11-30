import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MAX_COMMAND, batchFileText, isShell, shellInvocation, shellsFor, type TerminalExit, type TerminalStream } from '../src/lib/terminal'

/** A run's output beyond this is dropped (with a note): a runaway command can't flood the app. */
const MAX_RUN_OUTPUT = 5_000_000

export interface TerminalSink {
  data: (runId: string, stream: TerminalStream, text: string) => void
  exit: (exit: TerminalExit) => void
}

/** Resolves the working folder: empty → home, "~/x" → home/x; must be an existing folder. */
export function resolveCwd(cwd: unknown, home = os.homedir()): string | { error: string } {
  const raw = typeof cwd === 'string' ? cwd.trim() : ''
  if (!raw) return home
  const expanded = raw === '~' ? home : raw.startsWith('~/') || raw.startsWith('~\\') ? path.join(home, raw.slice(2)) : raw
  if (!path.isAbsolute(expanded)) return { error: `The folder must be a full path (like ${process.platform === 'win32' ? 'C:\\Projects' : '/Users/me/projects'}).` }
  try {
    if (fs.statSync(expanded).isDirectory()) return expanded
  } catch {
    /* falls through */
  }
  return { error: `Folder not found: ${expanded}` }
}

/**
 * Runs terminal-block commands for one window: each run is a shell process whose output is
 * streamed back as it arrives. Nothing is ever run without a request from the app's own page,
 * and every run is stopped when the window goes away.
 */
export class TerminalRunner {
  private runs = new Map<string, ChildProcess>()
  /** Runs the user stopped: reported as stopped even when the program exits by itself on the
   * signal (ssh, for example, catches it and exits with code 255). */
  private stopped = new Set<string>()

  constructor(
    private sink: TerminalSink,
    private platform: NodeJS.Platform = process.platform,
    private spawnFn: typeof spawn = spawn,
  ) {}

  run(req: unknown): { ok: true } | { error: string } {
    const r = (req ?? {}) as Record<string, unknown>
    const runId = typeof r.runId === 'string' && /^[\w-]{1,64}$/.test(r.runId) ? r.runId : null
    if (!runId) return { error: 'Invalid run.' }
    if (this.runs.has(runId)) return { error: 'Already running.' }
    const command = typeof r.command === 'string' ? r.command : ''
    if (!command.trim()) return { error: 'Type a command first.' }
    if (command.length > MAX_COMMAND) return { error: 'This command is too long to run from a note.' }
    if (!isShell(r.shell) || !shellsFor(this.platform).includes(r.shell)) return { error: 'This shell is not available here.' }
    const cwd = resolveCwd(r.cwd)
    if (typeof cwd !== 'string') return cwd

    // Batch scripts are saved in a private temporary folder, run, then deleted.
    let scriptDir: string | null = null
    let scriptFile: string | undefined
    const cleanup = () => {
      if (scriptDir) fs.rmSync(scriptDir, { recursive: true, force: true })
      scriptDir = null
    }
    if (r.shell === 'bat') {
      try {
        scriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'premiumnote-'))
        scriptFile = path.join(scriptDir, 'script.bat')
        fs.writeFileSync(scriptFile, batchFileText(command), { encoding: 'utf8', mode: 0o600 })
      } catch (err) {
        cleanup()
        return { error: `Could not save the batch script: ${(err as Error).message}` }
      }
    }
    const { file, args, verbatim } = shellInvocation(r.shell, command, this.platform, scriptFile)
    let child: ChildProcess
    try {
      child = this.spawnFn(file, args, {
        cwd,
        // Ask programs for colours (drawn in the output), and never for a pager that would wait.
        env: { ...process.env, NO_COLOR: undefined, FORCE_COLOR: '1', CLICOLOR_FORCE: '1', TERM: 'xterm-256color', PAGER: 'cat', GIT_PAGER: 'cat' },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        windowsVerbatimArguments: !!verbatim,
        // Its own process group, so Stop ends everything the command started.
        detached: this.platform !== 'win32',
      })
    } catch (err) {
      cleanup()
      return { error: `Could not start ${file}: ${(err as Error).message}` }
    }
    this.runs.set(runId, child)
    let sent = 0
    let capped = false
    const forward = (stream: TerminalStream) => (chunk: Buffer) => {
      if (capped) return
      const text = chunk.toString('utf8')
      sent += text.length
      if (sent > MAX_RUN_OUTPUT) {
        capped = true
        this.sink.data(runId, 'stderr', '\n[Output too long: the rest is not shown. Stop the command or send its output to a file.]\n')
        return
      }
      this.sink.data(runId, stream, text)
    }
    child.stdout?.on('data', forward('stdout'))
    child.stderr?.on('data', forward('stderr'))
    let done = false
    const finish = (exit: Omit<TerminalExit, 'runId'>) => {
      if (done) return
      done = true
      cleanup()
      this.runs.delete(runId)
      const wasStopped = this.stopped.delete(runId)
      this.sink.exit({ runId, ...exit, ...(wasStopped && !exit.error && { signal: exit.signal ?? 'SIGTERM' }) })
    }
    child.on('error', (err: NodeJS.ErrnoException) =>
      finish({ code: null, signal: null, error: err.code === 'ENOENT' ? `${file} is not installed (or not on the PATH).` : err.message }),
    )
    child.on('close', (code, signal) => finish({ code, signal: signal ?? null }))
    return { ok: true }
  }

  /** Stops a run and everything it started. */
  kill(runId: unknown) {
    const child = typeof runId === 'string' ? this.runs.get(runId) : undefined
    if (!child?.pid) return false
    const pid = child.pid
    this.stopped.add(runId as string)
    if (this.platform === 'win32') {
      this.spawnFn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      try {
        process.kill(-pid, 'SIGTERM')
      } catch {
        child.kill('SIGTERM')
      }
      setTimeout(() => {
        if (this.runs.get(runId as string) !== child) return
        try {
          process.kill(-pid, 'SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
      }, 2000).unref?.()
    }
    return true
  }

  killAll() {
    for (const id of [...this.runs.keys()]) this.kill(id)
  }

  get running() {
    return this.runs.size
  }

  /** Runs the user stopped that haven't ended yet (tests check nothing is left behind). */
  get stopping() {
    return this.stopped.size
  }
}
