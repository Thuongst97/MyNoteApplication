import { Node, mergeAttributes } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { PageIcon } from '@/components/ui/PageIcon'
import { iconText, parseIcon } from '@/lib/techIcons'

/** A stored value is kept only when it names a known icon or a valid badge. */
export const isTechIcon = (v: unknown): v is string => typeof v === 'string' && /^(icon|badge):/.test(v) && parseIcon(v).kind !== 'emoji'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    inlineIcon: { insertInlineIcon: (icon: string) => ReturnType }
  }
}

function InlineIconView({ node, selected }: NodeViewProps) {
  return (
    <NodeViewWrapper as="span" className={`inline-icon mx-[1px] inline-flex align-[-0.18em] ${selected ? 'rounded-sm ring-2 ring-blue-400' : ''}`} data-inline-icon={node.attrs.icon}>
      <PageIcon icon={node.attrs.icon} size={18} />
    </NodeViewWrapper>
  )
}

/**
 * A tech icon or protocol badge inside a line of text (e.g. "[CAN] frames go to the gateway").
 * Copied and exported as text it reads "[CAN]" or "[Database]".
 */
export const InlineIcon = Node.create({
  name: 'inlineIcon',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return { icon: { default: 'icon:cpu', parseHTML: (el) => el.getAttribute('data-inline-icon'), renderHTML: (a) => ({ 'data-inline-icon': a.icon }) } }
  },

  parseHTML() {
    return [{ tag: 'span[data-inline-icon]', getAttrs: (el) => (isTechIcon((el as HTMLElement).getAttribute('data-inline-icon')) ? null : false) }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'inline-icon' }), iconText(node.attrs.icon)]
  },

  renderText: ({ node }) => iconText(node.attrs.icon),

  addNodeView() {
    return ReactNodeViewRenderer(InlineIconView, { as: 'span' })
  },

  addCommands() {
    return {
      insertInlineIcon:
        (icon) =>
        ({ commands }) =>
          isTechIcon(icon) && commands.insertContent([{ type: this.name, attrs: { icon } }, { type: 'text', text: ' ' }]),
    }
  },
})
