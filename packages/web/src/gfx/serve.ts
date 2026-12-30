import { Matrix4, Quaternion, Vector3 } from 'three'
import type { BoxBatch } from './boxes'
import type { Piece } from './tower'

interface Dish {
  p: Piece
  from: Vector3
  /** 置く所。客の足もとからの (横, 高さ) */
  x: number
  y: number
  t: number
  turn: number
  squash: number
  i: number
}

const FLY = 0.36
/** 塔から抜けた所を、奥へずらす長さ (m)。てっぺんの猫の、うしろを通す */
const BEHIND = 0.55
const UP = new Vector3(0, 1, 0)

/** 届けたせいろが 1 枚ずつ飛んで、客の前に積み上がる */
export class Serve {
  readonly list: Dish[] = []
  private readonly height: number[] = []
  private cols = 1
  private readonly m = new Matrix4()
  private readonly q = new Quaternion()
  private readonly s = new Vector3()
  private readonly at = new Vector3()

  /** n 枚を受け取る用意 */
  begin(n: number): void {
    this.list.length = 0
    this.cols = Math.max(1, Math.min(6, Math.ceil(n / 5)))
    this.height.length = 0
    for (let i = 0; i < this.cols; i++) this.height.push(0)
  }

  clear(): void {
    this.list.length = 0
  }

  add(p: Piece): void {
    const i = this.list.length
    let c = 0
    // いちばん低い山へ
    for (let k = 1; k < this.cols; k++) if (this.height[k] < this.height[c] - 1e-3) c = k
    const y = this.height[c] ?? 0
    this.height[c] = y + p.h
    // 真ん中は自転車に隠れるので、左右の山から先に見えるように並べる
    const x = (c - (this.cols - 1) / 2) * 0.62
    this.list.push({
      p,
      from: new Vector3(p.at.x, p.at.y, p.at.z - BEHIND),
      x,
      y,
      t: 0,
      turn: 4 + (i % 3) * 2,
      squash: 0,
      i,
    })
  }

  /** 積み始めた山の、横の位置 */
  get piles(): number[] {
    const x = new Set<number>()
    for (const d of this.list) if (d.t >= 1) x.add(d.x)
    return [...x]
  }

  /** foot = 客の足もと。landed は、置かれた音のため */
  update(
    dt: number,
    foot: Vector3,
    yaw: number,
    boxes: BoxBatch,
    landed: (i: number) => void,
  ): void {
    for (const d of this.list) {
      const was = d.t
      d.t = Math.min(1, d.t + dt / FLY)
      const u = d.t
      const e = u * u * (3 - 2 * u)
      const tx = foot.x + d.x * Math.cos(yaw)
      const tz = foot.z + d.x * Math.sin(yaw)
      const ty = foot.y + d.y + d.p.h / 2
      this.at.set(
        d.from.x + (tx - d.from.x) * e,
        d.from.y + (ty - d.from.y) * e + Math.sin(u * Math.PI) * 0.9,
        d.from.z + (tz - d.from.z) * e,
      )
      if (was < 1 && u >= 1) {
        d.squash = 1
        landed(d.i)
      }
      d.squash = Math.max(0, d.squash - dt * 6)
      const k = d.squash
      this.q.setFromAxisAngle(UP, (1 - u) * d.turn - yaw)
      this.s.set(
        d.p.w * (1 + k * 0.14),
        d.p.h * 0.985 * (1 - k * 0.35),
        d.p.d * (1 + k * 0.14),
      )
      this.m.compose(this.at, this.q, this.s)
      boxes.put(this.m, d.p.kind, foot.y, 1)
    }
  }
}
