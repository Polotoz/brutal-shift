import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export interface PipelineOptions {
  bloom: boolean
  ambientOcclusion: boolean
  antialiasing: 'off' | 'fxaa' | 'msaa'
}

/** What is drawn over the scene, whatever the distances. */
export interface Overlay {
  scene: THREE.Scene
  camera: THREE.Camera
}

const BLOOM_LEVELS = 5
const BLOOM_STRENGTH = 0.5

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const pass = (fragmentShader: string, uniforms: string[], defines: Record<string, number> = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader,
    defines,
    uniforms: Object.fromEntries(uniforms.map((name) => [name, { value: null }])),
    depthTest: false,
    depthWrite: false,
  })

/** Turns the depth buffer back into distances along the view. */
const DEPTH = /* glsl */ `
  uniform sampler2D depth;
  uniform vec2 range;
  float distanceAt(vec2 uv) {
    float z = texture2D(depth, uv).x;
    return range.x * range.y / (range.y - z * (range.y - range.x));
  }
`

const OCCLUSION = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 texel;
  uniform vec2 slope;
  uniform float reach;
  ${DEPTH}
  vec3 placeAt(vec2 uv) {
    return vec3((uv * 2.0 - 1.0) * slope, -1.0) * distanceAt(uv);
  }
  void main() {
    vec3 place = placeAt(vUv);
    if (-place.z > 45.0) { gl_FragColor = vec4(1.0); return; }
    // On each axis, the neighbor on the same surface gives the slope.
    vec3 right = placeAt(vUv + vec2(texel.x, 0.0)) - place, left = place - placeAt(vUv - vec2(texel.x, 0.0));
    vec3 up = placeAt(vUv + vec2(0.0, texel.y)) - place, down = place - placeAt(vUv - vec2(0.0, texel.y));
    vec3 normal = normalize(cross(abs(right.z) < abs(left.z) ? right : left, abs(up.z) < abs(down.z) ? up : down));
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    vec2 radius = min(reach / -place.z / slope * 0.5, vec2(0.12));
    float hidden = 0.0;
    for (int i = 0; i < SAMPLES; i++) {
      float along = (float(i) + 0.5) / float(SAMPLES);
      float angle = turn + float(i) * 2.3999632;
      vec3 toward = placeAt(vUv + vec2(cos(angle), sin(angle)) * radius * along) - place;
      float gap = length(toward);
      hidden += max(0.0, dot(toward / (gap + 1e-4), normal) - 0.12) * smoothstep(reach * 1.4, reach * 0.2, gap);
    }
    gl_FragColor = vec4(vec3(clamp(1.0 - hidden * 2.4 / float(SAMPLES), 0.0, 1.0)), 1.0);
  }
`

const SMOOTH = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  ${DEPTH}
  void main() {
    float here = distanceAt(vUv), sum = 0.0, weights = 0.0;
    for (int x = -1; x <= 2; x++) {
      for (int y = -1; y <= 2; y++) {
        vec2 at = vUv + (vec2(x, y) - 0.5) * texel;
        float weight = 1.0 / (1e-3 + abs(distanceAt(at) - here) / here);
        sum += texture2D(source, at).r * weight;
        weights += weight;
      }
    }
    gl_FragColor = vec4(vec3(sum / weights), 1.0);
  }
`

/** Only what shines by itself is brighter than a lit wall: the threshold selects it. */
const BRIGHT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  vec3 bright(vec2 uv) {
    vec3 color = min(texture2D(source, uv).rgb, vec3(12.0));
    float level = max(color.r, max(color.g, color.b));
    color *= smoothstep(1.0, 1.7, level);
    // One pixel cannot flood the picture.
    return color / (1.0 + level * 0.25);
  }
  void main() {
    gl_FragColor = vec4((bright(vUv + texel) + bright(vUv - texel) +
      bright(vUv + vec2(texel.x, -texel.y)) + bright(vUv + vec2(-texel.x, texel.y))) * 0.25, 1.0);
  }
`

const SHRINK = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  void main() {
    vec3 sum = texture2D(source, vUv).rgb * 4.0;
    sum += texture2D(source, vUv + texel).rgb + texture2D(source, vUv - texel).rgb;
    sum += texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb;
    gl_FragColor = vec4(sum / 8.0, 1.0);
  }
`

