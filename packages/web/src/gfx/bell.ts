import {
  CustomBlending,
  GLSL3,
  Mesh,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RawShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  Vector3,
} from 'three'
import type { Leg, Toll } from '../core/course'
import { BELL } from '../core/tuning'
import { sprite } from './atlas'
import type { Bits } from './bits'
import { SkyCards, type SkyCard } from './far'
import { shared } from './look'
import type { Path, PathPoint } from './path'
import { BOUGH } from './props'
import type { Quads } from './quads'
import type { Stage } from './stage'

/**
 * 除夜の鐘。参道の奥の鐘楼から、音の輪がひろがり、道に張り出した杉の枝から、雪がどさっと落ちる。
 * 雪の動きは、鳴ってからの「道のり」で決まる。「おっとっと!」でまわりがゆっくりになれば、雪もゆっくり落ちる
 */

/** 枝。雪の重みで下がっていた角度と、はね上がる速さ・収まり方 */
const LIMB = { ...BOUGH, hang: -0.1, spring: 13, calm: 4.2 }
/** 鳴ってから雪が離れるまでの秒。離れた雪は、BELL.lead − BELL.land で道に着く */
const LOOSE = 0.3
/** 転んだ人と自転車の、すぐ向こう (m)。山は、ここより手前に残らない */
const SEAT = 1.3
/** 枝の絵の、幹に付いている所 (左から・下から) */
const ROOT = { bough_a: [0.02, 0.6], bough_b: [0.02, 0.32] } as const
/**
 * 奥にそびえるお寺の山と、てっぺんの鐘楼。方位と、出発・お寺の前での大きさ (度)。
 * on = 鐘楼の裾が掛かる、山の高さの割合、peak = 山のてっぺんの、まん中からのずれ (山の幅に対する割合)
 */
const HILL = {
  az: 11.5,
  hill: [10.5, 15.5],
  tower: [5, 7.6],
  foot: -0.4,
  on: 0.75,
  peak: -0.142,
} as const
/** 鐘楼の裾に掛かる雲。鐘楼の高さを 1 として、まん中からのずれと、雲の高さ */
const MIST = [
  { side: -0.24, up: -0.47, tall: 0.24 },
  { side: 0.27, up: -0.5, tall: 0.27 },
] as const
/** 音の輪が、ひろがりきるまでの秒と、大きさ (画面の高さの半分を 1 として) */
const RING = { secs: 2, wide: 1.5 }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
const atan = (v: number) => (Math.atan(v) * 180) / Math.PI

const RING_VERT = /* glsl */ `precision highp float;
in vec3 position;
uniform vec2 uAt; // 鐘の所 (画面の高さの半分を 1 として、y は地平線から)
uniform float uR;
uniform float uHorizon;
uniform float uAspect;
out vec2 vP;
void main() {
  vP = position.xy * 2.0 * (uR + 0.1);
  gl_Position = vec4((uAt.x + vP.x) / uAspect, uHorizon + uAt.y + vP.y, 0.9998, 1.0);
}`

const RING_FRAG = /* glsl */ `precision highp float;
uniform float uR;
uniform float uFade;
uniform float uCell;
in vec2 vP;
out vec4 frag;
void main() {
  float d = length(vP);
  float a = 0.0;
  // 三重の輪。うしろほど細く、うすい
  for (int i = 0; i < 3; i++) {
    float f = float(i);
    float r = uR - f * 0.085;
    if (r < 0.03) continue;
    a = max(a, (1.0 - smoothstep(0.35, 1.0, abs(d - r) / (0.021 - 0.005 * f))) * (1.0 - 0.27 * f));
  }
  a *= uFade;
  // 網点で刷る
  vec2 g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / uCell;
  if (length(fract(g) - 0.5) > a * 0.76) discard;
  frag = vec4(0.97, 0.9, 0.72, 0.92);
}`

