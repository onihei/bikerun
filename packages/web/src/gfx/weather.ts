import {
  AddEquation,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  Float32BufferAttribute,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RawShaderMaterial,
  SrcAlphaFactor,
  Vector3,
  Vector4,
} from 'three'
import { sprite, texture } from './atlas'
import { PAPER_FRAG } from './cards'
import { shared } from './look'
import { PATH_GLSL } from './path'
import type { Stage } from './stage'

function scatter(n: number, seed = 5): Float32Array {
  const a = new Float32Array(n * 4)
  let s = seed
  for (let i = 0; i < a.length; i++) {
    s = (s * 16807) % 2147483647
    a[i] = s / 2147483647
  }
  return a
}

function instanced(n: number): InstancedBufferGeometry {
  const b = new PlaneGeometry(1, 1)
  const g = new InstancedBufferGeometry()
  g.index = b.index
  g.setAttribute('position', b.getAttribute('position'))
  g.setAttribute('uv', b.getAttribute('uv'))
  g.setAttribute('aRnd', new InstancedBufferAttribute(scatter(n), 4))
  g.instanceCount = n
  return g
}

const RAIN_VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec4 aRnd;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uEye;
uniform float uTime;
uniform float uRun;
uniform vec2 uRes;
out float vA;
void main() {
  // 手前・中ほど・奥の 3 層。奥ほど細かく、たくさん
  float deep = aRnd.w < 0.12 ? 0.0 : aRnd.w < 0.45 ? 1.0 : 2.0;
  vec3 box = deep < 0.5 ? vec3(7.0, 8.0, 7.0) : deep < 1.5 ? vec3(13.0, 11.0, 16.0) : vec3(34.0, 20.0, 34.0);
  float fall = 15.0 + fract(aRnd.w * 37.0) * 4.0;
  vec3 p = aRnd.xyz * box;
  p.y -= uTime * fall;
  p.x -= uTime * 2.6;
  p.z += uRun;
  p = mod(p - vec3(0.0), box);
  p += vec3(uEye.x - box.x * 0.5, uEye.y - box.y * 0.56, uEye.z - box.z + 0.5);
  float len = 0.42 + fract(aRnd.w * 61.0) * 0.5 + deep * 0.22;
  vec3 dir = normalize(vec3(-2.6, -fall, 3.0));
  vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(p + dir * len, 1.0);
  if (a.w < 0.4 || b.w < 0.4) { gl_Position = vec4(2.0); return; }
  vec2 t = normalize((b.xy / b.w - a.xy / a.w) * uRes + vec2(1e-5));
  vec4 q = position.y > 0.0 ? b : a;
  float px = clamp(20.0 / a.w, 0.9, 3.4) * uRes.y / 1700.0;
  q.xy += vec2(-t.y, t.x) * position.x * px * 2.0 * q.w / uRes;
  vA = deep < 0.5 ? 0.5 : deep < 1.5 ? 0.42 : 0.3;
  gl_Position = q;
}`

const RAIN_FRAG = /* glsl */ `precision highp float;
in float vA;
out vec4 frag;
void main() { frag = vec4(0.80, 0.87, 0.96, vA); }`

const FLAKE_VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec4 aRnd;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uEye;
uniform float uTime;
uniform float uRun;
uniform float uWind;
uniform vec4 uKind; // 落ちる速さ, 大きさ, 揺れ, 紙の形 (0 = 三角, 1 = 葉)
out float vL;
out vec2 vP;
out float vR;
void main() {
  vec3 box = vec3(13.0, 9.0, 26.0);
  float fall = uKind.x * (0.7 + 0.6 * aRnd.w);
  vec3 p = aRnd.xyz * box;
  p.y -= uTime * fall;
  p.x += uTime * (0.35 + uWind * 9.0);
  p.z += uRun;
  p = mod(p, box);
  float w = aRnd.w * 6.283;
  p.x += sin(uTime * (1.1 + aRnd.x) + w) * uKind.z;
  p += vec3(uEye.x - box.x * 0.5, uEye.y - 5.0, uEye.z - box.z + 0.4);
  float s = uKind.y * (0.7 + 0.7 * aRnd.y);
  // 雪は、まるく。ほとんどは小さく、たまに大きい
  if (uKind.w < 0.5) s = uKind.y * (0.34 + 0.55 * pow(aRnd.y, 3.0));
  // 葉は、ひらひら裏返りながら落ちる
  float ry = uTime * (2.0 + aRnd.x * 3.0) + w;
  if (uKind.w < 0.5) ry = 0.0;
  float rz = uTime * (1.0 + aRnd.y * 2.0) + w * 2.0;
  vec2 q = position.xy * s;
  q = mat2(cos(rz), -sin(rz), sin(rz), cos(rz)) * q;
  vec3 o = vec3(q.x * cos(ry), q.y, q.x * sin(ry));
  vL = 0.8 + 0.2 * abs(cos(ry));
  vP = position.xy * 2.0;
  vR = aRnd.x;
  vec4 mv = viewMatrix * vec4(p + o, 1.0);
  // 近すぎる紙は出さない。4 つの角をそろえて消すよう、中心で決める
  if (-(viewMatrix * vec4(p, 1.0)).z < 2.2) { gl_Position = vec4(2.0); return; }
  gl_Position = projectionMatrix * mv;
}`

