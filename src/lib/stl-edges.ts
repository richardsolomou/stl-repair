/** Edge checks on binary STL by exact vertex position, the way slicers built on admesh, such as Bambu Studio, read a file. */

type Edges = { triangleCount: number; edges: Map<string, number[]> }

function edgesOf(stl: ArrayBuffer): Edges {
  const view = new DataView(stl)
  const triangleCount = view.getUint32(80, true)
  const corner = (t: number, c: number) => {
    const offset = 84 + t * 50 + 12 + c * 12
    return `${view.getFloat32(offset, true)},${view.getFloat32(offset + 4, true)},${view.getFloat32(offset + 8, true)}`
  }
  const edges = new Map<string, number[]>()
  for (let t = 0; t < triangleCount; t++) {
    const corners = [corner(t, 0), corner(t, 1), corner(t, 2)]
    for (let c = 0; c < 3; c++) {
      const a = corners[c]!
      const b = corners[(c + 1) % 3]!
      if (a === b) continue
      const key = a < b ? `${a}|${b}` : `${b}|${a}`
      const triangles = edges.get(key)
      if (triangles) triangles.push(t)
      else edges.set(key, [t])
    }
  }
  return { triangleCount, edges }
}

/**
 * Edges a slicer cannot pair with another triangle and reports as open, as line segments of six coordinates each: an edge
 * shared by an odd number of triangles always leaves one over.
 */
export function unpairedEdgeSegments(stl: ArrayBuffer): Float32Array {
  const coordinates: number[] = []
  for (const [key, triangles] of edgesOf(stl).edges) {
    if (triangles.length % 2 === 0) continue
    for (const corner of key.split('|')) coordinates.push(...corner.split(',').map(Number))
  }
  return new Float32Array(coordinates)
}

/** Drops every triangle on an edge shared by more than two triangles, so the holes left behind can be filled cleanly. */
export function removeOvershared(stl: ArrayBuffer): { stl: ArrayBuffer; removed: number } {
  const { triangleCount, edges } = edgesOf(stl)
  const removed = new Set<number>()
  for (const triangles of edges.values()) if (triangles.length > 2) for (const t of triangles) removed.add(t)

  const source = new Uint8Array(stl)
  const output = new Uint8Array(84 + (triangleCount - removed.size) * 50)
  output.set(source.subarray(0, 80))
  new DataView(output.buffer).setUint32(80, triangleCount - removed.size, true)
  let written = 0
  for (let t = 0; t < triangleCount; t++) {
    if (removed.has(t)) continue
    output.set(source.subarray(84 + t * 50, 84 + (t + 1) * 50), 84 + written * 50)
    written++
  }
  return { stl: output.buffer, removed: removed.size }
}
