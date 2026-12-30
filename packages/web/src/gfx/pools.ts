import {
  CustomBlending,
  DoubleSide,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RawShaderMaterial,
  SrcAlphaFactor,
} from 'three'
import type { CardSpec } from './cards'
import { shared } from './look'
import { PATH_GLSL } from './path'

const VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position;
in vec4 aSpot; // x, 道のりの z, 半径, 濃さ
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
${PATH_GLSL}
out vec2 vAt;
out vec2 vQ;
out float vDist;
out float vA;
void main() {
  float d = aSpot.y - uDist;
  if (d < -9.0 || d > 70.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 q = position.xy * 2.0;
  vAt = vec2(aSpot.x + q.x * aSpot.z, aSpot.y + q.y * aSpot.z);
  vQ = q;
  vA = aSpot.w;
  vec4 m = viewMatrix * vec4(onPath(vAt.x, 0.014, d + q.y * aSpot.z), 1.0);
  vDist = -m.z;
  gl_Position = projectionMatrix * m;
  gl_Position.z -= 0.0003 * gl_Position.w;
}`

const FRAG = /* glsl */ `precision highp float;
uniform vec3 uHazeR;
in vec2 vAt;
in vec2 vQ;
in float vDist;
in float vA;
out vec4 frag;
void main() {
  // 灯りの輪。まん中は塗り、外は網点がだんだん小さくなって消える
  float r = length(vQ);
  if (r > 1.0) discard;
  float tone = 1.0 - smoothstep(0.12, 1.0, r);
  vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * vAt / 0.085;
  float w = max(fwidth(g.x), fwidth(g.y)) * 0.7;
  float dots = 1.0 - smoothstep(-w, w, length(fract(g) - 0.5) - sqrt(tone) * 0.74);
  // 遠くでは点が混ざって、ただの淡い色になる
  float a = mix(dots, tone, smoothstep(0.35, 0.9, w)) * 0.5 * (0.5 + 0.5 * tone);
  a *= vA * (1.0 - smoothstep(uHazeR.x, uHazeR.y, vDist) * uHazeR.z);
  frag = vec4(1.0, 0.80, 0.36, a);
}`

/** 灯りの輪。[x, 道のり, 半径 (m), 濃さ] */
type Spot = [number, number, number, number]

/** 夜、この紙の前に落ちる灯り。街灯・灯籠・電柱の笠 (柱の左に下がる)・店先 */
export function poolOf({ s, x, z }: CardSpec): Spot[] {
  if (s === 'globelamp') return [[x, z, 1.7, 1]]
  if (s === 'toro') return [[x, z, 1.25, 0.7]]
  if (s === 'pole') return [[x - 0.95, z, 1.8, 1]]
  if (s.startsWith('shop_') && Math.abs(x) < 7)
    return [[x - Math.sign(x) * 1.7, z - 0.4, 2.3, 0.62]]
  return []
}

/** 街灯の足もとに落ちる、灯りの輪 */
export class Pools {
  readonly mesh: Mesh

  constructor(spots: readonly Spot[]) {
    const b = new PlaneGeometry(1, 1)
    const g = new InstancedBufferGeometry()
    g.index = b.index
    g.setAttribute('position', b.getAttribute('position'))
    g.setAttribute(
      'aSpot',
      new InstancedBufferAttribute(new Float32Array(spots.flat()), 4),
    )
    g.instanceCount = spots.length
    this.mesh = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...shared },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: CustomBlending,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as RawShaderMaterial).dispose()
  }
}
