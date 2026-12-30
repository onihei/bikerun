import {
  BoxGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MaxEquation,
  Mesh,
  OneFactor,
  RawShaderMaterial,
  type Matrix4,
  type Texture,
} from 'three'
import { PAPER_FRAG } from './cards'
import { shared } from './look'

/** せいろの種類。展開図 (tools/art/boxes.py) の列の順 */
export const BOX = { black: 0, red: 1, bamboo: 2, bowls: 3, tray: 4, crest: 5 } as const
export type BoxKind = (typeof BOX)[keyof typeof BOX]
const KINDS = 6

const VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec3 normal;
in vec2 uv;
in mat4 aMat;
in vec4 aMeta; // 種類, 地面の高さ, 明るさ
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uSun;
uniform float uActor;
out vec2 vUv;
out float vDist;
out vec3 vN;
out float vTone;
void main() {
  vec4 w = aMat * vec4(position, 1.0);
  vec3 n = normalize(mat3(aMat) * normal);
#ifdef SHADE
  float h = max(0.0, w.y - aMeta.y);
  w = vec4(w.x + h * uSun.x, aMeta.y + 0.02, w.z + h * uSun.y, 1.0);
#endif
  vec4 mv = viewMatrix * w;
  vDist = -mv.z;
  vN = n;
  vTone = aMeta.z * uActor;
  float v = abs(normal.y) < 0.5 ? mix(0.8594, 1.0, uv.y) : normal.y > 0.0 ? mix(0.3594, 0.8594, uv.y) : mix(0.0, 0.3594, uv.y);
  vUv = vec2((aMeta.x + mix(0.004, 0.996, uv.x)) / ${KINDS.toFixed(1)}, v);
  gl_Position = projectionMatrix * mv;
}`

const FRAG = /* glsl */ `precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in float vDist;
in vec3 vN;
in float vTone;
uniform float uMirror;
out vec4 frag;
${PAPER_FRAG}
void main() {
#ifdef SHADE
  frag = vec4(1.0, 0.0, 0.0, 1.0);
#else
  vec3 c = texture(tMap, vUv).rgb;
  // 光は左上から。面の向きで、刷り色を 3 段に
  float l = 0.86 + 0.2 * vN.y - 0.1 * vN.x + 0.05 * vN.z;
  frag = vec4(printed(c * clamp(l, 0.62, 1.08) * vTone, vDist, 0.0), 1.0 - uMirror);
#endif
}`

export class BoxBatch {
  readonly mesh: Mesh
  readonly shadeMesh: Mesh
  private readonly mat: Float32Array
  private readonly meta: Float32Array
  private readonly g = new InstancedBufferGeometry()
  private n = 0

  constructor(
    tex: Texture,
    readonly max = 220,
  ) {
    const b = new BoxGeometry(1, 1, 1)
    const g = this.g
    g.index = b.index
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, b.getAttribute(k))
    this.mat = new Float32Array(max * 16)
    this.meta = new Float32Array(max * 4)
    g.setAttribute(
      'aMat',
      new InstancedBufferAttribute(this.mat, 16).setUsage(DynamicDrawUsage),
    )
    g.setAttribute(
      'aMeta',
      new InstancedBufferAttribute(this.meta, 4).setUsage(DynamicDrawUsage),
    )
    g.instanceCount = 0
    const uniforms = { ...shared, tMap: { value: tex } }
    this.mesh = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms,
        side: DoubleSide,
      }),
    )
    this.shadeMesh = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms,
        defines: { SHADE: 1 },
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendEquation: MaxEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
      }),
    )
    this.mesh.frustumCulled = this.shadeMesh.frustumCulled = false
  }

  begin(): void {
    this.n = 0
  }

  put(m: Matrix4, kind: number, ground: number, tone = 1): void {
    if (this.n >= this.max) return
    this.mat.set(m.elements, this.n * 16)
    this.meta.set([kind, ground, tone, 0], this.n * 4)
    this.n++
  }

  end(): void {
    this.g.instanceCount = this.n
    this.g.getAttribute('aMat').needsUpdate = true
    this.g.getAttribute('aMeta').needsUpdate = true
  }
}
