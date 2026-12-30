import {
  BufferAttribute,
  BufferGeometry,
  GLSL3,
  Mesh,
  RawShaderMaterial,
  Vector4,
  type Texture,
} from 'three'
import { texture } from './atlas'
import { shared } from './look'
import { PATH_GLSL } from './path'
import type { Stage } from './stage'

/** 区間ごとの、地面の紙 */
export interface GroundSpec {
  road: string
  /** 絵 1 枚が覆う長さ (m) */
  roadM: number
  /** 道の端の帯 (どぶ板・敷石) */
  edge: string
  walk: string
  walkM: number
  /** 真ん中の電車の道。0 = なし */
  rail: number
  /** 左の岸。これより左は水 */
  bank: number
  /** 橋になっている所 [始まり, 終わり] */
  bridge: [number, number]
  /** 線路が横切る所 (4 つまで、手前から) */
  cross?: readonly number[]
  /** 岸の石垣が、川へ丸くせり出す所。柳の根もと。はじめの z と、くり返す間 (m) */
  nook?: readonly [number, number]
}

/** 石垣のせり出し。道に沿った長さの半分・川への出・見える深さ (m) */
const NOOK = { half: 1.7, out: 1.4, deep: 1.2 }

const VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position; // x, 0, d
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
${PATH_GLSL}
out vec2 vAt;
out vec2 vDown; // 目から見て、道より 1 m 下がるあいだに、奥へ進む分 (横, 道のり)
out float vDist;
void main() {
  float d = position.z;
  vAt = vec2(position.x, d + uDist);
  vec3 at = onPath(position.x, 0.0, d);
  vec3 eye = -(transpose(mat3(viewMatrix)) * viewMatrix[3].xyz);
  vDown = vec2(at.x - eye.x, eye.z - at.z) / max(0.5, eye.y - at.y);
  vec4 mv = viewMatrix * vec4(at, 1.0);
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`

const FRAG = /* glsl */ `precision highp float;
uniform sampler2D tRoad;
uniform sampler2D tEdge;
uniform sampler2D tWalk;
uniform sampler2D tDeck;
uniform sampler2D tSetts;
uniform sampler2D tShade;
uniform sampler2D tMirror;
uniform sampler2D tGlow;
uniform vec2 uRes;
uniform vec3 uGround;
uniform vec3 uHaze;
uniform vec3 uHazeR;
uniform vec3 uShadow;
uniform float uShadowA;
uniform float uWet;
uniform float uTime;
uniform vec4 uSize;   // 道 1 枚の m, 歩道 1 枚の m, 電車の道, 左の岸
uniform vec2 uBridge;
uniform vec4 uCross;  // 横切る線路。手前から。ない所は -999
uniform vec2 uNook;   // 岸のせり出し。はじめの z と、間。間が 0 なら、ない
in vec2 vAt;
in vec2 vDown;
in float vDist;
out vec4 frag;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// 遠くでも太さが保たれ、ちらつかない線
float ink(float x, float a, float w) {
  float f = fwidth(x);
  float hw = max(w * 0.5, f * 0.5);
  float k = min(1.0, w / max(f, 1e-5));
  return (1.0 - smoothstep(hw - f * 0.5, hw + f * 0.5, abs(x - a))) * k;
}
const vec2 NOOK = vec2(${NOOK.out.toFixed(2)}, ${NOOK.half.toFixed(2)});
bool bridged(float z) { return z > uBridge.x - 4.0 && z < uBridge.y + 4.0; }
// 岸のふちからの遠さ (m)。陸が +
float landAt(vec2 at) {
  float d = at.x - uSize.w;
  if (uNook.y <= 0.0) return d;
  float k = mod(at.y - uNook.x + uNook.y * 0.5, uNook.y) - uNook.y * 0.5;
  return bridged(at.y - k) ? d : max(d, (1.0 - length(vec2(d, k) / NOOK)) * NOOK.x);
}
// せり出しの、手前を向いた石垣。道の高さの面に、目から見えるとおりに写す。返すのは、道からの深さ (当たらなければ負)
float wallAt(vec2 at, out vec2 q) {
  if (uNook.y <= 0.0 || at.x < uSize.w - NOOK.x) return -1.0;
  float z = uNook.x + ceil((at.y - NOOK.y - uNook.x) / uNook.y) * uNook.y;
  if (z < uNook.x || bridged(z)) return -1.0;
  vec2 a = (at - vec2(uSize.w, z)) / NOOK, b = vDown / NOOK;
  float A = dot(b, b), B = dot(a, b), D = B * B - A * (dot(a, a) - 1.0);
  if (D < 0.0) return -1.0;
  float h = (-B - sqrt(D)) / A;
  q = at + vDown * h;
  return h;
}
void main() {
  float x = vAt.x;
  float ax = abs(x);
  bool deck = vAt.y > uBridge.x && vAt.y < uBridge.y;
  float land = landAt(vAt);
  if (land < 0.0 && !deck) {
    vec2 q;
    float h = wallAt(vAt, q);
    // 水ぎわは、波のぶん、ゆるく上下する
    float low = ${NOOK.deep.toFixed(2)} + 0.05 * sin(q.y * 3.1 + q.x * 2.0);
    if (h < 0.0 || h > low) discard;
    // 布積みの石。1 つずつ、少し色がちがう
    float turn = atan(mod(q.y - uNook.x + uNook.y * 0.5, uNook.y) - uNook.y * 0.5, uSize.w - q.x);
    float row = floor(h / 0.32);
    vec2 s = vec2(turn * 2.4 + row * 0.47, h / 0.32);
    vec2 gap = 0.5 - abs(fract(s) - 0.5);
    vec3 c = vec3(0.58, 0.54, 0.53) * (0.82 + 0.26 * hash(floor(s))) * (0.8 + 0.4 * texture(tSetts, s * 0.4).g);
    c = mix(c, vec3(0.13, 0.15, 0.22), max(max(ink(gap.x, 0.0, 0.07), ink(gap.y, 0.0, 0.1)), max(ink(h, 0.0, 0.14), ink(h, low - 0.09, 0.05))));
    c = mix(c, vec3(0.97, 0.9, 0.74), ink(h, low - 0.02, 0.06) * 0.8) * uGround;
    frag = vec4(mix(c, uHaze, smoothstep(uHazeR.x, uHazeR.y, vDist) * uHazeR.z), 1.0);
    return;
  }
  if (deck && ax > 4.3) discard;
  // 手前ではくっきり、奥では点がちらつかないように
  float soft = mix(0.2, 1.1, smoothstep(5.0, 14.0, vDist));
  vec2 at = vec2(x, vAt.y) / uSize.x + 0.5;
  vec3 road = texture(tRoad, at, soft).rgb;
  // 細かい模様の道は、くり返しが目につく。ずらしたもう 1 枚を、大きなむらで継ぐ
  if (uSize.x < 4.0) {
    float k = smoothstep(0.44, 0.56, noise(vAt * vec2(0.5, 0.31) + 7.0));
    road = mix(road, texture(tRoad, at * vec2(-1.0, 1.0) + vec2(0.31, 0.47), soft).rgb, k);
  }
  // 同じ模様の繰り返しが見えないよう、大きなむらを重ねる
  road *= 0.93 + 0.14 * noise(vAt * vec2(0.35, 0.16));
  float steel = 0.0;
  float lane = 1e3;
  if (uSize.z > 0.0) {
    // 真ん中の線路。最後の四つ角で、横の通りへ曲がっていく
    float R = 7.0;
    float c0 = uCross.w - R;
    float off = ax;
    if (vAt.y > c0) off = x < R && vAt.y < uCross.w + 1.42 ? abs(R - length(vec2(x - R, vAt.y - c0))) : 50.0;
    vec3 s = texture(tSetts, vec2(x, vAt.y) / 3.2, 0.6).rgb;
    road = mix(road, s, 1.0 - smoothstep(1.32, 1.36, off));
    road = mix(road, road * 0.55, ink(off, 0.60, 0.05) + ink(off, 0.72, 0.05));
    steel = ink(off, 0.66, 0.066);
  }
  // 横切る線路
  if (uCross.w > 0.0) {
    vec4 l4 = abs(vAt.y - uCross);
    lane = min(min(l4.x, l4.y), min(l4.z, l4.w));
    vec3 s = texture(tSetts, vec2(x, vAt.y) / 3.2, 0.6).rgb;
    road = mix(road, s, 1.0 - smoothstep(1.32, 1.36, lane));
    road = mix(road, road * 0.55, ink(lane, 0.60, 0.05) + ink(lane, 0.72, 0.05));
    steel = max(steel, ink(lane, 0.66, 0.066));
  }
  // 横道の所では、端も歩道も切れる
  float side = smoothstep(2.58, 2.62, lane);
  vec3 walk = texture(tWalk, vec2(x, vAt.y) / uSize.y, 0.9).rgb;
  vec3 edge = texture(tEdge, vec2((ax - 2.78) / 0.74, vAt.y / 0.74 / 1.0)).rgb;
  float e0 = smoothstep(2.78 - 0.01, 2.78 + 0.01, ax) * side;
  float e1 = smoothstep(3.3 - 0.01, 3.3 + 0.01, ax) * side;
  vec3 c = mix(road, edge, e0);
  c = mix(c, walk, e1);
  // 段差のきわの影と、墨の線
  c *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.22, abs(ax - 3.36))) * step(3.3, ax) * side;
  float fade = 1.0 - smoothstep(34.0, 90.0, vDist);
  c = mix(c, vec3(0.13, 0.15, 0.22), (ink(ax, 2.78, 0.02) + ink(ax, 3.3, 0.03)) * fade * 0.85 * side);
  if (uCross.w > 0.0) c = mix(c, vec3(0.13, 0.15, 0.22), ink(lane, 2.6, 0.03) * step(2.78, ax) * fade * 0.85);
  if (deck) {
    c = texture(tDeck, vec2(x / 3.4 + 0.5, vAt.y / 3.4)).rgb;
    c = mix(c, vec3(0.13, 0.15, 0.22), ink(ax, 4.2, 0.12));
    // 橋のとば口。石の敷居と、鉄の帯
    float sill = min(vAt.y - uBridge.x, uBridge.y - vAt.y);
    vec3 st = texture(tSetts, vec2(x / 1.9, vAt.y / 1.1)).rgb * vec3(0.98, 0.95, 0.9);
    c = mix(st, c, step(0.62, sill));
    c = mix(c, vec3(0.13, 0.15, 0.22), max(ink(sill, 0.62, 0.05), ink(sill, 0.02, 0.05)) * 0.9);
    c = mix(c, vec3(0.24, 0.24, 0.27), smoothstep(0.80, 0.82, sill) * (1.0 - smoothstep(0.94, 0.96, sill)));
  }
  if (uSize.w > -50.0 && !deck) c = mix(c, vec3(0.13, 0.15, 0.22), ink(land, 0.05, 0.1));
  vec2 scr = gl_FragCoord.xy / uRes;
  // 影のふちは、少しにじむ。遠くほど細かいので、にじみも小さく
  vec2 sp = vec2(1.0, 0.8) * clamp(14.0 / vDist, 0.6, 2.6) * 1.4 / uRes;
  float s = texture(tShade, scr).r * 0.28 + (texture(tShade, scr + sp * vec2(1.0, 0.5)).r + texture(tShade, scr + sp * vec2(-0.5, 1.0)).r + texture(tShade, scr - sp * vec2(1.0, 0.5)).r + texture(tShade, scr - sp * vec2(-0.5, 1.0)).r) * 0.18;
  // 着いている所の、濃い影
  c = mix(c, c * uShadow * 0.9 + 0.02, texture(tShade, scr).g * 0.62);
  c *= uGround;
  c = mix(c, c * uShadow * 1.35, s * uShadowA * 1.6);
  c = mix(c, uHaze * 1.5, steel * 0.75);
  if (uWet > 0.01) {
    // 濡れた路面。版画の雨夜のように、灯りの 1 つずつが、手前へ伸びる 1 本の舌になる。
    // ふちは、水のゆらぎで波うち、濃い所と薄い所の 2 色で刷る
    float near = clamp(9.0 / vDist, 0.1, 1.6);
    float wave = noise(vec2(x * 0.45, vAt.y * 1.5 + uTime * 0.3)) - 0.5 + (noise(vec2(x * 1.2 + 9.0, vAt.y * 3.7 - uTime * 0.4)) - 0.5) * 0.35;
    vec2 at = scr + vec2(wave * 0.034 * near / max(1.0, uRes.x / uRes.y * 1.4), 0.0);
    vec3 m = texture(tMirror, at).rgb;
    vec4 g = texture(tGlow, at);
    vec3 streak = g.rgb / max(g.a, 1e-3);
    float most = g.a;
    // 映りこみの中の窓は、桟が残ると煉瓦に見える。灯りは舌のほうに任せて、ここでは沈める
    float hi = max(m.r, max(m.g, m.b)), lo = min(m.r, min(m.g, m.b));
    m = mix(m, vec3(dot(m, vec3(0.3, 0.5, 0.2))) * vec3(0.5, 0.56, 0.72), smoothstep(0.42, 0.7, hi) * smoothstep(0.2, 0.42, hi - lo));
    // 切り抜きの白いふちも、水の中では目立たせない
    m *= 1.0 - 0.4 * smoothstep(0.5, 0.8, lo);
    // さざ波の切れ目。道いっぱいには通らず、短く
    float sl = vAt.y * 1.25 + noise(vec2(x * 0.7, vAt.y * 0.4)) * 2.2;
    float fine = fwidth(sl);
    float gate = smoothstep(0.42, 0.56, noise(vec2(x * 1.1 + 4.0, floor(sl) * 7.3)));
    float cut = (1.0 - smoothstep(0.05, 0.05 + fine * 1.5, abs(fract(sl) - 0.5))) * gate * (1.0 - smoothstep(0.12, 0.4, fine));
    // 舌の先は、すじごとに長さを変える。看板の幅のまま、まっすぐに切れると、四角い板に見える
    most -= 0.5 * (1.0 - most) * noise(vec2(x * 7.0 + 3.0, vAt.y * 0.35));
    float aa = fwidth(most) * 0.7 + 0.012;
    float pale = smoothstep(0.2 - aa, 0.2 + aa, most), core = smoothstep(0.5 - aa, 0.5 + aa, most);
    float fres = smoothstep(2.0, 30.0, vDist);
    // 空の明るみを映して、手前ほど濃い藍に
    vec3 sheen = mix(uGround * vec3(0.52, 0.6, 0.74), uHaze, 0.16 + 0.5 * fres);
    float pool = smoothstep(0.4, 0.62, noise(vAt * vec2(0.8, 0.34)) * 0.7 + noise(vAt * vec2(2.4, 1.1)) * 0.3);
    c = mix(c * 1.3, sheen, uWet * mix(0.34, 0.56, pool));
    c = mix(c, m, uWet * mix(0.16, 0.62, fres) * mix(0.8, 1.0, pool) * (1.0 - e1 * 0.4));
    // 薄い所は、焦げた橙。濃い所は、灯りの色のまま。藍と黄を混ぜると、にごる
    vec3 dye = mix(streak * vec3(0.8, 0.56, 0.44), streak * vec3(1.0, 0.9, 0.72), core);
    c = mix(c, dye, uWet * pale * (1.0 - cut * 0.8) * mix(0.42, 0.66, core) * mix(1.0, 0.72, fres) * mix(0.25, 1.0, smoothstep(1.0, 2.6, ax)) * (1.0 - e1 * 0.25));
    // 雨の輪
    vec2 cell = vAt * 2.6;
    vec2 id = floor(cell);
    float h0 = hash(id);
    float life = fract(uTime * (1.3 + h0) + h0 * 7.0);
    vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) * 0.5 + 0.25;
    float rr = length((fract(cell) - o));
    float ring = ink(rr, life * 0.26, 0.022) * (1.0 - life) * step(0.35, h0);
    c += vec3(0.5, 0.58, 0.7) * ring * uWet * (1.0 - smoothstep(6.0, 16.0, vDist));
  }
  float h = smoothstep(uHazeR.x, uHazeR.y, vDist) * uHazeR.z;
  frag = vec4(mix(c, uHaze, h), 1.0);
}`

/** 道と歩道。道のりに沿って曲がる 1 枚の紙 */
export class Ground {
  readonly mesh: Mesh
  readonly mat: RawShaderMaterial

  constructor(stage: Stage) {
    const xs = [-60, -30, -14, -8, -5, -3, -1.5, 0, 1.5, 3, 5, 8, 14, 30, 60]
    const ds: number[] = []
    for (let d = -12; d <= 148; d += d < 40 ? 1.25 : 2.5) ds.push(d)
    const pos = new Float32Array(xs.length * ds.length * 3)
    let k = 0
    for (const d of ds) for (const x of xs) pos.set([x, 0, d], 3 * k++)
    const idx: number[] = []
    for (let j = 0; j < ds.length - 1; j++)
      for (let i = 0; i < xs.length - 1; i++) {
        const a = j * xs.length + i
        idx.push(a, a + 1, a + xs.length, a + xs.length, a + 1, a + xs.length + 1)
      }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setIndex(idx)
    const none = { value: null as Texture | null }
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        ...shared,
        tRoad: { ...none },
        tEdge: { ...none },
        tWalk: { ...none },
        tDeck: { ...none },
        tSetts: { ...none },
        tShade: { value: stage.shadeRT.texture },
        tMirror: { value: stage.mirrorRT.texture },
        tGlow: { value: stage.glowRT.texture },
        uRes: { value: stage.size },
        uSize: { value: { x: 6, y: 4, z: 0, w: -60 } },
        uBridge: { value: { x: 1e6, y: 1e6 } },
        uCross: { value: new Vector4(-999, -999, -999, -999) },
        uNook: { value: { x: 0, y: 0 } },
      },
    })
    this.mesh = new Mesh(g, this.mat)
    this.mesh.frustumCulled = false
  }

  set(s: GroundSpec): void {
    const u = this.mat.uniforms
    u.tRoad.value = texture(s.road)
    u.tEdge.value = texture(s.edge)
    u.tWalk.value = texture(s.walk)
    u.tDeck.value = texture('t_planks')
    u.tSetts.value = texture('t_setts')
    u.uSize.value = { x: s.roadM, y: s.walkM, z: s.rail, w: s.bank }
    u.uBridge.value = { x: s.bridge[0], y: s.bridge[1] }
    u.uNook.value = { x: s.nook?.[0] ?? 0, y: s.nook?.[1] ?? 0 }
    // 真ん中の線路は、最後の四つ角で曲がるので、w をいちばん奥にする
    const c = [-999, -999, -999, -999, ...(s.cross ?? [])].slice(-4)
    u.uCross.value.set(c[0], c[1], c[2], c[3])
  }
}
