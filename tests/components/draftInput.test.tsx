import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { DraftInput } from '@/components/ui/DraftInput'

describe('DraftInput (text boxes saved into blocks)', () => {
  it('keeps the cursor where you type while the saved value lags behind', () => {
    const onValue = vi.fn()
    const { rerender } = render(<DraftInput aria-label="t" value="adb ahell connect" onValue={onValue} />)
    const el = screen.getByLabelText('t') as HTMLInputElement
    fireEvent.focus(el)
    el.setSelectionRange(5, 5)
    fireEvent.change(el, { target: { value: 'adb aXhell connect' } })
    el.setSelectionRange(6, 6)
    expect(onValue).toHaveBeenLastCalledWith('adb aXhell connect')
    // The block re-renders with its old value before the change arrives: the box keeps the typing.
    rerender(<DraftInput aria-label="t" value="adb ahell connect" onValue={onValue} />)
    expect(el.value).toBe('adb aXhell connect')
    expect(el.selectionStart).toBe(6)
    rerender(<DraftInput aria-label="t" value="adb aXhell connect" onValue={onValue} />)
    expect(el.selectionStart).toBe(6)
  })

  it('follows the saved value when not being edited (undo, another item)', () => {
    const { rerender } = render(<DraftInput aria-label="t" value="one" onValue={() => {}} />)
    rerender(<DraftInput aria-label="t" value="two" onValue={() => {}} />)
    expect((screen.getByLabelText('t') as HTMLInputElement).value).toBe('two')
  })
})
