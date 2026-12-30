import type { Mesh } from 'three'
import { footOf, isLoaded, sprite, type Sprite } from './atlas'
import { FOOT, QuadBatch } from './cards'
import { shared } from './look'
import type { Path, PathPoint } from './path'
import type { Stage } from './stage'

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** 1 枚の紙の、左下・右下・左上・右上 */
const CORNERS = [
  [-0.5, 0],
  [0.5, 0],
  [-0.5, 1],
  [0.5, 1],
] as const

export interface StandOpt {
  roll?: number
  /** 大きさの倍率と、幅・高さだけの倍率 */
  k?: number
  sx?: number
  sy?: number
  flip?: boolean
  shadow?: boolean
  tone?: number
  /** 夜の灯り。0 = 灯らない、1 = 黄色い所だけ、2 = ぜんぶ */
  glow?: number
  /** 紙の裏返り (rad)。0 = 正面 */
  turn?: number
}

export interface CardOpt extends StandOpt {
  /** 奥へ倒れる角度 */
  tip?: number
  lift?: number
  yaw?: number
  glow?: number
  /** 地面に留める紙の台。車のように、台のいらない物は false。宙の物は null (足もとの影も出さない) */
  tab?: boolean | null
  /** 主役の手前に来たら、網点になって透ける */
  thin?: boolean
}

/** 1 ページで、いちどに置ける枚数。人出の日に、多くて people 223・leg4 205・leg5 277 */
const ROOM = 210
const CROWDED: Record<string, number> = { people: 300, leg4: 270, leg5: 360 }

/** 毎コマ置きなおす紙を、絵のページごとに束ねる */
export class Quads {
  private readonly map = new Map<string, QuadBatch>()
  private readonly c = new Float32Array(12)
  private readonly pt: PathPoint = { x: 0, y: 0, z: 0, yaw: 0 }

  constructor(private readonly stage: Stage) {}

  begin(): void {
    for (const b of this.map.values()) b.begin()
  }

  end(): void {
    for (const b of this.map.values()) b.end()
  }

  private batch(page: string): QuadBatch | null {
    let b = this.map.get(page)
    if (!b) {
      // 町の絵が届く前の、題の画面
      if (!isLoaded(page)) return null
      b = new QuadBatch(page, CROWDED[page] ?? ROOM)
      b.begin()
      this.map.set(page, b)
      this.stage.scene.add(b.mesh)
      this.stage.shade.add(b.shadeMesh)
    }
    return b
  }

  put(
    sp: Sprite,
    c: ArrayLike<number>,
    ground: number,
    opt?: Parameters<QuadBatch['put']>[3],
  ): void {
    this.batch(sp.page)?.put(sp, c, ground, opt)
  }

  /** 1 枚の紙を、画面を向けて置く。(x, y) は足もと */
  stand(
    name: string,
    x: number,
    y: number,
    z: number,
    ground: number,
    o: StandOpt = {},
  ): void {
    const sp = sprite(name)
    const k = o.k ?? 1
    const w = sp.w * k * (o.sx ?? 1) * Math.cos(o.turn ?? 0)
    const h = sp.h * k * (o.sy ?? 1)
    const co = Math.cos(o.roll ?? 0)
    const si = Math.sin(o.roll ?? 0)
    const { c } = this
    let i = 0
    for (const [u, v] of CORNERS) {
      c[i++] = x + u * w * co + v * h * si
      c[i++] = y - u * w * si + v * h * co
      c[i++] = z
    }
    this.put(sp, c, ground, o)
  }

  /** 紙の真ん中を (x, y) に置く */
  center(
    name: string,
    x: number,
    y: number,
    z: number,
    ground: number,
    o: StandOpt = {},
  ): void {
    const h = (sprite(name).h * (o.k ?? 1) * (o.sy ?? 1)) / 2
    const r = o.roll ?? 0
    this.stand(name, x - Math.sin(r) * h, y - Math.cos(r) * h, z, ground, o)
  }

