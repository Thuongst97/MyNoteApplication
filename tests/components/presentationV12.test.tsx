import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useAppStore } from '@/stores/useAppStore'
import { autoSaver } from '@/lib/autoSave'
import { api } from '@/lib/api'
import { PresentationPage } from '@/components/Slides/PresentationPage'
import type { PresentationContent } from '@/lib/presentation'

const initial = useAppStore.getState()
beforeEach(() => {
  localStorage.clear()
  useAppStore.setState({ ...initial, pages: [], activePageId: null, expanded: {}, view: 'page', isLoaded: true }, true)
})

async function setup(title = 'Deck') {
  let id = ''
  await act(async () => void (id = await useAppStore.getState().createPage(null, { kind: 'slides', title })))
  act(() => useAppStore.getState().clearFocusTitle())
  render(<PresentationPage pageId={id} />)
  await screen.findByRole('listbox', { name: 'Slides' })
  return id
}
const thumbs = () => within(screen.getByRole('listbox', { name: 'Slides' })).getAllByRole('option')
async function saved(id: string) {
  await act(async () => void (await autoSaver.flush(id)))
  return (await api.readPage(id))!.content as PresentationContent
}
const undoKey = () => fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
const redoKey = () => fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true })
const insertShape = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name: /^Insert/ }))
  fireEvent.click(within(screen.getByRole('group', { name: 'Shapes' })).getByRole('menuitem', { name }))
}

describe('Presentation: undo / redo', () => {
  it('Ctrl+Z brings back a deleted slide; Ctrl+Y deletes it again', async () => {
    const id = await setup()
    expect(thumbs()).toHaveLength(2)
    const undoBtn = screen.getByRole('button', { name: 'Undo' })
    expect(undoBtn).toBeDisabled()
    fireEvent.click(within(thumbs()[1]).getByRole('button', { name: 'Delete slide' }))
    expect(thumbs()).toHaveLength(1)
    expect(undoBtn).toHaveAttribute('title', 'Undo delete slide (Ctrl+Z)')
    undoKey()
    expect(thumbs()).toHaveLength(2)
    expect((await saved(id)).slides).toHaveLength(2)
    redoKey()
    expect(thumbs()).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(thumbs()).toHaveLength(2)
  })

  it('undoes theme, layout and background changes and a new action clears redo', async () => {
    const id = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Background' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Navy' }))
    expect((await saved(id)).slides[0].background).toBe('navy')
    undoKey()
    expect((await saved(id)).slides[0].background).toBe('default')
    expect(screen.getByRole('button', { name: 'Redo' })).toBeEnabled()
    fireEvent.click(screen.getAllByRole('button', { name: 'New slide' })[0])
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
  })

  it('in a text box, Ctrl+Z is left to the editor', async () => {
    await setup()
    fireEvent.click(within(thumbs()[1]).getByRole('button', { name: 'Delete slide' }))
    const editor = document.querySelector('.slide-main .ProseMirror') as HTMLElement
    const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })
    ev.preventDefault() // the editor used the key (it had typing to undo)
    editor.dispatchEvent(ev)
    expect(thumbs()).toHaveLength(1)
  })
})