export class Bell {
  readonly meshes: Mesh[] = []
  private readonly rings: Mesh[] = []
  private readonly cards: SkyCard[] = [
    { s: 'oyama', az: 0, el: 0, size: 1, haze: 0.34, tone: 0.72 },
    { s: 'shoro_a', az: 0, el: 0, size: 1, haze: 0.08, tone: 0.4 },
    { s: 'shoro_b', az: 0, el: 0, size: 1, haze: 0.08, tone: 0.4 },
    // 鐘楼の絵は、裾がまっすぐ切れている。たなびく雲で隠す
    { s: 'cloud_yuki1', az: 0, el: 0, size: 1, haze: 0.12, tone: 0.6 },
    { s: 'cloud_yuki2', az: 0, el: 0, size: 1, haze: 0.12, tone: 0.6 },
  ]
  private readonly tower: SkyCards
  /** 鐘ごとの、鳴ってからの秒 (実時間)。負なら、まだ */
  private readonly since: number[]
  /** 雪の粉を降らせた枝 */
  private readonly dusted = new Set<number>()
  /** 転んだときに、向こうへ押しやる山か (偽なら、しぼむ) */
  private readonly shove = new Map<number, boolean>()
  private readonly pt: PathPoint = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly v = new Vector3()
  private readonly c = new Float32Array(12)
  private readonly tolls: readonly Toll[]
  private readonly speed: number
  private readonly length: number

