import { expect, test } from 'vitest'
import { removeOvershared, unpairedEdgeSegments } from './stl-edges'

type Triangle = [number, number, number][]

const cube: Triangle[] = (() => {
  const v = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ] as [number, number, number][]
  const faces = [
    [0, 2, 1],
    [0, 3, 2],
    [4, 5, 6],
    [4, 6, 7],
    [0, 1, 5],
    [0, 5, 4],
    [1, 2, 6],
    [1, 6, 5],
    [2, 3, 7],
    [2, 7, 6],
    [3, 0, 4],
    [3, 4, 7],
  ]
  return faces.map((face) => face.map((i) => v[i]!))
})()

// A triangle hanging off the cube's bottom front edge, so three triangles share that edge.
const fin: Triangle = [
  [0, 0, 0],
  [1, 0, 0],
  [0.5, -1, 0],
]

function stl(triangles: Triangle[]) {
  const view = new DataView(new ArrayBuffer(84 + triangles.length * 50))
  view.setUint32(80, triangles.length, true)
  triangles.forEach((triangle, t) =>
    triangle.forEach((corner, c) => corner.forEach((value, a) => view.setFloat32(84 + t * 50 + 12 + c * 12 + a * 4, value, true))),
  )
  return view.buffer
}

test('a fin leaves its two free edges and the shared edge open', () => {
  expect(unpairedEdgeSegments(stl([...cube, fin]))).toHaveLength(3 * 6)
})

test('two closed shells touching along an edge pair up', () => {
  const shifted = cube.map((triangle) => triangle.map(([x, y, z]) => [x + 1, y + 1, z] as [number, number, number]))
  expect(unpairedEdgeSegments(stl([...cube, ...shifted]))).toHaveLength(0)
})

test('removes every triangle on an overshared edge', () => {
  const { removed } = removeOvershared(stl([...cube, fin]))
  expect(removed).toBe(3)
})

test('keeps the triangles away from overshared edges', () => {
  const { stl: kept } = removeOvershared(stl([...cube, fin]))
  expect(new DataView(kept).getUint32(80, true)).toBe(10)
})

test('a closed cube has no open edge segments', () => {
  expect(unpairedEdgeSegments(stl(cube))).toHaveLength(0)
})

test('a missing triangle gives its three edges as segments', () => {
  expect(unpairedEdgeSegments(stl(cube.slice(1)))).toHaveLength(3 * 6)
})

test('segments run between the edge corners', () => {
  const [ax, ay, az, bx, by, bz] = unpairedEdgeSegments(stl([fin]))
  expect([ax, ay, az, bx, by, bz]).toEqual([0, 0, 0, 1, 0, 0])
})
