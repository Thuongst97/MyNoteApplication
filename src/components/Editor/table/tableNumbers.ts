import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    tableNumbers: {
      /** Turns row numbers on or off for the table around the cursor. */
      toggleTableNumbers: () => ReturnType
    }
  }
}

export const tableNumbersKey = new PluginKey('tableNumbers')

/**
 * Auto-numbered rows for tables: a narrow column of row numbers (1, 2, 3…) drawn on the left
 * of tables marked "numbered". The numbers aren't stored in the cells: they follow the rows as
 * rows are added, deleted or moved. A header row shows "#".
 */
export const TableNumbers = Extension.create({
  name: 'tableNumbers',

  addGlobalAttributes() {
    return [
      {
        types: ['table'],
        attributes: {
          numbered: {
            default: false,
            parseHTML: (el) => el.getAttribute('data-numbered') === 'true',
            renderHTML: (a) => (a.numbered ? { 'data-numbered': 'true' } : {}),
          },
        },
      },
    ]
  },

  addCommands() {
    return {
      toggleTableNumbers:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection
          for (let d = $from.depth; d > 0; d--) {
            const node = $from.node(d)
            if (node.type.name !== 'table') continue
            if (dispatch) tr.setNodeMarkup($from.before(d), undefined, { ...node.attrs, numbered: !node.attrs.numbered })
            return true
          }
          return false
        },
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: tableNumbersKey,
        props: {
          // A class on numbered tables (on the table's wrapper when it has one) for the CSS numbers.
          decorations: (state) => {
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name === 'table') {
                if (node.attrs.numbered) decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'table-numbered' }))
                return false
              }
              return node.isBlock
            })
            return decos.length ? DecorationSet.create(state.doc, decos) : DecorationSet.empty
          },
        },
      }),
    ]
  },
})
