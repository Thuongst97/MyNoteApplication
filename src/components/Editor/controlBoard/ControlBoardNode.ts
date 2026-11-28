import { mergeAttributes, Node, ReactNodeViewRenderer } from '@tiptap/react'
import { withBlockBoundary } from '@/components/ui/ErrorBoundary'
import { insertBlockAtCursor } from '../mermaid/MermaidNode'
import { ControlBoardView } from './ControlBoardView'
import { MAX_SAVED_OUTPUT, isShell } from '@/lib/terminal'
import { isButtonStyle, normalizeButtons, readSize, readView } from '@/lib/controlBoard'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    controlBoard: {
      /** Inserts an empty control board (card buttons), open for editing. */
      insertControlBoard: () => ReturnType
    }
  }
}

const num = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const parseButtons = (el: HTMLElement) => {
  try {
    return normalizeButtons(JSON.parse(el.getAttribute('data-buttons') ?? '[]'))
  } catch {
    return []
  }
}

/**
 * Control board: buttons that each run a hidden command on this computer, with one output area.
 * Like terminal blocks, a board from someone else (imported page, pasted content) asks before
 * its first run.
 */
export const ControlBoardNode = Node.create({
  name: 'controlBoard',
  group: 'block',
  atom: true,
  draggable: false,
  selectable: true,

  addAttributes() {
    return {
      title: { default: 'Control board', parseHTML: (el) => (el.getAttribute('data-title') ?? '').slice(0, 120), renderHTML: (a) => ({ 'data-title': a.title }) },
      buttons: { default: [], parseHTML: (el) => parseButtons(el), renderHTML: (a) => ({ 'data-buttons': JSON.stringify(a.buttons ?? []) }) },
      /** Style of buttons that don't choose their own. */
      style: { default: 'raised', parseHTML: (el) => (isButtonStyle(el.getAttribute('data-style')) ? el.getAttribute('data-style') : 'raised'), renderHTML: (a) => ({ 'data-style': a.style }) },
      /** Background colour of the board ('' = none; one of the button colours). */
      color: { default: '', parseHTML: (el) => (/^[a-z]{3,10}$/.test(el.getAttribute('data-color') ?? '') ? el.getAttribute('data-color') : ''), renderHTML: (a) => (a.color ? { 'data-color': a.color } : {}) },
      /** Look (3D top view or flat) of buttons that don't choose their own. */
      view: { default: 'top', parseHTML: (el) => readView(el.getAttribute('data-view')) ?? 'top', renderHTML: (a) => ({ 'data-view': a.view }) },
      /** Size of buttons that don't choose their own (1 = normal). */
      size: { default: 1, parseHTML: (el) => readSize(Number(el.getAttribute('data-size') ?? 1)) ?? 1, renderHTML: (a) => (a.size !== 1 ? { 'data-size': String(a.size) } : {}) },
      /** Shell and folder for buttons that don't choose their own (null: the system's usual shell). */
      shell: { default: null, parseHTML: (el) => (isShell(el.getAttribute('data-shell')) ? el.getAttribute('data-shell') : null), renderHTML: (a) => (a.shell ? { 'data-shell': a.shell } : {}) },
      cwd: { default: '', parseHTML: (el) => el.getAttribute('data-cwd') ?? '', renderHTML: (a) => (a.cwd ? { 'data-cwd': a.cwd } : {}) },
      /** Each button's last run (button id → output, exit code, timing). */
      results: {
        default: {},
        parseHTML: (el) => {
          try {
            return JSON.parse(el.getAttribute('data-results') ?? '{}')
          } catch {
            return {}
          }
        },
        renderHTML: (a) => (a.results && Object.keys(a.results).length ? { 'data-results': JSON.stringify(a.results) } : {}),
      },
      /** The last run of older versions (one shared output): shown until the next run. */
      lastButton: { default: '', parseHTML: (el) => el.getAttribute('data-last-button') ?? '', renderHTML: (a) => (a.lastButton ? { 'data-last-button': a.lastButton } : {}) },
      output: { default: '', parseHTML: (el) => (el.getAttribute('data-output') ?? '').slice(-MAX_SAVED_OUTPUT), renderHTML: (a) => (a.output ? { 'data-output': a.output } : {}) },
      exitCode: { default: null, parseHTML: (el) => num(el.getAttribute('data-exit-code')), renderHTML: (a) => (a.exitCode !== null ? { 'data-exit-code': String(a.exitCode) } : {}) },
      ranAt: { default: null, parseHTML: (el) => num(el.getAttribute('data-ran-at')), renderHTML: (a) => (a.ranAt ? { 'data-ran-at': String(a.ranAt) } : {}) },
      durationMs: { default: null, parseHTML: (el) => num(el.getAttribute('data-duration')), renderHTML: (a) => (a.durationMs !== null ? { 'data-duration': String(a.durationMs) } : {}) },
      /** The user made or approved these commands. Never read from HTML; cleared on import. */
      trusted: { default: false, parseHTML: () => false, renderHTML: () => ({}) },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="control-board"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    // Readable in other apps too: the title and the buttons' labels.
    const labels = normalizeButtons(node.attrs.buttons).map((b) => ['li', b.label || 'Button'])
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'control-board' }), ['strong', node.attrs.title || 'Control board'], ['ul', ...labels]]
  },

  renderText: ({ node }) => String(node.attrs.title ?? ''),

  addNodeView() {
    const render = ReactNodeViewRenderer(withBlockBoundary(ControlBoardView), {
      // Clicks, typing and pointer moves inside the board are the board's own: the editor doesn't
      // turn them into a selection of the whole block (which flashed an outline and highlight on
      // every button press). The block still moves with its ⋮⋮ handle.
      stopEvent: ({ event }) => !event.type.startsWith('drag') && event.type !== 'drop',
    })
    return (props) => {
      const view = render(props) as ReturnType<typeof render> & { ignoreMutation: (m: MutationRecord | { type: 'selection'; target: Node }) => boolean }
      const original = view.ignoreMutation.bind(view)
      view.ignoreMutation = (m) => m.type === 'selection' || original(m)
      return view
    }
  },

  addCommands() {
    return {
      insertControlBoard:
        () =>
        ({ tr, dispatch, state }) => {
          if (dispatch) insertBlockAtCursor(tr, state, this.type.create({ trusted: true, style: 'card' }))
          return true
        },
    }
  },
})