const FLAKE_FRAG = /* glsl */ `precision highp float;
uniform vec4 uKind;
uniform sampler2D tMap;
uniform vec4 uRect;
in float vL;
in vec2 vP;
in float vR;
out vec4 frag;
void main() {
  if (uKind.w < 0.5) {
    // 紙を丸く切った雪。近い物には、下側に淡い藍の網点と、細いふち
    float r = length(vP) / (0.9 + 0.05 * sin(atan(vP.y, vP.x) * 3.0 + vR * 20.0));
    if (r > 1.0) discard;
    float w = fwidth(r);
    float big = 1.0 - smoothstep(0.06, 0.16, w);
    vec3 c = vec3(0.97, 0.985, 1.0);
    vec2 g = fract(mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / 6.0) - 0.5;
    float low = smoothstep(0.1, 0.9, dot(vP, vec2(0.45, -0.8)));
    c = mix(c, vec3(0.66, 0.76, 0.92), step(length(g), low * 0.62) * big);
    c = mix(c, vec3(0.42, 0.52, 0.74), smoothstep(0.86 - w, 0.86 + w, r) * big);
    frag = vec4(c, 1.0);
    return;
  }
  // いちょうの葉。路面の葉と、同じ絵
  vec4 t = texture(tMap, mix(uRect.xy, uRect.zw, vP * 0.5 + 0.5));
  float a = clamp((t.a - 0.5) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
  frag = vec4(t.rgb * vL, a);
}`

/** 雨の線、または紙吹雪 */
export class Weather {
  readonly mesh: Mesh
  private run = 0
  private readonly mat: RawShaderMaterial

  constructor(
    stage: Stage,
    readonly kind: 'rain' | 'snow' | 'leaf',
  ) {
    const rain = kind === 'rain'
    const leaf = kind === 'leaf' ? sprite('d_leaves') : null
    const n = rain ? 1100 : kind === 'snow' ? 1500 : 26
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: rain ? RAIN_VERT : FLAKE_VERT,
      fragmentShader: rain ? RAIN_FRAG : FLAKE_FRAG,
      uniforms: {
        ...shared,
        uEye: { value: new Vector3() },
        uRun: { value: 0 },
        uRes: { value: stage.size },
        uKind: {
          value:
            kind === 'snow'
              ? new Vector4(1.25, 0.075, 0.26, 0)
              : new Vector4(0.7, 0.17, 0.5, 1),
        },
        tMap: { value: leaf ? texture(leaf.page) : null },
        uRect: { value: new Vector4(...(leaf?.uv ?? [0, 0, 1, 1])) },
      },
      transparent: rain,
      depthWrite: !rain,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
      side: DoubleSide,
    })
    this.mesh = new Mesh(instanced(n), this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 20
  }

  update(stage: Stage, moved: number): void {
    this.run += moved
    this.mat.uniforms.uRun.value = this.run
    this.mat.uniforms.uEye.value.copy(stage.camera.position)
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}

