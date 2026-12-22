/** Binary STL as shared vertices, matched by exact position the way slicers built on admesh read a file. */
export type IndexedMesh = { positions: Float32Array; triangles: Uint32Array }

export function indexStl(stl: ArrayBuffer): IndexedMesh {
  const view = new DataView(stl)
  const count = view.getUint32(80, true)
  const vertexIds = new Map<string, number>()
  const positions: number[] = []
  const triangles = new Uint32Array(count * 3)
  for (let t = 0; t < count; t++) {
    for (let c = 0; c < 3; c++) {
      const offset = 84 + t * 50 + 12 + c * 12
      const x = view.getFloat32(offset, true)
      const y = view.getFloat32(offset + 4, true)
      const z = view.getFloat32(offset + 8, true)
      const key = `${x},${y},${z}`
      let id = vertexIds.get(key)
      if (id === undefined) {
        id = positions.length / 3
        vertexIds.set(key, id)
        positions.push(x, y, z)
      }
      triangles[t * 3 + c] = id
    }
  }
  return { positions: new Float32Array(positions), triangles }
}

/** A key for the undirected edge between two vertex ids. */
export const edgeKey = (a: number, b: number) => (a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a)
