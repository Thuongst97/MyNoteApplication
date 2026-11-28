import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { BADGES, TECH_ICON_GROUPS, iconText, parseIcon, searchTechIcons } from '@/lib/techIcons'
import { cleanIcon } from '@/lib/pageMeta'
import { docToMarkdown } from '@/lib/toMarkdown'
import { PageIcon } from '@/components/ui/PageIcon'
import { IconChooser } from '@/components/ui/IconChooser'
import { InlineIcon, isTechIcon } from '@/components/Editor/emoji/InlineIcon'
import { EmojiInsert, insertIconOrEmoji, openEmojiPicker, suggestFor } from '@/components/Editor/emoji/EmojiInsert'
import { EmojiInsertPicker } from '@/components/Editor/emoji/EmojiInsertPicker'
import { doc, makeEditor, p } from '../editor/helpers'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

const labels = (q: string, n = 4) => searchTechIcons(q, null, n).map((h) => h.label)

describe('tech icon library', () => {
  it('has network, protocol, database, hardware and software icons', () => {
    const names = TECH_ICON_GROUPS.map((g) => g.name)
    expect(names).toEqual(expect.arrayContaining(['Network & Connectivity', 'Database & Storage', 'Hardware & Devices', 'Software & Apps', 'Code & Development', 'Security']))
    expect(TECH_ICON_GROUPS.reduce((n, g) => n + g.icons.length, 0)).toBeGreaterThan(200)
    expect(BADGES.map(([t]) => t)).toEqual(expect.arrayContaining(['CAN', 'CAN FD', 'LIN', 'SOME/IP', 'DoIP', 'UDS', 'MQTT', 'USB', 'SQL', 'API']))
    const keys = TECH_ICON_GROUPS.flatMap((g) => g.icons.map((i) => i.key))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('reads stored values; unknown icons, bad badge text and unknown colors fall back safely', () => {
    expect(parseIcon('🚀')).toEqual({ kind: 'emoji', text: '🚀' })
    expect(parseIcon('icon:database:green')).toMatchObject({ kind: 'icon', icon: { key: 'database' }, color: 'green' })
    expect(parseIcon('icon:database:hotpink')).toMatchObject({ kind: 'icon', color: null })
    expect(parseIcon('icon:no-such-icon').kind).toBe('emoji')
    expect(parseIcon('badge:SOME/IP')).toEqual({ kind: 'badge', text: 'SOME/IP', color: 'blue' })
    expect(parseIcon('badge:CAN:red')).toEqual({ kind: 'badge', text: 'CAN', color: 'red' })
    expect(parseIcon('badge:<script>').kind).toBe('emoji')
    expect(parseIcon('badge:TOOLONGTEXT').kind).toBe('emoji')
  })

  it('reads as text where icons cannot be drawn', () => {
    expect(iconText('badge:CAN')).toBe('[CAN]')
    expect(iconText('icon:usb:orange')).toBe('[Usb]')
    expect(iconText('🚗')).toBe('🚗')
  })

  it('search matches word starts: "can" is the CAN bus, not "scan"', () => {
    expect(labels('can')).toEqual(['CAN', 'CAN FD'])
    expect(labels('database')[0]).toBe('Database')
    expect(labels('some/ip')[0]).toBe('SOME/IP')
    expect(labels('someip')[0]).toBe('SOME/IP')
    expect(labels('usb')[0]).toBe('USB')
    expect(labels('software', 10)).toContain('App window')
    expect(labels('gateway')).toContain('Router')
    expect(searchTechIcons('   ')).toEqual([])
  })

  it('the chosen color goes into the stored value', () => {
    expect(searchTechIcons('database', 'green', 1)[0].value).toBe('icon:database:green')
    expect(searchTechIcons('can', 'red', 1)[0].value).toBe('badge:CAN:red')
    expect(searchTechIcons('can', 'blue', 1)[0].value).toBe('badge:CAN')
  })

  it('page metadata accepts icon and badge values', () => {
    expect(cleanIcon('icon:database:green')).toBe('icon:database:green')
    expect(cleanIcon('badge:SOME/IP')).toBe('badge:SOME/IP')
  })
})

describe('PageIcon', () => {
  it('draws an emoji as text, an icon as a vector, a badge as a label', () => {
    const { container, rerender } = render(<PageIcon icon="🚀" size={16} />)
    expect(container.textContent).toBe('🚀')
    rerender(<PageIcon icon="icon:database:green" size={16} />)
    const svg = container.querySelector('svg[data-page-icon="database"]') as SVGElement
    expect(svg).not.toBeNull()
    expect(svg.style.color).toBe('rgb(61, 154, 80)')
    rerender(<PageIcon icon="badge:CAN:red" size={16} />)
    const badge = container.querySelector('[data-page-badge="CAN"]') as HTMLElement
    expect(badge.textContent).toBe('CAN')
    expect(badge.style.background).toBe('rgb(224, 62, 62)')
  })
})

describe('IconChooser', () => {
  it('switches to Tech icons (remembered), picks a colored icon, and lists recent ones', () => {
    const onPick = vi.fn()
    const { unmount } = render(<IconChooser onPick={onPick} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Tech icons' }))
    expect(screen.getByText('Protocols & formats')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'purple' }))
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'database' } })
    fireEvent.keyDown(screen.getByLabelText('Search icons'), { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('icon:database:purple')
    unmount()
    render(<IconChooser onPick={onPick} />)
    expect(screen.getByRole('tab', { name: 'Tech icons' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Recently used')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'SOME/IP' }))
    expect(onPick).toHaveBeenLastCalledWith('badge:SOME/IP')
  })

  it('shows a message when nothing matches, and Remove when asked for', () => {
    const onRemove = vi.fn()
    render(<IconChooser onPick={() => {}} onRemove={onRemove} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Tech icons' }))
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'zzzz' } })
    expect(screen.getByText('No icons found')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalled()
  })
})

describe('icons in text', () => {
  const content = doc(p('Frames from '))

  it('an inline icon reads as "[CAN]" in text and Markdown, and survives HTML', () => {
    const editor = makeEditor(content)
    editor.commands.focus('end')
    expect(editor.commands.insertInlineIcon('badge:CAN')).toBe(true)
    expect(editor.getText()).toBe('Frames from [CAN] ')
    expect(docToMarkdown(editor.getJSON())).toContain('Frames from \\[CAN\\]')
    const html = editor.getHTML()
    expect(html).toContain('data-inline-icon="badge:CAN"')
    const copy = makeEditor(html)
    expect(copy.getJSON().content![0].content!.some((n) => n.type === 'inlineIcon' && (n as { attrs?: { icon?: string } }).attrs?.icon === 'badge:CAN')).toBe(true)
  })

  it('refuses unknown icons, in commands and in pasted HTML', () => {
    const editor = makeEditor(content)
    expect(editor.commands.insertInlineIcon('badge:<b>')).toBe(false)
    expect(editor.commands.insertInlineIcon('icon:not-real')).toBe(false)
    expect(isTechIcon('🚀')).toBe(false)
    const pasted = makeEditor('<p>x <span data-inline-icon="icon:not-real">evil</span></p>')
    expect(JSON.stringify(pasted.getJSON())).not.toContain('inlineIcon')
  })

  it('":can" suggests the CAN badge first; emoji still come for other words', async () => {
    const can = await suggestFor('can')
    expect(can[0]).toEqual({ value: 'badge:CAN', label: 'CAN' })
    expect(can.some((i) => i.label === 'Scan search')).toBe(false)
    const rocket = await suggestFor('rocket')
    expect(rocket[0].value).toBe('🚀')
    expect(await suggestFor('x')).toEqual([])
  })

  it('emoji go in as text, icons as inline icons', () => {
    const editor = makeEditor(content)
    editor.commands.focus('end')
    insertIconOrEmoji(editor, '🚀')
    insertIconOrEmoji(editor, 'icon:usb')
    expect(editor.getText()).toBe('Frames from 🚀[Usb] ')
  })

  let live: Editor | null = null
  function Harness() {
    const e = useEditor({ extensions: [StarterKit, EmojiInsert, InlineIcon], content: '<p>To the</p>', immediatelyRender: true })
    live = e
    return (
      <>
        <EditorContent editor={e} />
        {e && <EmojiInsertPicker editor={e} />}
      </>
    )
  }

  it('the Ctrl+; picker inserts a tech icon into the text, drawn as an icon', async () => {
    render(<Harness />)
    act(() => void live!.commands.focus('end'))
    act(() => void openEmojiPicker(live!))
    fireEvent.click(await screen.findByRole('tab', { name: 'Tech icons' }))
    fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'database' } })
    fireEvent.keyDown(screen.getByLabelText('Search icons'), { key: 'Enter' })
    await waitFor(() => expect(live!.getText()).toBe('To the[Database] '))
    expect(document.querySelector('.ProseMirror svg[data-page-icon="database"]')).not.toBeNull()
  })
})
