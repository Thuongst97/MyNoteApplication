import type { JSONContent } from '@tiptap/react'
import { boardText, normalizeButtons } from './controlBoard'
import { plainText } from './ansi'
import { drawingText } from '@/components/Editor/drawing/drawingModel'
import { mindMapText } from '@/components/Editor/mindmap/mindmapModel'
import { htmlToText } from './html'

/** Flattens a TipTap JSON document into plain text (blocks separated by newlines). */
export function docToText(node: JSONContent | null | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'whiteboard') return drawingText({ scene: (node as { scene?: never }).scene })
  if (node.type === 'slides')
    return ((node as { slides?: Array<{ content?: JSONContent; boxes?: Array<{ content?: JSONContent }> }> }).slides ?? [])
      .flatMap((s) => [s.content, ...(s.boxes ?? []).map((b) => b.content)].map(docToText))
      .filter(Boolean)
      .join('\n')
  if (node.type === 'mention') return String(node.attrs?.label ?? '')
  if (node.type === 'mermaid') return String(node.attrs?.code ?? '')
  if (node.type === 'controlBoard') return boardText(String(node.attrs?.title ?? ''), normalizeButtons(node.attrs?.buttons), plainText(String(node.attrs?.output ?? '')))
  if (node.type === 'terminalBlock') return `${String(node.attrs?.command ?? '')}\n${plainText(String(node.attrs?.output ?? ''))}`.trim()
  if (node.type === 'markdown') return String(node.attrs?.source ?? '')
  if (node.type === 'equation' || node.type === 'plantuml') return String(node.attrs?.source ?? '')
  if (node.type === 'htmlBlock') return htmlToText(String(node.attrs?.source ?? ''))
  if (node.type === 'htmlPage') return htmlToText(String((node as { source?: string }).source ?? ''))
  if (node.type === 'drawing') return drawingText(node.attrs?.data)
  if (node.type === 'mindmap') return mindMapText(node.attrs?.map)
  if (node.type === 'chart') {
    const spec = node.attrs?.spec as { title?: string; labels?: string[]; series?: Array<{ name?: string }> } | undefined
    return [spec?.title, ...(spec?.labels ?? []), ...(spec?.series ?? []).map((s) => s.name)].filter(Boolean).join(' ')
  }
  const inner = (node.content ?? []).map(docToText)
  const isBlockContainer = (node.content ?? []).some((c) => c.type !== 'text' && c.type !== 'hardBreak')
  return inner.join(isBlockContainer ? '\n' : '')
}

/** Returns a short excerpt around the first match of `query` in `text`, or null. */
export function makeSnippet(text: string, query: string): string | null {
  const flat = text.replace(/\s+/g, ' ')
  const at = flat.toLowerCase().indexOf(query.toLowerCase())
  if (at < 0) return null
  const start = Math.max(0, at - 40)
  return (start > 0 ? '…' : '') + flat.slice(start, at + query.length + 60).trim()
}
