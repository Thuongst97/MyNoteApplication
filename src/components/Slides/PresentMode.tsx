import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Eraser, Grid3x3, Highlighter, MonitorPlay, MousePointer2, Pause, PenLine, Play, RotateCcw, Trash2, X, Zap } from 'lucide-react'
import { buildSteps, showStep, type InkStroke, type SlideData, type SlideTransition } from '@/lib/presentation'
import { cn } from '@/lib/utils'
import { SlideView } from './SlideCanvas'
import { InkLayer, StrokeSvg } from './InkLayer'

/** What a key does in present mode: move forward/back, jump to an end, or nothing (null). */
export function presentKey(key: string): 'next' | 'prev' | 'first' | 'last' | null {
  if (key === 'ArrowRight' || key === 'ArrowDown' || key === ' ' || key === 'PageDown' || key === 'Enter' || key === 'n') return 'next'
  if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp' || key === 'Backspace' || key === 'p') return 'prev'
  if (key === 'Home') return 'first'
  if (key === 'End') return 'last'
  return null
}

export type PresentTool = 'pointer' | 'pen' | 'highlighter' | 'eraser' | 'laser'
const PEN_COLOR = '#e03e3e'
const HL_COLOR = '#fde047'
const TRANSITION_MS = 600

/** "4:05" or "1:02:03" for a duration. */
export function formatClock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

const NOTES_SIZE_KEY = 'pn-presenter-notes-size'

/** Ink drawn during the show, per slide id (offered to keep when the show ends). */
export type ShowInk = Record<string, InkStroke[]>

/**
 * Full-screen slide show. → / Space / PageDown / click: next animation or slide; ← / PageUp:
 * back; Home / End; B: black screen; Ctrl+P pen, Ctrl+I highlighter, Ctrl+E eraser, Ctrl+L
 * laser pointer, Ctrl+A arrow, E: erase the slide's ink; S: presenter view (notes, next
 * slide, timer); G: all slides, to jump to one; Esc: back to the arrow, then end.
 * `onClose` gets the slide index the show ended on and the ink to keep (if any).
 */
