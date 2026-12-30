import { Matrix4, Vector3 } from 'three'
import { sprite, type Sprite } from './atlas'
import { QuadBatch } from './cards'

/** 自転車の絵の 1 目盛りを、町の寸法 (m) に直す倍率 */
const K = 0.65
/** 上半身の絵。台紙の枠と、腰の軸 (px)。1 m = 1250 px */
const F = { x0: 20, y0: 56, x1: 1004, y1: 1446, ppm: 1250, hipX: 502, hipY: 1270 }
/** 腰の軸の、地面からの高さ */
const HIP = 1.02
/** 絵を割る網の目 (px)。頭と、上げた腕のあいだ (387) と、すその根もとを、線が通る */
const COLS = [20, 110, 200, 300, 387, 440, 530, 620, 710, 800, 900, 1004]
const ROWS = [
  1446, 1290, 1180, 1120, 1060, 980, 850, 720, 600, 500, 440, 350, 250, 150, 56,
]
/** 手のひらの上と、ハンドルを握るこぶしの先 */
const PALM = [237, 94] as const
const GRIP = [1000, 1165] as const
/** こぐ足の絵の長さ (m) と、横に切る所 (わらじの裏 = 0、ももの上 = 1)。ひざの裏は KNEE */
const LEG = 0.77
const KNEE = 0.769
const CUTS = [0, 0.07, 0.14, 0.32, 0.5, 0.66, KNEE, 0.83, 0.88, 0.92, 0.96, 0.985, 1]
/** 足を下ろして止まるとき、腰を落とす高さ */
const SINK = 0.06
/** 地面についた足の絵で、わらじの真ん中と、ももの真ん中 (幅に対する割合) */
const SOLE = 0.237
const THIGH = 0.712
/** ペダル。[左右, 軸の高さ, 回る半径] と、腰から見た軸の、前への遠さ (m) */
const PEDAL = [0.155, 0.32, 0.155] as const
const AHEAD = 0.25
/** 横から見た、腰の高さと、もも・すねの長さ (m) */
const JOINT = 0.95
const THIGH_M = 0.42
const SHIN_M = 0.46
/** 踏みこむ側へ、腰が落ちる角度と、背中が傾く角度 (rad) */
const ROCK = 0.15
const ROLL = 0.05
/** 前輪。後輪から前への遠さ (m)。絵のうち、泥よけまでを使う (首まで出すと、ハンドルの上に突き出る) */
const WHEELBASE = 1.08
const FENDER = 0.845
/** 影の型の、後輪の軸からうしろの端まで (m) */
const TAIL = 0.381
/** 車体をつなぐ管。[後ろの高さ, 前の高さ, 太さ] */
const TUBES = [
  [0.74, 0.8, 0.036],
  [0.3, 0.7, 0.042],
] as const

export type Face = 'up' | 'panic' | 'phew'

export interface Pose {
  /** 自転車ごとの傾き (右が +) と、進む向き */
  lean: number
  yaw: number
  /** 上半身だけの曲がりと、首の傾き */
  body: number
  head: number
  /** ペダルの角度 */
  crank: number
  /** 盆を支える手の、上下と左右のずれ (m) */
  handY: number
  handX: number
  /** 体の上下 */
  bob: number
  /** すそのはためき。時刻と強さ */
  time: number
  flap: number
  face: Face
  /** 左足を地面に下ろした割合 */
  stand?: number
  /** 紙の裏返り (rad)。0 = うしろ姿。自転車ごと裏返る */
  turn?: number
  /** 乗り手だけが降りる。左へ行った長さ (m) と、紙の裏返り (rad)。自転車は、立ったまま */
  off?: [number, number]
  /** 乗り手がいない、自転車だけ */
  alone?: boolean
  /** 自転車も描かない */
  none?: boolean
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** 1 枚の紙に刷った乗り手を、網の目に割って曲げる。うしろ姿 */
export class Rider {
  readonly batch = new QuadBatch('rider', 200, false, true)
  /** 塔を載せる所 (画面の中の位置) */
  readonly palm = new Vector3()
  /** ハンドルの右の先。手ほどきの札は、この外に出す */
  readonly grip = new Vector3()
  readonly root = new Matrix4()
  private readonly bike = sprite('r_bike')
  private readonly legs = [this.slice(sprite('r_leg_l')), this.slice(sprite('r_leg_r'))]
  private readonly planted = sprite('r_leg_s')
  private readonly pedal = sprite('r_pedal')
  private readonly front: Sprite = sprite('r_front')
  /** 車体の管。前輪の絵の、泥よけの紺のところを引きのばす */
  private readonly tube: Sprite
  private readonly side = sprite('r_side')
  private readonly body: Record<Face, Sprite[]>
  private readonly net = new Float32Array(COLS.length * ROWS.length * 3)
  private readonly c = new Float32Array(12)
  private readonly v = new Vector3()
  private readonly o: [number, number] = [0, 0]
  private readonly m = new Matrix4()

