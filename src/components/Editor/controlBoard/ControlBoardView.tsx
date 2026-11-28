import { useRef, useState } from 'react'
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { ArrowLeft, ArrowRight, Check, Copy, Eraser, Pencil, Play, Plus, ShieldAlert, ShieldQuestion, Square, Trash2, X } from 'lucide-react'
import { HighlightedTextarea } from '../code/HighlightedTextarea'
import { RunOutput, statusFromExitCode, useCommandRun } from '../terminal/useCommandRun'
import { Popover } from '@/components/ui/Popover'
import { IconChooser } from '@/components/ui/IconChooser'
import { PageIcon } from '@/components/ui/PageIcon'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ICON_COLORS } from '@/lib/techIcons'
import { SHELLS, effectiveShell, shellsFor } from '@/lib/terminal'
import { BUTTON_COLORS, BUTTON_STYLES, BUTTON_VIEWS, MAX_BUTTONS, MAX_SIZE, MIN_SIZE, clampSize, newButton, normalizeButtons, type BoardButton, type ButtonStyle, type ButtonView } from '@/lib/controlBoard'

type Ask = { kind: 'untrusted' | 'confirm'; button: BoardButton } | null

/** Keys of a card button: "Ctrl+1" → ["Ctrl", "1"]; a lone "+" stays a key ("Ctrl++"). */
export function splitKeys(keys: string): string[] {
  const out: string[] = []
  for (const part of keys.replace(/\+\+/g, '+\u0000').split('+')) {
    const k = part.replace('\u0000', '+').trim()
    if (k) out.push(k)
  }
  return out.slice(0, 4)
}

/** One board button, drawn in its type, look (3D top view or flat) and colour. */
export function BoardButtonFace({
  button,
  style,
  view = 'top',
  running,
  waiting,
  selected,
  onPress,
  title,
}: {
  button: BoardButton
  style: ButtonStyle
  view?: ButtonView
  running?: boolean
  waiting?: boolean
  selected?: boolean
  onPress: () => void
  title?: string
}) {
  const label = button.label || 'Button'
  const iconSize = style === 'pill' ? 16 : style === 'round' ? 28 : style === 'card' ? 22 : 24
  const icon = button.icon ? <PageIcon icon={button.icon} size={iconSize} /> : null
  const keys = style === 'card' ? splitKeys(button.keys) : []
  return (
    <button
      type="button"
      data-board-button={button.id}
      data-style={style}
      data-view={view}
      aria-label={label}
      title={title}
      disabled={waiting}
      onClick={onPress}
      style={{ ['--c' as string]: ICON_COLORS[button.color] }}
      className={cn('cb-btn', `cb-${style}`, style !== 'round' && style !== 'card' && 'cb-k', running && 'cb-running', selected && 'cb-selected', button.confirm && 'cb-confirm')}
    >
      {style === 'card' ? (
        <>
          <span className="cb-keys">
            {keys.length ? (
              keys.map((k, i) => (
                <span key={i} className={cn('cb-key cb-k', k.length > 2 && 'cb-key-wide')}>
                  <span className="cb-legend">{k}</span>
                </span>
              ))
            ) : (
              <span className="cb-key cb-k cb-key-icon">{icon ? <span className="cb-icon">{icon}</span> : <span className="cb-legend">▶</span>}</span>
            )}
          </span>
          <span className="cb-caption">
            {keys.length > 0 && icon && <span className="cb-icon">{icon}</span>}
            <span className="cb-label">{label}</span>
          </span>
        </>
      ) : style === 'round' ? (
        <>
          <span className="cb-cap cb-k">{icon && <span className="cb-icon">{icon}</span>}</span>
          <span className="cb-label">{label}</span>
        </>
      ) : (
        <span className="cb-face">
          {icon && <span className="cb-icon">{icon}</span>}
          <span className="cb-label">{label}</span>
        </span>
      )}
      {running && <span className="cb-led" aria-hidden />}
      {/* "Asks first": a small badge on the corner (never over the label). */}
      {button.confirm && (
        <span className="cb-tag" title="Asks before running" aria-label="asks first">
          <ShieldQuestion size={11} strokeWidth={2.4} />
        </span>
      )}
    </button>
  )
}

