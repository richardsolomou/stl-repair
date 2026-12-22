/**
 * Slices binary STL the way PrusaSlicer's TriangleMeshSlicer does, which Bambu Studio and OrcaSlicer share, to find the
 * contours a slicer leaves out of the print. Each layer's cut is chained along shared edges, loose ends are joined, and
 * gaps of up to 2 mm are bridged; whatever is still open is dropped, so that part of the layer never prints.
 */

import { edgeKey, indexStl, type IndexedMesh } from './stl-mesh'

const MAX_GAP = 2

type Polyline = { start: number; end: number; points: number[]; consumed: boolean }

type Mesh = IndexedMesh & { edges: Uint32Array; minZ: number; maxZ: number }

function readMesh(stl: ArrayBuffer): Mesh {
  const { positions, triangles } = indexStl(stl)
  const edgeIds = new Map<number, number>()
  const edges = new Uint32Array(triangles.length)
  for (let i = 0; i < triangles.length; i++) {
    const key = edgeKey(triangles[i]!, triangles[i % 3 === 2 ? i - 2 : i + 1]!)
    let id = edgeIds.get(key)
    if (id === undefined) {
      id = edgeIds.size
      edgeIds.set(key, id)
    }
    edges[i] = id
  }
  let minZ = Infinity
  let maxZ = -Infinity
  for (let i = 2; i < positions.length; i += 3) {
    minZ = Math.min(minZ, positions[i]!)
    maxZ = Math.max(maxZ, positions[i]!)
  }
  return { positions, triangles, edges, minZ, maxZ }
}

/** Cuts each triangle crossing `z` into a segment from the edge it rises through to the edge it falls through. */
function cut({ positions, triangles, edges }: Mesh, candidates: number[], z: number): Polyline[] {
  const segments: Polyline[] = []
  for (const t of candidates) {
    let start = -1
    let end = -1
    const points = [0, 0, 0, 0]
    for (let c = 0; c < 3; c++) {
      const a = triangles[t * 3 + c]! * 3
      const b = triangles[t * 3 + ((c + 1) % 3)]! * 3
      const aAbove = positions[a + 2]! > z
      if (aAbove === positions[b + 2]! > z) continue
      const along = (z - positions[a + 2]!) / (positions[b + 2]! - positions[a + 2]!)
      const x = positions[a]! + along * (positions[b]! - positions[a]!)
      const y = positions[a + 1]! + along * (positions[b + 1]! - positions[a + 1]!)
      if (aAbove) {
        end = edges[t * 3 + c]!
        points[2] = x
        points[3] = y
      } else {
        start = edges[t * 3 + c]!
        points[0] = x
        points[1] = y
      }
    }
    if (start !== -1 && end !== -1) segments.push({ start, end, points, consumed: false })
  }
  return segments
}

const length = ({ points }: Polyline) => {
  let total = 0
  for (let i = 2; i < points.length; i += 2) total += Math.hypot(points[i]! - points[i - 2]!, points[i + 1]! - points[i - 1]!)
  return total
}

const longestFirst = (polylines: Polyline[]) =>
  polylines.filter((polyline) => !polyline.consumed && polyline.points.length > 0).sort((a, b) => length(b) - length(a))

function append(target: Polyline, next: Polyline, reversed: boolean) {
  const points = next.points
  if (reversed) for (let i = points.length - 4; i >= 0; i -= 2) target.points.push(points[i]!, points[i + 1]!)
  else target.points.push(...points.slice(2))
  target.end = reversed ? next.start : next.end
  next.points = []
  next.consumed = true
}