  constructor() {
    const cut = (n: string): Sprite[] => {
      const s = sprite(n)
      const [l, b, r, t] = s.uv
      const u = (x: number) => l + ((x - F.x0) / (F.x1 - F.x0)) * (r - l)
      const v = (y: number) => b + ((F.y1 - y) / (F.y1 - F.y0)) * (t - b)
      const out: Sprite[] = []
      for (let j = 0; j < ROWS.length - 1; j++)
        for (let i = 0; i < COLS.length - 1; i++)
          out.push({ ...s, uv: [u(COLS[i]), v(ROWS[j]), u(COLS[i + 1]), v(ROWS[j + 1])] })
      return out
    }
    this.body = { up: cut('r_up'), panic: cut('r_panic'), phew: cut('r_phew') }
    const f = this.front
    const [l, b, r, t] = f.uv
    this.tube = {
      ...f,
      uv: [l + (r - l) * 0.3, b + (t - b) * 0.7, l + (r - l) * 0.42, b + (t - b) * 0.76],
    }
    this.front = { ...f, h: f.h * FENDER, uv: [l, b, r, b + (t - b) * FENDER] }
  }

  /** CUTS の所で、横に切る */
  private slice(s: Sprite): Sprite[] {
    const [l, b, r, t] = s.uv
    return CUTS.slice(1).map((c, i) => ({
      ...s,
      uv: [l, b + (t - b) * CUTS[i], r, b + (t - b) * c],
    }))
  }

  /** 腰の軸から見た点 (X 右, Y 上) が、いまの姿勢でどこへ行くか */
  private bend(X: number, Y: number, p: Pose): [number, number] {
    let x = X
    let y = Y
    // すそ。根もとは動かず、先ほど大きくはためく
    const hem =
      smooth(-0.15, -0.36, X) * smooth(0.07, 0.125, Y) * (1 - smooth(0.4, 0.55, Y))
    y += hem * p.flap * 0.036 * Math.sin(p.time * 14 + X * 9)
    x += hem * p.flap * 0.012 * Math.sin(p.time * 9.1)
    // 上げた腕。盆が沈むと、ひじで受ける
    const arm = 1 - smooth(-0.125, -0.075, X)
    y += p.handY * arm * smooth(0.45, 0.85, Y)
    x += p.handX * arm * smooth(0.45, 0.9, Y)
    // 踏みこむ側へ、腰が落ちて、背中が傾く。盆を支える手と、ハンドルは動かない
    const on = 1 - (p.stand ?? 0)
    const push = Math.cos(p.crank) * on
    const dip = Math.sin(p.crank) * ROCK * on
    y +=
      dip *
      (1 - smooth(0.1, 0.42, Y)) *
      X *
      (1 - smooth(0.2, 0.26, Math.abs(X)) * smooth(-0.02, 0.04, Y))
    // 肩は、逆へ
    y -= dip * 0.5 * X * smooth(0.36, 0.52, Y) * (1 - arm)
    x -= push * ROLL * Y * smooth(0.12, 0.4, Y) * (1 - arm * smooth(0.5, 0.86, Y))
    // 首
    const nod = p.head * (1 - arm) * smooth(0.585, 0.68, Y)
    if (nod) {
      const dx = x - 0.07
      const dy = y - 0.64
      x = 0.07 + dx * Math.cos(nod) + dy * Math.sin(nod)
      y = 0.64 + dy * Math.cos(nod) - dx * Math.sin(nod)
    }
    // 背中。ハンドルを握るこぶしは、動かない
    const a = p.body * smooth(0.02, 0.5, Y)
    this.o[0] = x * Math.cos(a) + y * Math.sin(a)
    this.o[1] =
      y * Math.cos(a) -
      x * Math.sin(a) +
      HIP +
      p.bob * smooth(0.05, 0.3, Y) -
      SINK * (p.stand ?? 0)
    return this.o
  }

  private corner(i: number, x: number, y: number, z: number): void {
    this.v.set(x, y, z).applyMatrix4(this.root)
    this.c[i] = this.v.x
    this.c[i + 1] = this.v.y
    this.c[i + 2] = this.v.z
  }

