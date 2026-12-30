import { Matrix4, Quaternion, Vector3 } from 'three'
import type { BoxBatch } from './boxes'
import type { Piece } from './tower'

interface Body {
  kind: number
  p: Vector3
  v: Vector3
  q: Quaternion
  w: Vector3
  half: Vector3
  inv: Vector3
  /** 箱の 3 つの軸 (世界の向き) */
  ax: [Vector3, Vector3, Vector3]
  /** 中心から角まで */
  r: number
  /** この刻みで、何かに触れたか */
  touch: boolean
  /** 落ち着いた時間 */
  still: number
  hits: number
}

const G = 9.8
/** これより長く落ち着いていたら、動かさない */
const REST = 0.35
const tmp = new Vector3()
const r = new Vector3()
const vel = new Vector3()
const imp = new Vector3()
const ang = new Vector3()
const iq = new Quaternion()
const dq = new Quaternion()
const d = new Vector3()
const n = new Vector3()
const cp = new Vector3()
const ra = new Vector3()
const rb = new Vector3()
const R = [
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
]
const Q = [
  [0, 0, 0],
  [0, 0, 0],
  [0, 0, 0],
]

/** 落ちたせいろ。角が地面に当たって、はずんで、折り重なる */
export class Debris {
  readonly list: Body[] = []
  ground: (x: number, z: number) => number = () => 0
  /** 地面に当たった強さを知らせる (音のため) */
  onHit: ((power: number, kind: number, at: Vector3) => void) | null = null
  private readonly m = new Matrix4()
  private readonly s = new Vector3()

  clear(): void {
    this.list.length = 0
  }

  /** 散らばったせいろの、左右のまん中 */
  get midX(): number {
    let x = 0
    for (const b of this.list) x += b.p.x
    return x / Math.max(1, this.list.length)
  }

  add(pc: Piece, v: Vector3, w: Vector3): void {
    const half = new Vector3(pc.w / 2, pc.h / 2, pc.d / 2)
    const b: Body = {
      kind: pc.kind,
      p: pc.at.clone(),
      v: v.clone(),
      q: pc.q.clone(),
      w: w.clone(),
      half,
      inv: new Vector3(
        3 / (half.y * half.y + half.z * half.z),
        3 / (half.x * half.x + half.z * half.z),
        3 / (half.x * half.x + half.y * half.y),
      ),
      ax: [new Vector3(), new Vector3(), new Vector3()],
      r: half.length(),
      touch: false,
      still: 0,
      hits: 0,
    }
    this.axes(b)
    this.list.push(b)
  }

  private axes(b: Body): void {
    b.ax[0].set(1, 0, 0).applyQuaternion(b.q)
    b.ax[1].set(0, 1, 0).applyQuaternion(b.q)
    b.ax[2].set(0, 0, 1).applyQuaternion(b.q)
  }

  /** drift = 町が手前へ流れる速さ (走りつづけているとき) */
  step(dt: number, drift: number): void {
    const k = Math.max(1, Math.ceil(dt / (1 / 120)))
    const h = dt / k
    const l = this.list
    for (let s = 0; s < k; s++) {
      for (const b of l) this.move(b, h, drift)
      for (let i = 0; i < l.length; i++)
        for (let j = i + 1; j < l.length; j++) this.touch(l[i], l[j])
      for (const b of l) {
        // 触れたまま、ほとんど動いていなければ、落ち着いたとみなす
        if (b.touch && b.v.lengthSq() < 0.05 && b.w.lengthSq() < 0.5) b.still += h
        else if (b.still < REST) b.still = 0
      }
    }
    for (let i = l.length - 1; i >= 0; i--) if (l[i].p.z > 9) l.splice(i, 1)
  }

