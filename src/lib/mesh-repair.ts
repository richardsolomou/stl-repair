import type { AnalysisResult, ExportFormat, ImportFormat, MeshFixWorker, RenderData } from 'meshfix-wasm'
import coreUrl from 'meshfix-wasm/dist/meshfix-core.js?url'
import wasmUrl from 'meshfix-wasm/dist/meshfix-core.wasm?url'
import workerUrl from 'meshfix-wasm/dist/worker.js?url'
import { droppedContours } from './slice-check'
import { stitchBoundaries } from './stitch'
import { removeOvershared, unpairedEdgeSegments } from './stl-edges'

/**
 * `openEdges` holds the edges a slicer reports as open, and `droppedContours` the parts of layers it leaves out of the
 * print, both as line segments of six coordinates each.
 */
export type MeshSnapshot = AnalysisResult & { render: RenderData; openEdges: Float32Array; droppedContours: Float32Array }

export const openEdgeCount = (snapshot: MeshSnapshot) => snapshot.openEdges.length / 6

export const brokenLayerCount = (snapshot: MeshSnapshot) => new Set(snapshot.droppedContours.filter((_, i) => i % 3 === 2)).size

export type RepairedMesh = {
  filename: string
  format: ImportFormat
  before: MeshSnapshot
  after: MeshSnapshot
  durationMs: number
}

export type RepairProgress = (percent: number, status: string) => void

const IMPORT_FORMATS: readonly ImportFormat[] = ['stl', 'obj', 'ply', 'off']

// A slicer needs every opening closed, however large, including ones meshfix would keep as designed.
const EVERY_HOLE = 2 ** 30

// Each rebuild pass is kept only while it helps; dense sculpts with many touching parts keep improving for up to seven.
const MAX_REBUILD_PASSES = 10

const STEP_LABELS: Record<string, string> = {
  weld: 'Welding vertices…',
  splitVertices: 'Splitting non-manifold vertices…',
  fillHoles: 'Filling holes…',
  removeDegenerates: 'Removing degenerate faces…',
  fixNormals: 'Fixing normals…',
}

export function importFormat(filename: string): ImportFormat | undefined {
  const extension = filename.split('.').pop()?.toLowerCase()
  return IMPORT_FORMATS.find((format) => format === extension)
}

/** Owns one worker holding one mesh, so the result can be exported without loading the file again. */
export class MeshRepairSession {
  private constructor(private readonly worker: MeshFixWorker) {}

  static async start(): Promise<MeshRepairSession> {
    // Imported here so the server render never evaluates a module that constructs a Worker.
    const { MeshFixWorker } = await import('meshfix-wasm')
    // Vite serves the classic worker, its Emscripten loader, and the binary as plain files, which `?url` hands over by URL.
    return new MeshRepairSession(await MeshFixWorker.init({ workerUrl, coreUrl, wasmUrl }))
  }

  async repair(file: File, progress: RepairProgress): Promise<RepairedMesh> {
    const format = importFormat(file.name)
    if (!format) throw new Error(`Unsupported file type: ${file.name}`)
    const startedAt = performance.now()

    progress(5, 'Analyzing mesh…')
    const before = await this.snapshot(await this.worker.analyzeDetailed(await file.arrayBuffer(), format))

    progress(8, 'Stitching split surfaces…')
    await this.worker.analyzeDetailed(stitchBoundaries(await this.worker.exportMesh('stl')), 'stl')
    await this.repairLoaded((step, stepIndex, totalSteps) => progress(10 + Math.round((stepIndex / totalSteps) * 50), step))

    // meshfix leaves edges where three or more triangles meet, usually where a loose part touches the body. Cutting those
    // triangles out and filling again closes them; each pass is kept only while it leaves fewer such edges.
    let previous = Number.POSITIVE_INFINITY
    for (let pass = 1; pass <= MAX_REBUILD_PASSES; pass++) {
      const { stl, removed } = removeOvershared(await this.worker.exportMesh('stl'))
      if (removed === 0 || removed >= previous) break
      previous = removed
      progress(60 + pass * 3, 'Rebuilding touching surfaces…')
      await this.worker.analyzeDetailed(stl, 'stl')
      await this.repairLoaded()
    }

    progress(95, 'Checking the result…')
    const after = await this.snapshot(await this.worker.reanalyze())
    return { filename: file.name, format, before, after, durationMs: Math.round(performance.now() - startedAt) }
  }

  async export(format: ExportFormat): Promise<Blob> {
    return new Blob([await this.worker.exportMesh(format)], { type: 'application/octet-stream' })
  }

  dispose() {
    this.worker.dispose()
  }

  private async repairLoaded(onStep?: (label: string, stepIndex: number, totalSteps: number) => void) {
    await this.worker.repair({ maxHoleEdges: EVERY_HOLE }, ({ step, stepIndex, totalSteps }) =>
      onStep?.(STEP_LABELS[step] ?? 'Repairing…', stepIndex, totalSteps),
    )
    await this.worker.fillHoles(EVERY_HOLE, true)
  }

  private async snapshot(result: AnalysisResult): Promise<MeshSnapshot> {
    const stl = await this.worker.exportMesh('stl')
    return {
      ...result,
      openEdges: unpairedEdgeSegments(stl),
      droppedContours: droppedContours(stl),
      render: await this.worker.toRenderData(),
    }
  }
}