/** Look: 3D keys seen from above, or flat. `inherit` adds a first choice that follows the board. */
function ViewChoice({ value, onChange, color, inherit }: { value: ButtonView | null; onChange: (v: ButtonView | null) => void; color: BoardButton['color']; inherit?: ButtonView }) {
  const choices: Array<ButtonView | null> = [...(inherit ? [null] : []), ...(Object.keys(BUTTON_VIEWS) as ButtonView[])]
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={inherit ? 'Button look' : 'Board look'}>
      {choices.map((v) => {
        const shown = v ?? inherit!
        const name = v ? BUTTON_VIEWS[v] : `Board (${BUTTON_VIEWS[inherit!]})`
        return (
          <button
            key={v ?? 'board'}
            type="button"
            role="radio"
            aria-checked={value === v}
            aria-label={name}
            title={name}
            onClick={() => onChange(v)}
            className={cn('flex items-center gap-2 rounded-md border px-2 py-1 text-xs', value === v ? 'border-blue-400 bg-blue-50 font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-200' : 'border-black/10 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10')}
          >
            <span aria-hidden className="cb-btn cb-raised cb-k cb-preview" data-view={shown} style={{ ['--c' as string]: ICON_COLORS[color] }} />
            {name}
          </button>
        )
      })}
    </div>
  )
}

