/**
 * Terminal blocks: a command saved in a page that runs on this computer when the user presses Run.
 * Shared by the app (labels, choices) and the main process (how each shell is started).
 */

export type ShellId = 'powershell' | 'pwsh' | 'cmd' | 'bat' | 'bash' | 'zsh' | 'sh'
export type TerminalPlatform = 'win32' | 'darwin' | 'linux' | string

export const SHELLS: Record<ShellId, { label: string; language: string; windows: boolean; unix: boolean }> = {
  powershell: { label: 'PowerShell', language: 'powershell', windows: true, unix: false },
  pwsh: { label: 'PowerShell 7', language: 'powershell', windows: true, unix: true },
  cmd: { label: 'Command Prompt', language: 'dos', windows: true, unix: false },
  bat: { label: 'Batch script (.bat)', language: 'dos', windows: true, unix: false },
  bash: { label: 'Bash', language: 'bash', windows: true, unix: true },
  zsh: { label: 'Zsh', language: 'bash', windows: false, unix: true },
  sh: { label: 'sh', language: 'bash', windows: false, unix: true },
}

export const isShell = (v: unknown): v is ShellId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(SHELLS, v)

/** Shells offered on this platform, the usual one first. */
export function shellsFor(platform: TerminalPlatform): ShellId[] {
  if (platform === 'win32') return ['powershell', 'pwsh', 'cmd', 'bat', 'bash']
  if (platform === 'darwin') return ['zsh', 'bash', 'sh', 'pwsh']
  return ['bash', 'zsh', 'sh', 'pwsh']
}

/** The shell a block uses when none is chosen (or the chosen one doesn't exist on this platform). */
export function effectiveShell(shell: unknown, platform: TerminalPlatform): ShellId {
  const list = shellsFor(platform)
  return isShell(shell) && list.includes(shell) ? shell : list[0]
}

/** Example shown in an empty command box. */
export function commandPlaceholder(shell: ShellId): string {
  if (shell === 'cmd') return 'dir'
  if (shell === 'bat') return '@echo off\nfor %%f in (*.log) do echo %%f'
  if (shell === 'powershell' || shell === 'pwsh') return 'Get-ChildItem'
  return 'ls -la'
}

/** Commands longer than this are refused (a note, not a script file). */
export const MAX_COMMAND = 20_000
/** Output kept in the page after a run (the end of it: that's where results and errors are). */
export const MAX_SAVED_OUTPUT = 20_000
/** Output shown while running; beyond this the start is dropped. */
export const MAX_LIVE_OUTPUT = 400_000

/**
 * A batch script's file content: the text as typed, with Windows line ends, and `@echo off`
 * first unless the script sets echo itself (otherwise cmd prints every line before running it).
 */
export function batchFileText(command: string): string {
  const lines = command.replace(/\r\n?/g, '\n').split('\n')
  const first = lines.find((l) => l.trim())?.trim() ?? ''
  const head = /^@?echo\s+(on|off)\b/i.test(first) ? [] : ['@echo off']
  return [...head, ...lines].join('\r\n') + '\r\n'
}

/**
 * How the main process starts a shell for a command: the program and its arguments.
 * `scriptFile`: for batch scripts, the .bat file the command was saved in.
 * The command is one argument (never pasted into a command line), except for cmd.exe, whose
 * /c takes the rest of its command line as is.
 */
export function shellInvocation(shell: ShellId, command: string, platform: TerminalPlatform, scriptFile?: string): { file: string; args: string[]; verbatim?: boolean } {
  switch (shell) {
    case 'powershell':
    case 'pwsh':
      return {
        file: shell === 'pwsh' ? 'pwsh' : 'powershell.exe',
        // UTF-8 output, so accents and symbols come through; PowerShell 7 keeps its colours; cls /
        // Clear-Host clear the output like a terminal (there's no console window to clear).
        args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; $OutputEncoding=[System.Text.Encoding]::UTF8; if ($PSStyle) { $PSStyle.OutputRendering = 'Ansi' }; function global:Clear-Host { [Console]::Out.Write([string][char]27 + '[2J' + [char]27 + '[3J' + [char]27 + '[H') }\n${command}`],
      }
    case 'cmd':
      // Several lines run one after another; chcp switches output to UTF-8.
      return { file: 'cmd.exe', args: ['/d', '/s', '/c', `"chcp 65001>nul & ${command.split(/\r?\n/).filter((l) => l.trim()).join(' & ')}"`], verbatim: true }
    case 'bat':
      // The script runs as a real .bat file (labels, goto, %%i, setlocal…); UTF-8 output.
      return { file: 'cmd.exe', args: ['/d', '/s', '/c', `"chcp 65001>nul & call "${scriptFile ?? ''}""`], verbatim: true }
    default:
      // On a Mac, apps started from the Dock don't get the user's PATH: a login shell reads it.
      return { file: shell === 'bash' && platform === 'win32' ? 'bash.exe' : shell, args: platform === 'darwin' ? ['-l', '-c', command] : ['-c', command] }
  }
}

/** Removes terminal color and cursor codes (the output is shown as plain text). */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g, '').replace(/\r\n/g, '\n')
}

/** Keeps the end of long output, saying how much was left out. */
export function keepTail(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.length - max
  const nl = text.indexOf('\n', cut)
  const start = nl >= 0 && nl - cut < 500 ? nl + 1 : cut
  return `… (${(start / 1000).toFixed(0)}k characters above not kept)\n${text.slice(start)}`
}

/** "1.2 s", "850 ms", "2 min 5 s". */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`
}

export interface TerminalRunRequest {
  runId: string
  command: string
  shell: ShellId
  /** Working folder; empty for the home folder. "~" means the home folder. */
  cwd: string
}
export type TerminalStream = 'stdout' | 'stderr'
export interface TerminalExit {
  runId: string
  code: number | null
  signal: string | null
  /** Set when the shell couldn't start (not installed, bad folder…). */
  error?: string
}

/** Where commands run when no folder is set: the user's home folder (an example path for this system). */
export function homeFolderHint(platform: TerminalPlatform): string {
  const where = platform === 'win32' ? 'C:\\Users\\<you>' : platform === 'darwin' ? '/Users/<you>' : '/home/<you>'
  return `Run at folder: leave empty for your home folder (${where}). Use a full path, or ~ for home (e.g. ~/projects).`
}