  constructor(leg: Leg) {
    this.tolls = leg.tolls
    this.speed = leg.spec.speed
    this.length = leg.spec.length
    this.since = leg.tolls.map(() => -1)
    this.tower = new SkyCards(this.cards)
    this.tower.meshes.forEach((m, i) => {
      m.renderOrder = -8.9 + i * 0.01
      this.meshes.push(m)
    })
    for (let i = 0; i < leg.tolls.length; i++) {
      const m = new Mesh(
        new PlaneGeometry(1, 1),
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: RING_VERT,
          fragmentShader: RING_FRAG,
          depthWrite: false,
          depthTest: false,
          blending: CustomBlending,
          blendSrc: SrcAlphaFactor,
          blendDst: OneMinusSrcAlphaFactor,
          uniforms: {
            uAt: { value: new Vector2() },
            uR: { value: 0 },
            uFade: { value: 0 },
            uCell: { value: 5 },
            uHorizon: { value: 0 },
            uAspect: { value: 1 },
          },
        }),
      )
      m.frustumCulled = false
      m.renderOrder = -8.95
      m.visible = false
      this.rings.push(m)
      this.meshes.push(m)
    }
  }

  reset(): void {
    this.since.fill(-1)
    this.dusted.clear()
    this.shove.clear()
  }

  toll(i: number): void {
    this.since[i] = 0
  }

  /** 奥の鐘楼と、音の輪 */
  far(stage: Stage, horizon: number, yaw: number, dt: number, dist: number): void {
    const p = clamp(dist / this.length, 0, 1)
    let last = 9
    this.since.forEach((t, i) => {
      if (t >= 0) last = Math.min(last, (this.since[i] = t + dt))
    })
    // 撞いた瞬間は、鐘が傾く。すぐに、つぎの撞木を引く
    const hit = last < 0.55
    // 近づくにつれて、山も鐘楼も大きくなる。画面の上の長さ (正接) で積み上げる
    const [hill, pulled, struck, ...mist] = this.cards
    const base = tan(HILL.foot)
    const h = 2 * tan(mix(HILL.hill[0], HILL.hill[1], p) / 2)
    const th =
      2 * tan(mix(HILL.tower[0], HILL.tower[1], p) / 2) * (1 + 0.05 * Math.exp(-last * 7))
    const x = tan(HILL.az)
    const y = base + h * HILL.on + th / 2
    const hillW = (h * sprite('oyama').w) / sprite('oyama').h
    hill.az = atan(x - hillW * HILL.peak)
    hill.el = atan(base + h / 2)
    hill.size = 2 * atan(h / 2)
    for (const c of [pulled, struck]) {
      c.az = HILL.az
      c.el = atan(y)
      c.size = 2 * atan(th / 2)
    }
    mist.forEach((c, i) => {
      const { side, up, tall } = MIST[i]
      c.az = atan(x + th * side)
      c.el = atan(y + th * up)
      c.size = 2 * atan((th * tall) / 2)
    })
    this.tower.update(stage, horizon, yaw, shared.uTime.value)
    this.tower.meshes[1].visible = !hit
    this.tower.meshes[2].visible = hit
    const half = tan(stage.camera.fov / 2)
    const at = tan(HILL.az - (yaw * 180) / Math.PI)
    this.rings.forEach((m, i) => {
      const t = this.since[i]
      m.visible = t >= 0 && t < RING.secs
      if (!m.visible) return
      const u = (m.material as RawShaderMaterial).uniforms
      const k = t / RING.secs
      // 鐘は、絵の左寄りの、まん中あたり
      u.uAt.value.set((at - th * 0.13) / half, (y - th * 0.02) / half)
      u.uR.value = RING.wide * (1 - (1 - k) ** 1.7) + 0.04
      u.uFade.value = (1 - k) ** 0.8
      u.uCell.value = stage.size.y / 190
      u.uHorizon.value = horizon
      u.uAspect.value = stage.camera.aspect
    })
  }

  /** 枝と、落ちる雪と、積もった山。struck = つっこんだ所 (横の位置)。fallT = 転んでからの秒 (転んでいなければ負) */
  draw(
    q: Quads,
    path: Path,
    dist: number,
    time: number,
    bits: Bits,
    struck: (id: number) => { x: number; t: number } | undefined,
    fallT: number,
  ): void {
    const fall = BELL.lead - BELL.land - LOOSE
    this.tolls.forEach(({ id, z, side }, i) => {
      const d = z - dist
      if (d < -8 || d > 84) return
      // 鳴ってからの秒。道のりで数える
      const u = BELL.lead - d / this.speed
      const off = u - LOOSE
      // ---- 枝
      const tremble = off < 0 ? smooth(0, LOOSE, u) * Math.sin(time * 62) * 0.018 : 0
      const sway = Math.sin(time * 1.3 + i * 2) * 0.008
      const tilt =
        off < 0
          ? tremble + sway
          : LIMB.hang * Math.exp(-LIMB.calm * off) * Math.cos(LIMB.spring * off) + sway
      this.limb(q, path, off < 0 ? 'bough_a' : 'bough_b', d, side, tilt)
      if (u > 0.02 && !this.dusted.has(i)) {
        // 鐘が鳴ると、まず粉雪がこぼれる
        this.dusted.add(i)
        for (let k = 0; k < 6; k++) {
          const p = path.at(d, side * rnd(0.8, 3.6), this.pt)
          this.v.set(p.x, p.y + rnd(3.4, 4.2), p.z + 0.1)
          bits.add(k % 3 ? 'b_yuki2' : 'fx_puffw', this.v, {
            v: [rnd(-0.3, 0.3), -0.4, 0],
            g: k % 3 ? 5 : 1.4,
            life: k % 3 ? 0.9 : 0.6,
            k: k % 3 ? rnd(0.7, 1.2) : 0.8,
            grow: k % 3 ? 0 : 1,
            spin: rnd(-3, 3),
          })
        }
      }
      const hit = struck(id)
      // ---- 落ちてくる所の影。近づくほど、濃く大きく
      if (off < fall) {
        const near = smooth(-0.9, BELL.lead - BELL.land, u)
        const p = path.at(d, side * BELL.x, this.pt)
        if (near > 0)
          q.base(
            'bell',
            p.x,
            p.z,
            p.y,
            p.yaw,
            0.4 + 0.95 * near,
            0,
            false,
            1,
            1,
            0.22 + 0.5 * near,
          )
      }
      if (off > 0 && off < fall && !hit) {
        // ---- かたまり。枝の上の帯が、ちぎれて、しずくの形になって落ちる
        const t = off / fall
        const long = smooth(0, 0.55, t)
        q.card(path, 'yuki_fall', d, side * mix(2.05, BELL.x, long), {
          lift: (LIMB.y - 0.75) * (1 - t * t),
          sx: mix(1.5, 1.12, long),
          sy: mix(0.34, 1, long),
          flip: side > 0,
          tab: null,
          thin: true,
        })
      } else if (off >= fall || hit) {
        // ---- 山。どさっと、つぶれてから、もり上がる
        const w = hit ? hit.t : off - fall
        const wob = Math.exp(-w * 7) * Math.cos(w * 20)
        const up = 1 - Math.exp(-w * (hit ? 34 : 24))
        const x = hit
          ? // 切れ目が、乗り手の通った所に来るように
            hit.x - 0.02
          : side * BELL.x
        // 転んだ人が、山の陰に入ってしまわないように、すぐ脇の山は、押されて向こうへ。もっと手前の山は、しぼむ。
        // どちらにするかは、転んだときに決めておく
        if (fallT < 0) this.shove.delete(i)
        else if (!this.shove.has(i)) this.shove.set(i, d > -1.2)
        const near = d < SEAT ? smooth(0.05, 0.3, fallT) : 0
        const on = this.shove.get(i) ?? true
        const gone = on ? 1 : 1 - near
        if (gone > 0.02)
          q.card(path, hit ? 'yuki_x' : 'yuki', on ? mix(d, SEAT, near) : d, x, {
            sx: (1 + 0.2 * wob) * gone,
            sy: up * (1 - 0.26 * wob) * gone,
            flip: side > 0,
            tab: false,
            thin: true,
          })
      }
    })
  }

  /** 雪が道に着いた。粉がもうもうと立って、道のあいている側へ吹き抜ける */
  land(i: number, path: Path, dist: number, bits: Bits): void {
    const { z, side } = this.tolls[i]
    const d = z - dist
    const at = (x: number, y: number) => {
      const p = path.at(d, x, this.pt)
      return this.v.set(p.x, p.y + y, p.z + 0.15)
    }
    // 同じ雲の絵が、縦に積んだように見えないよう、向き・大きさ・傾きを散らす。大きいのは足もと、小さいのは上
    for (let k = 0; k < 6; k++) {
      const up = k / 5
      bits.add('fx_puffw', at(side * (0.3 + 2.2 * ((k * 0.62) % 1)), 0.2 + 0.7 * up), {
        v: [side * rnd(-1.4, 1.4), rnd(0.8, 2.2), rnd(-0.5, 0.8)],
        life: rnd(0.45, 0.75),
        k: 2.1 - 1.2 * up + rnd(-0.1, 0.1),
        grow: 2.6,
        roll: rnd(-0.22, 0.22),
        flip: k % 2 > 0,
      })
    }
    // 塔を押す、雪けむりの帯
    for (let k = 0; k < 5; k++)
      bits.add('fx_puffw', at(side * rnd(-0.2, 0.9), 0.4 + 2.2 * ((k * 0.62) % 1)), {
        v: [-side * rnd(5, 9.5), rnd(0, 0.9), rnd(-0.5, 0.5)],
        life: rnd(0.35, 0.6),
        k: [1.5, 0.7, 1.1, 0.6, 1.3][k],
        grow: 2.2,
        roll: rnd(-0.3, 0.3),
        flip: k % 2 === 0,
      })
    for (let k = 0; k < 8; k++)
      bits.add(k % 2 ? 'b_yuki2' : 'b_yuki1', at(side * rnd(0, 2.4), rnd(0.5, 1.1)), {
        v: [(k < 5 ? -side : side) * rnd(1, 5), rnd(1.8, 4), rnd(-1, 1.6)],
        g: 9.8,
        life: 1.6,
        spin: rnd(-8, 8),
        k: rnd(1, 1.9),
        lands: true,
      })
  }

  /** 幹に付いた枝。付け根は動かず、先だけが上下する */
  private limb(
    q: Quads,
    path: Path,
    name: keyof typeof ROOT,
    d: number,
    side: -1 | 1,
    tilt: number,
  ): void {
    const sp = sprite(name)
    const [ru, rv] = ROOT[name]
    const p = path.at(d, side * LIMB.x, this.pt)
    const flip = side > 0
    const co = Math.cos(tilt)
    const si = Math.sin(tilt)
    const cy = Math.cos(p.yaw)
    const sy = Math.sin(p.yaw)
    let i = 0
    for (const [su, sv] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const lx = ((flip ? 1 - su : su) - ru) * sp.w
      const ly = (sv - rv) * sp.h
      // 付け根から、道の中心へ
      const x = -side * (lx * co - ly * si)
      this.c[i++] = p.x + x * cy
      this.c[i++] = p.y + LIMB.y + lx * si + ly * co
      this.c[i++] = p.z + x * sy
    }
    q.put(sp, this.c, p.y, { flip, thin: true, tone: name === 'bough_a' ? 1.16 : 1 })
  }

  dispose(): void {
    this.tower.dispose()
    for (const m of this.rings) {
      m.geometry.dispose()
      ;(m.material as RawShaderMaterial).dispose()
    }
  }
}