  private move(b: Body, h: number, drift: number): void {
    b.p.z += drift * h
    b.touch = false
    if (b.still > REST) {
      b.touch = true
      return
    }
    b.v.y -= G * h
    b.p.addScaledVector(b.v, h)
    const wl = b.w.length()
    if (wl > 1e-4) {
      dq.setFromAxisAngle(tmp.copy(b.w).divideScalar(wl), wl * h)
      b.q.premultiply(dq).normalize()
      this.axes(b)
    }
    const g = this.ground(b.p.x, b.p.z)
    if (b.p.y - g > b.r) return
    let deep = 0
    for (let i = 0; i < 8; i++) {
      r.set(0, 0, 0)
        .addScaledVector(b.ax[0], i & 1 ? b.half.x : -b.half.x)
        .addScaledVector(b.ax[1], i & 2 ? b.half.y : -b.half.y)
        .addScaledVector(b.ax[2], i & 4 ? b.half.z : -b.half.z)
      const y = b.p.y + r.y - g
      if (y >= 0) continue
      deep = Math.max(deep, -y)
      vel.copy(b.w).cross(r).add(b.v)
      if (vel.y > 0) continue
      // 当たった角にだけ、はね返りと摩擦をかける
      const e = vel.y < -0.8 ? 0.34 : 0
      const jn = (-(1 + e) * vel.y) / (1 + this.resist(b, r, tmp.set(0, 1, 0)))
      const vt = Math.hypot(vel.x, vel.z)
      const jt = Math.min(0.5 * jn, vt * 0.5)
      imp.set(vt > 1e-4 ? (-vel.x / vt) * jt : 0, jn, vt > 1e-4 ? (-vel.z / vt) * jt : 0)
      b.v.add(imp)
      this.spin(b, r, imp, 1)
      if (vel.y < -1.2 && b.hits < 4) {
        b.hits++
        this.onHit?.(Math.min(1, -vel.y / 7), b.kind, b.p)
      }
    }
    if (deep > 0) {
      b.touch = true
      b.p.y += deep * 0.7
      b.w.multiplyScalar(1 - 1.8 * h)
    }
  }

  /** at の所を along の向きに突いたときの、回りにくさの逆数 */
  private resist(b: Body, at: Vector3, along: Vector3): number {
    ang.copy(at).cross(along).applyQuaternion(iq.copy(b.q).invert())
    return ang.x * ang.x * b.inv.x + ang.y * ang.y * b.inv.y + ang.z * ang.z * b.inv.z
  }

  private spin(b: Body, at: Vector3, j: Vector3, sign: number): void {
    ang
      .copy(at)
      .cross(j)
      .applyQuaternion(iq.copy(b.q).invert())
      .multiply(b.inv)
      .applyQuaternion(b.q)
    b.w.addScaledVector(ang, sign)
    const l = b.w.length()
    if (l > 22) b.w.multiplyScalar(22 / l)
  }