describe('Presentation: shapes and the object toolbar', () => {
  it('inserts a shape, selects it and shows the floating toolbar; fill and outline change it', async () => {
    const id = await setup()
    insertShape('Star')
    let c = await saved(id)
    const box = c.slides[0].boxes![0]
    expect(box).toMatchObject({ shape: 'star', w: 260, h: 250 })
    expect(document.querySelector(`[data-object-id="${box.id}"] svg[data-shape="star"]`)).not.toBeNull()
    const bar = screen.getByRole('toolbar', { name: 'Object' })
    fireEvent.click(within(bar).getByRole('button', { name: 'Fill' }))
    fireEvent.click(within(bar).getByRole('radio', { name: '#e03e3e' }))
    fireEvent.click(within(bar).getByRole('button', { name: 'Outline' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Outline colour' })).getByRole('radio', { name: '#1f2937' }))
    fireEvent.click(within(bar).getByRole('radio', { name: 'Outline 8 px' }))
    c = await saved(id)
    expect(c.slides[0].boxes![0]).toMatchObject({ fill: '#e03e3e', stroke: '#1f2937', strokeWidth: 8 })
    // Dark fill → light text.
    expect(document.querySelector(`[data-object-id="${box.id}"] .slide-shape`)).toHaveClass('slide-shape-ink-light')
    // Theme colour again removes the stored fill.
    fireEvent.click(within(bar).getByRole('button', { name: 'Fill' }))
    fireEvent.click(within(bar).getByRole('radio', { name: 'Theme colour' }))
    expect((await saved(id)).slides[0].boxes![0].fill).toBeUndefined()
    // One undo per action.
    undoKey()
    expect((await saved(id)).slides[0].boxes![0].fill).toBe('#e03e3e')
  })

  it('a shape resizes in both directions; Shift on a corner keeps its proportions', async () => {
    const { dragRect } = await import('@/components/Slides/SlideObjects')
    const r = { x: 100, y: 100, w: 200, h: 100 }
    expect(dragRect(r, 'se', 50, 80, false, { minW: 16, minH: 16 })).toEqual({ x: 100, y: 100, w: 250, h: 180 })
    expect(dragRect(r, 'se', 100, 10, false, { keepRatio: true })).toEqual({ x: 100, y: 100, w: 300, h: 150 })
    expect(dragRect(r, 'nw', -100, 0, false, { keepRatio: true })).toEqual({ x: 0, y: 50, w: 300, h: 150 })
    expect(dragRect(r, 's', 0, -95, false, { minH: 16 }).h).toBe(16)
  })

  it('text area selection shows only Align; the toolbar is gone when nothing is selected', async () => {
    await setup()
    fireEvent.mouseDown(document.querySelector('[data-object-id="main"]')!)
    const bar = screen.getByRole('toolbar', { name: 'Object' })
    expect(within(bar).getByRole('button', { name: 'Align on slide' })).toBeInTheDocument()
    expect(within(bar).queryByRole('button', { name: 'Delete box' })).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Object' })).toBeNull())
  })

  it('deleting a shape can be undone', async () => {
    const id = await setup()
    insertShape('Arrow')
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Object' })).getByRole('button', { name: 'Delete box' }))
    expect((await saved(id)).slides[0].boxes).toBeUndefined()
    undoKey()
    expect((await saved(id)).slides[0].boxes![0].shape).toBe('arrow')
  })
})

describe('Presentation: layouts', () => {
  it('offers the new layouts; a two-column slide starts with columns', async () => {
    const id = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'New slide with layout' }))
    for (const name of ['Section header', 'Two columns', 'Comparison', 'Quote', 'Big number']) expect(screen.getByRole('menuitem', { name: new RegExp(name) })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: /Two columns/ }))
    const c = await saved(id)
    expect(c.slides[1]).toMatchObject({ layout: 'two' })
    expect(c.slides[1].content.content!.map((b) => b.type)).toEqual(['heading', 'columns'])
    expect(document.querySelector('.slide-layout-two [data-type="columns"]')).not.toBeNull()
  })
})

