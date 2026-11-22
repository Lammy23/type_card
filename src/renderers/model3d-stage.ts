import {
  Box3,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Sphere,
  Vector3,
  WebGLRenderer,
} from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { ModelView } from '../core/sets/types.ts'

/**
 * The three.js half of the 3D renderer. It is loaded only when a set with a
 * scene is opened, so sets of words and flags never pay for it.
 *
 * One WebGL context draws every card. A card is a plain 2D canvas: the scene
 * is drawn for it and copied across. Browsers allow only a handful of WebGL
 * contexts, and the carousel makes and drops cards all the time.
 */

export interface Shot {
  /** Mesh names to light up. Everything else is ghosted. */
  targets: readonly string[]
  /** Which of the item's two views: the one for studying, or the one for Recall. */
  which: 'study' | 'recall'
  /** Views named by the set. Missing ones are worked out from the model. */
  views?: readonly ModelView[]
  /** The nearest the view may come to a small part, as a share of the whole-scene distance. Half when left out. */
  closest?: number
  /** How far the viewer has turned the model away from the view, in radians. */
  turn?: { yaw: number; pitch: number }
  /**
   * Show the targets by themselves: nothing else of the scene, the view
   * filled by them, and their edges drawn so each face reads.
   */
  alone?: boolean
  /** Meshes the view is fitted to, in place of the whole scene. */
  frame?: readonly string[]
  /** CSS colours, from the theme: the edges, the lit parts and the ghost. */
  edge: string
  solid: string
  ghost: string
}

export interface Stage3D {
  /** Names of the meshes in the scene. */
  readonly parts: ReadonlySet<string>
  /** Draw one shot onto a 2D canvas, filling it. */
  draw(canvas: HTMLCanvasElement, shot: Shot): void
}

const NAMED: Record<ModelView, [number, number, number]> = {
  anterior: [0, 0, 1],
  posterior: [0, 0, -1],
  // The subject's own left and right, as an atlas means them.
  left: [1, 0, 0],
  right: [-1, 0, 0],
  superior: [0, 1, 0],
  inferior: [0, -1, 0],
}

/** Looking a little from above and from the subject's left: the view for a part with no side of its own. */
const THREE_QUARTER = new Vector3(0.6, 0.18, 1).normalize()
const FIELD_OF_VIEW = 26

let gl: WebGLRenderer | null = null
function sharedRenderer(): WebGLRenderer {
  if (!gl) {
    gl = new WebGLRenderer({ antialias: true, alpha: true })
    gl.setClearColor(0x000000, 0)
  }
  return gl
}