/**
 * 川。舞台の「波板」を何枚も立てて重ねる。1 枚ずつ、てっぺんが淡く、足もとが藍へぼける。
 * 奥へ行くほど板を減らし、色は空の照り返しへ寄せる。
 */
const RIVER = {
  /** 水面の高さ、板の間、板の高さ (m) */
  level: -1.62,
  step: 1.15,
  high: 0.62,
  /** 左右に揺れる幅 (m) */
  sway: 0.15,
  /** 向こう岸の地面の高さ (m) */
  bank: -0.84,
}

/** 川の色。空に出ているもの (夕日・月) で変わる */
export interface Tide {
  /** 波の肩に乗る、空の色 */
  glow: Vector3
  /** 遠くの波の、腹と足もと。遠くの水 */
  mid: Vector3
  deep: Vector3
  sea: Vector3
  /** 日や月の真下の帯と、そこに散る切れ端の、ふちと芯 */
  lane: Vector3
  rim: Vector3
  core: Vector3
  /** 手前の波にも、空の色が乗る割合 */
  near: number
}
const v3 = (x: number, y: number, z: number) => new Vector3(x, y, z)
export const TIDES: Record<'sun' | 'moon', Tide> = {
  sun: {
    glow: v3(1, 0.706, 0.412),
    mid: v3(0.86, 0.52, 0.5),
    deep: v3(0.62, 0.42, 0.58),
    sea: v3(0.78, 0.48, 0.5),
    lane: v3(0.98, 0.48, 0.28),
    rim: v3(0.99, 0.36, 0.17),
    core: v3(1, 0.8, 0.42),
    near: 0.34,
  },
  // 夜の刷り色 (藍) が、あとから掛かる。月の光だけは、それを見こんで明るく
  moon: {
    glow: v3(0.95, 1.0, 1.05),
    mid: v3(0.34, 0.52, 0.78),
    deep: v3(0.2, 0.32, 0.6),
    sea: v3(0.3, 0.45, 0.7),
    lane: v3(0.95, 0.98, 0.85),
    rim: v3(1.2, 1.2, 1.0),
    core: v3(1.72, 1.52, 0.92),
    near: 0.16,
  },
}

const RIVER_GLSL = /* glsl */ `
uniform vec3 uGlow;
uniform vec3 uTide[6]; // 遠くの波の腹・足もと、遠くの水、帯、切れ端のふち・芯
uniform float uNear;
uniform vec4 uLane; // 日の方角 (tan), 照り返しの強さ
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float soft1(float x) { float i = floor(x), f = fract(x); return mix(hash1(i), hash1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
const vec3 DEEP = vec3(0.07, 0.19, 0.34);
const vec3 MID = vec3(0.13, 0.40, 0.52);
const vec3 LITE = vec3(0.52, 0.76, 0.74);
const vec3 INKY = vec3(0.07, 0.12, 0.22);
const vec3 PAPER = vec3(0.98, 0.91, 0.76);
// 日の下の、照り返しの帯。奥ほど広く、濃い
float laneOf(float off, float dist) {
  return uLane.y * exp(-pow(off / (1.0 + dist * 0.06), 2.0)) * smoothstep(8.0, 20.0, dist);
}
// 照り返しの、ちぎれた切れ端。両端のとがった、横長の木の葉の形。1 より小さいと中
float dab(float x, float y, float cell, float key, float on) {
  float i = floor(x / cell);
  float r = hash1(i * 1.7 + key), q = hash1(i * 3.1 + key + 5.0);
  if (q > on) return 9.0;
  float u = (fract(x / cell) - 0.5) / mix(0.26, 0.5, r);
  return abs(y) / max(1e-3, 1.0 - u * u) + step(1.0, abs(u)) * 9.0;
}
vec3 sunlit(vec3 c, float d, float w) {
  c = mix(c, uTide[4], 1.0 - smoothstep(1.0 - w, 1.0 + w, d));
  return mix(c, uTide[5], 1.0 - smoothstep(0.42 - w, 0.42 + w, d));
}
// 帯の外にも、手前には、空の色の切れ端が散る
float stray(float dist) { return uNear * 0.75 * (1.0 - smoothstep(14.0, 40.0, dist)); }`