export function PresentMode({
  slides,
  font,
  start,
  onClose,
  presenter: startPresenter = false,
}: {
  slides: SlideData[]
  font?: string | null
  start: number
  onClose: (index: number, keepInk?: ShowInk) => void
  /** Start in presenter view. */
  presenter?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ slide: Math.max(0, Math.min(slides.length - 1, start)), step: 0 })
  const [prev, setPrev] = useState<{ slide: number; dir: 1 | -1; transition: SlideTransition } | null>(null)
  const [black, setBlack] = useState(false)
  const [idle, setIdle] = useState(false)
  const [tool, setTool] = useState<PresentTool>('pointer')
  const [ink, setInk] = useState<ShowInk>({})
  const [askKeep, setAskKeep] = useState(false)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [presenter, setPresenter] = useState(startPresenter)
  /** All slides as a grid (null: closed; else the highlighted slide). */
  const [overview, setOverview] = useState<number | null>(null)
  // Presenter timer: time shown = elapsed before the last start + time since then.
  const [timer, setTimer] = useState<{ base: number; since: number | null }>(() => ({ base: 0, since: Date.now() }))
  const [, setTick] = useState(0)
  const state = useRef({ pos, tool, ink, askKeep, overview })
  state.current = { pos, tool, ink, askKeep, overview }

  const finish = useCallback(
    (keep?: boolean) => onClose(state.current.pos.slide, keep ? state.current.ink : undefined),
    [onClose],
  )
  /** Ending the show: ask about ink drawn during it first. */
  const end = useCallback(() => {
    if (Object.values(state.current.ink).some((s) => s.length)) setAskKeep(true)
    else finish()
  }, [finish])

  const go = useCallback(
    (next: { slide: number; step: number }) => {
      const cur = state.current.pos
      setBlack(false)
      if (next.slide === cur.slide && next.step === cur.step) return
      if (next.slide !== cur.slide) {
        const dir = next.slide > cur.slide ? 1 : -1
        // The slide being entered decides the transition (going back plays it in reverse).
        const transition = slides[dir === 1 ? next.slide : cur.slide]?.transition ?? 'none'
        setPrev(transition === 'none' ? null : { slide: cur.slide, dir, transition })
      }
      setPos(next)
    },
    [slides],
  )
  const step = useCallback((dir: 1 | -1) => go(showStep(slides, state.current.pos, dir)), [go, slides])
  const jump = useCallback((slide: number, complete = false) => go({ slide, step: complete ? buildSteps(slides[slide]).length : 0 }), [go, slides])

  // The outgoing slide stays under the incoming one while the transition plays.
  useEffect(() => {
    if (!prev) return
    const t = setTimeout(() => setPrev(null), TRANSITION_MS)
    return () => clearTimeout(t)
  }, [prev])

  // Fill the screen; leaving full screen (Esc, F11…) ends the show.
  useEffect(() => {
    const el = rootRef.current
    let entered = false
    const onChange = () => {
      if (document.fullscreenElement) entered = true
      else if (entered) end()
    }
    document.addEventListener('fullscreenchange', onChange)
    el?.requestFullscreen?.().catch(() => {
      // Not allowed (e.g. tests): the overlay still covers the window.
    })
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [end])
  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    },
    [],
  )

  useLayoutEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Keys belong to the show while it runs (the editor and app shortcuts stay out of it).
  useEffect(() => {
    document.body.classList.add('drawing-open')
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation()
      if (state.current.askKeep) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      const toolKeys: Record<string, PresentTool> = { p: 'pen', i: 'highlighter', e: 'eraser', l: 'laser', a: 'pointer' }
      if (mod && toolKeys[k]) {
        e.preventDefault()
        return setTool((t) => (t === toolKeys[k] && k !== 'a' ? 'pointer' : toolKeys[k]))
      }
      // The slide grid has its own keys.
      const ov = state.current.overview
      if (ov !== null) {
        e.preventDefault()
        const cols = 4
        const moveBy: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }
        if (e.key === 'Escape' || k === 'g' || e.key === '-') setOverview(null)
        else if (moveBy[e.key] !== undefined) setOverview(Math.max(0, Math.min(slides.length - 1, ov + moveBy[e.key])))
        else if (e.key === 'Home') setOverview(0)
        else if (e.key === 'End') setOverview(slides.length - 1)
        else if (e.key === 'Enter' || e.key === ' ') {
          setOverview(null)
          jump(ov)
        }
        return
      }
      if (!mod && (k === 'g' || e.key === '-')) {
        e.preventDefault()
        return setOverview(state.current.pos.slide)
      }
      if (!mod && k === 's') {
        e.preventDefault()
        return setPresenter((v) => !v)
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        // First Esc puts the pen away; the next one ends the show.
        if (state.current.tool !== 'pointer') return setTool('pointer')
        return end()
      }
      if (!mod && k === 'e') {
        e.preventDefault()
        const id = slides[state.current.pos.slide]?.id
        return id && setInk((m) => ({ ...m, [id]: [] }))
      }
      if (k === 'b' || e.key === '.') {
        e.preventDefault()
        return setBlack((b) => !b)
      }
      const action = presentKey(e.key)
      if (!action) return
      e.preventDefault()
      if (action === 'next') step(1)
      else if (action === 'prev') step(-1)
      else if (action === 'first') jump(0)
      else jump(slides.length - 1, true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.classList.remove('drawing-open')
      window.removeEventListener('keydown', onKey, true)
    }
  }, [end, step, jump, slides])

  // The presenter's clock and timer tick every second.
  useEffect(() => {
    if (!presenter) return
    const t = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [presenter])
  const elapsed = timer.base + (timer.since !== null ? Date.now() - timer.since : 0)

  // Hide the cursor and controls when the mouse rests (not while drawing or pointing).
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => {
      setIdle(false)
      clearTimeout(t)
      t = setTimeout(() => setIdle(true), 2500)
    }
    wake()
    window.addEventListener('mousemove', wake)
    return () => {
      clearTimeout(t)
      window.removeEventListener('mousemove', wake)
    }
  }, [])

  // Presenter view: the slide takes ~60% of the width, next slide and notes beside it.
  const width = presenter ? Math.floor(Math.min(size.w * 0.6 - 48, ((size.h - 140) * 16) / 9)) : Math.floor(Math.min(size.w, (size.h * 16) / 9))
  const slide = slides[pos.slide]
  const drawing = tool === 'pen' || tool === 'highlighter' || tool === 'eraser'
  const slideInk = slide ? (ink[slide.id] ?? []) : []
  const outgoing = prev ? slides[prev.slide] : null

  const showLayer = (s: SlideData, live: boolean) => (
    <>
      {/* Ink saved on the slide, then ink drawn during the show. */}
      {!!s.ink?.length && <InkLayer strokes={s.ink} />}
      {live ? (
        <InkLayer
          strokes={slideInk}
          tool={drawing ? (tool as 'pen' | 'highlighter' | 'eraser') : null}
          color={tool === 'highlighter' ? HL_COLOR : PEN_COLOR}
          width={4}
          onAdd={(st) => setInk((m) => ({ ...m, [s.id]: [...(m[s.id] ?? []), st] }))}
          onErase={(keep) => setInk((m) => ({ ...m, [s.id]: keep }))}
        />
      ) : (
        !!ink[s.id]?.length && (
          <svg viewBox="0 0 1280 720" className="pointer-events-none absolute inset-0 h-full w-full">
            {ink[s.id].map((st, i) => (
              <StrokeSvg key={i} s={st} />
            ))}
          </svg>
        )
      )}
    </>
  )

  const stage = (
      <div className="relative" style={{ width, height: (width * 9) / 16 }}>
      {outgoing && prev && (
        <div key={`out-${outgoing.id}`} className={cn('absolute inset-0', `pn-out-${prev.transition}-${prev.dir === 1 ? 'fwd' : 'back'}`)}>
          <SlideView slide={outgoing} font={font} width={width}>
            {showLayer(outgoing, false)}
          </SlideView>
        </div>
      )}
      {slide && (
        <div key={slide.id} className={cn('absolute inset-0', prev && `pn-in-${prev.transition}-${prev.dir === 1 ? 'fwd' : 'back'}`)} data-testid="present-slide">
          <SlideView slide={slide} font={font} width={width} step={pos.step} animate>
            {showLayer(slide, true)}
          </SlideView>
        </div>
      )}
    </div>
  )

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="Presentation"
      data-testid="present-mode"
      className={cn('fixed inset-0 z-[500] flex select-none items-center justify-center overflow-hidden bg-black', idle && tool === 'pointer' && 'cursor-none', tool === 'laser' && 'cursor-none')}
      onClick={(e) => {
        if (drawing || askKeep || overview !== null || (e.target as HTMLElement).closest('button, [data-present-ui]')) return
        step(1)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!drawing && !askKeep && overview === null) step(-1)
      }}
    >
      {presenter ? (
        <PresenterLayout
          stage={stage}
          slides={slides}
          pos={pos}
          font={font}
          elapsed={elapsed}
          paused={timer.since === null}
          onPause={() => setTimer((t) => (t.since === null ? { base: t.base, since: Date.now() } : { base: t.base + Date.now() - t.since, since: null }))}
          onReset={() => setTimer((t) => ({ base: 0, since: t.since === null ? null : Date.now() }))}
          onOverview={() => setOverview(pos.slide)}
          onExit={() => setPresenter(false)}
          onEnd={end}
        />
      ) : (
        stage
      )}
      {black && <div className="absolute inset-0 bg-black" data-testid="present-black" />}
      {tool === 'laser' && <LaserPointer />}
      {/* Progress along the bottom edge. */}
      <div className="pointer-events-none absolute bottom-0 left-0 h-[3px] bg-[#2383e2] transition-[width] duration-300" style={{ width: `${((pos.slide + 1) / slides.length) * 100}%` }} />

      <div
        data-present-ui=""
        className={cn(
          'absolute bottom-4 left-4 flex items-center gap-0.5 rounded-full bg-black/60 px-1.5 py-1 text-white/90 backdrop-blur transition-opacity',
          idle && tool === 'pointer' ? 'opacity-0' : 'opacity-100',
        )}
      >
        <ToolButton label="Arrow (Ctrl+A)" active={tool === 'pointer'} onClick={() => setTool('pointer')}>
          <MousePointer2 size={15} />
        </ToolButton>
        <ToolButton label="Pen (Ctrl+P)" active={tool === 'pen'} onClick={() => setTool('pen')}>
          <PenLine size={15} />
        </ToolButton>
        <ToolButton label="Highlighter (Ctrl+I)" active={tool === 'highlighter'} onClick={() => setTool('highlighter')}>
          <Highlighter size={15} />
        </ToolButton>
        <ToolButton label="Laser pointer (Ctrl+L)" active={tool === 'laser'} onClick={() => setTool('laser')}>
          <Zap size={15} />
        </ToolButton>
        <ToolButton label="Eraser (Ctrl+E)" active={tool === 'eraser'} onClick={() => setTool('eraser')}>
          <Eraser size={15} />
        </ToolButton>
        <ToolButton label="Erase all ink on slide (E)" onClick={() => slide && setInk((m) => ({ ...m, [slide.id]: [] }))} disabled={!slideInk.length}>
          <Trash2 size={15} />
        </ToolButton>
        <span className="mx-0.5 h-4 w-px bg-white/25" />
        <ToolButton label="All slides (G)" onClick={() => setOverview(pos.slide)}>
          <Grid3x3 size={15} />
        </ToolButton>
        <ToolButton label="Presenter view (S)" active={presenter} onClick={() => setPresenter((v) => !v)}>
          <MonitorPlay size={15} />
        </ToolButton>
      </div>

      {!presenter && (
      <div
        data-present-ui=""
        className={cn(
          'absolute bottom-4 right-4 flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-1 text-sm text-white/90 backdrop-blur transition-opacity',
          idle && tool === 'pointer' ? 'opacity-0' : 'opacity-100',
        )}
      >
        <button type="button" aria-label="Previous" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15" onClick={() => step(-1)}>
          <ChevronLeft size={16} />
        </button>
        <span className="min-w-12 text-center tabular-nums" data-testid="present-counter">
          {pos.slide + 1} / {slides.length}
        </span>
        <button type="button" aria-label="Next" className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15" onClick={() => step(1)}>
          <ChevronRight size={16} />
        </button>
        <button type="button" aria-label="End presentation" title="End (Esc)" className="ml-1 flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15" onClick={end}>
          <X size={15} />
        </button>
      </div>
      )}

      {overview !== null && (
        <SlideOverview
          slides={slides}
          font={font}
          current={pos.slide}
          highlighted={overview}
          onHighlight={setOverview}
          onPick={(i) => {
            setOverview(null)
            jump(i)
          }}
          onClose={() => setOverview(null)}
        />
      )}
      {askKeep && (
        <div data-present-ui="" className="absolute inset-0 flex items-center justify-center bg-black/50">
          <div role="alertdialog" aria-label="Keep ink annotations?" className="w-[360px] rounded-xl bg-white p-5 text-[#37352f] shadow-2xl">
            <div className="mb-1 text-base font-semibold">Keep your ink annotations?</div>
            <p className="mb-4 text-sm opacity-70">What you drew during the presentation can be saved on the slides.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => finish(false)} className="rounded-md px-3 py-1.5 text-sm hover:bg-black/5">
                Discard
              </button>
              <button type="button" autoFocus onClick={() => finish(true)} className="rounded-md bg-[#2383e2] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#1f75cb]">
                Keep
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}

