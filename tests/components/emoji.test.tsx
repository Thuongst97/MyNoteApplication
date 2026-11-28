import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { emojiGroups, loadEmoji, recentEmoji, rememberEmoji, searchEmoji } from '@/lib/emoji'
import { EmojiPicker } from '@/components/ui/EmojiPicker'
import { EmojiSuggestMenu, type EmojiSuggestMenuHandle } from '@/components/Editor/emoji/EmojiSuggestMenu'
import { EMOJI_QUERY, EmojiInsert, openEmojiPicker } from '@/components/Editor/emoji/EmojiInsert'
import { EmojiInsertPicker } from '@/components/Editor/emoji/EmojiInsertPicker'
import { filterSlashCommands } from '@/components/Editor/slashCommands'

beforeAll(async () => {
  await loadEmoji()
})
beforeEach(() => localStorage.removeItem('premiumnote:recent-emoji'))
afterEach(() => vi.restoreAllMocks())

const top = (q: string, n = 3) => searchEmoji(q, n).map((e) => e.e)

describe('emoji data', () => {
  it('has the full Unicode set, with the tech and IELTS groups first', () => {
    const groups = emojiGroups()!
    expect(groups.slice(0, 2).map((g) => g.name)).toEqual(['Tech & Automotive', 'IELTS & Study'])
    expect(groups.map((g) => g.name)).toContain('Flags')
    const unicode = groups.slice(2).reduce((n, g) => n + g.emojis.length, 0)
    expect(unicode).toBeGreaterThan(1800)
    expect(groups[0].emojis.map((e) => e.e)).toEqual(expect.arrayContaining(['🚗', '🔋', '🔌', '📡', '🛞', '⚙️']))
    expect(groups[1].emojis.map((e) => e.e)).toEqual(expect.arrayContaining(['🎧', '📖', '✍️', '🗣️', '🎓']))
  })

  it('leaves out emoji newer than Windows can draw (Emoji 15.1+)', () => {
    const all = new Set(emojiGroups()!.flatMap((g) => g.emojis.map((e) => e.e)))
    expect(all.has('🫨')).toBe(true) // 15.0
    expect(all.has('🙂‍↔️')).toBe(false) // 15.1
  })

  it('search ranks whole words first: "car" is a car, not a carrot', () => {
    expect(top('car')[0]).toBe('🚗')
    expect(top('car', 50)).toContain('🥕')
    expect(top('car', 50).indexOf('🥕')).toBeGreaterThan(5)
    expect(top('listen')[0]).toBe('🎧')
    expect(top('battery')[0]).toBe('🔋')
    expect(top('speak')[0]).toBe('🗣️')
    expect(top('thumbs up')[0]).toBe('👍')
    expect(top('THUMBS_UP')[0]).toBe('👍')
  })

  it('topic words from the hand-picked groups are searchable', () => {
    expect(top('ielts', 10)).toEqual(expect.arrayContaining(['🎧', '📖', '✍️', '🗣️']))
    expect(top('automotive', 10)).toContain('🚗')
    expect(top('environment', 10)).toContain('🌍')
  })

  it('no match, or an empty query, finds nothing; results are never repeated', () => {
    expect(searchEmoji('zzzqqq')).toEqual([])
    expect(searchEmoji('   ')).toEqual([])
    const r = top('face', 500)
    expect(new Set(r).size).toBe(r.length)
  })

  it('remembers recently used emoji: newest first, no repeats, at most 30', () => {
    rememberEmoji('🚗')
    rememberEmoji('🎧')
    rememberEmoji('🚗')
    expect(recentEmoji()).toEqual(['🚗', '🎧'])
    for (let i = 0; i < 40; i++) rememberEmoji(String.fromCodePoint(0x1f600 + i))
    expect(recentEmoji()).toHaveLength(30)
    localStorage.setItem('premiumnote:recent-emoji', '{bad json')
    expect(recentEmoji()).toEqual([])
  })

  it('":" opens suggestions only for a word of 2+ letters (not ":)" or times)', () => {
    expect(EMOJI_QUERY.test('car')).toBe(true)
    expect(EMOJI_QUERY.test('thumbs_up')).toBe(true)
    expect(EMOJI_QUERY.test('c')).toBe(false)
    expect(EMOJI_QUERY.test(')')).toBe(false)
    expect(EMOJI_QUERY.test('car park')).toBe(false)
  })
})

