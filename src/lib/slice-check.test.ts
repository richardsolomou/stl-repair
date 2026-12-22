import { expect, test } from 'vitest'
import { droppedContours } from './slice-check'

type Point = [number, number, number]

function stl(triangles: Point[][]) {
  const view = new DataView(new ArrayBuffer(84 + triangles.length * 50))
  view.setUint32(80, triangles.length, true)
  triangles.forEach((triangle, t) =>
    triangle.forEach((corner, c) => corner.forEach((value, a) => view.setFloat32(84 + t * 50 + 12 + c * 12 + a * 4, value, true))),
  )
  return view.buffer
}

const quad = (a: Point, b: Point, c: Point, d: Point): Point[][] => [
  [a, b, c],
  [a, c, d],
]

/** A 20 × 20 × 4 box, outward facing, with a full-height slit of `gap` mm in the middle of its front wall. */
function slitBox(gap: number) {
  const [w, h] = [20, 4]
  const [left, right] = [(w - gap) / 2, (w + gap) / 2]
  return stl([
    ...quad([0, 0, 0], [0, w, 0], [w, w, 0], [w, 0, 0]),
    ...quad([0, 0, h], [w, 0, h], [w, w, h], [0, w, h]),
    ...quad([0, w, 0], [0, w, h], [w, w, h], [w, w, 0]),
    ...quad([0, 0, 0], [0, 0, h], [0, w, h], [0, w, 0]),
    ...quad([w, 0, 0], [w, w, 0], [w, w, h], [w, 0, h]),
    ...quad([0, 0, 0], [left, 0, 0], [left, 0, h], [0, 0, h]),
    ...quad([right, 0, 0], [w, 0, 0], [w, 0, h], [right, 0, h]),
  ])
}

test('a closed box loses nothing', () => {
  expect(droppedContours(slitBox(0))).toHaveLength(0)
})

test('a gap the slicer bridges loses nothing', () => {
  expect(droppedContours(slitBox(1))).toHaveLength(0)
})

test('a gap too wide to bridge drops the contour on every layer', () => {
  const heights = new Set(droppedContours(slitBox(4)).filter((_, i) => i % 3 === 2))
  expect([...heights].map((z) => Math.round(z * 10) / 10)).toEqual([
    0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 1.9, 2.1, 2.3, 2.5, 2.7, 2.9, 3.1, 3.3, 3.5, 3.7, 3.9,
  ])
})
