import { describe, expect, it } from 'vitest'
import { effectiveShell, homeFolderHint, formatDuration, keepTail, shellInvocation, shellsFor, stripAnsi } from '@/lib/terminal'

describe('terminal helpers', () => {
  it('offers the usual shell of each system first', () => {
    expect(shellsFor('win32')[0]).toBe('powershell')
    expect(shellsFor('darwin')[0]).toBe('zsh')
    expect(shellsFor('linux')[0]).toBe('bash')
    expect(shellsFor('win32')).toContain('cmd')
    expect(shellsFor('win32')).toContain('bat')
    expect(shellsFor('darwin')).not.toContain('bat')
    expect(shellsFor('linux')).not.toContain('cmd')
  })

  it('falls back to the usual shell when the saved one does not exist here', () => {
    expect(effectiveShell(null, 'win32')).toBe('powershell')
    expect(effectiveShell('cmd', 'darwin')).toBe('zsh')
    expect(effectiveShell('bash', 'win32')).toBe('bash')
    expect(effectiveShell('evil', 'linux')).toBe('bash')
  })

  it('passes the command as one argument (never through a command line), with UTF-8 output', () => {
    const ps = shellInvocation('powershell', 'Get-ChildItem; "a b"', 'win32')
    expect(ps.file).toBe('powershell.exe')
    expect(ps.args).toContain('-NoProfile')
    expect(ps.args.at(-1)).toMatch(/OutputEncoding.*\nGet-ChildItem; "a b"$/s)
    // cls / Clear-Host clear the output (there's no console window): they print a clear-screen code.
    expect(ps.args.at(-1)).toMatch(/function global:Clear-Host \{ \[Console\]::Out\.Write\(.*'\[2J'/)
    expect(shellInvocation('bash', 'ls -la; echo "$HOME"', 'linux')).toEqual({ file: 'bash', args: ['-c', 'ls -la; echo "$HOME"'] })
    // A Mac app needs a login shell to see the user's PATH.
    expect(shellInvocation('zsh', 'brew list', 'darwin').args).toEqual(['-l', '-c', 'brew list'])
    const cmd = shellInvocation('cmd', 'dir\n\necho done', 'win32')
    expect(cmd).toMatchObject({ file: 'cmd.exe', verbatim: true })
    expect(cmd.args.at(-1)).toBe('"chcp 65001>nul & dir & echo done"')
  })

  it('a multi-line ssh command (here document) goes to the shell as one piece, unchanged', () => {
    const cmd = "ssh build 'bash -s' <<'EOF'\ncd ~/project\ngit pull\nmake build\nEOF"
    expect(shellInvocation('bash', cmd, 'linux').args).toEqual(['-c', cmd])
    expect(shellInvocation('zsh', cmd, 'darwin').args).toEqual(['-l', '-c', cmd])
    expect(shellInvocation('pwsh', 'ssh build "cd ~/project && make build"', 'win32').args.at(-1)).toMatch(/\nssh build "cd ~\/project && make build"$/)
  })

  it('removes color codes and keeps the end of long output', () => {
    expect(stripAnsi('\u001b[32mgreen\u001b[0m line\r\nnext')).toBe('green line\nnext')
    expect(stripAnsi('\u001b]0;title\u0007text')).toBe('text')
    const long = Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n')
    const kept = keepTail(long, 1000)
    expect(kept.startsWith('… (')).toBe(true)
    expect(kept.endsWith('line 4999')).toBe(true)
    expect(kept.length).toBeLessThan(1100)
    expect(keepTail('short', 1000)).toBe('short')
  })

  it('an empty "Run at folder" means the home folder (explained with this system\'s path)', () => {
    expect(homeFolderHint('win32')).toMatch(/home folder \(C:\\Users\\<you>\)/)
    expect(homeFolderHint('darwin')).toMatch(/\/Users\/<you>/)
    expect(homeFolderHint('linux')).toMatch(/\/home\/<you>/)
  })

  it('formats run times', () => {
    expect(formatDuration(850)).toBe('850 ms')
    expect(formatDuration(1234)).toBe('1.2 s')
    expect(formatDuration(42_000)).toBe('42 s')
    expect(formatDuration(125_000)).toBe('2 min 5 s')
  })
})

describe('batch scripts', () => {
  it('file text: Windows line ends and @echo off unless the script sets echo', async () => {
    const { batchFileText, shellInvocation, commandPlaceholder } = await import('@/lib/terminal')
    expect(batchFileText('dir\necho done')).toBe('@echo off\r\ndir\r\necho done\r\n')
    expect(batchFileText('\n@ECHO ON\ndir')).toBe('\r\n@ECHO ON\r\ndir\r\n')
    expect(batchFileText('a\r\nb')).toBe('@echo off\r\na\r\nb\r\n')
    expect(shellInvocation('bat', 'x', 'win32', 'C:\\T\\script.bat')).toEqual({ file: 'cmd.exe', args: ['/d', '/s', '/c', '"chcp 65001>nul & call "C:\\T\\script.bat""'], verbatim: true })
    expect(commandPlaceholder('bat')).toContain('%%f')
  })
})
