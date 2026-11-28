import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PageOptions } from '@/components/TitleBar/PageOptions'
import { Editor } from '@/components/Editor/Editor'
import { useAppStore } from '@/stores/useAppStore'

const initial = useAppStore.getState()
beforeEach(() => {
  localStorage.clear()
  useAppStore.setState({ ...initial, pages: [], activePageId: null, spellcheck: true }, true)
})

describe('spell check switch', () => {
  it('is on by default and can be turned off for all pages (remembered)', async () => {
    const id = await useAppStore.getState().createPage(null, { title: 'Notes' })
    render(
      <>
        <PageOptions pageId={id} />
        <Editor pageId={id} initialContent={{ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'teh' }] }] }} onChange={vi.fn()} />
      </>,
    )
    const editorEl = () => document.querySelector('.ProseMirror') as HTMLElement
    expect(editorEl().getAttribute('spellcheck')).toBe('true')
    await userEvent.click(screen.getByRole('button', { name: 'Page options' }))
    const sw = screen.getByRole('switch', { name: 'Spell check' })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(sw)
    expect(useAppStore.getState().spellcheck).toBe(false)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(editorEl().getAttribute('spellcheck')).toBe('false')
    expect(JSON.parse(localStorage.getItem('notion-clone:prefs') ?? '{}').spellcheck).toBe(false)
    act(() => useAppStore.getState().setSpellcheck(true))
    expect(editorEl().getAttribute('spellcheck')).toBe('true')
  })
})

describe('images from the web (privacy)', () => {
  it('off by default; the page menu turns it on for all pages (remembered)', async () => {
    useAppStore.setState({ webImages: false } as never)
    const id = await useAppStore.getState().createPage(null, { title: 'Notes' })
    render(<PageOptions pageId={id} />)
    await userEvent.click(screen.getByRole('button', { name: 'Page options' }))
    const sw = screen.getByRole('switch', { name: 'Images from the web' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(sw)
    expect(useAppStore.getState().webImages).toBe(true)
    expect(JSON.parse(localStorage.getItem('notion-clone:prefs') ?? '{}').webImages).toBe(true)
  })

  it('a web image that was not loaded says why', async () => {
    const { default: App } = await import('@/App')
    const set = vi.spyOn((await import('@/lib/api')).api.privacy, 'setWebImages')
    useAppStore.setState({ webImages: false } as never)
    render(<App />)
    expect(set).toHaveBeenLastCalledWith(false)
    const img = document.createElement('img')
    img.src = 'https://example.com/pixel.png'
    document.body.append(img)
    img.dispatchEvent(new Event('error'))
    expect(img.classList.contains('img-web-blocked')).toBe(true)
    expect(img.alt).toMatch(/not loaded \(offline\)/)
  })
})