describe('Presentation: presenting', () => {
  async function deckWithNotes() {
    const id = await setup()
    fireEvent.click(screen.getByRole('button', { name: /Speaker notes/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Speaker notes' }), { target: { value: 'Say hello first' } })
    return id
  }

  it('presenter view shows notes, the next slide and a timer; S switches it off and on', async () => {
    await deckWithNotes()
    fireEvent.click(screen.getByRole('button', { name: 'More present options' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Presenter view/ }))
    const view = await screen.findByTestId('presenter-view')
    expect(within(view).getByTestId('presenter-notes')).toHaveTextContent('Say hello first')
    expect(within(view).getByTestId('presenter-next')).toBeInTheDocument()
    expect(within(view).getByTestId('present-counter')).toHaveTextContent('Slide 1 of 2')
    expect(within(view).getByTestId('presenter-timer')).toHaveTextContent(/^0:0\d$/)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(within(view).getByTestId('present-counter')).toHaveTextContent('Slide 2 of 2')
    expect(within(view).getByText('End of the show')).toBeInTheDocument()
    expect(within(view).getByTestId('presenter-notes')).toHaveTextContent('No notes for this slide.')
    // Pause, larger notes.
    fireEvent.click(within(view).getByRole('button', { name: 'Pause timer' }))
    expect(within(view).getByRole('button', { name: 'Resume timer' })).toBeInTheDocument()
    fireEvent.click(within(view).getByRole('button', { name: 'Larger notes' }))
    expect(localStorage.getItem('pn-presenter-notes-size')).toBe('24')
    fireEvent.keyDown(window, { key: 's' })
    expect(screen.queryByTestId('presenter-view')).toBeNull()
    expect(screen.getByTestId('present-counter')).toHaveTextContent('2 / 2')
    fireEvent.keyDown(window, { key: 's' })
    expect(screen.getByTestId('presenter-view')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('present-mode')).toBeNull()
  })

  it('Alt+F5 starts presenter view, also while typing speaker notes', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /Speaker notes/ }))
    const notes = screen.getByRole('textbox', { name: 'Speaker notes' })
    fireEvent.keyDown(notes, { key: 'Delete' })
    expect(thumbs()).toHaveLength(2) // other keys stay in the notes
    fireEvent.keyDown(notes, { key: 'F5', altKey: true })
    expect(await screen.findByTestId('presenter-view')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
  })

  it('G shows all slides; arrows and Enter jump; Esc closes the grid but not the show', async () => {
    await setup()
    fireEvent.keyDown(window, { key: 'F5' })
    await screen.findByTestId('present-mode')
    fireEvent.keyDown(window, { key: 'g' })
    const grid = screen.getByRole('dialog', { name: 'All slides' })
    expect(within(grid).getAllByRole('button', { name: /Go to slide/ })).toHaveLength(2)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'All slides' })).toBeNull()
    expect(screen.getByTestId('present-counter')).toHaveTextContent('2 / 2')
    fireEvent.keyDown(window, { key: 'g' })
    fireEvent.click(within(screen.getByRole('dialog', { name: 'All slides' })).getByRole('button', { name: 'Go to slide 1' }))
    expect(screen.getByTestId('present-counter')).toHaveTextContent('1 / 2')
    fireEvent.keyDown(window, { key: 'g' })
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'All slides' })).toBeNull()
    expect(screen.getByTestId('present-mode')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
  })

  it('timer text', async () => {
    const { formatClock } = await import('@/components/Slides/PresentMode')
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65_400)).toBe('1:05')
    expect(formatClock(3_723_000)).toBe('1:02:03')
  })
})

describe('Presentation: grid view and PDF', () => {
  it('grid view lists every slide; Delete, Ctrl+D and Enter work; double-click opens a slide', async () => {
    const id = await setup()
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))
    const sorter = screen.getByTestId('slide-sorter')
    let items = within(sorter).getAllByRole('option')
    expect(items).toHaveLength(2)
    fireEvent.click(items[1])
    fireEvent.keyDown(sorter, { key: 'd', ctrlKey: true })
    expect(within(sorter).getAllByRole('option')).toHaveLength(3)
    fireEvent.keyDown(sorter, { key: 'Delete' })
    expect(within(sorter).getAllByRole('option')).toHaveLength(2)
    expect((await saved(id)).slides).toHaveLength(2)
    items = within(sorter).getAllByRole('option')
    fireEvent.doubleClick(items[0])
    expect(screen.queryByTestId('slide-sorter')).toBeNull()
    expect(screen.getByRole('listbox', { name: 'Slides' })).toBeInTheDocument()
  })

  it('Export PDF renders the visible slides for print and asks the app to save them', async () => {
    await setup()
    const calls: string[] = []
    const orig = api.presentation.exportPdf
    api.presentation.exportPdf = async (name) => {
      calls.push(name)
      expect(document.body.classList.contains('pn-printing')).toBe(true)
      expect(document.querySelectorAll('.pn-print-root .pn-print-page')).toHaveLength(1)
      return { ok: true, path: '/x/Deck.pdf' }
    }
    try {
      fireEvent.click(within(thumbs()[1]).getByRole('button', { name: 'Hide slide' }))
      fireEvent.click(screen.getByRole('button', { name: 'More present options' }))
      fireEvent.click(screen.getByRole('menuitem', { name: /Export PDF/ }))
      await waitFor(() => expect(calls).toEqual(['Deck']), { timeout: 3000 })
      await waitFor(() => expect(screen.queryByTestId('print-deck')).toBeNull())
      expect(document.body.classList.contains('pn-printing')).toBe(false)
    } finally {
      api.presentation.exportPdf = orig
    }
  })
})