  /**
   * 道に寝かせる。紙の真ん中が (x, z)、a = 道からの起き上がり (rad)。
   * floor = 道の高さ。坂でも、四隅が道に付く
   */
  lay(
    name: string,
    x: number,
    z: number,
    a: number,
    floor: (x: number, z: number) => number,
    o: StandOpt = {},
  ): void {
    const sp = sprite(name)
    const w = sp.w * (o.k ?? 1)
    const h = sp.h * (o.k ?? 1)
    const co = Math.cos(o.roll ?? 0)
    const si = Math.sin(o.roll ?? 0)
    const half = (Math.abs(w * si) + Math.abs(h * co)) / 2
    const { c } = this
    let i = 0
    for (const [u, v] of CORNERS) {
      const lx = u * w
      const ly = (v - 0.5) * h
      const rx = lx * co + ly * si
      const ry = -lx * si + ly * co
      const pz = z - ry * Math.cos(a)
      c[i++] = x + rx
      c[i++] = floor(x + rx, pz) + 0.014 + (ry + half) * Math.sin(a)
      c[i++] = pz
    }
    this.put(sp, c, floor(x, z), o)
  }

  /** 道の d m 先、中心から x m の所に立てる。遠くでは寝ていて、近づくと起き上がる */
  card(path: Path, name: string, d: number, x: number, o: CardOpt = {}): void {
    const sp = sprite(name)
    const p = path.at(d, x, this.pt)
    const rise = shared.uRise.value
    const q = clamp((rise.y - d) / (rise.y - rise.x), 0, 1) - 1
    const up = 1 + 2.6 * q * q * q + 1.6 * q * q
    const a = up * (Math.PI / 2) - (o.tip ?? 0)
    const w = sp.w * (o.k ?? 1) * (o.sx ?? 1) * Math.cos(o.turn ?? 0)
    const h = sp.h * (o.k ?? 1) * (o.sy ?? 1)
    const co = Math.cos(o.roll ?? 0)
    const si = Math.sin(o.roll ?? 0)
    const yaw = p.yaw + (o.yaw ?? 0)
    const { c } = this
    let i = 0
    for (const [u, v] of CORNERS) {
      const lx = u * w
      const ly = v * h - h * 0.5
      const rx = lx * co + ly * si
      const ry = -lx * si + ly * co + h * 0.5
      c[i++] = p.x + rx * Math.cos(yaw)
      c[i++] = p.y + (o.lift ?? 0) + ry * Math.sin(a)
      c[i++] = p.z - ry * Math.cos(a) + rx * Math.sin(yaw)
    }
    this.put(sp, c, p.y, o)
    if (o.tab !== null && d < 60 && (o.tip ?? 0) < 0.2) {
      const f = footOf(name)
      const s = (o.k ?? 1) * (o.sx ?? 1) * Math.cos(o.turn ?? 0)
      const y = p.y
      const lift = o.lift ?? 0
      this.base(
        sp.page,
        p.x + f.x * s * (o.flip ? -1 : 1) * Math.cos(yaw),
        p.z + f.x * s * (o.flip ? -1 : 1) * Math.sin(yaw),
        y,
        yaw,
        f.half * Math.abs(s),
        lift,
        o.tab !== false,
        up,
        o.tone,
      )
    }
  }

  private readonly f = new Float32Array(12)
  /** 立て絵の足もと。影と、折り返しの台 */
  base(
    page: string,
    x: number,
    z: number,
    ground: number,
    yaw: number,
    half: number,
    lift: number,
    tab: boolean,
    up = 1,
    tone = 1,
    depth: number = FOOT.blob,
  ): void {
    const b = this.batch(page)
    if (!b || half <= 0) return
    const { f } = this
    const co = Math.cos(yaw)
    const si = Math.sin(yaw)
    const quad = (hw0: number, hw1: number, z0: number, z1: number, y: number) => {
      let i = 0
      for (const [u, v] of [
        [-hw0, z0],
        [hw0, z0],
        [-hw1, z1],
        [hw1, z1],
      ]) {
        f[i++] = x + u * co - v * si
        f[i++] = y
        f[i++] = z + u * si + v * co
      }
      return f
    }
    // 跳んでいるあいだは、影が小さく薄くなる
    const s = 1 - Math.min(0.5, lift * 1.6)
    const hw = (half * 1.12 + 0.07) * s
    b.lay(2, quad(hw, hw, -depth * s + 0.02, depth * s + 0.02, ground + 0.02), ground, 0)
    if (tab)
      b.lay(
        4,
        quad(half + 0.03, (half + 0.03) * 0.86, 0, FOOT.tab * up, ground + lift + 0.012),
        ground,
        half * 2,
        tone,
      )
  }

  /** もう使わないページを片づける */
  drop(page: string): void {
    const b = this.map.get(page)
    if (!b) return
    this.map.delete(page)
    this.stage.scene.remove(b.mesh)
    this.stage.shade.remove(b.shadeMesh)
    b.dispose()
  }

  get meshes(): Mesh[] {
    return [...this.map.values()].map((b) => b.mesh)
  }
}
