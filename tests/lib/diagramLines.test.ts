import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { getDiagramLines, mermaidCurve, mermaidFlow, mermaidSetsCurve, setDiagramLines, squareMermaidEdges, squareRoute, withPlantUmlLines } from '@/lib/diagramLines'
import { erFollowsLineSetting } from '../../vite/mermaidLines'

describe('diagram line setting', () => {
  it('is square unless curved is chosen, and is remembered', () => {
    localStorage.clear()
    expect(getDiagramLines()).toBe('square')
    setDiagramLines('curved')
    expect(getDiagramLines()).toBe('curved')
    setDiagramLines('square')
    expect(localStorage.getItem('premiumnote:diagram-lines')).toBeNull()
    expect(mermaidCurve('square')).toBe('linear')
    expect(mermaidCurve('curved')).toBe('basis')
  })
})

describe('square Mermaid connectors', () => {
  it('flow direction from the diagram code', () => {
    expect(mermaidFlow('flowchart LR\n A-->B')).toBe('h')
    expect(mermaidFlow('graph TD\n A-->B')).toBe('v')
    expect(mermaidFlow('classDiagram\n direction RL\n A<|--B')).toBe('h')
    expect(mermaidFlow('erDiagram\n A ||--o{ B : x')).toBe('v')
  })

  it('a slanted piece becomes along–across–along, ending head-on', () => {
    // Top-down: down, across at the middle, down.
    expect(squareRoute([{ x: 70, y: 60 }, { x: 40, y: 90 }, { x: 40, y: 110 }], 'v')).toEqual([
      { x: 70, y: 60 },
      { x: 70, y: 75 },
      { x: 40, y: 75 },
      { x: 40, y: 110 },
    ])
    // Left-right: across, down at the middle, across.
    expect(squareRoute([{ x: 0, y: 0 }, { x: 100, y: 40 }], 'h')).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 40 },
      { x: 100, y: 40 },
    ])
    // Already straight: unchanged (middle points of a straight run removed).
    expect(squareRoute([{ x: 5, y: 0 }, { x: 5, y: 10 }, { x: 5, y: 20 }], 'v')).toEqual([{ x: 5, y: 0 }, { x: 5, y: 20 }])
  })

  it('only Mermaid edge paths are redrawn; everything else is untouched', () => {
    const svg =
      '<svg><path d="M0,0L10,10" class="node"/>' +
      '<path d="M71.9,63.6L43.2,88.6L43.2,109.6" id="e1" class="flowchart-link" data-edge="true" marker-end="url(#a)"/>' +
      '<path d="M0,0C1,1 2,2 3,3" data-edge="true"/></svg>'
    const out = squareMermaidEdges(svg, 'v')
    expect(out).toContain('<path d="M0,0L10,10" class="node"/>')
    expect(out).toContain('d="M71.9,63.6L71.9,76.1L43.2,76.1L43.2,109.6" id="e1"')
    expect(out).toContain('d="M0,0C1,1 2,2 3,3" data-edge="true"') // curves (own %%{init}%%) stay
  })

  it('a diagram that picks its own curve keeps it', () => {
    expect(mermaidSetsCurve('%%{init: {"flowchart": {"curve": "basis"}}}%%\nflowchart TD\nA-->B')).toBe(true)
    expect(mermaidSetsCurve('flowchart TD\nA-->B')).toBe(false)
  })

  it('ER diagrams follow the setting (Mermaid fixes their curve otherwise)', () => {
    const dir = path.join(__dirname, '../../node_modules/mermaid/dist/chunks/mermaid.core')
    const file = readdirSync(dir).find((f) => /^erDiagram-.*\.mjs$/.test(f))!
    const code = readFileSync(path.join(dir, file), 'utf8')
    const out = erFollowsLineSetting(code)
    expect(out).not.toBe(code)
    expect(out).toContain('curve: config.flowchart?.curve ?? "basis"')
  })
})

describe('square PlantUML connectors', () => {
  it('adds skinparam linetype ortho after @startuml, or first when there is none', () => {
    expect(withPlantUmlLines('@startuml\nA -> B\n@enduml', 'square')).toBe('@startuml\nskinparam linetype ortho\nA -> B\n@enduml')
    expect(withPlantUmlLines('class A\nA --> B', 'square')).toBe('skinparam linetype ortho\nclass A\nA --> B')
  })
  it('leaves diagrams alone when curved, when they set a line type, or are not @startuml', () => {
    expect(withPlantUmlLines('@startuml\nA -> B\n@enduml', 'curved')).toBe('@startuml\nA -> B\n@enduml')
    expect(withPlantUmlLines('@startuml\nskinparam linetype polyline\nA -> B\n@enduml', 'square')).toContain('linetype polyline')
    expect(withPlantUmlLines('@startmindmap\n* root\n@endmindmap', 'square')).not.toContain('ortho')
  })
})
