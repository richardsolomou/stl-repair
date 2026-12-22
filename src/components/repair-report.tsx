import { cn } from '@ras-sh/ui/utils'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ras-sh/ui/table'
import { brokenLayerCount, openEdgeCount, type MeshSnapshot } from '../lib/mesh-repair'

type Row = { label: string; value: (snapshot: MeshSnapshot) => number | string; isProblem?: boolean }

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

const rows: Row[] = [
  { label: 'Broken layers', value: brokenLayerCount, isProblem: true },
  // Counted the way slicers count them, so the number matches what they show.
  { label: 'Open edges', value: openEdgeCount, isProblem: true },
  { label: 'Holes', value: (s) => s.analysis.holeCount, isProblem: true },
  { label: 'Flipped normals', value: (s) => s.analysis.flippedNormalCount, isProblem: true },
  { label: 'Volume (mm³)', value: ({ analysis: a }) => (a.isWatertight ? number.format(Math.abs(a.volume)) : '—') },
]

export function RepairReport({ before, after }: { before: MeshSnapshot; after: MeshSnapshot }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Check</TableHead>
          <TableHead className="text-right">Before</TableHead>
          <TableHead className="text-right">After</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ label, value, isProblem }) => {
          const was = value(before)
          const now = value(after)
          return (
            <TableRow key={label}>
              <TableCell className="text-zinc-300">{label}</TableCell>
              <TableCell className={cn('text-right font-mono', isProblem && was !== 0 ? 'text-orange-400' : 'text-zinc-400')}>
                {was}
              </TableCell>
              <TableCell
                className={cn('text-right font-mono', isProblem ? (now === 0 ? 'text-emerald-400' : 'text-orange-400') : 'text-zinc-100')}
              >
                {now}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
