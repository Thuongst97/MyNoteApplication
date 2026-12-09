import { useSyncExternalStore } from 'react'

/**
 * How diagram connectors (Mermaid, PlantUML) are drawn: 'square' = straight lines with right-angle
 * bends (the default), 'curved' = the diagram tool's smooth curves. One setting for all diagrams.
 * A diagram can still choose for itself in its own code (Mermaid %%{init}%%, PlantUML skinparam).
 */
export type DiagramLines = 'square' | 'curved'

const KEY = 'premiumnote:diagram-lines'
const listeners = new Set<() => void>()

export function getDiagramLines(): DiagramLines {
  try {
    return localStorage.getItem(KEY) === 'curved' ? 'curved' : 'square'
  } catch {
    return 'square'
  }
}

export function setDiagramLines(v: DiagramLines) {
  try {
    if (v === 'curved') localStorage.setItem(KEY, 'curved')
    else localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
  listeners.forEach((l) => l())
}

export function useDiagramLines(): DiagramLines {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getDiagramLines,
  )
}

/**
 * Mermaid's curve for connectors: square lines are drawn straight through the layout's points
 * and then turned into right angles (squareMermaidEdges), which keeps arrowheads pointing into
 * the boxes (Mermaid's own "step" curves leave them sideways).
 */
export const mermaidCurve = (lines: DiagramLines) => (lines === 'square' ? 'linear' : 'basis')

/**
 * PlantUML source with right-angle connectors (`skinparam linetype ortho`), unless the diagram
 * already sets its line type or curved lines are wanted.
 */
export function withPlantUmlLines(source: string, lines: DiagramLines): string {
  if (lines !== 'square' || /^\s*skinparam\s+linetype\b/im.test(source)) return source
  const start = /^\s*@startuml\b.*$/im.exec(source)
  if (!start) {
    // Only @startuml diagrams draw connectors this applies to; others (@startmindmap…) stay as they are.
    if (/^\s*@start\w+/im.test(source)) return source
    return `skinparam linetype ortho\n${source}`
  }
  const at = start.index + start[0].length
  return `${source.slice(0, at)}\nskinparam linetype ortho${source.slice(at)}`
}

type Pt = { x: number; y: number }

/** Which way a Mermaid diagram flows: 'h' for left-right (LR / RL), else 'v' (top-down). */
export function mermaidFlow(code: string): 'h' | 'v' {
  const dir = /^\s*(?:flowchart|graph)\s+(TB|TD|BT|LR|RL)\b/im.exec(code)?.[1] ?? /^\s*direction\s+(TB|TD|BT|LR|RL)\b/im.exec(code)?.[1] ?? 'TB'
  return /^(LR|RL)$/i.test(dir) ? 'h' : 'v'
}

const same = (a: number, b: number) => Math.abs(a - b) < 0.5

/**
 * A right-angle route through the layout's points. Each slanted piece becomes three straight
 * ones: along the flow, across at the midpoint, along the flow again, so a connector leaves and
 * enters its boxes head-on (arrowheads and ER markers point the right way).
 */
export function squareRoute(points: Pt[], flow: 'h' | 'v'): Pt[] {
  const out: Pt[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1]
    const b = points[i]
    if (!same(a.x, b.x) && !same(a.y, b.y)) {
      if (flow === 'v') {
        const my = (a.y + b.y) / 2
        out.push({ x: a.x, y: my }, { x: b.x, y: my })
      } else {
        const mx = (a.x + b.x) / 2
        out.push({ x: mx, y: a.y }, { x: mx, y: b.y })
      }
    }
    out.push(b)
  }
  // Drop repeated points and the middle of straight runs.
  const clean: Pt[] = []
  for (const p of out) {
    const prev = clean[clean.length - 1]
    if (prev && same(prev.x, p.x) && same(prev.y, p.y)) continue
    const prev2 = clean[clean.length - 2]
    if (prev && prev2 && ((same(prev2.x, prev.x) && same(prev.x, p.x)) || (same(prev2.y, prev.y) && same(prev.y, p.y)))) clean[clean.length - 1] = p
    else clean.push(p)
  }
  return clean
}

const NUM = String.raw`-?\d+(?:\.\d+)?(?:e-?\d+)?`
const POLYLINE = new RegExp(String.raw`^\s*M\s*${NUM}[ ,]${NUM}(?:\s*L\s*${NUM}[ ,]${NUM})*\s*$`, 'i')
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Redraws the connectors of a rendered Mermaid SVG (drawn as straight polylines) at right angles.
 * Only paths Mermaid marks as edges are changed; anything else is left as it is.
 */
export function squareMermaidEdges(svg: string, flow: 'h' | 'v'): string {
  return svg.replace(/<path\b[^>]*>/g, (tag) => {
    if (!/\bdata-edge="true"/.test(tag)) return tag
    return tag.replace(/\sd="([^"]*)"/, (whole, d: string) => {
      if (!POLYLINE.test(d)) return whole
      const nums = d.match(new RegExp(NUM, 'gi'))!.map(Number)
      const pts: Pt[] = []
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] })
      if (pts.length < 2) return whole
      const route = squareRoute(pts, flow)
      return ` d="M${route.map((p) => `${r2(p.x)},${r2(p.y)}`).join('L')}"`
    })
  })
}

/** Does the diagram choose its own connector curve (%%{init}%% … "curve")? */
export const mermaidSetsCurve = (code: string) => /%%\s*\{[\s\S]*?["']?curve["']?\s*:/.test(code)
