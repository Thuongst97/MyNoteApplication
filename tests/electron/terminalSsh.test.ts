/**
 * Terminal blocks and control boards running commands on another computer over SSH.
 * A real SSH server is started on this machine (localhost, a free port, key login only) and the
 * commands go through the same runner the app uses. Skipped where ssh/sshd aren't installed.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { TerminalRunner } from '../../electron/terminal'
import type { TerminalExit } from '../../src/lib/terminal'
import { lineTone, parseAnsi, plainText } from '../../src/lib/ansi'

const which = (cmd: string) => {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).concat('/usr/sbin', '/usr/local/sbin')) {
    const p = path.join(dir, cmd)
    if (fs.existsSync(p)) return p
  }
  return null
}
const SSHD = process.platform === 'win32' ? null : which('sshd')
const HAS_SSH = !!which('ssh') && !!which('ssh-keygen') && !!SSHD

let dir = ''
let port = 0
let sshd: ChildProcess | null = null
let ready = false
/** ssh options: our key, no host-key questions, never ask for a password. */
let opts = ''

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port
      s.close(() => resolve(p))
    })
  })
const canConnect = (p: number) =>
  new Promise<boolean>((resolve) => {
    const c = net.connect(p, '127.0.0.1')
    c.once('connect', () => (c.destroy(), resolve(true)))
    c.once('error', () => resolve(false))
  })

beforeAll(async () => {
  if (!HAS_SSH) return
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-ssh-'))
    const key = (name: string) => execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(dir, name)])
    key('host_key')
    key('client_key')
    key('other_key')
    fs.copyFileSync(path.join(dir, 'client_key.pub'), path.join(dir, 'authorized_keys'))
    port = await freePort()
    fs.writeFileSync(
      path.join(dir, 'sshd_config'),
      [
        `Port ${port}`,
        'ListenAddress 127.0.0.1',
        `HostKey ${path.join(dir, 'host_key')}`,
        `AuthorizedKeysFile ${path.join(dir, 'authorized_keys')}`,
        `PidFile ${path.join(dir, 'sshd.pid')}`,
        'PasswordAuthentication no',
        'KbdInteractiveAuthentication no',
        'PubkeyAuthentication yes',
        'StrictModes no',
        'UsePAM no',
        'PermitRootLogin yes',
      ].join('\n') + '\n',
    )
    fs.mkdirSync('/run/sshd', { recursive: true, mode: 0o755 })
    sshd = spawn(SSHD!, ['-D', '-e', '-f', path.join(dir, 'sshd_config')], { stdio: 'ignore' })
    for (let i = 0; i < 50 && !(await canConnect(port)); i++) await new Promise((r) => setTimeout(r, 100))
    opts = `-p ${port} -i ${path.join(dir, 'client_key')} -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR`
    ready = (await canConnect(port)) && execFileSync('ssh', [...opts.split(' '), `${os.userInfo().username}@127.0.0.1`, 'echo ok'], { timeout: 15000 }).toString().trim() === 'ok'
  } catch {
    ready = false
  }
}, 30_000)