const WAVE_VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position;
in vec4 aRow; // 道のりの z, 段の番号, 位相, 高さの倍率
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
uniform float uTime;
uniform vec4 uBox; // 左端, 右端, 水面の y, 板の高さ
uniform vec4 uLane;
${PATH_GLSL}
out vec2 vAt; // 横 (m), 水面からの高さ (m)
out float vDist;
out float vRow;
out float vTall;
out float vOff;
void main() {
  float d = aRow.x - uDist;
  // 奥ほど、板を間引く。急に消さず、水に沈める
  float k = mod(aRow.y, 4.0);
  float gone = k == 1.0 || k == 3.0 ? smoothstep(15.0, 22.0, d) : k == 2.0 ? smoothstep(32.0, 44.0, d) : smoothstep(70.0, 92.0, d);
  if (d < -9.0 || gone >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float x = mix(uBox.x, uBox.y, position.x + 0.5);
  float h = (position.y + 0.5) * uBox.w;
  float lift = sin(uTime * 1.1 + aRow.z * 1.7) * 0.035 - gone * uBox.w - 0.12;
  vAt = vec2(x, h);
  vRow = aRow.y;
  vTall = aRow.w * (1.0 + 0.5 * smoothstep(16.0, 40.0, d));
  vec3 w = onPath(x, uBox.z + h + lift, d);
  vec3 eye = -(transpose(mat3(viewMatrix)) * viewMatrix[3].xyz);
  vOff = (w.x - eye.x) - uLane.x * (eye.z - w.z);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`

const WAVE_FRAG = /* glsl */ `precision highp float;
uniform float uTime;
in vec2 vAt;
in float vDist;
in float vRow;
in float vTall;
in float vOff;
out vec4 frag;
${PAPER_FRAG}
${RIVER_GLSL}
// てっぺんの形。とがった山と、まるい谷。所々、凪いでいる
float crest(float x) {
  x += 1.5 * soft1(x * 0.31 + vRow * 3.0);
  float a = 1.0 - abs(sin(x * 1.15));
  float b = 1.0 - abs(sin(x * 2.7 + 1.3));
  float calm = 0.3 + 0.7 * soft1(x * 0.35 + vRow * 5.0);
  return 0.2 + vTall * calm * (0.2 * a * a + 0.07 * b * b);
}
void main() {
  float s = hash1(vRow);
  float dir = mod(vRow, 2.0) < 0.5 ? 1.0 : -1.0;
  float x = vAt.x + s * 37.0 + dir * ${RIVER.sway.toFixed(2)} * sin(uTime * 0.9 + s * 6.283);
  float top = crest(x);
  float slope = (crest(x + 0.02) - crest(x - 0.02)) / 0.04;
  float dep = (top - vAt.y) / sqrt(1.0 + slope * slope);
  float w = max(fwidth(vAt.y), 1e-4);
  float a = clamp(dep / w + 0.5, 0.0, 1.0);
  if (a < 0.02) discard;
  float far = smoothstep(12.0, 62.0, vDist);
  float fine = 1.0 - smoothstep(16.0, 34.0, vDist);
  // 上が淡く、足もとが藍。空の照り返しは、奥ほど強い
  vec3 lite = mix(LITE, uGlow * vec3(1.05, 1.0, 1.0), mix(0.14 + uNear, 0.9, far));
  vec3 mid = mix(MID, uTide[0], mix(uNear * 0.6, 0.8, far));
  vec3 deep = mix(DEEP, uTide[1], mix(uNear * 0.3, 0.8, far));
  float g = dep / 0.34;
  vec3 c = mix(lite, mid, smoothstep(0.0, 0.42, g));
  c = mix(c, deep, smoothstep(0.3, 1.0, g));
  // 彫りの線。波の形をなぞって、とぎれとぎれに
  float l1 = 1.0 - smoothstep(0.008, 0.008 + w, abs(dep - 0.105 - 0.02 * sin(x * 1.7)));
  float l2 = 1.0 - smoothstep(0.006, 0.006 + w, abs(dep - 0.185 - 0.03 * sin(x * 1.1 + 2.0)));
  c = mix(c, INKY, l1 * smoothstep(0.38, 0.5, soft1(x * 1.3 + 7.0)) * fine * 0.6);
  c = mix(c, lite, l2 * smoothstep(0.5, 0.62, soft1(x * 0.9 + 21.0)) * fine * 0.7);
  // 日の照り返し。ちぎれた朱と金が、波の肩に乗る
  float lane = laneOf(vOff, vDist);
  c = mix(c, uTide[3], lane * far * 0.55);
  lane = max(lane, stray(vDist));
  if (lane > 0.01) {
    float beat = floor(uTime * 1.5 + s * 9.0);
    c = sunlit(c, dab(x + uTime * 0.12 * dir, (dep - 0.1) / 0.052, 1.3, vRow * 7.0 + beat, lane * 1.15), w / 0.052);
    c = sunlit(c, dab(x * 1.1 - uTime * 0.1 * dir + 0.6, (dep - 0.225) / 0.04, 1.1, vRow * 13.0 + beat + 40.0, lane * 0.8), w / 0.04);
  }
  // 紙の切り口と、墨の輪郭
  float rim = mix(0.026, 0.012, far);
  float ink = smoothstep(rim - w * 0.5, rim + w * 0.5, dep) * (1.0 - smoothstep(rim + 0.014, rim + 0.014 + w, dep));
  c = mix(c, INKY, ink * mix(0.12, 0.85, fine));
  c = mix(mix(PAPER, lite * 1.05, far), c, smoothstep(rim - w * 0.5, rim + w * 0.5, dep));
  frag = vec4(printed(c, vDist * 0.8, 0.0), a);
}`

const WATER_VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position; // 横 0〜1, 0, 道のり
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
uniform vec4 uBox;
uniform vec4 uLane;
${PATH_GLSL}
out vec2 vAt;
out float vDist;
out float vOff;
void main() {
  float d = clamp(position.z - uDist, -14.0, 146.0);
  float x = mix(uBox.x, uBox.y, position.x);
  vAt = vec2(x, position.z);
  vec3 w = onPath(x, uBox.z, d);
  vec3 eye = -(transpose(mat3(viewMatrix)) * viewMatrix[3].xyz);
  vOff = (w.x - eye.x) - uLane.x * (eye.z - w.z);
  vec4 mv = viewMatrix * vec4(w, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`

const WATER_FRAG = /* glsl */ `precision highp float;
uniform float uTime;
uniform vec4 uBox;
in vec2 vAt;
in float vDist;
in float vOff;
out vec4 frag;
${PAPER_FRAG}
${RIVER_GLSL}
void main() {
  // 板のすきまに見える水。藍のぼかしに、細い筋だけ
  float far = smoothstep(12.0, 62.0, vDist);
  vec3 c = mix(DEEP, uTide[2], mix(uNear * 0.3, 0.85, far));
  float row = floor(vAt.y / 0.55);
  float z = fract(vAt.y / 0.55);
  float s = hash1(row + 3.0);
  float x = vAt.x + s * 41.0 + sin(uTime * 0.8 + s * 6.283) * ${RIVER.sway.toFixed(2)};
  float len = soft1(x * 0.8);
  float w = max(fwidth(vAt.y / 0.55), 1e-4);
  float line = (1.0 - smoothstep(0.05, 0.05 + w, abs(z - 0.5 - 0.12 * sin(x * 1.4)))) * smoothstep(0.52, 0.66, len) * (1.0 - smoothstep(0.25, 0.7, w));
  c = mix(c, mix(LITE, uGlow, 0.3 + 0.6 * far), line * 0.6);
  float lane = laneOf(vOff, vDist);
  c = mix(c, uTide[3], lane * far * 0.6);
  lane = max(lane, stray(vDist));
  c = sunlit(c, dab(x, (z - 0.5) / 0.2, 1.3, row * 7.0 + floor(uTime * 1.5 + s * 9.0), lane * 1.1), min(0.6, w / 0.2));
  // 岸のきわは暗く
  c *= 0.6 + 0.4 * smoothstep(0.0, 1.4, abs(uBox.y - vAt.x));
  frag = vec4(printed(c, vDist * 0.8, 0.0), 1.0);
}`

const LAND_FRAG = /* glsl */ `precision highp float;
in vec2 vAt;
in float vDist;
in float vOff;
out vec4 frag;
${PAPER_FRAG}
void main() {
  float n = fract(sin(dot(floor(vAt * vec2(0.7, 2.2)), vec2(12.9898, 78.233))) * 43758.5453);
  frag = vec4(printed(vec3(0.80, 0.64, 0.45) * (0.97 + 0.05 * n), vDist * 0.8, 0.0), 1.0);
}`

/** 川。藍の水と、間をあけて差し込んだ紙の波板 */
export class Waves {
  readonly meshes: Mesh[] = []
  private readonly lane: { value: Vector4 }

  /** sun = 日の方角 (度)。null なら、照り返しは無い。shore = 左の奥に、向こう岸がある */
  constructor(
    z0: number,
    z1: number,
    left: number,
    right: number,
    tide: Tide,
    private readonly sun: number | null,
    shore = false,
  ) {
    const lane = (this.lane = { value: new Vector4(0, sun === null ? 0 : 1, 0, 0) })
    const dye = {
      uGlow: { value: tide.glow },
      uTide: { value: [tide.mid, tide.deep, tide.sea, tide.lane, tide.rim, tide.core] },
      uNear: { value: tide.near },
      uLane: lane,
    }
    // 水面。uBox.y は、いつも岸の側
    const flip = Math.abs(left) < Math.abs(right)
    const xs = [0, 0.4, 0.7, 0.85, 1]
    const pos: number[] = []
    const idx: number[] = []
    let row = 0
    for (let z = z0; z <= z1 + 0.01; z += 2.5) {
      for (const x of xs) pos.push(x, 0, z)
      if (row++ > 0)
        for (let i = 0; i < xs.length - 1; i++) {
          const a = (row - 2) * xs.length + i
          idx.push(a, a + 1, a + xs.length, a + xs.length, a + 1, a + xs.length + 1)
        }
    }
    const wg = new BufferGeometry()
    wg.setAttribute('position', new Float32BufferAttribute(pos, 3))
    wg.setIndex(idx)
    const box = flip
      ? new Vector4(right, left, RIVER.level, 0)
      : new Vector4(left, right, RIVER.level, 0)
    const water = new Mesh(
      wg,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        side: DoubleSide,
        uniforms: {
          ...shared,
          uBox: { value: box },
          ...dye,
        },
      }),
    )
    // 波板。間は、少しだけふぞろいに
    const n = Math.max(1, Math.floor((z1 - z0 - 1.2) / RIVER.step))
    const b = new PlaneGeometry(1, 1)
    const g = new InstancedBufferGeometry()
    g.index = b.index
    g.setAttribute('position', b.getAttribute('position'))
    const rows = new Float32Array(n * 4)
    for (let i = 0; i < n; i++)
      rows.set(
        [
          z0 + 0.8 + (i + ((i * 0.618) % 1) * 0.4) * RIVER.step,
          i,
          (i * 2.399) % 6.283,
          0.75 + ((i * 7) % 5) * 0.14,
        ],
        i * 4,
      )
    g.setAttribute('aRow', new InstancedBufferAttribute(rows, 4))
    g.instanceCount = n
    const waves = new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        alphaToCoverage: true,
        side: DoubleSide,
        uniforms: {
          ...shared,
          uBox: { value: new Vector4(left, right, RIVER.level, RIVER.high) },
          ...dye,
        },
      }),
    )
    this.meshes.push(water, waves)
    if (shore) this.meshes.push(this.land(z0, z1, left))
    for (const m of this.meshes) m.frustumCulled = false
  }

  /** 照り返しを、画面の日の真下へ。turn = カメラの向き (rad、左が正) */
  aim(turn: number): void {
    this.lane.value.x = Math.tan(((this.sun ?? 0) * Math.PI) / 180 - turn)
  }

  /** 向こう岸の土手。石垣の上から奥へ続く、家の建つ地面 */
  private land(z0: number, z1: number, left: number): Mesh {
    const pos: number[] = []
    const idx: number[] = []
    let row = 0
    for (let z = z0; z <= z1 + 0.01; z += 5) {
      pos.push(0, 0, z, 1, 0, z)
      if (row++ > 0)
        idx.push(
          row * 2 - 4,
          row * 2 - 3,
          row * 2 - 2,
          row * 2 - 2,
          row * 2 - 3,
          row * 2 - 1,
        )
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    return new Mesh(
      g,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: WATER_VERT,
        fragmentShader: LAND_FRAG,
        side: DoubleSide,
        uniforms: {
          ...shared,
          uBox: { value: new Vector4(left - 60, left, RIVER.bank, 0) },
          uLane: { value: new Vector4() },
        },
      }),
    )
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose()
      ;(m.material as RawShaderMaterial).dispose()
    }
  }
}