/** Adds the blurred smaller level to the current one. */
const GROW = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  void main() {
    vec3 sum = texture2D(source, vUv + vec2(texel.x * 2.0, 0.0)).rgb + texture2D(source, vUv - vec2(texel.x * 2.0, 0.0)).rgb;
    sum += texture2D(source, vUv + vec2(0.0, texel.y * 2.0)).rgb + texture2D(source, vUv - vec2(0.0, texel.y * 2.0)).rgb;
    sum += 2.0 * (texture2D(source, vUv + texel).rgb + texture2D(source, vUv - texel).rgb);
    sum += 2.0 * (texture2D(source, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(source, vUv + vec2(-texel.x, texel.y)).rgb);
    gl_FragColor = vec4(sum / 12.0 * 0.85, 1.0);
  }
`

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D scene;
  uniform sampler2D occlusion;
  uniform sampler2D bloom;
  uniform sampler2D depth;
  uniform float hasOverlay;
  uniform vec2 texel;
  vec3 sceneAt(vec2 uv) { return texture2D(scene, uv).rgb; }
  float lumaOf(vec3 color) { float l = dot(color, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }

  // FXAA, after Timothy Lottes: blurs along the edges it finds.
  vec3 smoothed(vec3 middle) {
    float m = lumaOf(middle);
    float nw = lumaOf(sceneAt(vUv + vec2(-0.5, 0.5) * texel)), ne = lumaOf(sceneAt(vUv + vec2(0.5, 0.5) * texel));
    float sw = lumaOf(sceneAt(vUv + vec2(-0.5, -0.5) * texel)), se = lumaOf(sceneAt(vUv + vec2(0.5, -0.5) * texel));
    float low = min(m, min(min(nw, ne), min(sw, se))), high = max(m, max(max(nw, ne), max(sw, se)));
    if (high - low < max(0.02, high * 0.08)) return middle;
    vec2 along = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
    float limit = max((nw + ne + sw + se) * 0.03, 0.008);
    along = clamp(along / (min(abs(along.x), abs(along.y)) + limit), -8.0, 8.0) * texel;
    vec3 near = 0.5 * (sceneAt(vUv + along * (1.0 / 3.0 - 0.5)) + sceneAt(vUv + along * (2.0 / 3.0 - 0.5)));
    vec3 far = near * 0.5 + 0.25 * (sceneAt(vUv - along * 0.5) + sceneAt(vUv + along * 0.5));
    float l = lumaOf(far);
    return l < low || l > high ? near : far;
  }

  void main() {
    vec3 color = sceneAt(vUv);
    #if FXAA
      color = smoothed(color);
    #endif
    #if OCCLUDE
      // Lamps are not darkened by what stands next to them, nor the overlay by what stands behind.
      float open = max(smoothstep(0.8, 2.0, max(color.r, max(color.g, color.b))),
        hasOverlay * step(texture2D(depth, vUv).x, 0.99999));
      color *= mix(texture2D(occlusion, vUv).r, 1.0, open);
    #endif
    #if BLOOM
      color += texture2D(bloom, vUv).rgb * ${BLOOM_STRENGTH};
    #endif
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Dark gradients would show steps without this noise.
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }
`

/**
 * Draws the scene, then its effects, in as few full-screen passes as possible. Without any, the scene goes straight to
 * the screen. The canvas must have no MSAA of its own: it would cost up to 7 frames out of 60, and smooth nothing here.
 */
export class Pipeline {
  private readonly gl: THREE.WebGLRenderer
  private options: PipelineOptions = { bloom: false, ambientOcclusion: false, antialiasing: 'msaa' }
  private readonly quad = new FullScreenQuad()
  private picture: THREE.WebGLRenderTarget | undefined
  private shade: THREE.WebGLRenderTarget[] = []
  private glows: THREE.WebGLRenderTarget[] = []
  private readonly occlude = pass(OCCLUSION, ['depth', 'range', 'texel', 'slope', 'reach'], { SAMPLES: 10 })
  private readonly smooth = pass(SMOOTH, ['source', 'depth', 'range', 'texel'])
  private readonly bright = pass(BRIGHT, ['source', 'texel'])
  private readonly shrink = pass(SHRINK, ['source', 'texel'])
  private readonly grow = pass(GROW, ['source', 'texel'])
  private readonly final = pass(FINAL, ['scene', 'occlusion', 'bloom', 'depth', 'hasOverlay', 'texel'], {
    FXAA: 0,
    OCCLUDE: 0,
    BLOOM: 0,
  })

  constructor(gl: THREE.WebGLRenderer) {
    this.gl = gl
    this.grow.blending = THREE.AdditiveBlending
    this.grow.transparent = true
    this.occlude.uniforms.reach!.value = 0.7
  }

  /** `width` and `height` in pixels. */
  configure(options: PipelineOptions, width: number, height: number): void {
    const { bloom, ambientOcclusion, antialiasing } = options
    this.options = { bloom, ambientOcclusion, antialiasing }
    this.dispose()
    if (this.isDirect) return
    const depthTexture = ambientOcclusion ? new THREE.DepthTexture(width, height) : null
    this.picture = target(width, height, { samples: antialiasing === 'msaa' ? 4 : 0, depthTexture })
    const half = [Math.ceil(width / 2), Math.ceil(height / 2)] as const
    if (ambientOcclusion) {
      const bytes = { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthBuffer: false } as const
      this.shade = [target(...half, bytes), target(...half, bytes)]
    }
    if (bloom) {
      this.glows = Array.from({ length: BLOOM_LEVELS }, (_, i) =>
        target(Math.max(1, half[0] >> i), Math.max(1, half[1] >> i), { depthBuffer: false }),
      )
    }
    this.final.defines = {
      FXAA: Number(antialiasing === 'fxaa'),
      OCCLUDE: Number(ambientOcclusion),
      BLOOM: Number(bloom),
    }
    this.final.needsUpdate = true
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, overlay: Overlay | null): void {
    const { gl, picture } = this
    if (!picture) {
      gl.render(scene, camera)
      if (overlay) this.drawOver(overlay)
      return
    }
    gl.setRenderTarget(picture)
    gl.render(scene, camera)
    const [sharp, soft] = this.shade
    if (sharp && soft) {
      const depth = picture.depthTexture
      const range = new THREE.Vector2(camera.near, camera.far)
      const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      this.draw(
        this.occlude,
        { depth, range, slope: new THREE.Vector2(slope * camera.aspect, slope) },
        picture,
        sharp,
      )
      this.draw(this.smooth, { source: sharp.texture, depth, range }, sharp, soft)
    }
    if (overlay) {
      gl.setRenderTarget(picture)
      this.drawOver(overlay)
    }
    const [widest] = this.glows
    if (widest) {
      this.draw(this.bright, { source: picture.texture }, picture, widest)
      for (let i = 1; i < this.glows.length; i++)
        this.draw(this.shrink, { source: this.glows[i - 1]!.texture }, this.glows[i - 1]!, this.glows[i]!)
      gl.autoClear = false
      for (let i = this.glows.length - 1; i > 0; i--)
        this.draw(this.grow, { source: this.glows[i]!.texture }, this.glows[i]!, this.glows[i - 1]!)
      gl.autoClear = true
    }
    const layers = {
      scene: picture.texture,
      occlusion: soft?.texture ?? null,
      bloom: widest?.texture ?? null,
      depth: picture.depthTexture,
      hasOverlay: Number(overlay !== null),
    }
    this.draw(this.final, layers, picture, null)
  }

  private get isDirect(): boolean {
    const { bloom, ambientOcclusion, antialiasing } = this.options
    return !bloom && !ambientOcclusion && antialiasing === 'off'
  }

  private drawOver({ scene, camera }: Overlay): void {
    this.gl.autoClear = false
    this.gl.clearDepth()
    this.gl.render(scene, camera)
    this.gl.autoClear = true
  }

  /** `texel` always is the size of one pixel of `from`. */
  private draw(
    material: THREE.ShaderMaterial,
    values: Record<string, unknown>,
    from: THREE.WebGLRenderTarget,
    to: THREE.WebGLRenderTarget | null,
  ): void {
    for (const [name, value] of Object.entries(values)) material.uniforms[name]!.value = value
    material.uniforms.texel!.value = new THREE.Vector2(1 / from.width, 1 / from.height)
    this.quad.material = material
    this.gl.setRenderTarget(to)
    this.quad.render(this.gl)
  }

  private dispose(): void {
    this.picture?.depthTexture?.dispose()
    for (const each of [this.picture, ...this.shade, ...this.glows]) each?.dispose()
    this.picture = undefined
    this.shade = []
    this.glows = []
  }
}

/** Colors above 1 in 32 bits per pixel: half the memory traffic of half floats, and nothing here needs alpha. */
const target = (width: number, height: number, options: THREE.RenderTargetOptions) =>
  new THREE.WebGLRenderTarget(width, height, {
    format: THREE.RGBFormat,
    type: THREE.UnsignedInt101111Type,
    ...options,
  })