  /** 箱と箱。いちばん浅くめりこんだ向きに押し離して、当たった所を突く */
  private touch(a: Body, b: Body): void {
    if (a.still > REST && b.still > REST) return
    d.copy(b.p).sub(a.p)
    const far = a.r + b.r
    if (d.lengthSq() > far * far) return
    const A = [a.half.x, a.half.y, a.half.z]
    const B = [b.half.x, b.half.y, b.half.z]
    const t = [d.dot(a.ax[0]), d.dot(a.ax[1]), d.dot(a.ax[2])]
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        R[i][j] = a.ax[i].dot(b.ax[j])
        Q[i][j] = Math.abs(R[i][j]) + 1e-5
      }
    let best = 1e9
    let face = 0
    for (let i = 0; i < 3; i++) {
      const pen = A[i] + B[0] * Q[i][0] + B[1] * Q[i][1] + B[2] * Q[i][2] - Math.abs(t[i])
      if (pen < 0) return
      if (pen < best) {
        best = pen
        face = 1
        n.copy(a.ax[i]).multiplyScalar(t[i] < 0 ? -1 : 1)
      }
    }
    for (let j = 0; j < 3; j++) {
      const s = t[0] * R[0][j] + t[1] * R[1][j] + t[2] * R[2][j]
      const pen = B[j] + A[0] * Q[0][j] + A[1] * Q[1][j] + A[2] * Q[2][j] - Math.abs(s)
      if (pen < 0) return
      if (pen < best * 0.95 - 0.001) {
        best = pen
        face = 2
        n.copy(b.ax[j]).multiplyScalar(s < 0 ? -1 : 1)
      }
    }
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        tmp.copy(a.ax[i]).cross(b.ax[j])
        const l = tmp.length()
        if (l < 0.05) continue
        const i1 = (i + 1) % 3
        const i2 = (i + 2) % 3
        const j1 = (j + 1) % 3
        const j2 = (j + 2) % 3
        const s = d.dot(tmp)
        const pen =
          (A[i1] * Q[i2][j] +
            A[i2] * Q[i1][j] +
            B[j1] * Q[i][j2] +
            B[j2] * Q[i][j1] -
            Math.abs(s)) /
          l
        if (pen < 0) return
        if (pen < best * 0.9 - 0.002) {
          best = pen
          face = 0
          n.copy(tmp).multiplyScalar((s < 0 ? -1 : 1) / l)
        }
      }
    a.touch = b.touch = true
    // 触れている所。面と面なら、重なっている広さの真ん中
    if (face === 1) this.patch(b, n, -1, a, cp)
    else if (face === 2) this.patch(a, n, 1, b, cp)
    else {
      this.patch(a, n, 1, null, cp)
      this.patch(b, n, -1, null, tmp.set(0, 0, 0))
      cp.add(tmp).multiplyScalar(0.5)
    }
    ra.copy(cp).sub(a.p)
    rb.copy(cp).sub(b.p)
    vel.copy(b.w).cross(rb).add(b.v).sub(ang.copy(a.w).cross(ra)).sub(a.v)
    const vn = vel.dot(n)
    // 眠っている箱は、強く当たられたときだけ目を覚ます
    if (vn < -0.7) a.still = b.still = 0
    const ma = a.still > REST ? 0 : 1
    const mb = b.still > REST ? 0 : 1
    if (vn < 0) {
      const e = vn < -1 ? 0.22 : 0
      const jn =
        (-(1 + e) * vn) /
        (ma * (1 + this.resist(a, ra, n)) + mb * (1 + this.resist(b, rb, n)))
      vel.addScaledVector(n, -vn)
      const vt = vel.length()
      imp.copy(n).multiplyScalar(jn)
      if (vt > 1e-4) imp.addScaledVector(vel, -Math.min(0.45 * jn, vt * 0.25) / vt)
      if (ma) {
        a.v.sub(imp)
        this.spin(a, ra, imp, -1)
      }
      if (mb) {
        b.v.add(imp)
        this.spin(b, rb, imp, 1)
      }
    }
    const push = (Math.max(0, best - 0.002) * 0.6) / Math.max(1, ma + mb)
    if (ma) a.p.addScaledVector(n, -push)
    if (mb) b.p.addScaledVector(n, push)
  }

  /** sign·n の側に、いちばん出ている角の平均。on があれば、その箱の面の内に収める */
  private patch(
    b: Body,
    along: Vector3,
    sign: number,
    on: Body | null,
    out: Vector3,
  ): void {
    let top = -1e9
    for (let i = 0; i < 8; i++)
      top = Math.max(top, this.vertex(b, i, r).dot(along) * sign)
    let k = 0
    const sum = [0, 0, 0]
    for (let i = 0; i < 8; i++) {
      this.vertex(b, i, r)
      if (r.dot(along) * sign < top - 0.012) continue
      r.add(b.p)
      if (on) {
        r.sub(on.p)
        const x = Math.max(-on.half.x, Math.min(on.half.x, r.dot(on.ax[0])))
        const y = Math.max(-on.half.y, Math.min(on.half.y, r.dot(on.ax[1])))
        const z = Math.max(-on.half.z, Math.min(on.half.z, r.dot(on.ax[2])))
        r.copy(on.p)
          .addScaledVector(on.ax[0], x)
          .addScaledVector(on.ax[1], y)
          .addScaledVector(on.ax[2], z)
      }
      sum[0] += r.x
      sum[1] += r.y
      sum[2] += r.z
      k++
    }
    out.set(sum[0] / k, sum[1] / k, sum[2] / k)
  }

  private vertex(b: Body, i: number, out: Vector3): Vector3 {
    return out
      .set(0, 0, 0)
      .addScaledVector(b.ax[0], i & 1 ? b.half.x : -b.half.x)
      .addScaledVector(b.ax[1], i & 2 ? b.half.y : -b.half.y)
      .addScaledVector(b.ax[2], i & 4 ? b.half.z : -b.half.z)
  }

  draw(batch: BoxBatch): void {
    for (const b of this.list) {
      this.s.set(b.half.x * 2, b.half.y * 2, b.half.z * 2)
      this.m.compose(b.p, b.q, this.s)
      batch.put(this.m, b.kind, this.ground(b.p.x, b.p.z), 1)
    }
  }
}