const GUST_VERT = /* glsl */ `precision highp float;
in vec3 position; // x: 尾 -0.5 〜 先 0.5、y: 筆の幅
in float aSlot;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uT;
uniform float uGust;
uniform float uWide;
out vec2 vP;
out float vHalf;
out float vKey;
const float BODY = 0.62;
// 筆の通り道。ゆるく波うつ尾と、くるりと巻いた先
vec2 brush(float u, float len, float big, float turn) {
  float s = min(1.0, u / BODY);
  vec2 p = vec2((s - 1.0) * len, 0.2 * turn * sin(3.6 * s - 2.03));
  if (u > BODY) {
    float k = (u - BODY) / (1.0 - BODY);
    float th = k * 7.2, r = big * (1.0 - 0.74 * k);
    p += vec2(sin(th) * r, (big - cos(th) * r) * turn);
  }
  return p;
}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // 1 本の命は 0.85 秒。同時に見えるのは 3 本まで
  float at = uT / 1.7 - aSlot / 6.0;
  if (at < 0.0) return;
  float life = fract(at) * 2.0;
  if (life >= 1.0) return;
  float key = aSlot * 7.31 + floor(at) * 3.17;
  float a = fract(sin(key * 12.9898) * 43758.5453), b = fract(sin(key * 78.233) * 24634.6345), c = fract(sin(key * 37.719) * 15731.743);
  float u = position.x + 0.5;
  float len = 3.0 + a * 1.8;
  float big = 0.3 + 0.22 * b;
  float turn = c < 0.3 ? -1.0 : 1.0;
  vec2 p = brush(u, len, big, turn);
  vec2 t = normalize(brush(u + 0.004, len, big, turn) - brush(u - 0.004, len, big, turn));
  // 先から引かれ、尾から消える
  float head = smoothstep(0.0, 0.55, life) * 1.12, tail = smoothstep(0.42, 1.0, life) * 1.12;
  float k = clamp((u - BODY) / (1.0 - BODY), 0.0, 1.0);
  float w = 0.105 * smoothstep(0.0, 0.34, u) * (1.0 - 0.62 * k) * smoothstep(0.0, 0.1, head - u) * smoothstep(0.0, 0.16, u - tail) * clamp(abs(uGust) * 1.4, 0.0, 1.0);
  if (w <= 0.0) { vHalf = 0.001; }
  float s = sign(uGust);
  float slot = mod(aSlot * 5.0, 6.0);
  float z = -5.0 - slot * 1.7;
  p += vec2(0.6 + (a - 0.5) * 2.0 * uWide + (life - 0.5) * 3.4, 1.0 + mod(aSlot * 2.0 + floor(aSlot / 3.0), 6.0) * 0.72 + b * 0.4);
  p += vec2(-t.y, t.x) * position.y * 2.0 * w;
  vP = vec2(u, position.y * 2.0);
  vHalf = max(w, 0.001);
  vKey = key;
  gl_Position = projectionMatrix * viewMatrix * vec4(p.x * s, p.y, z, 1.0);
}`

