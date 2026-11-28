import { Extension, ReactRenderer, type Editor } from '@tiptap/react'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import { loadEmoji, rememberEmoji, searchEmoji, type Emoji } from '@/lib/emoji'
import { EmojiSuggestMenu, type EmojiSuggestMenuHandle, type EmojiSuggestMenuProps } from './EmojiSuggestMenu'

/** Opens the emoji picker at the cursor (set by the editor's EmojiInsertPicker). */
const openers = new WeakMap<Editor, () => void>()
export const registerEmojiPicker = (editor: Editor, open: () => void) => {
  openers.set(editor, open)
  return () => {
    if (openers.get(editor) === open) openers.delete(editor)
  }
}
export const openEmojiPicker = (editor: Editor) => {
  const open = openers.get(editor)
  open?.()
  return !!open
}

/** Characters that may follow ":" in an emoji search (":smile", ":thumbs_up"). */
export const EMOJI_QUERY = /^[a-z0-9_+-]{2,30}$/i

export const EmojiSuggestionKey = new PluginKey('emojiSuggestion')

/**
 * Emoji in text:
 * - type ":" and at least two letters (":car", ":listen") to pick from matching emoji;
 * - Ctrl+; (⌘; on a Mac) opens the full picker at the cursor.
 */
export const EmojiInsert = Extension.create({
  name: 'emojiInsert',

  addKeyboardShortcuts() {
    return { 'Mod-;': ({ editor }) => openEmojiPicker(editor as Editor) }
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<Emoji, Emoji>({
        editor: this.editor,
        pluginKey: EmojiSuggestionKey,
        char: ':',
        // Only after a space or at the start of a line, so times like 10:30 stay as typed.
        allowedPrefixes: [' '],
        placement: 'bottom-start',
        offset: { mainAxis: 6 },
        flip: true,
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          return $from.parent.type.name !== 'codeBlock' && !$from.marks().some((m) => m.type.name === 'code')
        },
        items: async ({ query }) => {
          if (!EMOJI_QUERY.test(query)) return []
          await loadEmoji()
          return searchEmoji(query, 8)
        },
        shouldShow: ({ query }) => EMOJI_QUERY.test(query),
        command: ({ editor, range, props }) => {
          rememberEmoji(props.e)
          editor.chain().focus().insertContentAt(range, props.e).run()
        },
        render: () => {
          let renderer: ReactRenderer<EmojiSuggestMenuHandle, EmojiSuggestMenuProps> | null = null
          let unmount: (() => void) | null = null
          const close = () => {
            unmount?.()
            unmount = null
          }
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(EmojiSuggestMenu, { props: { items: props.items, command: props.command }, editor: props.editor })
              const el = renderer.element as HTMLElement
              el.style.zIndex = '60'
              if (props.items.length) unmount = props.mount(el)
            },
            onUpdate: (props) => {
              renderer?.updateProps({ items: props.items, command: props.command })
              // Nothing matches: hide, so typing ":" in prose doesn't leave an empty box.
              if (!props.items.length) close()
              else if (!unmount && renderer) unmount = props.mount(renderer.element as HTMLElement)
            },
            onKeyDown: ({ event }) => {
              if (!unmount) return false
              if (event.key === 'Escape') {
                close()
                return false
              }
              return renderer?.ref?.onKeyDown(event) ?? false
            },
            onExit: () => {
              close()
              renderer?.destroy()
              renderer = null
            },
          }
        },
      }),
    ]
  },
})