afterAll(() => {
  sshd?.kill()
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

const host = () => `${os.userInfo().username}@127.0.0.1`
/** Runs a command the way a terminal block does (Bash), and collects its output. */
function run(command: string, runner?: TerminalRunner) {
  const out: { stream: string; text: string }[] = []
  let resolve!: (x: TerminalExit) => void
  const done = new Promise<TerminalExit>((r) => (resolve = r))
  const r = runner ?? new TerminalRunner({ data: (_id, stream, text) => out.push({ stream, text }), exit: (x) => resolve(x) }, 'linux')
  const started = r.run({ runId: `ssh-${Math.random().toString(36).slice(2)}`, command, shell: 'bash', cwd: '' })
  expect(started).toEqual({ ok: true })
  const text = (stream?: string) => plainText(out.filter((o) => !stream || o.stream === stream).map((o) => o.text).join(''))
  return { done, text, out, runner: r }
}

describe.runIf(HAS_SSH)('commands on a remote computer over SSH', () => {
  it('runs a remote command and shows its output', async (ctx) => {
    if (!ready) return ctx.skip()
    const r = run(`ssh ${opts} ${host()} "echo remote-ok && uname -s"`)
    expect((await r.done).code).toBe(0)
    expect(r.text('stdout')).toBe(`remote-ok\n${os.type()}\n`)
  }, 20_000)

  it('several commands in one go (bash -s with a here document)', async (ctx) => {
    if (!ready) return ctx.skip()
    const project = fs.mkdtempSync(path.join(dir, 'project-'))
    fs.writeFileSync(path.join(project, 'build.sh'), '#!/bin/sh\necho "building..."\necho "build ok"\n', { mode: 0o755 })
    const r = run(`ssh ${opts} ${host()} 'bash -s' <<'EOF'\ncd ${project}\n./build.sh\necho "in $(basename "$PWD")"\nEOF`)
    expect((await r.done).code).toBe(0)
    expect(r.text('stdout')).toBe(`building...\nbuild ok\nin ${path.basename(project)}\n`)
  }, 20_000)

  it("<<'EOF' keeps $variables for the remote computer (not filled in locally)", async (ctx) => {
    if (!ready) return ctx.skip()
    // Only this (local) process has the variable; the remote login doesn't.
    process.env.PN_LOCAL_ONLY = 'local-value'
    try {
      const quoted = run(`ssh ${opts} ${host()} 'bash -s' <<'EOF'\necho "[$PN_LOCAL_ONLY]"\nEOF`)
      const unquoted = run(`ssh ${opts} ${host()} 'bash -s' <<EOF\necho "[$PN_LOCAL_ONLY]"\nEOF`)
      await Promise.all([quoted.done, unquoted.done])
      expect(quoted.text('stdout')).toBe('[]\n')
      expect(unquoted.text('stdout')).toBe('[local-value]\n')
    } finally {
      delete process.env.PN_LOCAL_ONLY
    }
  }, 20_000)

  it('set -e stops at the first failing command; without it the rest still runs', async (ctx) => {
    if (!ready) return ctx.skip()
    const strict = run(`ssh ${opts} ${host()} 'bash -s' <<'EOF'\nset -e\necho step-1\nfalse\necho step-2\nEOF`)
    const loose = run(`ssh ${opts} ${host()} 'bash -s' <<'EOF'\necho step-1\nfalse\necho step-2\nEOF`)
    expect((await strict.done).code).toBe(1)
    expect(strict.text('stdout')).toBe('step-1\n')
    expect((await loose.done).code).toBe(0)
    expect(loose.text('stdout')).toBe('step-1\nstep-2\n')
  }, 20_000)

  it('&& chains: the remote exit code and error output come back', async (ctx) => {
    if (!ready) return ctx.skip()
    const r = run(`ssh ${opts} ${host()} "cd /no/such/project && make build"`)
    expect((await r.done).code).toBe(1)
    expect(r.text('stdout')).toBe('')
    expect(r.text('stderr')).toMatch(/No such file or directory/)
    expect(lineTone(r.text('stderr').trim())).toBe('error')
    const code = run(`ssh ${opts} ${host()} "exit 7"`)
    expect((await code.done).code).toBe(7)
  }, 20_000)

  it('with BatchMode, a missing key fails at once (no hidden password prompt), in red', async (ctx) => {
    if (!ready) return ctx.skip()
    const t0 = Date.now()
    const r = run(`ssh ${opts.replace('client_key', 'other_key')} ${host()} "echo never"`)
    expect((await r.done).code).toBe(255)
    expect(Date.now() - t0).toBeLessThan(10_000)
    expect(r.text('stdout')).toBe('')
    expect(r.text('stderr')).toMatch(/Permission denied/)
    expect(lineTone(r.text('stderr').trim())).toBe('error')
  }, 20_000)

  it('a computer that is not listening: "Connection refused" (exit 255)', async (ctx) => {
    if (!ready) return ctx.skip()
    const closed = await freePort()
    const r = run(`ssh ${opts.replace(`-p ${port}`, `-p ${closed}`)} ${host()} "echo never"`)
    expect((await r.done).code).toBe(255)
    expect(r.text('stderr')).toMatch(/Connection refused/)
  }, 20_000)

  it('-tt: the remote colours come through', async (ctx) => {
    if (!ready) return ctx.skip()
    const r = run(`ssh -tt ${opts} ${host()} "printf '\\033[32mbuild ok\\033[0m\\n'"`)
    expect((await r.done).code).toBe(0)
    const raw = r.out.map((o) => o.text).join('')
    const green = parseAnsi(raw).flatMap((l) => l.spans).find((s) => s.text.includes('build ok'))
    expect(green?.style.fg).toBe('var(--ansi-green)')
  }, 20_000)

  it('-tt: Stop also ends the command on the remote computer', async (ctx) => {
    if (!ready) return ctx.skip()
    const marker = path.join(dir, `stop-${Date.now()}`)
    const token = `pn-remote-${Date.now()}`
    let resolve!: (x: TerminalExit) => void
    const done = new Promise<TerminalExit>((res) => (resolve = res))
    const runner = new TerminalRunner({ data: () => {}, exit: (x) => resolve(x) }, 'linux')
    runner.run({ runId: 'stop-remote', command: `ssh -tt ${opts} ${host()} "sleep 3 && echo ${token} && touch ${marker}"`, shell: 'bash', cwd: '' })
    await new Promise((res) => setTimeout(res, 1200))
    expect(runner.kill('stop-remote')).toBe(true)
    expect((await done).signal).toBe('SIGTERM')
    await new Promise((res) => setTimeout(res, 3500))
    expect(fs.existsSync(marker)).toBe(false)
  }, 20_000)
})