/** Control board: buttons that run hidden commands, one shared output area; Edit board to change it. */
export function ControlBoardView({ node, updateAttributes, editor, selected, getPos }: NodeViewProps) {
  const a = node.attrs as { title: string; color: string; style: ButtonStyle; view: ButtonView; size: number; shell: string | null; cwd: string; lastButton: string; output: string; exitCode: number | null; ranAt: number | null; durationMs: number | null; trusted: boolean }
  const buttons = normalizeButtons(node.attrs.buttons)
  const platform = api.platform
  const editable = editor.isEditable
  const [editing, setEditing] = useState(editable && buttons.length === 0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [ask, setAsk] = useState<Ask>(null)
  const [runningId, setRunningId] = useState<string | null>(null)
  // Shell and folder of the last run in this session (shown next to its result).
  const [lastRun, setLastRun] = useState<{ shell: ReturnType<typeof effectiveShell>; cwd: string } | null>(null)
  const [iconOpen, setIconOpen] = useState(false)
  const iconRef = useRef<HTMLButtonElement>(null)
  const latest = useRef({ updateAttributes })
  latest.current.updateAttributes = updateAttributes
  const run = useCommandRun((r) => {
    setRunningId(null)
    latest.current.updateAttributes(r)
  })

  const sel = buttons.find((b) => b.id === selectedId) ?? null
  /**
   * The buttons as stored right now. Edits build on these, not on the last render: quick edits in
   * a row (fast typing) must not overwrite each other before the view catches up.
   */
  const current = (): BoardButton[] => {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    const live = typeof pos === 'number' ? editor.state.doc.nodeAt(pos) : null
    return live?.type.name === 'controlBoard' ? normalizeButtons(live.attrs.buttons) : buttons
  }
  // Any change made while editing is the user's own: the board's commands become trusted.
  const setButtons = (next: BoardButton[]) => updateAttributes({ buttons: next, trusted: true })
  const patch = (id: string, p: Partial<BoardButton>) => setButtons(current().map((b) => (b.id === id ? { ...b, ...p } : b)))
  const styleOf = (b: BoardButton) => b.style ?? a.style
  // While dragging a resize handle: the size shown, saved when the mouse is released.
  const [resizing, setResizing] = useState<{ id: string; size: number } | null>(null)
  const sizeOf = (b: BoardButton): number => (resizing?.id === b.id ? resizing.size : (b.size ?? a.size ?? 1))
  const startResize = (e: React.PointerEvent, b: BoardButton) => {
    e.preventDefault()
    e.stopPropagation()
    const start = sizeOf(b)
    const x0 = e.clientX
    const y0 = e.clientY
    let size = start
    const move = (ev: PointerEvent) => {
      // Dragging right/down grows the button, left/up shrinks it.
      size = clampSize(start * (1 + (ev.clientX - x0 + ev.clientY - y0) / 260))
      setResizing({ id: b.id, size })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setResizing(null)
      if (size !== start) patch(b.id, { size })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const viewOf = (b: BoardButton): ButtonView => b.view ?? (a.view === 'flat' ? 'flat' : 'top')
  const shellOf = (b: BoardButton) => effectiveShell(b.shell ?? a.shell, platform)

  const execute = (b: BoardButton) => {
    if (!b.command.trim()) return
    setLastRun({ shell: shellOf(b), cwd: b.cwd || a.cwd })
    setRunningId(b.id)
    updateAttributes({ lastButton: b.label || 'Button' })
    void run.start({ command: b.command, shell: shellOf(b), cwd: b.cwd || a.cwd }).then((started) => !started && setRunningId(null))
  }
  const press = (b: BoardButton) => {
    if (run.running) return
    if (!b.command.trim()) {
      if (editable) {
        setEditing(true)
        setSelectedId(b.id)
      }
      return
    }
    if (!a.trusted) return setAsk({ kind: 'untrusted', button: b })
    if (b.confirm) return setAsk({ kind: 'confirm', button: b })
    execute(b)
  }
  const add = () => {
    const list = current()
    if (list.length >= MAX_BUTTONS) return
    const b = newButton(list.length)
    setButtons([...list, b])
    setEditing(true)
    setSelectedId(b.id)
  }
  const move = (id: string, by: number) => {
    const list = current()
    const i = list.findIndex((b) => b.id === id)
    const j = i + by
    if (i < 0 || j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    setButtons(next)
  }

  const status = run.status ?? statusFromExitCode(a.exitCode)
  const field = 'rounded-md border border-black/10 bg-white px-2 py-1 text-[13px] outline-none focus:border-blue-400 dark:border-white/15 dark:bg-[#2a2a2a]'

  return (
    <NodeViewWrapper
      className={cn('control-board terminal-block my-2 overflow-hidden rounded-xl border border-black/10 bg-[#f7f6f3] dark:border-white/10 dark:bg-[#1f1f1f]', a.color && a.color in ICON_COLORS && 'cb-tinted', selected && 'ring-2 ring-blue-400/60')}
      style={a.color && a.color in ICON_COLORS ? { ['--bg-c' as string]: ICON_COLORS[a.color as keyof typeof ICON_COLORS] } : undefined}
      data-control-board=""
    >
      {/* Title bar */}
      <div contentEditable={false} className="no-drag flex flex-wrap items-center gap-2 border-b border-black/5 px-3 py-2 dark:border-white/10">
        {/* The name: click it to rename the board, any time. */}
        {editable ? (
          <input
            aria-label="Board title"
            value={a.title}
            placeholder="Name this board"
            onChange={(e) => updateAttributes({ title: e.target.value.slice(0, 120) })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="min-w-[160px] flex-1 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[15px] font-semibold outline-none hover:border-black/10 focus:border-blue-400 focus:bg-white dark:hover:border-white/15 dark:focus:bg-[#2a2a2a]"
          />
        ) : (
          <span className="flex-1 truncate text-[15px] font-semibold">{a.title || 'Control board'}</span>
        )}
        {editable && (
          <button
            type="button"
            onClick={() => {
              setEditing((v) => !v)
              setSelectedId(null)
              setAsk(null)
            }}
            className={cn('flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium', editing ? 'bg-[#2383e2] text-white hover:bg-[#1f74c9]' : 'opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10')}
          >
            {editing ? (
              <>
                <Check size={13} /> Done
              </>
            ) : (
              <>
                <Pencil size={12} /> Edit board
              </>
            )}
          </button>
        )}
        {editing && (
          <div className="flex w-full flex-wrap items-center gap-x-1.5 gap-y-2 text-xs">
            <span className="opacity-60">Style</span>
            <select aria-label="Board button style" value={a.style} onChange={(e) => updateAttributes({ style: e.target.value })} className={field}>
              {(Object.keys(BUTTON_STYLES) as ButtonStyle[]).map((s) => (
                <option key={s} value={s}>
                  {BUTTON_STYLES[s].label}
                </option>
              ))}
            </select>
            <span className="opacity-60">Look</span>
            <ViewChoice value={a.view === 'flat' ? 'flat' : 'top'} color="blue" onChange={(v) => updateAttributes({ view: v ?? 'top' })} />
            <span className="opacity-60">Size</span>
            <input type="range" aria-label="Board button size" min={MIN_SIZE * 100} max={MAX_SIZE * 100} step={5} value={Math.round((a.size ?? 1) * 100)} onChange={(e) => updateAttributes({ size: clampSize(Number(e.target.value) / 100) })} className="w-[90px]" />
            <span className="w-9 tabular-nums opacity-60">{Math.round((a.size ?? 1) * 100)}%</span>
            <span className="opacity-60">Background</span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Board background">
              <button
                type="button"
                role="radio"
                aria-checked={!a.color}
                aria-label="No colour"
                title="No colour"
                onClick={() => updateAttributes({ color: '' })}
                className={cn('h-4 w-4 rounded-full border border-black/20 bg-[#f7f6f3] dark:border-white/30 dark:bg-[#1f1f1f]', !a.color && 'ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-[#1f1f1f]')}
              />
              {BUTTON_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={a.color === c}
                  aria-label={`${c} background`}
                  title={c}
                  onClick={() => updateAttributes({ color: c })}
                  style={{ background: `color-mix(in srgb, ${ICON_COLORS[c]} 35%, #fff)` }}
                  className={cn('h-4 w-4 rounded-full border border-black/10', a.color === c && 'ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-[#1f1f1f]')}
                />
              ))}
            </div>
            <span className="opacity-60">Shell</span>
            <select aria-label="Board shell" value={effectiveShell(a.shell, platform)} onChange={(e) => updateAttributes({ shell: e.target.value })} className={field}>
              {shellsFor(platform).map((s) => (
                <option key={s} value={s}>
                  {SHELLS[s].label}
                </option>
              ))}
            </select>
            <input aria-label="Board folder" value={a.cwd} onChange={(e) => updateAttributes({ cwd: e.target.value })} placeholder="Folder (home)" spellCheck={false} className={cn(field, 'w-[180px] font-mono text-[12px]')} />
          </div>
        )}
      </div>

      {/* Buttons */}
      <div contentEditable={false} className={cn('cb-grid', editing && 'cb-editing')}>
        {buttons.map((b) => (
          <div key={b.id} className="cb-slot" data-style={styleOf(b)} data-size={sizeOf(b)} style={{ zoom: sizeOf(b) }}>
            <BoardButtonFace
              button={b}
              style={styleOf(b)}
              view={viewOf(b)}
              running={runningId === b.id && run.running}
              waiting={!editing && run.running && runningId !== b.id}
              selected={editing && selectedId === b.id}
              title={editing ? 'Edit this button' : b.label}
              onPress={() => (editing ? setSelectedId(b.id === selectedId ? null : b.id) : press(b))}
            />
            {editing && selectedId === b.id && (
              <span
                role="slider"
                aria-label="Resize button"
                aria-valuemin={MIN_SIZE * 100}
                aria-valuemax={MAX_SIZE * 100}
                aria-valuenow={Math.round(sizeOf(b) * 100)}
                tabIndex={0}
                title="Drag to resize"
                className="cb-resize"
                onPointerDown={(e) => startResize(e, b)}
                onKeyDown={(e) => {
                  const step = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1 }[e.key]
                  if (step === undefined) return
                  e.preventDefault()
                  patch(b.id, { size: clampSize(sizeOf(b) + step) })
                }}
              />
            )}
          </div>
        ))}
        {editing && buttons.length < MAX_BUTTONS && (
          <button type="button" onClick={add} className="cb-add">
            <Plus size={16} /> Add button
          </button>
        )}
        {!editing && buttons.length === 0 && <div className="px-1 py-3 text-sm opacity-50">No buttons yet.</div>}
      </div>

      {/* Edit the selected button */}
      {editing && sel && (
        <div contentEditable={false} className="cb-panel mx-3 mb-3 grid grid-cols-[96px_1fr] items-center gap-x-3 gap-y-2 rounded-lg border border-black/10 bg-white p-3 text-[13px] dark:border-white/10 dark:bg-[#262626]">
          <label className="opacity-60" htmlFor={`lbl-${sel.id}`}>
            Label
          </label>
          <input id={`lbl-${sel.id}`} aria-label="Button label" value={sel.label} onChange={(e) => patch(sel.id, { label: e.target.value.slice(0, 80) })} className={field} />

          <span className="opacity-60">Icon · colour</span>
          <div className="flex flex-wrap items-center gap-2">
            <button ref={iconRef} type="button" aria-label="Button icon" onClick={() => setIconOpen((o) => !o)} className={cn(field, 'flex h-8 min-w-[44px] items-center justify-center gap-1')}>
              {sel.icon ? <PageIcon icon={sel.icon} size={18} /> : <span className="text-xs opacity-50">Icon</span>}
            </button>
            <Popover open={iconOpen} onClose={() => setIconOpen(false)} anchor={iconRef} className="p-2">
              <IconChooser
                onPick={(v) => {
                  patch(sel.id, { icon: v })
                  setIconOpen(false)
                }}
                onRemove={() => {
                  patch(sel.id, { icon: '' })
                  setIconOpen(false)
                }}
              />
            </Popover>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Button colour">
              {BUTTON_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={sel.color === c}
                  aria-label={c}
                  title={c}
                  onClick={() => patch(sel.id, { color: c })}
                  style={{ background: ICON_COLORS[c] }}
                  className={cn('h-5 w-5 rounded-full', sel.color === c && 'ring-2 ring-blue-400 ring-offset-2 dark:ring-offset-[#262626]')}
                />
              ))}
            </div>
          </div>

          <span className="opacity-60">Type</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Button type">
            {([null, ...(Object.keys(BUTTON_STYLES) as ButtonStyle[])] as Array<ButtonStyle | null>).map((s) => (
              <button
                key={s ?? 'board'}
                type="button"
                role="radio"
                aria-checked={sel.style === s}
                title={s ? BUTTON_STYLES[s].hint : 'Use the board style'}
                onClick={() => patch(sel.id, { style: s })}
                className={cn('rounded-md border px-2.5 py-1 text-xs', sel.style === s ? 'border-blue-400 bg-blue-50 font-medium text-blue-700 dark:bg-blue-500/15 dark:text-blue-200' : 'border-black/10 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10')}
              >
                {s ? BUTTON_STYLES[s].label : `Board (${BUTTON_STYLES[a.style].label})`}
              </button>
            ))}
          </div>

          <span className="opacity-60">Look</span>
          <ViewChoice value={sel.view} onChange={(v) => patch(sel.id, { view: v })} color={sel.color} inherit={a.view === 'flat' ? 'flat' : 'top'} />

          <span className="opacity-60">Size</span>
          <div className="flex items-center gap-2">
            <input type="range" aria-label="Button size" min={MIN_SIZE * 100} max={MAX_SIZE * 100} step={5} value={Math.round(sizeOf(sel) * 100)} onChange={(e) => patch(sel.id, { size: clampSize(Number(e.target.value) / 100) })} className="w-[160px]" />
            <span className="w-10 text-xs tabular-nums opacity-70">{Math.round(sizeOf(sel) * 100)}%</span>
            {sel.size !== null ? (
              <button type="button" onClick={() => patch(sel.id, { size: null })} className="rounded px-1.5 py-0.5 text-xs opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10">
                Use board size
              </button>
            ) : (
              <span className="text-xs opacity-50">Board size · or drag the corner handle</span>
            )}
          </div>

          {styleOf(sel) === 'card' && (
            <>
              <span className="opacity-60">Keys</span>
              <div className="flex items-center gap-2">
                <input aria-label="Key text" value={sel.keys} onChange={(e) => patch(sel.id, { keys: e.target.value.slice(0, 40) })} placeholder="e.g. Ctrl+1 (empty: the icon)" spellCheck={false} className={cn(field, 'w-[220px]')} />
                <span className="text-xs opacity-50">Text on the keycaps; + between keys</span>
              </div>
            </>
          )}

          <span className="self-start pt-1 opacity-60">Command</span>
          <div className="rounded-md border border-black/10 bg-[#f7f6f3] px-2 py-1.5 dark:border-white/15 dark:bg-[#1f1f1f]">
            <HighlightedTextarea
              language={SHELLS[shellOf(sel)].language}
              value={sel.command}
              rows={Math.min(10, Math.max(2, sel.command.split('\n').length))}
              aria-label="Button command"
              lineNumbers
              placeholder={shellOf(sel) === 'cmd' ? 'dir' : shellOf(sel).startsWith('p') && shellOf(sel) !== 'pwsh' ? 'Get-ChildItem' : 'ls -la'}
              onChange={(e) => patch(sel.id, { command: e.target.value })}
              onKeyDown={(e) => e.stopPropagation()}
              wrapperClassName="terminal-command"
              className="w-full resize-none bg-transparent font-mono text-[13px] leading-[1.5] outline-none"
            />
          </div>

          <span className="opacity-60">Shell · folder</span>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Button shell" value={sel.shell ?? ''} onChange={(e) => patch(sel.id, { shell: (e.target.value || null) as BoardButton['shell'] })} className={field}>
              <option value="">Board ({SHELLS[effectiveShell(a.shell, platform)].label})</option>
              {shellsFor(platform).map((s) => (
                <option key={s} value={s}>
                  {SHELLS[s].label}
                </option>
              ))}
            </select>
            <input aria-label="Button folder" value={sel.cwd} onChange={(e) => patch(sel.id, { cwd: e.target.value })} placeholder={a.cwd || 'Board folder (home)'} spellCheck={false} className={cn(field, 'min-w-[160px] flex-1 font-mono text-[12px]')} />
          </div>

          <span className="opacity-60">Ask first</span>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" aria-label="Ask before running" checked={sel.confirm} onChange={(e) => patch(sel.id, { confirm: e.target.checked })} />
            <span className="opacity-70">Show a &ldquo;Run …?&rdquo; check first (for reboot, delete, …)</span>
          </label>

          <div className="col-span-2 flex flex-wrap items-center gap-1.5 border-t border-black/5 pt-2 text-xs dark:border-white/10">
            <button type="button" disabled={!sel.command.trim() || run.running} onClick={() => execute(sel)} className="flex items-center gap-1 rounded-md bg-[#2f9e5b] px-2 py-1 font-medium text-white hover:bg-[#278a4e] disabled:opacity-40">
              <Play size={11} fill="currentColor" /> Test run
            </button>
            <button type="button" aria-label="Move left" onClick={() => move(sel.id, -1)} className="flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10">
              <ArrowLeft size={12} /> Move
            </button>
            <button type="button" aria-label="Move right" onClick={() => move(sel.id, 1)} className="flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10">
              Move <ArrowRight size={12} />
            </button>
            <button
              type="button"
              disabled={buttons.length >= MAX_BUTTONS}
              onClick={() => {
                const list = current()
                const i = list.findIndex((b) => b.id === sel.id)
                if (i < 0) return
                const copy = { ...list[i], id: newButton(0).id, label: `${list[i].label} copy` }
                setButtons([...list.slice(0, i + 1), copy, ...list.slice(i + 1)])
                setSelectedId(copy.id)
              }}
              className="flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 hover:bg-black/5 dark:border-white/15 dark:hover:bg-white/10"
            >
              <Copy size={12} /> Duplicate
            </button>
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => {
                setButtons(current().filter((b) => b.id !== sel.id))
                setSelectedId(null)
              }}
              className="flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 text-[#c4323a] hover:bg-red-50 dark:border-white/15 dark:hover:bg-red-500/10"
            >
              <Trash2 size={12} /> Delete button
            </button>
          </div>
        </div>
      )}
      {editing && !sel && buttons.length > 0 && <div className="px-4 pb-3 text-xs opacity-50">Click a button to change its label, look, type and command.</div>}

      {/* Ask before running */}
      {ask && (
        <div
          contentEditable={false}
          role="alertdialog"
          aria-label={ask.kind === 'untrusted' ? 'Run commands from this board?' : `Run ${ask.button.label}?`}
          className={cn('mx-3 mb-3 rounded-lg border p-3 text-xs', ask.kind === 'untrusted' ? 'border-amber-500/40 bg-amber-50 text-[#5c4300] dark:bg-amber-500/10 dark:text-amber-200' : 'border-black/10 bg-white dark:border-white/10 dark:bg-[#262626]')}
        >
          <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold">
            {ask.kind === 'untrusted' ? (
              <>
                <ShieldAlert size={14} /> This board came from an imported or pasted page
              </>
            ) : (
              <>Run &ldquo;{ask.button.label}&rdquo;?</>
            )}
          </div>
          {ask.kind === 'untrusted' && <div className="mb-1 opacity-80">Its commands run on this computer with your permissions. Check this one and run it only if you trust it:</div>}
          <pre className="cb-ask-command">{ask.button.command}</pre>
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              className={cn('rounded px-2.5 py-1 font-medium text-white', ask.kind === 'untrusted' ? 'bg-[#d9730d] hover:bg-[#bf650b]' : 'bg-[#e03e3e] hover:bg-[#c93535]')}
              onClick={() => {
                const b = ask.button
                setAsk(null)
                if (ask.kind === 'untrusted') updateAttributes({ trusted: true })
                execute(b)
              }}
            >
              {ask.kind === 'untrusted' ? 'Trust and run' : 'Run'}
            </button>
            <button type="button" className="flex items-center gap-1 rounded px-2 py-1 hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setAsk(null)}>
              <X size={12} /> Cancel
            </button>
          </div>
        </div>
      )}

      <RunOutput
        chunks={run.chunks}
        saved={a.output}
        status={status}
        running={run.running}
        durationMs={a.durationMs}
        ranAt={a.ranAt}
        exitCode={run.status?.kind === 'error' ? null : a.exitCode}
        ranWith={lastRun ? `${SHELLS[lastRun.shell].label} · ${lastRun.cwd || 'home folder'}` : undefined}
        maxHeight={280}
        heading={
          (a.lastButton || run.running) && (
            <span className="min-w-0 truncate font-medium">▶ {run.running ? (buttons.find((b) => b.id === runningId)?.label ?? a.lastButton) : a.lastButton}</span>
          )
        }
        actions={
          <>
            <span className="flex-1" />
            {run.running ? (
              <button type="button" onClick={run.stop} className="flex items-center gap-1 rounded-md bg-[#e03e3e] px-2 py-0.5 font-medium text-white hover:bg-[#c93535]">
                <Square size={10} fill="currentColor" /> Stop
              </button>
            ) : (
              editable &&
              (a.output || run.chunks) && (
                <button
                  type="button"
                  aria-label="Clear output"
                  onClick={() => {
                    run.clear()
                    updateAttributes({ output: '', exitCode: null, ranAt: null, durationMs: null, lastButton: '' })
                  }}
                  className="flex items-center gap-1 rounded-md px-1.5 py-0.5 opacity-60 hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
                >
                  <Eraser size={11} /> Clear
                </button>
              )
            )}
          </>
        }
      />
    </NodeViewWrapper>
  )
}
