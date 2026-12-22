import { edgeKey, indexStl } from './stl-mesh'

/** How far apart, in mm, two open edges can run and still be read as one surface that was split. */
const TOLERANCE = 1
/** How many vertices one side of a seam may skip per vertex on the other, for sides meshed at different densities. */
const MAX_STEP = 4

type Partner = { loop: number; index: number }

/** Each open boundary as a loop of vertex ids, in the direction its triangle runs along it. */
function boundaryLoops(triangles: Uint32Array) {
  const uses = new Map<number, number>()
  for (let i = 0; i < triangles.length; i++) {
    const key = edgeKey(triangles[i]!, triangles[i % 3 === 2 ? i - 2 : i + 1]!)
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  const next = new Map<number, number>()
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i]!
    const b = triangles[i % 3 === 2 ? i - 2 : i + 1]!
    if (a !== b && uses.get(edgeKey(a, b)) === 1 && !next.has(a)) next.set(a, b)
  }
  const visited = new Set<number>()
  const loops: number[][] = []
  for (const start of next.keys()) {
    if (visited.has(start)) continue
    const loop: number[] = []
    for (let vertex: number | undefined = start; vertex !== undefined && !visited.has(vertex); vertex = next.get(vertex)) {
      visited.add(vertex)
      loop.push(vertex)
    }
    if (loop.length >= 2) loops.push(loop)
  }
  return { loops, next }
}

/** For every boundary vertex, the closest boundary vertex on another loop within `TOLERANCE`. */
function findPartners(positions: Float32Array, loops: number[][]) {
  const cell = (value: number) => Math.floor(value / TOLERANCE)
  const grid = new Map<string, Partner[]>()
  loops.forEach((loop, l) =>
    loop.forEach((vertex, index) => {
      const key = `${cell(positions[vertex * 3]!)},${cell(positions[vertex * 3 + 1]!)},${cell(positions[vertex * 3 + 2]!)}`
      const list = grid.get(key)
      if (list) list.push({ loop: l, index })
      else grid.set(key, [{ loop: l, index }])
    }),
  )
  return loops.map((loop, l) =>
    loop.map((vertex) => {
      const [x, y, z] = [positions[vertex * 3]!, positions[vertex * 3 + 1]!, positions[vertex * 3 + 2]!]
      let best: Partner | undefined
      let bestDistance = TOLERANCE ** 2
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            for (const candidate of grid.get(`${cell(x) + dx},${cell(y) + dy},${cell(z) + dz}`) ?? []) {
              const other = loops[candidate.loop]![candidate.index]!
              if (candidate.loop === l || other === vertex) continue
              const distance =
                (positions[other * 3]! - x) ** 2 + (positions[other * 3 + 1]! - y) ** 2 + (positions[other * 3 + 2]! - z) ** 2
              if (distance < bestDistance) [best, bestDistance] = [candidate, distance]
            }
          }
        }
      }
      return best
    }),
  )
}

/**
 * Zips together open boundaries of separate loops that run within `TOLERANCE` of each other, such as a surface exported
 * as two sheets that almost meet. Filling each loop on its own would cap both sheets instead of joining them.
 */
export function stitchBoundaries(stl: ArrayBuffer): ArrayBuffer {
  const { positions, triangles } = indexStl(stl)
  const { loops, next } = boundaryLoops(triangles)
  const partners = findPartners(positions, loops)
  const distance = (a: number, b: number) =>
    Math.hypot(
      positions[a * 3]! - positions[b * 3]!,
      positions[a * 3 + 1]! - positions[b * 3 + 1]!,
      positions[a * 3 + 2]! - positions[b * 3 + 2]!,
    )
  const zipped = new Set<number>()
  const added: number[][] = []

  loops.forEach((loop, l) => {
    const length = loop.length
    const at = (index: number) => loop[((index % length) + length) % length]!
    const partnerAt = (index: number) => partners[l]![((index % length) + length) % length]
    const free = (index: number) => !zipped.has(edgeKey(at(index), at(index + 1))) && next.get(at(index)) === at(index + 1)
    // Start runs where the partner loop changes, so a run never splits across the loop's wraparound.
    let origin = loop.findIndex((_, index) => partnerAt(index)?.loop !== partnerAt(index - 1)?.loop)
    const cyclic = origin === -1
    if (cyclic) origin = 0

    for (let offset = 0; offset < length;) {
      const first = origin + offset
      const partner = partnerAt(first)
      if (!partner || !free(first)) {
        offset++
        continue
      }
      const other = loops[partner.loop]!
      const otherLength = other.length
      const step = (from: number, to: number) => {
        const raw = (((to - from) % otherLength) + otherLength) % otherLength
        return raw > otherLength / 2 ? raw - otherLength : raw
      }
      let direction = 0
      let last = first
      const targets = [partner.index]
      while (last - first < length - (cyclic ? 0 : 1)) {
        const candidate = partnerAt(last + 1)
        if (!candidate || candidate.loop !== partner.loop || !free(last)) break
        const move = step(targets.at(-1)!, candidate.index)
        if (Math.abs(move) > MAX_STEP || move * direction < 0) break
        if (move !== 0) direction ||= Math.sign(move)
        targets.push(candidate.index)
        last++
      }
      if (last === first) {
        offset++
        continue
      }

      const sideA = Array.from({ length: last - first + 1 }, (_, i) => at(first + i))
      const sideB = [other[targets[0]!]!]
      for (let i = 1; i < targets.length; i++) {
        const move = step(targets[i - 1]!, targets[i]!)
        for (let s = 1; s <= Math.abs(move); s++)
          sideB.push(other[(((targets[i - 1]! + s * Math.sign(move)) % otherLength) + otherLength) % otherLength]!)
      }
      for (let i = 0; i < sideA.length - 1; i++) zipped.add(edgeKey(sideA[i]!, sideA[i + 1]!))
      for (let j = 0; j < sideB.length - 1; j++) zipped.add(edgeKey(sideB[j]!, sideB[j + 1]!))

      // Each new triangle runs against the boundary edge it closes, so it matches the orientation of the surface it joins.
      let i = 0
      let j = 0
      while (i < sideA.length - 1 || j < sideB.length - 1) {
        const advanceA =
          j === sideB.length - 1 || (i < sideA.length - 1 && distance(sideA[i + 1]!, sideB[j]!) <= distance(sideA[i]!, sideB[j + 1]!))
        if (advanceA) {
          added.push([sideA[i + 1]!, sideA[i]!, sideB[j]!])
          i++
        } else {
          added.push([sideA[i]!, sideB[j]!, sideB[j + 1]!])
          j++
        }
      }
      offset += last - first
    }
  })

  const count = triangles.length / 3
  const output = new DataView(new ArrayBuffer(84 + (count + added.length) * 50))
  new Uint8Array(output.buffer).set(new Uint8Array(stl, 0, 84 + count * 50))
  output.setUint32(80, count + added.length, true)
  added.forEach((triangle, t) =>
    triangle.forEach((vertex, c) => {
      for (let a = 0; a < 3; a++) output.setFloat32(84 + (count + t) * 50 + 12 + c * 12 + a * 4, positions[vertex * 3 + a]!, true)
    }),
  )
  return output.buffer
}
