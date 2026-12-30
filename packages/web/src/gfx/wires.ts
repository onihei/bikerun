import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  OneMinusSrcAlphaFactor,
  RawShaderMaterial,
  SrcAlphaFactor,
} from 'three'
import { shared } from './look'
import { PATH_GLSL } from './path'
import type { Stage } from './stage'

const VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position; // x, y, 道のりの z
in vec3 aNext;
in vec2 aSide;    // 左右, 太さ (m)
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uRise;
${PATH_GLSL}
out float vA;
out float vDist;
// 柱 (cards.ts) と同じように起き上がる。柱の頭から、線だけが離れて浮かないように
float rise(float d) {
  float k = clamp((uRise.y - d) / (uRise.y - uRise.x), 0.0, 1.0) - 1.0;
  return 1.0 + 2.6 * k * k * k + 1.6 * k * k;
}
vec4 stand(vec3 p) {
  float d = p.z - uDist;
  float a = rise(d) * 1.5707963;
  return projectionMatrix * viewMatrix * vec4(onPath(p.x, p.y * sin(a), d + p.y * cos(a)), 1.0);
}
void main() {
  float d = position.z - uDist;
  float up = clamp((uRise.y - d) / (uRise.y - uRise.x), 0.0, 1.0);
  vec4 a = stand(position);
  vec4 b = stand(aNext);
  // 目のうしろへ回った端は、目の前の面で切る。1 点だけ消すと、画面を横切る線になってしまう
  vA = 0.0;
  vDist = a.w;
  if (a.w < 0.3 && b.w < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (a.w < 0.3) a = mix(a, b, (0.3 - a.w) / (b.w - a.w));
  else if (b.w < 0.3) b = mix(b, a, (0.3 - b.w) / (a.w - b.w));
  vec2 dir = (b.xy / b.w - a.xy / a.w) * uRes;
  dir = normalize(dir + vec2(1e-5));
  // 細くなりすぎたら、太さは保ったまま、うすくする。ちらつかない
  float w = aSide.y * projectionMatrix[1][1] * uRes.y * 0.5 / a.w;
  float px = max(w, 1.5);
  vA = min(1.0, w / px) * (1.0 - smoothstep(45.0, 95.0, d)) * smoothstep(0.02, 0.12, up);
  a.xy += vec2(-dir.y, dir.x) * aSide.x * px * a.w / uRes;
  gl_Position = a;
}`

const FRAG = /* glsl */ `precision highp float;
uniform vec3 uHaze;
uniform vec3 uHazeR;
in float vA;
in float vDist;
out vec4 frag;
void main() {
  float h = smoothstep(uHazeR.x, uHazeR.y, vDist) * uHazeR.z;
  frag = vec4(mix(vec3(0.13, 0.15, 0.22), uHaze, h), vA);
}`

export interface Span {
  a: [number, number, number]
  b: [number, number, number]
  sag: number
  w: number
}

/** 電線。柱から柱へ、たるんで渡る */
export class Wires {
  readonly mesh: Mesh

  constructor(stage: Stage, spans: Span[]) {
    const N = 12
    const pos = new Float32Array(spans.length * (N + 1) * 6)
    const nxt = new Float32Array(spans.length * (N + 1) * 6)
    const side = new Float32Array(spans.length * (N + 1) * 4)
    const idx: number[] = []
    let v = 0
    const at = (s: Span, t: number): [number, number, number] => [
      s.a[0] + (s.b[0] - s.a[0]) * t,
      s.a[1] + (s.b[1] - s.a[1]) * t - s.sag * 4 * t * (1 - t),
      s.a[2] + (s.b[2] - s.a[2]) * t,
    ]
    for (const s of spans)
      for (let i = 0; i <= N; i++) {
        const p = at(s, i / N)
        // 次の点そのもの。目のうしろで切るときに、線分の先として使う
        const q = at(s, (i + 1) / N)
        for (const k of [-1, 1]) {
          pos.set(p, v * 3)
          nxt.set(q, v * 3)
          side.set([k, s.w], v * 2)
          v++
        }
        if (i < N) idx.push(v - 2, v - 1, v, v, v - 1, v + 1)
      }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('aNext', new BufferAttribute(nxt, 3))
    g.setAttribute('aSide', new BufferAttribute(side, 2))
    g.setIndex(idx)
    this.mesh = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { ...shared, uRes: { value: stage.size } },
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    )
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 5
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as RawShaderMaterial).dispose()
  }
}