  /** 自転車の、下から b〜t の割合 */
  private frame(b: number, t: number, z: number, ground: number): void {
    const w = (this.bike.w * K) / 2
    const h = this.bike.h * K
    this.corner(0, -w, h * b, z)
    this.corner(3, w, h * b, z)
    this.corner(6, -w, h * t, z)
    this.corner(9, w, h * t, z)
    const [l, bb, r, tt] = this.bike.uv
    this.batch.put(
      { ...this.bike, uv: [l, bb + (tt - bb) * b, r, bb + (tt - bb) * t] },
      this.c,
      ground,
    )
  }

  /** ひざの高さ。横から見た、腰・ひざ・足首の三角形から決まる */
  private knee(ahead: number, ankle: number): number {
    const d = Math.min(THIGH_M + SHIN_M - 0.002, Math.hypot(ahead, ankle - JOINT))
    const open = Math.acos(
      (THIGH_M * THIGH_M + d * d - SHIN_M * SHIN_M) / (2 * THIGH_M * d),
    )
    return JOINT + THIGH_M * Math.sin(Math.atan2(ankle - JOINT, ahead) + open)
  }

  /** 前輪と車体。まっすぐ走るあいだは後輪に隠れていて、曲がると、横にのぞく。turn = 紙の裏返り */
  private ahead(ground: number, turn = 0): void {
    const { front: f, tube } = this
    const w = f.w / 2
    this.corner(0, -w, 0, -WHEELBASE)
    this.corner(3, w, 0, -WHEELBASE)
    this.corner(6, -w, f.h, -WHEELBASE)
    this.corner(9, w, f.h, -WHEELBASE)
    this.batch.put(f, this.c, ground, { tone: 0.95, shadow: false })
    // 影は、横から見た自転車の形で落とす
    const { w: long } = this.side
    const h = this.side.h * Math.cos(turn)
    this.corner(0, 0, 0, TAIL)
    this.corner(3, 0, 0, TAIL - long)
    this.corner(6, 0, h, TAIL)
    this.corner(9, 0, h, TAIL - long)
    this.batch.put(this.side, this.c, ground, { ghost: true })
    for (const [back, fore, d] of TUBES) {
      this.corner(0, 0, back - d, -0.08)
      this.corner(3, 0, fore - d, 0.04 - WHEELBASE)
      this.corner(6, 0, back + d, -0.08)
      this.corner(9, 0, fore + d, 0.04 - WHEELBASE)
      this.batch.put(tube, this.c, ground, { tone: 0.8, shadow: false })
    }
  }

  /** ペダルのある所 [横, 高さ, 前後] と、その角度。前へこぐ。前へ来たペダルが、下へ行く */
  private pedalAt(side: -1 | 1, p: Pose): [number, number, number, number] {
    const a = (side < 0 ? 0 : Math.PI) - p.crank
    const [px, axle, r] = PEDAL
    return [side * px, axle + r * Math.sin(a), -0.13 - r * Math.cos(a), a]
  }

  /** ペダルは、足を地面に下ろしているあいだも、降りたあとも、自転車に付いている */
  private pedals(p: Pose, ground: number): void {
    const pw = this.pedal.w / 2
    const ph = this.pedal.h
    for (const side of [-1, 1] as const) {
      const [x, y, z] = this.pedalAt(side, p)
      this.corner(0, x - pw, y - ph * 0.7, z)
      this.corner(3, x + pw, y - ph * 0.7, z)
      this.corner(6, x - pw, y + ph * 0.3, z)
      this.corner(9, x + pw, y + ph * 0.3, z)
      this.batch.put(this.pedal, this.c, ground, { tone: 0.95 })
    }
  }

