import type { RenderData } from 'meshfix-wasm'
import { useEffect, useRef } from 'react'
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  FrontSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Sphere,
  Vector2,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import type { MeshSnapshot } from '../lib/mesh-repair'

// Match the legend's Tailwind colors in results-view.tsx.
const SURFACE = '#d4d4d8'
const ISSUE = '#f97316'
const INSIDE = '#b91c1c'
const OPEN_EDGE = '#facc15'
const DROPPED = '#d946ef'

type Stage = { scene: Scene; camera: PerspectiveCamera; controls: OrbitControls; resolution: Vector2 }

/** Unindexes the mesh so each triangle gets its own color and a flat normal. */
function buildGeometry({ positions, indices, faceFlags }: RenderData, highlightIssues: boolean) {
  const surface = new Color(SURFACE)
  const issue = new Color(ISSUE)
  const faceCount = indices.length / 3
  const vertices = new Float32Array(faceCount * 9)
  const colors = new Float32Array(faceCount * 9)
  for (let face = 0; face < faceCount; face++) {
    const color = highlightIssues && faceFlags[face] ? issue : surface
    for (let corner = 0; corner < 3; corner++) {
      const source = indices[face * 3 + corner]! * 3
      const target = face * 9 + corner * 3
      vertices.set(positions.subarray(source, source + 3), target)
      colors.set([color.r, color.g, color.b], target)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Shows `snapshot`, framed on `frame`. The camera moves only when `frame` changes, so switching between snapshots of the
 * same file keeps the view where the viewer left it.
 */
export function MeshViewer({ snapshot, frame, highlightIssues }: { snapshot: MeshSnapshot; frame: RenderData; highlightIssues: boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | undefined>(undefined)

  useEffect(() => {
    const element = container.current
    if (!element) return

    const renderer = new WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    element.append(renderer.domElement)

    const scene = new Scene()
    scene.add(new HemisphereLight('#ffffff', '#3f3f46', 1.6))
    const camera = new PerspectiveCamera(45, 1)
    // Printable models are modelled Z-up.
    camera.up.set(0, 0, 1)
    camera.add(new DirectionalLight('#ffffff', 1.4))
    scene.add(camera)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    const resolution = new Vector2()
    stage.current = { scene, camera, controls, resolution }

    const resize = () => {
      const { width, height } = element.getBoundingClientRect()
      renderer.setSize(width, height)
      resolution.set(width, height)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()

    renderer.setAnimationLoop(() => {
      controls.update()
      renderer.render(scene, camera)
    })

    return () => {
      stage.current = undefined
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    if (!stage.current) return
    const { camera, controls } = stage.current
    const bounds = new BufferGeometry()
    bounds.setAttribute('position', new BufferAttribute(frame.positions, 3))
    bounds.computeBoundingSphere()
    const { center, radius } = bounds.boundingSphere ?? new Sphere()
    bounds.dispose()
    const distance = Math.max(radius, 1e-3) / Math.sin((camera.fov / 2) * (Math.PI / 180))
    camera.near = distance / 1000
    camera.far = distance * 10
    camera.position.set(center.x + distance * 0.6, center.y - distance * 0.6, center.z + distance * 0.5)
    camera.updateProjectionMatrix()
    controls.target.copy(center)
    controls.update()
  }, [frame])

  useEffect(() => {
    if (!stage.current) return
    const { scene, resolution } = stage.current
    const geometry = buildGeometry(snapshot.render, highlightIssues)
    const outside = new MeshStandardMaterial({ vertexColors: true, side: FrontSide, roughness: 0.6, metalness: 0.05 })
    const inside = new MeshStandardMaterial({ color: INSIDE, side: BackSide, roughness: 0.8 })
    const model = new Group()
    model.add(new Mesh(geometry, outside), new Mesh(geometry, inside))

    // Drawn over the surface, so lines inside the model or behind it still show.
    const lines = [
      { segments: snapshot.droppedContours, color: DROPPED, linewidth: 2 },
      { segments: snapshot.openEdges, color: OPEN_EDGE, linewidth: 3 },
    ]
      .filter(({ segments }) => segments.length > 0)
      .map(({ segments, color, linewidth }) => {
        const lineGeometry = new LineSegmentsGeometry().setPositions(segments)
        const material = new LineMaterial({ color, linewidth, depthTest: false, transparent: true })
        // Shares the stage's vector, so the lines keep their pixel width when the viewer resizes.
        material.uniforms['resolution'] = { value: resolution }
        model.add(new LineSegments2(lineGeometry, material))
        return { lineGeometry, material }
      })
    scene.add(model)

    return () => {
      scene.remove(model)
      geometry.dispose()
      outside.dispose()
      inside.dispose()
      for (const { lineGeometry, material } of lines) {
        lineGeometry.dispose()
        material.dispose()
      }
    }
  }, [snapshot, highlightIssues])

  return <div ref={container} className="aspect-[4/3] w-full touch-none overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40" />
}
