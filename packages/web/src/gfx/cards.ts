import {
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  MaxEquation,
  Mesh,
  OneFactor,
  PlaneGeometry,
  RawShaderMaterial,
} from 'three'
import { footOf, isLoaded, sprite, texture, type Sprite } from './atlas'
import { shared } from './look'
import { PATH_GLSL } from './path'

/** 紙の表と裏の刷り。どの絵もこれを通る */
export const PAPER_FRAG = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uHaze;
uniform vec3 uHazeR;
uniform float uLamp;
uniform vec4 uWhite;
// 縁をくっきり切る。遠くで縮んでも、はさみの線のまま
float cut(float a) {
  return clamp((a - 0.5) / max(fwidth(a), 0.02) + 0.5, 0.0, 1.0);
}
// 黄色いインクで刷られた窓は、夜になると灯る。橙の網点で刷った肌は、黄みが足りないので、灯らない
float lampOf(vec3 c) {
  return smoothstep(0.62, 0.8, c.r) * smoothstep(0.5, 0.66, c.g) * smoothstep(0.4, 0.52, min(c.r, c.g) - c.b);
}
// tint = 灯る割合。主役を明るくしたあとの色で決めると、電車のクリーム色まで、まだらに灯る
vec3 printed(vec3 c, float dist, float glow, float tint) {
  vec3 dark = c * uInk;
  float lo = min(c.r, min(c.g, c.b));
  dark = mix(dark, uWhite.rgb * min(1.06, dot(c, vec3(0.3, 0.5, 0.2)) * 1.12), smoothstep(0.52, 0.74, lo) * uWhite.a);
  float lamp = tint * uLamp * min(glow, 1.0);
  vec3 lit = mix(dark, c * vec3(1.12, 1.0, 0.78), lamp);
  // 1 を超えた分は、絵ぜんたいが、電球色の灯りの中に入る。2 = 夜の色が、まったく掛からない
  float all = uLamp * clamp(glow - 1.0, 0.0, 1.0) * (1.0 - lamp);
  lit = mix(lit, c * vec3(1.0, 0.92, 0.79), all);
  lamp = max(lamp, all);
  float h = smoothstep(uHazeR.x, uHazeR.y, dist) * uHazeR.z;
  return mix(lit, uHaze, h * (1.0 - lamp * 0.6));
}
vec3 printed(vec3 c, float dist, float glow) { return printed(c, dist, glow, lampOf(c)); }`

/** 足もとの影の、奥行きの半分と、折り返しの台の奥行き (m) */
export const FOOT = { blob: 0.2, tab: 0.2 }

const CARD_VERT = /* glsl */ `precision highp float;
precision highp int;
in vec3 position; // z: 0 = 立っている紙、1 = 折り返しの台、2 = 足もとの影
in vec2 uv;
in vec3 aFoot; // 着いている所のずれ, 幅の半分, 台の有無 (+2 = 大きな紙)
in float aReach; // 芯から、道の側へ出ている幅。0 = よけない
in vec4 aPlace; // x, 高さ, 道のりの z, 向き
in vec4 aSize;  // 幅, 高さ, 起き上がりのずれ, 揺れ
in vec4 aUv;
in vec4 aMisc;  // 位相, 灯り, 明るさ, 影の有無
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDist;
uniform float uTime;
uniform float uWind;
uniform float uBreeze;
uniform vec2 uRise;
uniform float uFar;
uniform vec2 uSun;
uniform float uFlat;
uniform vec2 uEye;
${PATH_GLSL}
out vec2 vUv;
out float vDist;
out float vGlow;
out float vShade;
out float vNear;
out float vTab;
void main() {
  float d = aPlace.z - uDist;
  // 乗り手より手前に来た紙
  vNear = 1.0 - smoothstep(0.1, 1.1, d);
  vTab = 0.0;
  vUv = mix(aUv.xy, aUv.zw, uv);
  vGlow = aMisc.y;
  if (d < -9.0 || d > 138.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  // 乗り手が端へ寄ると、カメラは道ばたの柱や旗のすぐ前を通る。画面をふさがないように、紙のほうが外へよける
  float px = aPlace.x;
  if (aReach > 0.0 && d < 1.6) {
    float s = sign(px);
    px += s * max(0.0, uEye.x * s + uEye.y + aReach - px * s) * smoothstep(1.6, -1.2, d);
  }
  // しかけ絵本。地平線の近くで寝ていた紙が、近づくと起き上がる
  // 家や大きな木は、もっと遠くで起きる。道の先が、がらんとした湖に見えないように
  float big = step(1.5, aFoot.z);
  float t = clamp((uRise.y + aSize.z + uFar * big - d) / (uRise.y - uRise.x), 0.0, 1.0);
  float k = t - 1.0;
  float up = 1.0 + 2.6 * k * k * k + 1.6 * k * k;
  float a = up * 1.5707963;
  if (position.z > 0.5) {
    float co = cos(aPlace.w), si = sin(aPlace.w);
    float hw = aFoot.y;
    float su = aFoot.x, sv = 0.0;
    bool skip = hw <= 0.0 || d > 60.0;
#ifdef SHADE
    if (position.z < 1.5) skip = true;
    su += position.x * 2.0 * (hw * 1.12 + 0.07);
    sv = position.y * ${FOOT.blob.toFixed(2)} + 0.02;
    vUv = vec2(2.5) + vec2(position.x, position.y * 0.5);
#else
    if (position.z > 1.5 || aFoot.z - big * 2.0 < 0.5) skip = true;
    su += position.x * 2.0 * (hw + 0.03) * mix(1.0, 0.86, position.y);
    sv = position.y * ${FOOT.tab.toFixed(2)} * up;
    vUv = vec2(4.5 + position.x, position.y);
#endif
    if (skip) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vTab = hw * 2.0;
    vec4 m = viewMatrix * vec4(onPath(px + su * co - sv * si, 0.012, d - su * si - sv * co), 1.0);
    vDist = -m.z;
    vShade = aMisc.z;
    gl_Position = projectionMatrix * m;
    gl_Position.z -= 0.0004 * gl_Position.w;
    return;
  }
  float v = (position.y + 0.5) * aSize.y;
  float u = position.x * aSize.x;
  float r = v / aSize.y;
#ifndef SHADE
  if (aSize.w < -1.5) {
    // 路面に貼る紙。乗り手を隠さないので、網点で消さない
    vNear = 0.0;
    vec3 q = onPath(px + u * cos(aPlace.w) - (v - aSize.y * 0.5) * sin(aPlace.w), 0.015, d + (v - aSize.y * 0.5) * cos(aPlace.w) + u * sin(aPlace.w));
    vec4 m = viewMatrix * vec4(q, 1.0);
    vDist = -m.z;
    vShade = aMisc.z * uFlat;
    gl_Position = projectionMatrix * m;
    gl_Position.z -= 0.0006 * gl_Position.w;
    return;
  }
#endif
  float bob = 0.0;
  if (aSize.w < 0.0) {
    // 水に浮く紙。波に合わせて、ゆっくり上下して傾く
    bob = sin(uTime * 1.1 + aMisc.x) * 0.09 + u * sin(uTime * 0.8 + aMisc.x * 1.7) * 0.022;
  }
  // 風。根元は動かず、先ほど大きい
  float air = sin(uTime * 1.7 + aMisc.x) + 0.5 * sin(uTime * 3.1 + aMisc.x * 2.3);
  float sway = max(0.0, aSize.w) * r * r * (air * uBreeze + uWind * 3.0);
  u += sway;
  float yaw = aPlace.w;
  float y = v * sin(a) + aPlace.y + bob;
  float lie = v * cos(a);
  vec3 p = onPath(px + u * cos(yaw), y, d - u * sin(yaw) + lie);
#ifdef SHADE
  vec4 g = pathAt(d);
  float hgt = max(0.0, y);
  // 影は、道の曲がりによらず、日や月と反対の向きへ
  p = onPath(px + u * cos(yaw), 0.02, d - u * sin(yaw) + lie) + vec3(hgt * uSun.x, 0.0, hgt * uSun.y);
  if (aMisc.w < 0.5 || aSize.w < -1.5 || d > 70.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
#endif
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDist = -mv.z;
  vShade = aMisc.z * mix(0.86, 1.0, smoothstep(0.0, 0.12, r)) * mix(0.72, 1.0, clamp(up, 0.0, 1.0));
  gl_Position = projectionMatrix * mv;
}`

const CARD_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in float vDist;
in float vGlow;
in float vShade;
in float vNear;
in float vTab;
uniform float uMirror;
uniform vec4 uHero;
uniform float uHeroR;
out vec4 frag;
${PAPER_FRAG}
// 手前に来た木や柱は、主役にかかる所だけ、網点になって透ける
bool hollow() {
  // 透けはじめの、ごく小さな穴は、虫食いに見える。ある程度まで近づいてから、いちどに抜く
  if (vNear < 0.15 || uHeroR < 1.0 || uMirror > 0.5) return false;
  vec2 a = gl_FragCoord.xy - uHero.xy, b = uHero.zw - uHero.xy;
  float r = length(a - b * clamp(dot(a, b) / max(1.0, dot(b, b)), 0.0, 1.0)) / uHeroR;
  float keep = 1.0 - vNear * (1.0 - smoothstep(0.5, 0.78, r));
  vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / (uHeroR * 0.13);
  return length(fract(g) - 0.5) > keep * 0.72;
}
void main() {
  if (hollow()) discard;
  if (vUv.x > 3.5) {
    // 折り返しの台。立て絵を、地面に留めている紙
    vec2 q = vec2(vUv.x - 4.0, vUv.y);
    float m = min(min(q.x, 1.0 - q.x) * vTab, (1.0 - q.y) * ${FOOT.tab.toFixed(2)});
    vec3 t = vec3(0.97, 0.885, 0.72) * mix(0.8, 1.0, smoothstep(0.0, 0.35, q.y));
    t = mix(t, vec3(0.16, 0.17, 0.24), (1.0 - smoothstep(0.007, 0.007 + fwidth(m) * 1.5, m)) * 0.7 * (1.0 - smoothstep(14.0, 30.0, vDist)));
    frag = vec4(printed(t * vShade, vDist, 0.0), 1.0);
    return;
  }
  vec4 c = texture(tMap, vUv);
  float a = cut(c.a);
  if (a < 0.02) discard;
  vec3 col = c.rgb;
  if (gl_FrontFacing == (uMirror > 0.5)) col = vec3(0.86, 0.8, 0.66) * (0.94 + 0.06 * c.r);
  // 灯っている窓や、灯りの中の人まで明るくすると、蛍光色になる
  float tint = lampOf(col);
  col *= mix(vShade, min(vShade, 1.0), max(tint * min(vGlow, 1.0), clamp(vGlow - 1.0, 0.0, 1.0)) * uLamp);
#ifdef SELF
  a *= 1.0 - uMirror;
#endif
  frag = vec4(printed(col, vDist, vGlow, tint), a);
}`

const SHADE_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tMap;
in vec2 vUv;
in float vDist;
in float vGlow;
in float vShade;
out vec4 frag;
void main() {
  if (vUv.x > 1.5) {
    // 足もとの影。日の向きによらず、着いている所だけが暗い
    // 吹き付けのようにぼかすと、刷り物の中で浮くので、ふちは立てておく
    float b = (1.0 - smoothstep(0.66, 0.96, length((vUv - 2.5) * 2.0))) * (1.0 - smoothstep(24.0, 48.0, vDist));
    frag = vec4(0.0, b, 0.0, b);
    return;
  }
  float a = textureLod(tMap, vUv, 2.0).a * (1.0 - smoothstep(34.0, 66.0, vDist));
  frag = vec4(a, 0.0, 0.0, a);
}`

export interface CardSpec {
  s: string
  x: number
  z: number
  y?: number
  yaw?: number
  /** 大きさの倍率 */
  k?: number
  flip?: boolean
  /** 風に揺れる大きさ (先の動き、m)。-1 = 水に浮く、-2 = 路面に貼る */
  sway?: number
  glow?: number
  tone?: number
  shadow?: boolean
  /** 起き上がる所のずれ (m) */
  late?: number
}

/** 紙の台で立てない物。家並み・手すり・石垣・鳥居 */
const BARE =
  /^(shop_|house|yatai|funayado|nagaya|kura|senbei|depart|cinema|kissa|beer|rail|wall|bank|bridge|torii|hinomi|banner)/

/** 遠くからでも見える、大きな紙。先に起き上がる */
const BIG =
  /^(shop_|house|yatai_house|funayado|nagaya|kura|senbei|depart|cinema|kissa|beer|wall|rail|bank|bridge|torii|hinomi|sugi|pine|cherry|willow|tsubaki|pole|citylamp)/

/** 立て絵の足もと。[ずれ, 幅の半分, 台の有無 (+2 = 大きな紙)]。浮いている物・貼った物には、何も付けない */
function footing(c: CardSpec): [number, number, number] {
  const big = BIG.test(c.s) ? 2 : 0
  // 鳥居は、柱が 2 本。1 つの影では、道を横切る黒い線になる
  if (c.y || (c.sway ?? 0) < 0 || c.shadow === false || /^(banner|torii)$/.test(c.s))
    return [0, 0, big]
  const f = footOf(c.s)
  const k = c.k ?? 1
  return [f.x * k * (c.flip ? -1 : 1), f.half * k, big + (BARE.test(c.s) ? 0 : 1)]
}

/** 芯が細くて、上だけ広い物。広い所は、カメラより高い */
const POST = /^(pole|citylamp|globelamp)/
/** カメラが近づいたら、よける幅。家並みと、道をまたぐ物は、よけない */
function reach(c: CardSpec, w: number): number {
  if (BARE.test(c.s) || (c.sway ?? 0) < 0 || Math.abs(c.x) < 1) return 0
  return POST.test(c.s) ? 0.22 : w * 0.45
}

/** 立っている紙 (縦に 8 つ割り)・折り返しの台・足もとの影 */
function sheet(): { pos: Float32Array; uv: Float32Array; idx: number[] } {
  const base = new PlaneGeometry(1, 1, 1, 8)
  const n = base.getAttribute('position').count
  const pos = new Float32Array((n + 8) * 3)
  const uv = new Float32Array((n + 8) * 2)
  pos.set(base.getAttribute('position').array as Float32Array)
  uv.set(base.getAttribute('uv').array as Float32Array)
  const idx = [...(base.index!.array as Uint16Array)]
  pos.set([-0.5, 0, 1, 0.5, 0, 1, -0.5, 1, 1, 0.5, 1, 1], n * 3)
  pos.set([-0.5, -1, 2, 0.5, -1, 2, -0.5, 1, 2, 0.5, 1, 2], (n + 4) * 3)
  for (const o of [n, n + 4]) idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3)
  base.dispose()
  return { pos, uv, idx }
}

let phase = 0

/** 立っている紙。並べたら動かさない */
export class CardField {
  readonly mesh: Mesh
  readonly shadeMesh: Mesh

  constructor(page: string, cards: { spec: CardSpec; sp: Sprite }[]) {
    const n = cards.length
    const base = sheet()
    const g = new InstancedBufferGeometry()
    g.setIndex(base.idx)
    g.setAttribute('position', new BufferAttribute(base.pos, 3))
    g.setAttribute('uv', new BufferAttribute(base.uv, 2))
    const foot = new Float32Array(n * 3)
    const wide = new Float32Array(n)
    const place = new Float32Array(n * 4)
    const size = new Float32Array(n * 4)
    const uv = new Float32Array(n * 4)
    const misc = new Float32Array(n * 4)
    cards.forEach(({ spec: c, sp }, i) => {
      const k = c.k ?? 1
      phase = (phase * 1.37 + 0.71) % 6.283
      place.set([c.x, c.y ?? 0, c.z, c.yaw ?? 0], i * 4)
      size.set([sp.w * k, sp.h * k, c.late ?? ((i * 7) % 11) - 5, c.sway ?? 0], i * 4)
      const [l, b, r, t] = sp.uv
      uv.set(c.flip ? [r, b, l, t] : [l, b, r, t], i * 4)
      misc.set(
        [phase, c.glow ?? 1, c.tone ?? 1, c.shadow === false || c.sway === -2 ? 0 : 1],
        i * 4,
      )
      foot.set(footing(c), i * 3)
      wide[i] = reach(c, sp.w * k)
    })
    g.setAttribute('aFoot', new InstancedBufferAttribute(foot, 3))
    g.setAttribute('aReach', new InstancedBufferAttribute(wide, 1))
    g.setAttribute('aPlace', new InstancedBufferAttribute(place, 4))
    g.setAttribute('aSize', new InstancedBufferAttribute(size, 4))
    g.setAttribute('aUv', new InstancedBufferAttribute(uv, 4))
    g.setAttribute('aMisc', new InstancedBufferAttribute(misc, 4))
    g.instanceCount = n
    const uniforms = { ...shared, tMap: { value: texture(page) } }
    const mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CARD_VERT,
      fragmentShader: CARD_FRAG,
      uniforms,
      side: DoubleSide,
      alphaToCoverage: true,
    })
    const shade = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: CARD_VERT,
      fragmentShader: SHADE_FRAG,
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
    })
    this.mesh = new Mesh(g, mat)
    this.shadeMesh = new Mesh(g, shade)
    this.mesh.frustumCulled = this.shadeMesh.frustumCulled = false
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as RawShaderMaterial).dispose()
    ;(this.shadeMesh.material as RawShaderMaterial).dispose()
  }
}

/** ページごとに分けて、まとめて並べる。まだ届いていないページは、抜いておく */
export function layCards(specs: CardSpec[]): CardField[] {
  const by = new Map<string, { spec: CardSpec; sp: Sprite }[]>()
  for (const spec of specs) {
    const sp = sprite(spec.s)
    const l = by.get(sp.page) ?? []
    l.push({ spec, sp })
    by.set(sp.page, l)
  }
  return [...by]
    .filter(([page]) => isLoaded(page))
    .map(([page, l]) => new CardField(page, l))
}

const QUAD_VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec2 uv;
in vec4 aMisc; // 地面の高さ, 灯り, 明るさ, 影の有無 (2 を足すと、主役の手前で透ける。4 を足すと、影だけ)
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uSun;
uniform float uActor;
out vec2 vUv;
out float vDist;
out float vGlow;
out float vShade;
out float vNear;
out float vTab;
void main() {
  vUv = uv;
  vNear = uv.x < 1.5 && mod(aMisc.w, 4.0) > 1.5 ? smoothstep(-0.2, 0.8, position.z) : 0.0;
  vTab = aMisc.w;
  vec3 p = position;
  // 2 = 足もとの影、4 = 折り返しの台
#ifdef SHADE
  bool skip = uv.x > 3.5 || (uv.x < 1.5 && mod(aMisc.w, 2.0) < 0.5);
  float h = max(0.0, p.y - aMisc.x);
  if (uv.x < 1.5) p = vec3(p.x + h * uSun.x, aMisc.x + 0.02, p.z + h * uSun.y);
#else
  bool skip = (uv.x > 1.5 && uv.x < 3.5) || (uv.x < 1.5 && aMisc.w > 3.5);
#endif
  if (skip) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDist = -mv.z;
  vGlow = aMisc.y;
  vShade = aMisc.z * mix(uActor, 1.0, smoothstep(26.0, 70.0, vDist));
  gl_Position = projectionMatrix * mv;
}`

/** 毎コマ、計算で置きなおす紙 (自転車、物、人、鳥) */
export class QuadBatch {
  readonly mesh: Mesh
  readonly shadeMesh: Mesh
  private readonly pos: Float32Array
  private readonly uv: Float32Array
  private readonly misc: Float32Array
  private readonly g = new InstancedBufferGeometry()
  private n = 0

  constructor(
    page: string,
    readonly max: number,
    onTop = false,
    /** 乗り手。濡れた道の灯りには、数えない */
    self = false,
  ) {
    this.pos = new Float32Array(max * 12)
    this.uv = new Float32Array(max * 8)
    this.misc = new Float32Array(max * 16)
    const idx = new Uint16Array(max * 6)
    for (let i = 0; i < max; i++)
      idx.set(
        [0, 1, 2, 2, 1, 3].map((k) => k + i * 4),
        i * 6,
      )
    const g = this.g
    g.setIndex(new BufferAttribute(idx, 1))
    g.setAttribute(
      'position',
      new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage),
    )
    g.setAttribute('uv', new BufferAttribute(this.uv, 2).setUsage(DynamicDrawUsage))
    g.setAttribute('aMisc', new BufferAttribute(this.misc, 4).setUsage(DynamicDrawUsage))
    g.instanceCount = 1
    const uniforms = { ...shared, tMap: { value: texture(page) } }
    const mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: QUAD_VERT,
      fragmentShader: CARD_FRAG,
      uniforms,
      defines: self ? { SELF: 1 } : {},
      side: DoubleSide,
      alphaToCoverage: true,
      depthTest: !onTop,
    })
    const shade = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: QUAD_VERT,
      fragmentShader: SHADE_FRAG,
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
    })
    this.mesh = new Mesh(g, mat)
    this.shadeMesh = new Mesh(g, shade)
    this.mesh.frustumCulled = this.shadeMesh.frustumCulled = false
  }

  begin(): void {
    this.n = 0
  }

  /**
   * 四隅 (左下・右下・左上・右上) で 1 枚置く
   */
  put(
    sp: Sprite,
    c: ArrayLike<number>,
    ground: number,
    opt: {
      flip?: boolean
      glow?: number
      tone?: number
      shadow?: boolean
      thin?: boolean
      /** 影だけを落とす */
      ghost?: boolean
    } = {},
  ): void {
    if (this.n >= this.max) return
    const i = this.n++
    for (let k = 0; k < 12; k++) this.pos[i * 12 + k] = c[k]
    const [l, b, r, t] = sp.uv
    const L = opt.flip ? r : l
    const R = opt.flip ? l : r
    this.uv.set([L, b, R, b, L, t, R, t], i * 8)
    for (let k = 0; k < 4; k++) {
      const o = i * 16 + k * 4
      this.misc[o] = ground
      this.misc[o + 1] = opt.glow ?? 0
      this.misc[o + 2] = opt.tone ?? 1
      this.misc[o + 3] =
        (opt.shadow === false ? 0 : 1) + (opt.thin ? 2 : 0) + (opt.ghost ? 4 : 0)
    }
  }

  /** 地面の上の 1 枚。at = 2 足もとの影、4 折り返しの台。width は台の幅 (m) */
  lay(at: 2 | 4, c: ArrayLike<number>, ground: number, width: number, tone = 1): void {
    if (this.n >= this.max) return
    const i = this.n++
    for (let k = 0; k < 12; k++) this.pos[i * 12 + k] = c[k]
    this.uv.set(at === 2 ? [2, 2, 3, 2, 2, 3, 3, 3] : [4, 0, 5, 0, 4, 1, 5, 1], i * 8)
    for (let k = 0; k < 4; k++) this.misc.set([ground, 0, tone, width], i * 16 + k * 4)
  }

  end(): void {
    this.g.setDrawRange(0, this.n * 6)
    this.mesh.visible = this.shadeMesh.visible = this.n > 0
    for (const k of ['position', 'uv', 'aMisc']) this.g.getAttribute(k).needsUpdate = true
  }

  dispose(): void {
    this.g.dispose()
    ;(this.mesh.material as RawShaderMaterial).dispose()
    ;(this.shadeMesh.material as RawShaderMaterial).dispose()
  }
}