  /** 片足 */
  private leg(side: -1 | 1, p: Pose, ground: number): void {
    const [px, py, pz, a] = this.pedalAt(side, p)
    const r = PEDAL[2]
    const down = side < 0 ? (p.stand ?? 0) : 0
    const fx = px + (-0.36 - px) * down
    const fy = py * (1 - down)
    const fz = pz + 0.02 + (-0.12 - pz) * down
    // 付け根は、傾いた腰についていく。短パンの脇から、はみ出さない
    const hx = this.bend(side * 0.092, -0.04, p)[0]
    const top = 0.985 - SINK * (p.stand ?? 0) + p.bob * 0.4
    if (down > 0.5) {
      // 地面についた、長い足。わらじは平らなまま、ももは腰へ
      const s = this.planted
      const lo = fx - s.w * SOLE
      const hi = hx - s.w * THIGH
      this.corner(0, lo, fy, fz)
      this.corner(3, lo + s.w, fy, fz)
      this.corner(6, hi, top, -0.12)
      this.corner(9, hi + s.w, top, -0.12)
      this.batch.put(s, this.c, ground, { tone: 0.95 })
      return
    }
    // 上がったひざは、外へ張り出す
    const ky = Math.min(
      top - 0.085,
      this.knee(AHEAD - 0.05 + r * Math.cos(a) * (1 - down), fy + 0.11),
    )
    const kx = side * (0.128 + 0.095 * smooth(0.7, 0.92, ky))
    const w = (this.legs[0][0].w * 0.97) / 2
    const foot = LEG * CUTS[2]
    const at = (s: number) => {
      if (s <= CUTS[2]) return [fx + (kx - fx) * (s / KNEE), fy + LEG * s, fz]
      if (s <= KNEE) {
        const f = (s - CUTS[2]) / (KNEE - CUTS[2])
        return [
          fx + (kx - fx) * (s / KNEE),
          fy + foot + (ky - fy - foot) * f,
          fz + (-0.13 - fz) * f,
        ]
      }
      // ひざの丸み。上へ行くほど、急に内へ入る
      const f = (s - KNEE) / (1 - KNEE)
      return [kx + (hx - kx) * (1 - Math.sqrt(1 - f * f)), ky + (top - ky) * f, -0.13]
    }
    const list = this.legs[side < 0 ? 0 : 1]
    for (let i = 0; i < CUTS.length - 1; i++) {
      const lo = at(CUTS[i])
      const hi = at(CUTS[i + 1])
      this.corner(0, lo[0] - w, lo[1], lo[2])
      this.corner(3, lo[0] + w, lo[1], lo[2])
      this.corner(6, hi[0] - w, hi[1], hi[2])
      this.corner(9, hi[0] + w, hi[1], hi[2])
      this.batch.put(list[i], this.c, ground, { tone: 0.95 })
    }
  }

  /** at = 後輪が地面に触れる所 */
  update(at: Vector3, p: Pose, ground: number): void {
    this.root
      .makeTranslation(at.x, at.y, at.z)
      .multiply(this.m.makeRotationY(-p.yaw))
      .multiply(this.m.makeRotationZ(-p.lean))
    if (p.turn) this.root.multiply(this.m.makeScale(Math.cos(p.turn), 1, 1))
    this.batch.begin()
    if (p.none) {
      this.batch.end()
      return
    }
    this.ahead(ground, p.turn)
    this.pedals(p, ground)
    if (p.alone) {
      this.frame(0, 1, 0.06, ground)
      this.batch.end()
      return
    }
    // サドルから下は、体の手前。ハンドルは、体の絵のほうに付いている
    this.frame(0, 0.905, 0.06, ground)
    if (p.off) {
      // 人が降りるあいだは、自転車のハンドルが、うしろに見えている
      this.frame(0.905, 1, -0.03, ground)
      this.m.makeTranslation(-p.off[0], 0, 0)
      this.root.multiply(this.m).multiply(this.m.makeScale(Math.cos(p.off[1]), 1, 1))
    }
    this.leg(-1, p, ground)
    this.leg(1, p, ground)
    const { net } = this
    let q = 0
    for (const y of ROWS)
      for (const x of COLS) {
        const [ox, oy] = this.bend((x - F.hipX) / F.ppm, (F.hipY - y) / F.ppm, p)
        this.v.set(ox, oy, 0.03).applyMatrix4(this.root)
        net[q++] = this.v.x
        net[q++] = this.v.y
        net[q++] = this.v.z
      }
    const list = this.body[p.face]
    const W = COLS.length
    let n = 0
    for (let j = 0; j < ROWS.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const a = (j * W + i) * 3
        const b = a + W * 3
        for (let k = 0; k < 6; k++) {
          this.c[k] = net[a + k]
          this.c[6 + k] = net[b + k]
        }
        this.batch.put(list[n++], this.c, ground)
      }
    const spot = (to: Vector3, [x, y]: readonly [number, number]) => {
      const [px, py] = this.bend((x - F.hipX) / F.ppm, (F.hipY - y) / F.ppm, p)
      to.set(px, py, 0.02).applyMatrix4(this.root)
    }
    spot(this.palm, PALM)
    spot(this.grip, GRIP)
    this.batch.end()
  }
}
