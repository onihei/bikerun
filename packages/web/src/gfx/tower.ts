import { Matrix4, Quaternion, Vector3 } from 'three'
import { MESS, PICK, TOWER } from '../core/tuning'
import { BOX, BoxBatch, type BoxKind } from './boxes'

/** せいろの見た目の寸法 */
export const SEIRO = { w: 0.47, d: 0.47, h: TOWER.slab }
/** 盆の幅 */
const TRAY_W = 0.74

export interface Piece {
  kind: BoxKind
  /** ずれ。揺れるたびに、少しずつ乱れる */
  dx: number
  dz: number
  yaw: number
  /** 塔がずれたとき、この箱が動く向き (−1〜1) */
  jx: number
  jz: number
  jy: number
  h: number
  w: number
  d: number
  /** 飛んでくる途中 0〜1。1 で載っている */
  fly: number
  from: Vector3
  arc: number
  /** 載ったときの、つぶれ */
  squash: number
  /** いまの位置と向き (崩れるときに引き継ぐ) */
  at: Vector3
  q: Quaternion
}

const ROLL = new Vector3(0, 0, 1)
const PITCH = new Vector3(1, 0, 0)
const YAW = new Vector3(0, 1, 0)

let seed = 7
const rnd = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

export function makePiece(i: number): Piece {
  const bowls = i >= 0 && i % 11 === 10
  const j = i - Math.floor(i / 11)
  const kind: BoxKind =
    i < 0
      ? BOX.tray
      : bowls
        ? BOX.bowls
        : j % 5 === 4
          ? BOX.red
          : j % 10 === 7
            ? BOX.bamboo
            : j % 5 === 1
              ? BOX.crest
              : BOX.black
  return {
    kind,
    dx: i < 0 ? 0 : (rnd() - 0.5) * 0.03,
    dz: i < 0 ? 0 : (rnd() - 0.5) * 0.03,
    yaw: i < 0 ? 0 : (rnd() - 0.5) * 0.16,
    // 何枚かずつ、同じほうへずれる
    jx:
      i < 0
        ? 0
        : (Math.sin(i * 1.25 + 0.7) * 0.6 + (rnd() - 0.5) * 0.8) * (bowls ? 0.5 : 1),
    jz: i < 0 ? 0 : (rnd() - 0.5) * 1.2,
    jy: i < 0 ? 0 : (rnd() - 0.5) * 2,
    h: i < 0 ? 0.035 : bowls ? TOWER.tray : SEIRO.h,
    w: i < 0 ? TRAY_W : bowls ? 0.52 : SEIRO.w,
    d: i < 0 ? 0.5 : bowls ? 0.5 : SEIRO.d,
    fly: 1,
    from: new Vector3(),
    arc: 0.55,
    squash: 0,
    at: new Vector3(),
    q: new Quaternion(),
  }
}

/** 飛んでくる箱が、塔の高さに加わる割合 */
const grown = (fly: number): number => {
  const e = Math.max(0, (fly - 0.72) / 0.28)
  return e * e * (3 - 2 * e)
}

/**
 * せいろのはみ出し (m)。待ってくれる長さが縮みはじめる所 (MESS.from) までは、わずか。
 * そこから先は、ひと目で「次は危ない」と分かるほど、大きく
 */
const jut = (m: number): [number, number] => {
  const bad = Math.min(1, Math.max(0, (m - MESS.from) / (1 - MESS.from)))
  return [0.05 * Math.min(1, m / MESS.from) + 0.15 * bad ** 0.7, bad]
}

/** 塔の形。傾き s から、しなった柱の線を求めて、1 枚ずつ置く */
export class TowerView {
  readonly pieces: Piece[] = []
  readonly tray = makePiece(-1)
  /** てっぺんの位置と傾き */
  readonly top = new Vector3()
  topRoll = 0
  /** 飛んでいる箱が、つぎに着くまで・みんな着くまでの秒。なければ、無限 */
  next = Infinity
  last = 0
  /** 盆の、紙の幅の割合。渡し終えると、乗り手といっしょに裏返って、小わきに抱える */
  held = 1
  /** 見た目のずれ 0〜1。ずれるのは一度に、そろうのは少しずつ */
  loose = 0
  /** かたかた鳴る、時計 */
  private clock = 0
  /** 「そろった」の波が、下から上がっていく高さ (枚)。上がりきったら 99 */
  private wave = 99
  private count = 0
  private readonly m = new Matrix4()
  private readonly q = new Quaternion()
  private readonly q2 = new Quaternion()
  private readonly s = new Vector3()

  constructor(readonly batch: BoxBatch) {}

  /** 積んである数を n にする (飛んでこない) */
  reset(n: number): void {
    this.pieces.length = 0
    this.count = this.loose = 0
    this.wave = 99
    for (let i = 0; i < n; i++) this.add(null)
  }

  /** ずれが直った。下から上へ、とんとんとん、とそろう */
  tidy(): void {
    this.wave = 0
    for (const p of this.pieces) p.dx = p.dx * 0.3
  }

  /** せいろ 1 枚。10 枚ごとに、丼の盆がはさまる */
  add(from: Vector3 | null, arc = 0.55): void {
    const push = (): void => {
      const p = makePiece(this.pieces.length)
      if (from) {
        p.fly = 0
        p.from.copy(from)
        p.arc = arc
      }
      this.pieces.push(p)
    }
    if (this.pieces.length % 11 === 10) push()
    push()
    this.count++
  }

