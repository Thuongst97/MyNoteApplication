import { describe, expect, it } from 'vitest'
import { DeckHistory, LAYOUTS, SHAPES, cloneBox, isDarkColor, isUntouched, layoutContent, newShape, newSlide, normalizePresentation, shapeColor, shapePath, type DeckSnapshot } from '@/lib/presentation'

const snap = (label: string, n: number): DeckSnapshot => ({ slides: Array.from({ length: n }, (_, i) => newSlide('content', `S${i}`)), deck: {}, currentId: null, label })

describe('layouts', () => {
  it('every layout has starter content and survives saving', () => {
    for (const l of LAYOUTS) {
      const doc = layoutContent(l.id, 'T')
      expect(doc.type).toBe('doc')
      const p = normalizePresentation({ type: 'slides', slides: [{ id: 'a', layout: l.id, background: 'default', content: doc }] })
      expect(p.slides[0].layout).toBe(l.id)
    }
  })
  it('two columns and comparison use side-by-side columns', () => {
    expect(JSON.stringify(layoutContent('two'))).toContain('"columns"')
    const cmp = layoutContent('compare')
    const cols = cmp.content![1]
    expect(cols.type).toBe('columns')
    expect(cols.content![0].content![0].type).toBe('heading')
  })
  it('unknown layouts fall back to title & content', () => {
    expect(normalizePresentation({ type: 'slides', slides: [{ id: 'a', layout: 'weird', content: { type: 'doc', content: [] } }] }).slides[0].layout).toBe('content')
  })
  it('a slide is untouched until something is typed or inserted', () => {
    const s = newSlide('two')
    expect(isUntouched(s)).toBe(true)
    expect(isUntouched({ content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }] } })).toBe(false)
    expect(isUntouched({ content: { type: 'doc', content: [{ type: 'chart' }] } })).toBe(false)
  })
})

describe('shapes', () => {
  it('a new shape is centred with its default size; a line has an outline and no fill', () => {
    const r = newShape('rect')
    expect(r).toMatchObject({ shape: 'rect', w: 320, h: 200, x: 480, y: 260 })
    expect(newShape('line')).toMatchObject({ fill: 'none', stroke: 'accent' })
  })
  it('shape fields are kept when saved, bad values dropped', () => {
    const p = normalizePresentation({
      type: 'slides',
      slides: [{ id: 'a', layout: 'blank', content: { type: 'doc', content: [] }, boxes: [
        { id: 'b1', x: 10, y: 10, w: 200, h: 120, shape: 'star', fill: '#ABCDEF', stroke: 'accent', strokeWidth: 6, content: { type: 'doc', content: [] } },
        { id: 'b2', x: 10, y: 10, w: 200, h: 5, shape: 'rect', fill: 'javascript:x', stroke: 'red', content: { type: 'doc', content: [] } },
        { id: 'b3', x: 10, y: 10, w: 200, shape: 'hexagon', content: { type: 'doc', content: [] } },
      ] }],
    })
    const [b1, b2, b3] = p.slides[0].boxes!
    expect(b1).toMatchObject({ shape: 'star', h: 120, fill: '#abcdef', stroke: 'accent', strokeWidth: 6 })
    expect(b2.fill).toBeUndefined()
    expect(b2.stroke).toBeUndefined()
    expect(b2.h).toBe(16)
    expect(b3.shape).toBeUndefined()
  })
  it('a copy keeps the shape and its look', () => {
    const s = { ...newShape('ellipse'), fill: '#ff0000' }
    expect(cloneBox(s)).toMatchObject({ shape: 'ellipse', fill: '#ff0000', h: s.h })
  })
  it('every shape has a path inside its box', () => {
    for (const k of SHAPES) {
      const d = shapePath(k.id, 300, 200, 2)
      expect(d.startsWith('M')).toBe(true)
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
      expect(Math.min(...nums)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...nums)).toBeLessThanOrEqual(300)
    }
  })
  it('colours: valid values only; dark fills get light text', () => {
    expect(shapeColor('accent')).toBe('accent')
    expect(shapeColor('#FFF')).toBeNull()
    expect(shapeColor('url(x)')).toBeNull()
    expect(isDarkColor('#1f2937')).toBe(true)
    expect(isDarkColor('#2383e2')).toBe(true)
    expect(isDarkColor('#ffffff')).toBe(false)
    expect(isDarkColor('#f59e0b')).toBe(false)
  })
})

describe('DeckHistory', () => {
  it('undo and redo walk the snapshots', () => {
    const h = new DeckHistory()
    const a = snap('add slide', 1)
    const b = snap('delete slide', 2)
    h.record(a, 0)
    h.record(b, 10_000)
    expect(h.undoLabel).toBe('delete slide')
    const now = snap('', 1)
    expect(h.undo(now)?.slides.length).toBe(2)
    expect(h.redoLabel).toBe('delete slide')
    expect(h.redo(snap('', 2))?.slides.length).toBe(1)
  })
  it('quick repeats of the same action are one step; a new action clears redo', () => {
    const h = new DeckHistory()
    h.record(snap('move', 1), 0)
    h.record(snap('move', 2), 100)
    h.record(snap('move', 3), 200)
    expect(h.undo(snap('', 4))?.slides.length).toBe(1)
    expect(h.undo(snap('', 1))).toBeNull()
    h.record(snap('layout', 5), 5000)
    expect(h.redoLabel).toBeNull()
  })
  it('keeps a bounded number of steps', () => {
    const h = new DeckHistory(3)
    for (let i = 0; i < 10; i++) h.record(snap(`a${i}`, i), i * 1000)
    let n = 0
    while (h.undo(snap('', 0))) n++
    expect(n).toBe(3)
  })
})