describe('EmojiPicker', () => {
  it('search, then Enter picks the best match and remembers it', () => {
    const onPick = vi.fn()
    render(<EmojiPicker onPick={onPick} />)
    const box = screen.getByLabelText('Search emoji')
    expect(document.activeElement).toBe(box)
    fireEvent.change(box, { target: { value: 'battery' } })
    expect(screen.getByText('Results')).toBeInTheDocument()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith('🔋')
    expect(recentEmoji()[0]).toBe('🔋')
  })

  it('arrow keys move through the results', () => {
    const onPick = vi.fn()
    render(<EmojiPicker onPick={onPick} />)
    const box = screen.getByLabelText('Search emoji')
    fireEvent.change(box, { target: { value: 'car' } })
    fireEvent.keyDown(box, { key: 'ArrowRight' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onPick).toHaveBeenCalledWith(top('car', 2)[1])
  })

  it('shows every category, recently used first, and clicking an emoji picks it', () => {
    rememberEmoji('🎓')
    const onPick = vi.fn()
    render(<EmojiPicker onPick={onPick} />)
    const tabs = screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))
    expect(tabs.slice(0, 3)).toEqual(['Recently used', 'Tech & Automotive', 'IELTS & Study'])
    expect(tabs).toContain('Flags')
    fireEvent.click(screen.getAllByRole('button', { name: 'automobile' })[0])
    expect(onPick).toHaveBeenCalledWith('🚗')
  })

  it('shows the name of an emoji under the mouse, and a message when nothing matches', () => {
    render(<EmojiPicker onPick={() => {}} />)
    fireEvent.mouseEnter(screen.getAllByRole('button', { name: 'headphone' })[0])
    expect(screen.getAllByText('headphone').length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'zzzqqq' } })
    expect(screen.getByText('No emoji found')).toBeInTheDocument()
  })

  it('Remove is shown only when asked for', () => {
    const onRemove = vi.fn()
    const { rerender } = render(<EmojiPicker onPick={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    rerender(<EmojiPicker onPick={() => {}} onRemove={onRemove} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalled()
  })
})

describe('emoji in text', () => {
  it('the ":word" list moves with the arrows and picks with Enter or Tab', () => {
    const items = searchEmoji('car', 4).map((e) => ({ value: e.e, label: e.name }))
    const command = vi.fn()
    const ref = createRef<EmojiSuggestMenuHandle>()
    render(<EmojiSuggestMenu ref={ref} items={items} command={command} />)
    expect(screen.getAllByRole('option')).toHaveLength(4)
    act(() => void ref.current!.onKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown' })))
    act(() => void ref.current!.onKeyDown(new KeyboardEvent('keydown', { key: 'Enter' })))
    expect(command).toHaveBeenCalledWith(items[1])
    act(() => void ref.current!.onKeyDown(new KeyboardEvent('keydown', { key: 'ArrowUp' })))
    act(() => void ref.current!.onKeyDown(new KeyboardEvent('keydown', { key: 'Tab' })))
    expect(command).toHaveBeenLastCalledWith(items[0])
  })

  let editor: Editor | null = null
  function Harness() {
    const e = useEditor({ extensions: [StarterKit, EmojiInsert], content: '<p>Hello</p>', immediatelyRender: true })
    editor = e
    return (
      <>
        <EditorContent editor={e} />
        {e && <EmojiInsertPicker editor={e} />}
      </>
    )
  }

  it('Ctrl+; opens the picker at the cursor; the pick goes into the text', async () => {
    render(<Harness />)
    act(() => void editor!.commands.focus('end'))
    expect(screen.queryByTestId('emoji-insert-picker')).toBeNull()
    act(() => void editor!.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: ';', ctrlKey: true, bubbles: true })))
    expect(await screen.findByTestId('emoji-insert-picker')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Search emoji'), { target: { value: 'rocket' } })
    fireEvent.keyDown(screen.getByLabelText('Search emoji'), { key: 'Enter' })
    await waitFor(() => expect(editor!.getText()).toBe('Hello🚀'))
    expect(screen.queryByTestId('emoji-insert-picker')).toBeNull()
  })

  it('Esc closes the picker without changing the text', async () => {
    render(<Harness />)
    act(() => void openEmojiPicker(editor!))
    expect(await screen.findByTestId('emoji-insert-picker')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('emoji-insert-picker')).toBeNull())
    expect(editor!.getText()).toBe('Hello')
  })

  it('/emoji is a slash command', () => {
    expect(filterSlashCommands('emoji')[0]?.title).toBe('Emoji')
  })
})
