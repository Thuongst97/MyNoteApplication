import type { Plugin } from 'vite'

/**
 * Mermaid draws ER diagram relationships with a fixed curve ("basis"), ignoring the connector
 * style the app sets (square or curved lines, see src/lib/diagramLines.ts). This makes ER
 * diagrams follow it like flowcharts, class and state diagrams do.
 */
const ER_CURVE = /(type:\s*"normal",\s*)curve:\s*"basis"(,\s*start:\s*relationship\.entityA)/

export function erFollowsLineSetting(code: string): string {
  if (!/const config = getConfig\(\)/.test(code)) return code
  return code.replace(ER_CURVE, '$1curve: config.flowchart?.curve ?? "basis"$2')
}

export function mermaidLineSetting(): Plugin {
  return {
    name: 'mermaid-er-lines',
    enforce: 'pre',
    transform(code, id) {
      if (!/mermaid[\\/]dist[\\/].*erDiagram-[^\\/]*\.mjs$/.test(id)) return null
      const out = erFollowsLineSetting(code)
      return out === code ? null : { code: out, map: null }
    },
  }
}