  /** 上から n 枚、外す */
  take(n: number): Piece[] {
    const out: Piece[] = []
    for (let i = 0; i < n && this.pieces.length; i++) {
      out.push(this.pieces.pop()!)
      this.count--
      if (this.pieces.length % 11 === 0 && this.pieces.length > 0) {
        const last = this.pieces[this.pieces.length - 1]
        if (last.kind === BOX.bowls) out.push(this.pieces.pop()!)
      }
    }
    return out
  }

  get n(): number {
    return this.count
  }

  /** 崩れかけると、せいろが少しずつずれる */
  rattle(k: number): void {
    for (const p of this.pieces) {
      p.dx = Math.max(-0.07, Math.min(0.07, p.dx + (rnd() - 0.5) * 0.03 * k))
      p.yaw = Math.max(-0.35, Math.min(0.35, p.yaw + (rnd() - 0.5) * 0.16 * k))
    }
  }

  /**
   * palm = 盆を支える手、roll = 塔の傾き (rad)、wob = くの字のしなり、pitch = 前後の傾き、yaw = 進む向き、mess = せいろのずれ
   */
  update(
    dt: number,
    palm: Vector3,
    roll: number,
    wob: number,
    pitch: number,
    yaw: number,
    ground: number,
    mess = 0,
  ): void {
    const list = this.pieces
    this.loose += (mess - this.loose) * Math.min(1, dt * (mess > this.loose ? 18 : 3))
    this.clock += dt
    const [off, bad] = jut(this.loose)
    const was = this.wave
    if (was < list.length) {
      this.wave += dt * 60
      for (let i = Math.floor(was); i < Math.min(this.wave, list.length); i++)
        list[i].squash = Math.max(list[i].squash, 0.7)
    }
    let nudge = 0
    let H = 0
    for (const p of list) H += p.h * grown(p.fly)
    H = Math.max(0.3, H)
    let x = palm.x
    let y = palm.y
    let z = palm.z
    const put = (p: Piece, r: number, pt: number): void => {
      this.q.setFromAxisAngle(ROLL, -r)
      this.q2.setFromAxisAngle(PITCH, pt)
      p.q.copy(this.q).multiply(this.q2)
      this.q2.setFromAxisAngle(YAW, p.yaw + p.jy * off * 2.6 - yaw)
      p.q.multiply(this.q2)
    }
    put(this.tray, roll * 0.35, pitch * 0.4)
    this.tray.at.set(x, y + 0.018, z)
    this.tray.w = TRAY_W * this.held
    if (this.held > 0) this.draw(this.tray, ground, 1)
    this.next = Infinity
    this.last = 0
    y += 0.036
    let h = 0
    let r = 0
    for (const p of list) {
      const k = (h + p.h * 0.5) / H
      // 根元は手で支え、先ほど大きく傾く
      r = roll * (0.5 + 0.95 * k) + wob * Math.sin(k * Math.PI * 1.25 + 0.4) * 0.8
      const pt = pitch * (0.4 + 0.8 * k)
      const sr = Math.sin(r)
      const cr = Math.cos(r)
      const sp = Math.sin(pt)
      put(p, r, pt)
      if (p.squash > 0) p.squash = Math.max(0, p.squash - dt * 5)
      const cx = x + sr * p.h * 0.5
      const cy = y + cr * p.h * 0.5
      const cz = z + sp * p.h * 0.5
      // 飛んでくる箱の分は、着く間ぎわに、すっと高くなる
      let grow = 1
      // 上のほうほど、大きくずれる
      const far = off * (0.45 + 0.55 * k)
      // ずれた箱は、1 枚ずつ、かたかた鳴る
      const dx = p.dx + p.jx * far + bad * 0.007 * Math.sin(this.clock * 46 + p.jy * 9)
      const gx = cx + dx * cr
      const gy = cy - dx * sr
      if (p.fly >= 1) nudge = dx
      if (p.fly < 1) {
        p.fly = Math.min(1, p.fly + dt / PICK.flight)
        const t = p.fly
        const left = (1 - t) * PICK.flight
        this.next = Math.min(this.next, left)
        this.last = Math.max(this.last, left)
        grow = grown(t)
        const u = t * (2 - t) * 0.35 + t * 0.65
        p.at.set(
          p.from.x + (gx - p.from.x) * u,
          p.from.y + (gy - p.from.y) * u + Math.sin(t * Math.PI) * p.arc,
          p.from.z + (cz + p.dz + p.jz * far - p.from.z) * u,
        )
        this.q.setFromAxisAngle(YAW, (1 - t) * 5)
        p.q.multiply(this.q)
        if (p.fly >= 1) {
          p.squash = 1
          for (const o of list) if (o.fly >= 1) o.squash = Math.max(o.squash, 0.35)
        }
      } else p.at.set(gx, gy, cz + p.dz + p.jz * far)
      this.draw(p, ground, 1)
      x += sr * p.h * grow
      y += cr * p.h * grow
      z += sp * p.h * grow
      h += p.h * grow
    }
    // 猫は、いちばん上の箱に乗っている
    this.top.set(x + nudge * 0.8, y, z)
    this.topRoll = r
  }

  private draw(p: Piece, ground: number, tone: number): void {
    const k = p.squash
    this.s.set(p.w * (1 + k * 0.1), p.h * 0.985 * (1 - k * 0.3), p.d * (1 + k * 0.1))
    this.m.compose(p.at, p.q, this.s)
    this.batch.put(this.m, p.kind, ground, tone)
  }
}
