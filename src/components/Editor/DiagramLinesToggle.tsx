import { CornerDownRight, Spline } from 'lucide-react'
import { setDiagramLines, useDiagramLines } from '@/lib/diagramLines'
import { cn } from '@/lib/utils'

/**
 * Square (right-angle) or curved connectors for all Mermaid and PlantUML diagrams.
 * `compact`: a single toolbar button that switches between the two.
 */
export function DiagramLinesToggle({ compact }: { compact?: boolean }) {
  const lines = useDiagramLines()
  if (compact) {
    const square = lines === 'square'
    return (
      <button
        type="button"
        aria-label={square ? 'Lines: square (switch to curved)' : 'Lines: curved (switch to square)'}
        title={square ? 'Connector lines: square. Click for curved lines (all diagrams)' : 'Connector lines: curved. Click for square lines (all diagrams)'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setDiagramLines(square ? 'curved' : 'square')}
        className="flex items-center gap-1 rounded-md border border-black/10 bg-white/95 px-2 py-1 text-xs shadow-sm hover:bg-white dark:border-white/10 dark:bg-[#2a2a2a]/95 dark:hover:bg-[#333]"
      >
        {square ? <CornerDownRight size={14} /> : <Spline size={14} />} {square ? 'Square' : 'Curved'}
      </button>
    )
  }
  return (
    <div className="flex items-center gap-1 text-xs" role="radiogroup" aria-label="Connector lines">
      <span className="mr-1 opacity-60">Lines</span>
      {(
        [
          ['square', 'Square', CornerDownRight],
          ['curved', 'Curved', Spline],
        ] as const
      ).map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={lines === id}
          onClick={() => setDiagramLines(id)}
          className={cn('flex items-center gap-1 rounded-md border px-2 py-0.5', lines === id ? 'border-blue-400 bg-blue-500/10 text-blue-700 dark:text-blue-300' : 'border-black/10 opacity-70 hover:opacity-100 dark:border-white/15')}
        >
          <Icon size={13} /> {label}
        </button>
      ))}
      <span className="ml-1 opacity-45">All Mermaid and PlantUML diagrams</span>
    </div>
  )
}
