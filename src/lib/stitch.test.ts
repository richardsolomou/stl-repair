import { expect, test } from 'vitest'
import { stitchBoundaries } from './stitch'

type Point = [number, number, number]

function stl(triangles: Point[][]) {
  const view = new DataView(new ArrayBuffer(84 + triangles.length * 50))
  view.setUint32(80, triangles.length, true)
  triangles.forEach((triangle, t) =>
    triangle.forEach((corner, c) => corner.forEach((value, a) => view.setFloat32(84 + t * 50 + 12 + c * 12 + a * 4, value, true))),
  )
  return view.buffer
}

function readTriangles(buffer: ArrayBuffer): Point[][] {
  const view = new DataView(buffer)
  return Array.from({ length: view.getUint32(80, true) }, (_, t) =>
    [0, 1, 2].map((c) => [0, 1, 2].map((a) => view.getFloat32(84 + t * 50 + 12 + c * 12 + a * 4, true)) as Point),
  )
}

const quad = (a: Point, b: Point, c: Point, d: Point): Point[][] => [
  [a, b, c],
  [a, c, d],
]

/** The four outward walls of a 10 × 10 box between `low` and `high`, open at both ends. */
const walls = (low: number, high: number) => [
  ...quad([0, 0, low], [10, 0, low], [10, 0, high], [0, 0, high]),
  ...quad([10, 0, low], [10, 10, low], [10, 10, high], [10, 0, high]),
  ...quad([10, 10, low], [0, 10, low], [0, 10, high], [10, 10, high]),
  ...quad([0, 10, low], [0, 0, low], [0, 0, high], [0, 10, high]),
]

/** A closed 10 × 10 × 10 box cut into two open halves, `gap` mm apart. */
const splitBox = (gap: number) =>
  stl([
    ...quad([0, 0, 0], [0, 10, 0], [10, 10, 0], [10, 0, 0]),
    ...walls(0, 5),
    ...walls(5 + gap, 10),
    ...quad([0, 0, 10], [10, 0, 10], [10, 10, 10], [0, 10, 10]),
  ])

/** Edges not matched by exactly one edge running the other way, which a closed, consistently oriented mesh has none of. */
function unmatchedEdges(buffer: ArrayBuffer) {
  const directed = new Map<string, number>()
  for (const triangle of readTriangles(buffer)) {
    for (let c = 0; c < 3; c++) {
      const key = `${triangle[c]!.join()}|${triangle[(c + 1) % 3]!.join()}`
      directed.set(key, (directed.get(key) ?? 0) + 1)
    }
  }
  return [...directed].filter(([key, count]) => count !== 1 || directed.get(key.split('|').toReversed().join('|')) !== 1).length
}

test('zips two open halves a hair apart into one closed, consistently oriented mesh', () => {
  expect(unmatchedEdges(stitchBoundaries(splitBox(0.3)))).toBe(0)
})

test('leaves halves too far apart to be one surface open', () => {
  expect(readTriangles(stitchBoundaries(splitBox(3)))).toHaveLength(20)
})
