import { degreesToRadians, type EffectProp } from '@brutal-shift/shared'
import * as THREE from 'three'
import { createGlowMaterial } from './materials.ts'

/** Something that only decorates the arena, with what to do on every frame. */
export interface Decoration {
  object: THREE.Object3D
  update?: (seconds: number, steadyLights: boolean) => void
}
type PropOf<T extends EffectProp['type']> = Extract<EffectProp, { type: T }>

const GLOWING = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const

const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

/** Beam of light seen through dusty air: brighter through its middle, fading along the way. */
export function createShaft({ from, to, radius, color }: PropOf<'shaft'>): Decoration {
  const start = new THREE.Vector3(...from)
  const path = new THREE.Vector3(...to).sub(start)
  const material = new THREE.ShaderMaterial({
    ...GLOWING,
    side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vUv = uv;
        vNormal = normalMatrix * normal;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vView = view.xyz;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 color;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float middle = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.2);
        // Antialiasing reads slightly outside of the surface, and a negative number has no such power.
        float along = pow(max(vUv.y, 0.0), 1.4);
        float drift = 0.85 + 0.15 * sin(vUv.x * 25.0 + time * 0.4 + sin(vUv.y * 7.0 - time * 0.3) * 2.0);
        // Never a wall of light in front of someone standing in the beam.
        float near = smoothstep(0.6, 4.0, length(vView));
        gl_FragColor = vec4(color * middle * along * drift * near * 0.11, 1.0);
        ${OUTPUT}
      }
    `,
  })
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius[0], radius[1], path.length(), 28, 1, true),
    material,
  )
  mesh.position.copy(start).addScaledVector(path, 0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), path.normalize())
  mesh.renderOrder = 3
  return { object: mesh, update: (t) => (material.uniforms.time!.value = t) }
}

/** Rotating warning light. The turning beams are painted: a real light would cost every lit pixel. */
export function createBeacon({ position }: PropOf<'beacon'>): Decoration {
  const group = new THREE.Group()
  group.position.set(...position)
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.19, 0.14, 10).translate(0, 0.07, 0),
    new THREE.MeshStandardMaterial({ color: '#26292b', metalness: 0.4, roughness: 0.6 }),
  )
  const dome = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.12, 0.2, 10).translate(0, 0.24, 0),
    createGlowMaterial('glowRed'),
  )
  const full = dome.material.color.clone()
  const length = 2.6
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.75, length, 14, 1, true)
      .translate(0, -length / 2, 0)
      .rotateX(Math.PI / 2)
      .translate(0, 0.24, 0),
    new THREE.ShaderMaterial({
      ...GLOWING,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying float vAlong;
        void main() {
          vAlong = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlong;
        void main() {
          gl_FragColor = vec4(vec3(1.0, 0.1, 0.04) * pow(max(vAlong, 0.0), 2.5) * 0.3, 1.0);
          ${OUTPUT}
        }
      `,
    }),
  )
  beam.renderOrder = 3
  group.add(base, dome, beam)
  const phase = position[0] + position[2]
  return {
    object: group,
    update: (t, steady) => {
      const turn = steady ? phase : t * 3.2 + phase
      beam.rotation.y = turn
      dome.material.color.copy(full).multiplyScalar(steady ? 0.7 : 0.55 + 0.45 * Math.sin(turn) ** 2)
    },
  }
}

/** Monitor still running after all these years: traces, gauges and lines of data. */
export function createScreen({ position, yaw, width, height }: PropOf<'screen'>): Decoration {
  const material = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, seed: { value: position[0] * 3.7 + position[2] } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float seed;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + seed) * 43758.5453); }
      float inside(vec2 p, vec2 low, vec2 high) {
        vec2 s = step(low, p) * step(p, high);
        return s.x * s.y;
      }
      void main() {
        vec2 p = vUv;
        float light = 0.05;
        // Trace scrolling through the upper half.
        float x = p.x * 9.0 + time * 0.7 + seed;
        float trace = 0.72 + 0.09 * sin(x) * sin(x * 2.7) + 0.04 * sin(x * 7.1);
        light += inside(p, vec2(0.06, 0.52), vec2(0.94, 0.94)) *
          (smoothstep(0.018, 0.0, abs(p.y - trace)) + 0.12 * step(0.93, fract(p.x * 10.0)));
        // Lines of data, bottom left.
        vec2 cell = floor(vec2(p.x * 42.0, p.y * 26.0 + floor(time * 0.8)));
        float text = step(0.45, hash(cell)) * step(0.3, fract(p.y * 26.0)) * step(p.x, 0.1 + 0.4 * hash(cell.yy));
        light += inside(p, vec2(0.06, 0.08), vec2(0.52, 0.45)) * text * 0.7;
        // Gauges, bottom right.
        float bar = floor((p.x - 0.58) * 16.0);
        float level = 0.1 + 0.32 * (0.5 + 0.5 * sin(time * (0.4 + hash(vec2(bar, 1.0))) + bar * 2.0));
        float gauge = inside(p, vec2(0.58, 0.08), vec2(0.94, level)) * step(0.25, fract((p.x - 0.58) * 16.0));
        vec3 color = vec3(0.45, 0.85, 1.0) * light + vec3(1.6, 0.55, 0.12) * gauge * 0.8;
        color *= 0.8 + 0.2 * sin(p.y * 260.0);
        gl_FragColor = vec4(color * 1.25, 1.0);
        ${OUTPUT}
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  mesh.position.set(...position)
  mesh.rotation.y = degreesToRadians(yaw) + Math.PI
  return { object: mesh, update: (t) => (material.uniforms.time!.value = t) }
}

/** Specks floating around the camera. They live in a box that wraps around it, whatever its speed. */
export function createDust(): Decoration {
  const count = 320
  const box = 14
  const geometry = new THREE.BufferGeometry()
  const places = Float32Array.from({ length: count * 3 }, () => Math.random() * box)
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3))
  const material = new THREE.ShaderMaterial({
    ...GLOWING,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float time;
      varying float vFade;
      void main() {
        vec3 drift = vec3(sin(position.y + time * 0.13), 0.35 * sin(position.x + time * 0.17), cos(position.z + time * 0.11));
        vec3 local = mod(position + drift - cameraPosition, ${box.toFixed(1)}) - ${(box / 2).toFixed(1)};
        vec4 view = viewMatrix * vec4(cameraPosition + local, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(14.0 / max(0.4, -view.z), 1.0, 4.0);
        vFade = smoothstep(${(box / 2).toFixed(1)}, 2.0, length(local)) * smoothstep(0.3, 1.2, length(local));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        float round = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.62, 0.6, 0.54) * vFade * round * 0.34, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 3
  return { object: points, update: (t) => (material.uniforms.time!.value = t) }
}