/** Joins polylines whose ends cut the same edge; with `reversed`, also ones that meet end to end through a flipped triangle. */
function chainExact(open: Polyline[], reversed: boolean) {
  const index = (key: (polyline: Polyline) => number) => {
    const map = new Map<number, Polyline[]>()
    for (const polyline of open) {
      const list = map.get(key(polyline))
      if (list) list.push(polyline)
      else map.set(key(polyline), [polyline])
    }
    return map
  }
  const byStart = index((polyline) => polyline.start)
  const byEnd = reversed ? index((polyline) => polyline.end) : new Map<number, Polyline[]>()
  const unconsumed = (list: Polyline[] | undefined, edge: number, end: boolean) =>
    list?.find((other) => !other.consumed && (end ? other.end : other.start) === edge)
  for (const polyline of longestFirst(open)) {
    if (polyline.consumed) continue
    polyline.consumed = true
    for (;;) {
      const forward = unconsumed(byStart.get(polyline.end), polyline.end, false)
      const next = forward ?? (reversed ? unconsumed(byEnd.get(polyline.end), polyline.end, true) : undefined)
      if (!next) {
        polyline.consumed = false
        const sameEnd = byEnd.get(polyline.end)
        if (sameEnd) sameEnd.push(polyline)
        else byEnd.set(polyline.end, [polyline])
        break
      }
      append(polyline, next, !forward)
      if (polyline.start === polyline.end) break
    }
  }
}

/** Bridges gaps of up to `MAX_GAP`, mirroring chain_open_polylines_close_gaps, including when it closes a loop early. */
function closeGaps(open: Polyline[], reversed: boolean) {
  const limit = MAX_GAP ** 2
  const distance = (points: number[], i: number, x: number, y: number) => (points[i]! - x) ** 2 + (points[i + 1]! - y) ** 2
  for (const polyline of longestFirst(open)) {
    if (polyline.consumed) continue
    polyline.consumed = true
    for (;;) {
      const { points } = polyline
      const x = points.at(-2)!
      const y = points.at(-1)!
      let next: Polyline | undefined
      let nextReversed = false
      let nextDistance = limit
      for (const other of open) {
        if (other.consumed || other.points.length === 0) continue
        const toStart = distance(other.points, 0, x, y)
        if (toStart < nextDistance) [next, nextReversed, nextDistance] = [other, false, toStart]
        const toEnd = reversed ? distance(other.points, other.points.length - 2, x, y) : Infinity
        if (toEnd < nextDistance) [next, nextReversed, nextDistance] = [other, true, toEnd]
      }
      const closing = distance(points, 0, x, y)
      let closed = closing < limit
      if (next && closed && closing < nextDistance) closed = Math.sqrt(closing) < 0.3 * length(polyline)
      if (closed) break
      if (!next) {
        polyline.consumed = false
        break
      }
      append(polyline, next, nextReversed)
    }
  }
}

/** The contours a slicer drops at each `layerHeight` layer, as line segments of six coordinates each at the layer's height. */
export function droppedContours(stl: ArrayBuffer, layerHeight = 0.2): Float32Array {
  const mesh = readMesh(stl)
  const layerCount = Math.ceil((mesh.maxZ - mesh.minZ) / layerHeight)
  const planeOf = (layer: number) => mesh.minZ + (layer + 0.5) * layerHeight
  const byLayer: number[][] = Array.from({ length: layerCount }, () => [])
  for (let t = 0; t < mesh.triangles.length / 3; t++) {
    const zs = [0, 1, 2].map((c) => mesh.positions[mesh.triangles[t * 3 + c]! * 3 + 2]!)
    const first = Math.max(0, Math.ceil((Math.min(...zs) - mesh.minZ) / layerHeight - 0.5))
    const last = Math.min(layerCount - 1, Math.floor((Math.max(...zs) - mesh.minZ) / layerHeight - 0.5))
    for (let layer = first; layer <= last; layer++) byLayer[layer]!.push(t)
  }

  const coordinates: number[] = []
  byLayer.forEach((candidates, layer) => {
    const z = planeOf(layer)
    const open = cut(mesh, candidates, z)
    chainExact(open, false)
    chainExact(open, true)
    const loose = open.filter((polyline) => !polyline.consumed)
    closeGaps(loose, false)
    closeGaps(loose, true)
    for (const polyline of loose) {
      if (polyline.consumed) continue
      const { points } = polyline
      for (let i = 2; i < points.length; i += 2) coordinates.push(points[i - 2]!, points[i - 1]!, z, points[i]!, points[i + 1]!, z)
    }
  })
  return new Float32Array(coordinates)
}
