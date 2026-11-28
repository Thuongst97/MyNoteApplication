import { mergeAttributes, Node, ReactNodeViewRenderer } from '@tiptap/react'
import { withBlockBoundary } from '@/components/ui/ErrorBoundary'
import { insertBlockAtCursor } from '../mermaid/MermaidNode'
import { TerminalView } from './TerminalView'
import { isShell, MAX_SAVED_OUTPUT, type ShellId } from '@/lib/terminal'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    terminalBlock: {
      /** Inserts a terminal block (empty, ready for a command). */
      insertTerminal: (opts?: { shell?: ShellId; command?: string }) => ReturnType
    }
  }
}

const num = (v: string | null) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

/**
 * A command noted in a page that runs on this computer when the user presses Run; its output
 * shows below it and is kept with the page. A command that came from someone else (an imported
 * page or pasted content) shows itself and asks before its first run.
 */
export const TerminalNode = Node.create({
  name: 'terminalBlock',
  group: 'block',
  atom: true,
  draggable: false,
  selectable: true,

  addAttributes() {
    return {
      command: { default: '', parseHTML: (el) => el.getAttribute('data-command') ?? '', renderHTML: (a) => ({ 'data-command': a.command }) },
      /** null: the usual shell of the computer it runs on (PowerShell on Windows, zsh on a Mac…). */
      shell: { default: null, parseHTML: (el) => (isShell(el.getAttribute('data-shell')) ? el.getAttribute('data-shell') : null), renderHTML: (a) => (a.shell ? { 'data-shell': a.shell } : {}) },
      /** Working folder; empty: the home folder. */
      cwd: { default: '', parseHTML: (el) => el.getAttribute('data-cwd') ?? '', renderHTML: (a) => (a.cwd ? { 'data-cwd': a.cwd } : {}) },
      /** Output of the last run (its end, if long). */
      output: {
        default: '',
        parseHTML: (el) => (el.getAttribute('data-output') ?? '').slice(-MAX_SAVED_OUTPUT),
        renderHTML: (a) => (a.output ? { 'data-output': a.output } : {}),
      },
      exitCode: { default: null, parseHTML: (el) => num(el.getAttribute('data-exit-code')), renderHTML: (a) => (a.exitCode !== null ? { 'data-exit-code': String(a.exitCode) } : {}) },
      ranAt: { default: null, parseHTML: (el) => num(el.getAttribute('data-ran-at')), renderHTML: (a) => (a.ranAt ? { 'data-ran-at': String(a.ranAt) } : {}) },
      durationMs: { default: null, parseHTML: (el) => num(el.getAttribute('data-duration')), renderHTML: (a) => (a.durationMs !== null ? { 'data-duration': String(a.durationMs) } : {}) },
      /**
       * The user wrote or approved this command. Never read from HTML (pasted content) and
       * cleared on import, so a command from elsewhere asks before it runs.
       */
      trusted: { default: false, parseHTML: () => false, renderHTML: () => ({}) },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="terminal"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    // The command as readable text too (copying the block into other apps).
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'terminal' }), ['pre', ['code', node.attrs.command || '']]]
  },

  renderText: ({ node }) => String(node.attrs.command ?? ''),

  addNodeView() {
    const render = ReactNodeViewRenderer(withBlockBoundary(TerminalView))
    return (props) => {
      const view = render(props) as ReturnType<typeof render> & { ignoreMutation: (m: MutationRecord | { type: 'selection'; target: Node }) => boolean }
      // Selecting output text to copy must not select the whole block.
      const original = view.ignoreMutation.bind(view)
      view.ignoreMutation = (m) => m.type === 'selection' || original(m)
      return view
    }
  },

  addCommands() {
    return {
      insertTerminal:
        (opts = {}) =>
        ({ tr, dispatch, state }) => {
          if (dispatch) insertBlockAtCursor(tr, state, this.type.create({ command: opts.command ?? '', shell: opts.shell ?? null, trusted: true }))
          return true
        },
    }
  },
})