const GUST_FRAG = /* glsl */ `precision highp float;
in vec2 vP;
in float vHalf;
in float vKey;
out vec4 frag;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // 生成りの紙を、筆の形に切った。下半分に網点の影、尾はかすれ、ふちに墨
  float w = fwidth(vP.y);
  float e = abs(vP.y);
  float edge = min(0.6, 0.017 / vHalf);
  float dry = smoothstep(0.42, 0.05, vP.x) * 0.72;
  float n = noise(vec2(vP.x * 7.0, vP.y * 3.5 + vKey * 9.0));
  float a = (1.0 - smoothstep(1.0 - w, 1.0, e)) * smoothstep(dry - 0.08, dry + 0.08, n + 0.12);
  float ink = smoothstep(1.0 - edge - w, 1.0 - edge, e);
  vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * vec2(vP.x * 4.2, vP.y * vHalf) / 0.03;
  float r = 0.62 * smoothstep(0.35, -0.95, vP.y);
  float d = 1.0 - smoothstep(r - 0.12, r + 0.12, length(fract(q) - 0.5) + 0.06);
  vec3 paper = mix(vec3(0.985, 0.94, 0.83), vec3(0.72, 0.75, 0.74), d * 0.75);
  frag = vec4(mix(paper, vec3(0.13, 0.17, 0.28), ink), a);
}`

