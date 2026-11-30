import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { TerminalRunner, resolveCwd } from '../../electron/terminal'
import type { TerminalExit } from '../../src/lib/terminal'

function collect() {
  const out: { stream: string; text: string }[] = []
  let resolve!: (x: TerminalExit) => void
  const done = new Promise<TerminalExit>((r) => (resolve = r))
  return { sink: { data: (_id: string, stream: string, text: string) => out.push({ stream, text }), exit: (x: TerminalExit) => resolve(x) }, out, done }
}
const text = (out: { stream: string; text: string }[], stream: string) => out.filter((o) => o.stream === stream).map((o) => o.text).join('')
const unix = process.platform !== 'win32'

describe.runIf(unix)('terminal runner (real shell)', () => {
  it('streams stdout and stderr and reports the exit code', async () => {
    const c = collect()
    const r = new TerminalRunner(c.sink, 'linux')
    expect(r.run({ runId: 'a1', command: 'echo hello; echo oops 1>&2; exit 3', shell: 'bash', cwd: '' })).toEqual({ ok: true })
    const exit = await c.done
    expect(exit).toMatchObject({ runId: 'a1', code: 3, signal: null })
    expect(text(c.out, 'stdout')).toBe('hello\n')
    expect(text(c.out, 'stderr')).toBe('oops\n')
    expect(r.running).toBe(0)
  })

  it('runs in the chosen folder (home when empty, ~ expanded)', async () => {
    for (const [cwd, want] of [['', os.homedir()], ['~', os.homedir()], [os.tmpdir(), os.tmpdir()]]) {
      const c = collect()
      new TerminalRunner(c.sink, 'linux').run({ runId: 'pwd', command: 'pwd -P', shell: 'sh', cwd })
      await c.done
      // Compare the folders themselves: on a Mac the disk ignores letter case, so the same folder
      // can be spelled /Users/name or /Users/Name (realpathSync.native gives the real spelling).
      const real = (p: string) => fs.realpathSync.native(path.resolve(p))
      expect(real(text(c.out, 'stdout').trim())).toBe(real(want))
    }
  })

  it('Stop ends the command and what it started', async () => {
    const c = collect()
    const r = new TerminalRunner(c.sink, 'linux')
    r.run({ runId: 'long', command: 'sleep 30 & sleep 30; echo never', shell: 'bash', cwd: '' })
    await new Promise((res) => setTimeout(res, 150))
    expect(r.kill('long')).toBe(true)
    const exit = await c.done
    expect(exit.signal).toBe('SIGTERM')
    expect(text(c.out, 'stdout')).not.toContain('never')
  })

  it('keeps nothing in memory once runs end (finished, failed or stopped)', async () => {
    const r = new TerminalRunner({ data: () => {}, exit: () => {} }, 'linux')
    const ends: Promise<void>[] = []
    for (let i = 0; i < 20; i++) {
      const c = collect()
      const runner = new TerminalRunner(c.sink, 'linux')
      runner.run({ runId: `m${i}`, command: i % 3 === 0 ? 'sleep 5' : i % 3 === 1 ? 'exit 2' : 'echo ok', shell: 'sh', cwd: '' })
      if (i % 3 === 0) setTimeout(() => runner.kill(`m${i}`), 50)
      ends.push(c.done.then(() => expect([runner.running, runner.stopping]).toEqual([0, 0])))
    }
    await Promise.all(ends)
    expect(r.running).toBe(0)
  }, 20_000)

  it('stops every command when the window goes away', async () => {
    const c = collect()
    const r = new TerminalRunner(c.sink, 'linux')
    r.run({ runId: 'w', command: 'sleep 30', shell: 'sh', cwd: '' })
    await new Promise((res) => setTimeout(res, 100))
    r.killAll()
    expect((await c.done).signal).toBe('SIGTERM')
  })
})