/** A shell that is faint where it faces the eye and stronger at its edges, like an X-ray. */
function ghostMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { tint: { value: new Color() } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 tint;
      varying vec3 vNormal;
      void main() {
        float edge = 1.0 - abs(normalize(vNormal).z);
        gl_FragColor = vec4(tint, 0.035 + 0.34 * edge * edge);
      }`,
  })
}

export async function loadStage(url: string): Promise<Stage3D> {
  const gltf = await new GLTFLoader().loadAsync(url)
  const scene = new Scene()
  scene.add(gltf.scene)

  const meshes = new Map<string, Mesh>()
  gltf.scene.traverse((object) => {
    if (!(object instanceof Mesh)) return
    // The loader tidies names for its own use. The name in the file is kept here.
    const name = typeof object.userData.name === 'string' ? object.userData.name : object.name
    meshes.set(name, object)
  })
  if (meshes.size === 0) throw new Error('the scene has no meshes in it')

  const whole = new Box3().setFromObject(gltf.scene).getBoundingSphere(new Sphere())
  // A scattering of each mesh's own points, for framing. The scene's box would
  // do, but a skull fills little of its box and would be left small in the picture.
  const pointsOf = new Map<string, Vector3[]>()
  for (const [name, mesh] of meshes) {
    const positions = mesh.geometry.getAttribute('position')
    mesh.updateWorldMatrix(true, false)
    const step = Math.max(1, Math.floor(positions.count / 240))
    const points: Vector3[] = []
    for (let i = 0; i < positions.count; i += step) {
      points.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld))
    }
    pointsOf.set(name, points)
  }
  const outline = [...pointsOf.values()].flat()
  const centreOf = (mesh: Mesh) => new Box3().setFromObject(mesh).getCenter(new Vector3())

  // Set a hair back from where it is, so edge lines drawn on it are not buried in it.
  const solid = new MeshStandardMaterial({ roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  const edge = new LineMaterial({ linewidth: 2 })
  /** The edge lines of each mesh shown alone, made the first time they are wanted. */
  const outlines = new Map<string, LineSegments2>()
  const ghost = ghostMaterial()

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, whole.radius / 20, whole.radius * 20)
  const key = new DirectionalLight(0xffffff, 2.1)
  key.position.set(-0.6, 0.9, 1)
  camera.add(key)
  scene.add(camera, new HemisphereLight(0xffffff, 0x8a93a3, 1.5))

  /** What the view is fitted to: points spread over it, its middle and its size. */
  interface Framing {
    points: readonly Vector3[]
    centre: Vector3
    radius: number
  }
  const wholeFraming: Framing = { points: outline, centre: whole.center, radius: whole.radius }
  const framings = new Map<string, Framing>()

  /** The named meshes a set frames its views on, or the whole scene. Names not in the scene are passed over. */
  function framingFor(shot: Shot): Framing {
    if (!shot.frame?.length) return wholeFraming
    const key = shot.frame.join('\u0000')
    let framing = framings.get(key)
    if (!framing) {
      const points = shot.frame.flatMap((name) => pointsOf.get(name) ?? [])
      if (points.length === 0) framing = wholeFraming
      else {
        const sphere = new Box3().setFromPoints(points).getBoundingSphere(new Sphere())
        framing = { points, centre: sphere.center, radius: sphere.radius }
      }
      framings.set(key, framing)
    }
    return framing
  }

  /** The direction to look from, as a unit vector from the middle of the scene to the eye. */
  function eyeFor(shot: Shot, framing: Framing): Vector3 {
    const named = shot.views?.[shot.which === 'study' ? 0 : 1]
    if (named) return new Vector3(...NAMED[named])

    const studyNamed = shot.views?.[0]
    let study: Vector3
    if (studyNamed) {
      study = new Vector3(...NAMED[studyNamed])
    } else {
      const first = meshes.get(shot.targets[0])
      const out = first ? centreOf(first).sub(framing.centre) : new Vector3()
      if (out.length() < framing.radius * 0.18) {
        // Deep inside: no side faces it, so take the general view.
        study = THREE_QUARTER.clone()
      } else {
        // Face the part, but less steeply than from straight above or below,
        // and a touch off the axis so a flat bone shows some depth.
        out.normalize()
        out.y *= 0.55
        study = out.add(new Vector3(0.12 * Math.sign(out.x || 1), 0.1, 0.16)).normalize()
      }
    }
    if (shot.which === 'study') return study

    // Recall shows the other side. A part on the midline has none, so it is turned instead.
    if (Math.abs(study.x) > 0.25) return new Vector3(-study.x, study.y, study.z)
    return study.clone().applyAxisAngle(new Vector3(0, 1, 0), Math.PI / 3.2)
  }

  return {
    parts: new Set(meshes.keys()),

    draw(canvas, shot) {
      const width = canvas.width
      const height = canvas.height
      if (width === 0 || height === 0) return

      const targets = new Set(shot.targets)
      for (const [name, mesh] of meshes) {
        const lit = targets.has(name)
        mesh.visible = !shot.alone || lit
        mesh.material = lit ? solid : ghost
        // The ghost goes on after the lit parts, so they show through it.
        mesh.renderOrder = lit ? 0 : 1

        let lines = outlines.get(name)
        if (shot.alone && lit && !lines) {
          // Only where two faces meet at a real angle: a cube gets its twelve
          // edges, a sphere gets none, a cylinder gets its two rims.
          lines = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(mesh.geometry, 28)), edge)
          mesh.add(lines)
          outlines.set(name, lines)
        }
        if (lines) lines.visible = Boolean(shot.alone) && lit
      }
      edge.color.set(shot.edge)
      edge.resolution.set(width, height)
      edge.linewidth = Math.max(1.5, height / 170)
      solid.color.set(shot.solid)
      ghost.uniforms.tint.value.set(shot.ghost)

      const framing = framingFor(shot)
      const eye = eyeFor(shot, framing)
      if (shot.turn) {
        // Turned by hand: round the upright axis, then tipped, stopping short of the poles.
        const tilt = Math.asin(Math.max(-1, Math.min(1, eye.y)))
        const pitch = Math.max(-1.45, Math.min(1.45, tilt + shot.turn.pitch))
        const around = Math.atan2(eye.x, eye.z) + shot.turn.yaw
        eye.set(Math.sin(around) * Math.cos(pitch), Math.sin(pitch), Math.cos(around) * Math.cos(pitch))
      }
      camera.aspect = width / height
      camera.up.set(0, 1, 0)
      if (Math.abs(eye.y) > 0.995) camera.up.set(0, 0, eye.y > 0 ? -1 : 1)
      camera.position.copy(whole.center).add(eye)
      camera.lookAt(whole.center)
      camera.updateMatrixWorld()

      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
      const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      const tan = Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180)
      const offset = new Vector3()
      /** How far back the eye must be, looking at `centre`, for all of `points` to be in the picture. */
      const reach = (points: readonly Vector3[], centre: Vector3) => {
        let distance = 0
        for (const point of points) {
          offset.subVectors(point, centre)
          const depth = offset.dot(eye)
          distance = Math.max(distance, depth + Math.abs(offset.dot(up)) / tan, depth + Math.abs(offset.dot(right)) / (tan * camera.aspect))
        }
        return distance
      }

      // The whole scene fits in the picture, with a little air. A small part
      // would be a speck at that distance, so the eye comes in towards it: as
      // near as leaves the part about two fifths of the frame, and never nearer
      // than the set allows, so the part keeps enough around it to be placed.
      const lit = shot.targets.flatMap((name) => pointsOf.get(name) ?? [])
      const far = reach(framing.points, framing.centre) * 1.07
      let distance = far
      const aim = framing.centre.clone()
      if (lit.length > 0) {
        const middle = new Box3().setFromPoints(lit).getCenter(new Vector3())
        if (shot.alone) {
          // Nothing else is in the picture, so the parts have it to themselves.
          distance = reach(lit, middle) * 1.3
          aim.copy(middle)
        } else distance = Math.min(far, Math.max(far * (shot.closest ?? 0.5), reach(lit, middle) * 2.4))
        if (!shot.alone) aim.lerp(middle, Math.min(1, (1 - distance / far) * 2))
      }
      camera.position.copy(aim).addScaledVector(eye, distance)
      camera.lookAt(aim)
      camera.updateProjectionMatrix()

      const renderer = sharedRenderer()
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
      renderer.render(scene, camera)

      const context = canvas.getContext('2d')
      if (!context) return
      context.clearRect(0, 0, width, height)
      context.drawImage(renderer.domElement, 0, 0)
    },
  }
}
