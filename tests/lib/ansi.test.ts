import { describe, expect, it } from 'vitest'
import { afterClear, cleanAnsi, lineTone, parseAnsi, plainText } from '@/lib/ansi'
import { silentRunNote } from '@/components/Editor/terminal/useCommandRun'

const ESC = '\u001b'

describe('command output colours', () => {
  it('reads the colours programs print: 16 colours, bold, 256 and true colour, reset', () => {
    const [line] = parseAnsi(`${ESC}[1;31mFAIL${ESC}[0m ok ${ESC}[38;5;208morange${ESC}[39m ${ESC}[38;2;10;20;30mrgb`)
    expect(line.spans.map((s) => s.text)).toEqual(['FAIL', ' ok ', 'orange', ' ', 'rgb'])
    expect(line.spans[0].style).toMatchObject({ fg: 'var(--ansi-red)', bold: true })
    expect(line.spans[1].style).toEqual({})
    expect(line.spans[2].style.fg).toBe('rgb(255,135,0)')
    expect(line.spans[4].style.fg).toBe('rgb(10,20,30)')
    expect(line.tone).toBeNull() // has its own colours
  })

  it('colour carries over to the next line until reset', () => {
    const lines = parseAnsi(`${ESC}[33mone\ntwo${ESC}[0m\nthree`)
    expect(lines[1].spans[0].style.fg).toBe('var(--ansi-yellow)')
    expect(lines[2].spans[0].style).toEqual({})
  })

  it('drops cursor codes; a carriage return keeps only the final state of a progress line', () => {
    expect(cleanAnsi(`a${ESC}[2Kb${ESC}]0;title\u0007c`)).toBe('abc')
    expect(cleanAnsi('Downloading 10%\rDownloading 55%\rDownloading 100%\ndone')).toBe('Downloading 100%\ndone')
    expect(plainText(`${ESC}[32mok${ESC}[0m\r\n`)).toBe('ok\n')
  })

  it('plain lines are coloured by meaning', () => {
    expect(lineTone('error: file not found')).toBe('error')
    expect(lineTone('Build FAILED')).toBe('error')
    expect(lineTone("bash: line 1: adbx: command not found")).toBe('error')
    expect(lineTone('npm WARN deprecated left-pad')).toBe('warn')
    expect(lineTone('✓ 12 tests passed')).toBe('ok')
    expect(lineTone('found 0 vulnerabilities')).toBe('ok')
    expect(lineTone('0 errors, 0 warnings')).toBe('ok')
    expect(lineTone('Compiling 42 files...')).toBeNull()
    expect(lineTone('password: hunter')).toBeNull()
  })

  it('ssh problems show as errors', () => {
    expect(lineTone('user@build: Permission denied (publickey).')).toBe('error')
    expect(lineTone('ssh: connect to host build port 22: Connection refused')).toBe('error')
    expect(lineTone('Host key verification failed.')).toBe('error')
    expect(lineTone('ssh: Could not resolve hostname buidl: Name or service not known')).toBe('error')
  })

  it('Android logcat lines by level', () => {
    expect(lineTone('11-28 13:01:03.900  2345  2345 E AndroidRuntime: FATAL EXCEPTION: main')).toBe('error')
    expect(lineTone('11-28 13:01:03.001  2345  2345 W System: resource leak')).toBe('warn')
    expect(lineTone('11-28 13:01:02.123  1234  1250 I ActivityManager: Start proc')).toBe('info')
    expect(lineTone('D/Netd( 1234): setNetworkForUser')).toBe('muted')
  })

  it('clear screen (clear, Clear-Host, cls, reset) keeps only what comes after it', () => {
    expect(afterClear(`old\n${ESC}[H${ESC}[2J${ESC}[3Jnew`)).toBe('new')
    expect(afterClear('old\fnew')).toBe('new')
    expect(afterClear(`a${ESC}cb${ESC}[2Jc`)).toBe('c')
    expect(afterClear('no clearing here')).toBeNull()
  })

  it('explains runs that print nothing', () => {
    expect(silentRunNote(0)).toBe('Done, no output.')
    expect(silentRunNote(127)).toMatch(/Command not found/)
    expect(silentRunNote(126)).toMatch(/Permission denied/)
    expect(silentRunNote(1)).toMatch(/printed nothing and ended with exit code 1/)
    expect(silentRunNote(null)).toBeNull()
  })
})