describe('terminal runner checks every request', () => {
  const runner = () => new TerminalRunner({ data: () => {}, exit: () => {} }, 'linux', vi.fn() as never)
  it('refuses bad ids, empty or huge commands, unknown shells and shells from another system', () => {
    const r = runner()
    expect(r.run({ runId: '../x', command: 'ls', shell: 'bash' })).toEqual({ error: 'Invalid run.' })
    expect(r.run({ runId: 'a', command: '  ', shell: 'bash' })).toEqual({ error: 'Type a command first.' })
    expect(r.run({ runId: 'a', command: 'x'.repeat(20_001), shell: 'bash' })).toMatchObject({ error: expect.stringMatching(/too long/) })
    expect(r.run({ runId: 'a', command: 'ls', shell: 'python' })).toMatchObject({ error: expect.stringMatching(/not available/) })
    expect(r.run({ runId: 'a', command: 'dir', shell: 'cmd' })).toMatchObject({ error: expect.stringMatching(/not available/) })
    expect(r.run(null)).toEqual({ error: 'Invalid run.' })
  })

  it('folders must be full paths that exist', () => {
    expect(resolveCwd('', '/home/u')).toBe('/home/u')
    expect(resolveCwd('relative/dir')).toMatchObject({ error: expect.stringMatching(/full path/) })
    expect(resolveCwd('/no/such/folder/xyz')).toMatchObject({ error: expect.stringMatching(/not found/) })
    expect(resolveCwd(os.tmpdir())).toBe(os.tmpdir())
    expect(runner().run({ runId: 'a', command: 'ls', shell: 'bash', cwd: '/no/such/folder/xyz' })).toMatchObject({ error: expect.stringMatching(/not found/) })
  })

  it('a missing shell is reported plainly; the same run cannot start twice', async () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 1 })
    const spawnFn = vi.fn(() => child)
    let exit: TerminalExit | null = null
    const r = new TerminalRunner({ data: () => {}, exit: (x) => (exit = x) }, 'linux', spawnFn as never)
    expect(r.run({ runId: 'z', command: 'ls', shell: 'zsh', cwd: '' })).toEqual({ ok: true })
    expect(spawnFn).toHaveBeenCalledWith('zsh', ['-c', 'ls'], expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'], detached: true }))
    expect(r.run({ runId: 'z', command: 'ls', shell: 'zsh', cwd: '' })).toEqual({ error: 'Already running.' })
    child.emit('error', Object.assign(new Error('spawn zsh ENOENT'), { code: 'ENOENT' }))
    expect(exit).toMatchObject({ runId: 'z', code: null, error: 'zsh is not installed (or not on the PATH).' })
  })

  it('caps runaway output', () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 1 })
    const data: string[] = []
    const r = new TerminalRunner({ data: (_i, _s, t) => data.push(t), exit: () => {} }, 'linux', vi.fn(() => child) as never)
    r.run({ runId: 'big', command: 'yes', shell: 'bash', cwd: '' })
    const mb = Buffer.from('y\n'.repeat(500_000))
    for (let i = 0; i < 8; i++) child.stdout.emit('data', mb)
    expect(data.at(-1)).toMatch(/Output too long/)
    expect(data.length).toBe(6)
  })

  it('batch scripts run as a real .bat file in a private temp folder, deleted after the run', () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 7 })
    const spawnFn = vi.fn((..._args: unknown[]) => child)
    const r = new TerminalRunner({ data: () => {}, exit: () => {} }, 'win32', spawnFn as never)
    const script = 'setlocal enabledelayedexpansion\nfor %%f in (a b) do (\n  set X=%%f\n  echo !X!\n)\ngoto :end\n:end'
    expect(r.run({ runId: 'b', command: script, shell: 'bat', cwd: '' })).toEqual({ ok: true })
    const [file, args, opts] = spawnFn.mock.calls[0] as [string, string[], { windowsVerbatimArguments: boolean }]
    expect(file).toBe('cmd.exe')
    expect(opts.windowsVerbatimArguments).toBe(true)
    const bat = /call "([^"]+)"/.exec(args.at(-1)!)![1]
    expect(path.basename(bat)).toBe('script.bat')
    expect(path.dirname(path.dirname(bat))).toBe(os.tmpdir())
    // Written as typed (Windows line ends), with @echo off first.
    expect(fs.readFileSync(bat, 'utf8')).toBe('@echo off\r\n' + script.replace(/\n/g, '\r\n') + '\r\n')
    child.emit('close', 0, null)
    expect(fs.existsSync(path.dirname(bat))).toBe(false)
  })

  it('a batch script that fails to start leaves no file behind', () => {
    const before = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('premiumnote-')).length
    const spawnFn = vi.fn(() => {
      throw new Error('nope')
    })
    const r = new TerminalRunner({ data: () => {}, exit: () => {} }, 'win32', spawnFn as never)
    expect(r.run({ runId: 'f', command: 'echo hi', shell: 'bat', cwd: '' })).toMatchObject({ error: expect.stringMatching(/nope/) })
    expect(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('premiumnote-')).length).toBe(before)
  })

  it('batch scripts are Windows only', () => {
    const r = new TerminalRunner({ data: () => {}, exit: () => {} }, 'linux', vi.fn() as never)
    expect(r.run({ runId: 'x', command: 'echo hi', shell: 'bat', cwd: '' })).toMatchObject({ error: expect.stringMatching(/not available/) })
  })

  it('on Windows, Stop ends the whole process tree', () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 4242 })
    const spawnFn = vi.fn((..._args: unknown[]) => child)
    const r = new TerminalRunner({ data: () => {}, exit: () => {} }, 'win32', spawnFn as never)
    r.run({ runId: 'w', command: 'ping -t localhost', shell: 'cmd', cwd: '' })
    expect(spawnFn.mock.calls[0][2]).toMatchObject({ windowsVerbatimArguments: true, windowsHide: true, detached: false })
    r.kill('w')
    expect(spawnFn).toHaveBeenLastCalledWith('taskkill', ['/pid', '4242', '/T', '/F'], expect.anything())
  })
})

describe.runIf(process.platform === 'win32')('batch scripts (real cmd.exe)', () => {
  it('labels, goto, %%f loops, delayed expansion, UTF-8 and the exit code all work', async () => {
    const c = collect()
    const r = new TerminalRunner(c.sink, 'win32')
    const script = [
      'setlocal enabledelayedexpansion',
      'set N=0',
      'for %%f in (alpha beta) do (',
      '  set /a N+=1',
      '  echo item !N!: %%f',
      ')',
      'goto :skip',
      'echo never',
      ':skip',
      'echo Xin chào ✓',
      'exit /b 3',
    ].join('\n')
    expect(r.run({ runId: 'bat1', command: script, shell: 'bat', cwd: '' })).toEqual({ ok: true })
    const exit = await c.done
    const out = text(c.out, 'stdout')
    expect(out).toContain('item 1: alpha')
    expect(out).toContain('item 2: beta')
    expect(out).not.toContain('never')
    expect(out).not.toContain('setlocal') // @echo off: commands aren't echoed
    expect(out).toContain('Xin chào ✓')
    expect(exit.code).toBe(3)
    expect(fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('premiumnote-') && fs.existsSync(path.join(os.tmpdir(), f, 'script.bat')))).toBe(false)
  }, 20_000)
})
