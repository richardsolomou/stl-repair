import { Button } from '@ras-sh/ui/button'
import { ButtonGroup } from '@ras-sh/ui/button-group'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@ras-sh/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger } from '@ras-sh/ui/tabs'
import { ChevronDown, Download, FolderOpen } from 'lucide-react'
import type { ExportFormat } from 'meshfix-wasm'
import { Suspense, lazy, useState } from 'react'
import type { MeshSnapshot, RepairedMesh } from '../lib/mesh-repair'
import { RepairReport } from './repair-report'

type ResultsViewProps = {
  result: RepairedMesh
  processing: boolean
  onBrowse: () => void
  onDownload: (format: ExportFormat) => Promise<void>
}

// The viewer's colors, kept as Tailwind classes so the legend doesn't pull three.js into the main bundle.
const legend: { swatch: string; label: string; shows: (snapshot: MeshSnapshot, original: boolean) => boolean }[] = [
  { swatch: 'bg-fuchsia-500', label: 'Missing when sliced', shows: (snapshot) => snapshot.droppedContours.length > 0 },
  { swatch: 'bg-yellow-400', label: 'Open edge', shows: (snapshot) => snapshot.openEdges.length > 0 },
  {
    swatch: 'bg-orange-500',
    label: 'Problem face',
    shows: (snapshot, original) => original && snapshot.render.faceFlags.some((flag) => flag !== 0),
  },
  {
    swatch: 'bg-red-700',
    label: 'Inside surface',
    shows: (snapshot) => snapshot.openEdges.length > 0 || snapshot.analysis.flippedNormalCount > 0,
  },
]

// three.js is most of the bundle and only the results need it.
const MeshViewer = lazy(() => import('./mesh-viewer').then((module) => ({ default: module.MeshViewer })))

export function ResultsView({ result, processing, onBrowse, onDownload }: ResultsViewProps) {
  const [view, setView] = useState<'repaired' | 'original'>('repaired')
  const { before, after } = result
  const original = view === 'original'
  const snapshot = original ? before : after
  const visibleLegend = legend.filter(({ shows }) => shows(snapshot, original))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs onValueChange={(value) => setView(value === 'original' ? 'original' : 'repaired')} value={view}>
          <TabsList>
            <TabsTrigger value="repaired">Repaired</TabsTrigger>
            <TabsTrigger value="original">Original</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex gap-2">
          <Button disabled={processing} onClick={onBrowse} variant="outline">
            <FolderOpen className="size-4" />
            Open file
          </Button>
          <ButtonGroup>
            <Button disabled={processing} onClick={() => void onDownload('stl')}>
              <Download className="size-4" />
              Download STL
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label="Other formats" disabled={processing} size="icon">
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void onDownload('obj')}>Download OBJ</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void onDownload('ply')}>Download PLY</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </ButtonGroup>
        </div>
      </div>

      <div className="relative">
        <Suspense fallback={<div className="aspect-[4/3] w-full rounded-lg border border-zinc-800 bg-zinc-900/40" />}>
          <MeshViewer frame={before.render} highlightIssues={original} snapshot={snapshot} />
        </Suspense>
        {visibleLegend.length > 0 && (
          <ul className="pointer-events-none absolute bottom-3 left-3 space-y-1 rounded-md bg-zinc-950/70 px-3 py-2 text-xs text-zinc-300 backdrop-blur-sm">
            {visibleLegend.map(({ swatch, label }) => (
              <li className="flex items-center gap-2" key={label}>
                <span aria-hidden="true" className={`size-2.5 rounded-full ${swatch}`} />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>

      <RepairReport after={after} before={before} />
    </div>
  )
}