/** 風。筆の形の紙が、先を巻きながら横切る */
export class WindLines {
  readonly mesh: Mesh
  private t = 0
  private readonly mat: RawShaderMaterial

  constructor() {
    const n = 6
    const b = new PlaneGeometry(1, 1, 72, 1)
    const g = new InstancedBufferGeometry()
    g.index = b.index
    g.setAttribute('position', b.getAttribute('position'))
    g.setAttribute(
      'aSlot',
      new InstancedBufferAttribute(new Float32Array([0, 1, 2, 3, 4, 5]), 1),
    )
    g.instanceCount = n
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: GUST_VERT,
      fragmentShader: GUST_FRAG,
      uniforms: { uT: { value: 0 }, uGust: { value: 0 }, uWide: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: SrcAlphaFactor,
      blendDst: OneMinusSrcAlphaFactor,
    })
    this.mesh = new Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 21
    this.mesh.visible = false
  }

  update(dt: number, wind: number, wide: boolean): void {
    const on = Math.abs(wind) > 0.06
    // 吹きはじめは、いつも 1 本目から
    this.t = on ? this.t + dt : 0
    this.mesh.visible = on
    this.mat.uniforms.uT.value = this.t
    this.mat.uniforms.uGust.value = wind
    this.mat.uniforms.uWide.value = wide ? 4 : 0.8
  }
}
