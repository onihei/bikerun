import { Vector3 } from 'three'

/** 飛び散る小物。丼のかけら、そば、土煙、汗 */
export interface Bit {
  s: string
  p: Vector3
  v: Vector3
  /** 大きさの倍率と、育つ速さ */
  k: number
  grow: number
  roll: number
  spin: number
  t: number
  life: number
  /** 重力。0 = 浮いたまま */
  g: number
  /** 地面で止まる */
  lands: boolean
  flat: boolean
  /** 地面に着いて止まった時刻 (t)。負なら、まだ */
  downT: number
  /** 自転車といっしょに動く (町に取り残されない) */
  stay: boolean
  /** 裏返しの絵 */
  flip: boolean
}

type Draw = (b: Bit, ground: number) => void

export class Bits {
  readonly list: Bit[] = []
  private seq = 0

  clear(): void {
    this.list.length = 0
  }

  add(
    s: string,
    p: Vector3,
    o: Partial<Omit<Bit, 's' | 'p' | 'v'>> & { v?: [number, number, number] } = {},
  ): void {
    if (this.list.length > 70) this.list.shift()
    // 同じ奥行きに 2 枚重なると、縞になってちらつく。1 枚ごとに、紙の厚みだけずらす
    const at = p.clone()
    at.z += (this.seq++ % 9) * 0.011
    this.list.push({
      s,
      p: at,
      v: new Vector3(...(o.v ?? [0, 0, 0])),
      k: o.k ?? 1,
      grow: o.grow ?? 0,
      roll: o.roll ?? 0,
      spin: o.spin ?? 0,
      t: 0,
      life: o.life ?? 0.6,
      g: o.g ?? 0,
      lands: o.lands ?? false,
      flat: false,
      downT: -1,
      stay: o.stay ?? false,
      flip: o.flip ?? false,
    })
  }

  step(
    dt: number,
    drift: number,
    ground: (x: number, z: number) => number,
    draw: Draw,
  ): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i]
      b.t += dt
      if (b.t >= b.life || b.p.z > 6) {
        this.list.splice(i, 1)
        continue
      }
      if (!b.stay) b.p.z += drift * dt
      const y = ground(b.p.x, b.p.z)
      if (!b.flat) {
        b.v.y -= b.g * dt
        b.p.addScaledVector(b.v, dt)
        b.roll += b.spin * dt
        b.k += b.grow * dt
        if (b.lands && b.p.y <= y) {
          b.p.y = y
          if (b.v.y < -1.6) {
            // 1 度だけ、小さくはずむ
            b.v.y *= -0.28
            b.v.x *= 0.5
            b.v.z *= 0.4
            b.spin *= 0.5
          } else {
            b.flat = true
            b.downT = b.t
            b.v.set(0, 0, 0)
          }
        }
      }
      draw(b, y)
    }
  }
}