function ToolButton({ label, active, onClick, disabled, children }: { label: string; active?: boolean; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn('flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15 disabled:opacity-30', active && 'bg-white/25 text-white')}
    >
      {children}
    </button>
  )
}

/** A red dot that follows the mouse with a short fading trail. */
function LaserPointer() {
  const [trail, setTrail] = useState<Array<{ x: number; y: number; t: number }>>([])
  useEffect(() => {
    let raf = 0
    const pts: Array<{ x: number; y: number; t: number }> = []
    const move = (e: PointerEvent) => {
      pts.push({ x: e.clientX, y: e.clientY, t: performance.now() })
      if (!raf) raf = requestAnimationFrame(tick)
    }
    const tick = () => {
      raf = 0
      const now = performance.now()
      while (pts.length > 1 && now - pts[0].t > 250) pts.shift()
      setTrail([...pts])
      if (pts.length > 1) raf = requestAnimationFrame(tick)
    }
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
  }, [])
  const head = trail[trail.length - 1]
  if (!head) return null
  return (
    <svg className="pointer-events-none fixed inset-0 z-[510] h-full w-full" data-testid="laser">
      {trail.length > 1 && <polyline points={trail.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#ff2a2a" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />}
      <circle cx={head.x} cy={head.y} r={9} fill="#ff2a2a" opacity={0.35} />
      <circle cx={head.x} cy={head.y} r={5} fill="#ff3b3b" />
    </svg>
  )
}

/**
 * Presenter view: the current slide large, the next slide and the speaker notes beside it,
 * and a bar with the timer, the clock and the slide number.
 */
function PresenterLayout({
  stage,
  slides,
  pos,
  font,
  elapsed,
  paused,
  onPause,
  onReset,
  onOverview,
  onExit,
  onEnd,
}: {
  stage: React.ReactNode
  slides: SlideData[]
  pos: { slide: number; step: number }
  font?: string | null
  elapsed: number
  paused: boolean
  onPause: () => void
  onReset: () => void
  onOverview: () => void
  onExit: () => void
  onEnd: () => void
}) {
  const [notesSize, setNotesSize] = useState(() => {
    const n = Number(localStorage.getItem(NOTES_SIZE_KEY))
    return n >= 14 && n <= 48 ? n : 22
  })
  const sizeNotes = (d: number) =>
    setNotesSize((n) => {
      const next = Math.max(14, Math.min(48, n + d))
      localStorage.setItem(NOTES_SIZE_KEY, String(next))
      return next
    })
  const slide = slides[pos.slide]
  const next = slides[pos.slide + 1]
  const left = buildSteps(slide).length - pos.step
  const btn = 'flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm text-white/85 hover:bg-white/10'
  return (
    <div className="absolute inset-0 flex flex-col bg-[#151518] text-white" data-testid="presenter-view">
      <div data-present-ui="" className="flex h-14 shrink-0 items-center gap-2 border-b border-white/10 px-5">
        <span className={cn('min-w-[88px] font-mono text-2xl tabular-nums', paused && 'text-white/45')} data-testid="presenter-timer" aria-label="Time elapsed">
          {formatClock(elapsed)}
        </span>
        <button type="button" className={btn} onClick={onPause} aria-label={paused ? 'Resume timer' : 'Pause timer'} title={paused ? 'Resume timer' : 'Pause timer'}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
        <button type="button" className={btn} onClick={onReset} aria-label="Restart timer" title="Restart timer">
          <RotateCcw size={15} />
        </button>
        <span className="ml-3 text-sm text-white/50">{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <span className="mx-auto text-sm font-medium tabular-nums text-white/80" data-testid="present-counter">
          Slide {pos.slide + 1} of {slides.length}
        </span>
        <button type="button" className={btn} onClick={onOverview} title="All slides (G)">
          <Grid3x3 size={15} /> All slides
        </button>
        <button type="button" className={btn} onClick={onExit} title="Back to the slide only (S)">
          <MonitorPlay size={15} /> Slide only
        </button>
        <button type="button" aria-label="End presentation" title="End (Esc)" className="ml-1 flex h-8 items-center rounded-md bg-white/10 px-3 text-sm font-medium hover:bg-white/20" onClick={onEnd}>
          End show
        </button>
      </div>
      <div className="flex min-h-0 flex-1 gap-6 p-6">
        <div className="flex min-w-0 flex-col items-center justify-center" style={{ flex: '0 0 60%' }}>
          <div className="overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.5)] ring-1 ring-white/10">{stage}</div>
          {left > 0 && <div className="mt-3 text-sm text-white/50">{left === 1 ? '1 more animation on this slide' : `${left} more animations on this slide`}</div>}
        </div>
        <div data-present-ui="" className="flex min-w-0 flex-1 flex-col gap-4">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/45">Next</div>
            {next ? (
              <div className="overflow-hidden rounded-md ring-1 ring-white/10" data-testid="presenter-next">
                <SlideView slide={next} font={font} still />
              </div>
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-md border border-dashed border-white/15 text-sm text-white/40">End of the show</div>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-2 flex items-center gap-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-white/45">Notes</span>
              <span className="flex-1" />
              <button type="button" aria-label="Smaller notes" title="Smaller notes" className="h-7 w-8 rounded text-sm text-white/70 hover:bg-white/10" onClick={() => sizeNotes(-2)}>
                A−
              </button>
              <button type="button" aria-label="Larger notes" title="Larger notes" className="h-7 w-8 rounded text-base text-white/70 hover:bg-white/10" onClick={() => sizeNotes(2)}>
                A+
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-md bg-white/[0.04] p-4 leading-relaxed text-white/90" style={{ fontSize: notesSize }} data-testid="presenter-notes">
              {slide?.notes?.trim() ? slide.notes : <span className="text-white/35">No notes for this slide.</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Every slide as a grid: click (or arrows + Enter) jumps to it. */
function SlideOverview({
  slides,
  font,
  current,
  highlighted,
  onHighlight,
  onPick,
  onClose,
}: {
  slides: SlideData[]
  font?: string | null
  current: number
  highlighted: number
  onHighlight: (i: number) => void
  onPick: (i: number) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-index="${highlighted}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [highlighted])
  return (
    <div data-present-ui="" role="dialog" aria-label="All slides" className="absolute inset-0 z-[5] flex flex-col bg-[#0d0d0f]" data-testid="slide-overview">
      <div className="flex h-14 shrink-0 items-center px-6 text-sm text-white/70">
        <span className="font-medium text-white">All slides</span>
        <span className="ml-3 text-white/40">Click a slide or use the arrows and Enter · Esc to go back</span>
        <span className="flex-1" />
        <button type="button" aria-label="Close all slides" className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/10" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div ref={ref} className="grid flex-1 grid-cols-4 content-start gap-5 overflow-auto px-6 pb-8 pt-2">
        {slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            data-index={i}
            aria-label={`Go to slide ${i + 1}`}
            aria-current={i === current ? 'true' : undefined}
            onMouseEnter={() => onHighlight(i)}
            onClick={() => onPick(i)}
            className={cn('group text-left outline-none', i === highlighted && 'is-highlighted')}
          >
            <div className={cn('overflow-hidden rounded-md ring-2 transition', i === highlighted ? 'ring-[#2383e2]' : i === current ? 'ring-white/40' : 'ring-transparent')}>
              <SlideView slide={s} font={font} still />
            </div>
            <div className="mt-1.5 text-xs tabular-nums text-white/55">{i + 1}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
