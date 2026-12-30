import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three'
import type { Leg } from '../core/course'

/** 道の曲がりと高さ。計算 (core) はまっすぐな道で行い、見た目だけをここで曲げる */
const BACK = 14
const AHEAD = 150
const STEP_M = 2.5
export const PATH_N = Math.ceil((BACK + AHEAD) / STEP_M) + 1

export interface PathPoint {
  x: number
  y: number
  z: number
  yaw: number
}

const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

export class Path {
  /** 1 m ごとの向きと高さ */
  private yaw: Float32Array
  private px: Float32Array
  private pz: Float32Array
  private h: Float32Array
  private readonly n: number
  private readonly z0 = -40
  readonly data = new Float32Array(PATH_N * 4)
  readonly tex: DataTexture
  /** いまの向き・高さ */
  nowYaw = 0
  nowH = 0
  pitch = 0

  constructor(leg: Leg) {
    const L = leg.spec.length
    this.n = Math.ceil(L + 40 + 220)
    this.yaw = new Float32Array(this.n)
    this.px = new Float32Array(this.n)
    this.pz = new Float32Array(this.n)
    this.h = new Float32Array(this.n)
    let yaw = 0
    let x = 0
    let z = this.z0
    let h = 0
    for (let i = 0; i < this.n; i++) {
      const c = this.z0 + i
      let k = 0
      let g = 0
      for (const zone of leg.zones) {
        const e = smooth(Math.min(c - zone.z0 + 6, zone.z1 + 6 - c) / 10)
        if (e <= 0) continue
        if (zone.type === 'curve') k += zone.k * e * 0.062
        if (zone.type === 'slope') g += zone.h * e * 0.085
      }
      yaw += k
      this.yaw[i] = yaw
      this.px[i] = x
      this.pz[i] = z
      this.h[i] = h
      x += Math.sin(yaw)
      z += Math.cos(yaw)
      h += g
    }
    // 太鼓橋など、短い盛り上がり
    for (const b of leg.humps)
      for (let i = 0; i < this.n; i++) {
        const t = (this.z0 + i - b.z) / b.len
        if (Math.abs(t) < 1) this.h[i] += b.h * (0.5 + 0.5 * Math.cos(Math.PI * t))
      }
    this.tex = new DataTexture(this.data, PATH_N, 1, RGBAFormat, FloatType)
    this.tex.minFilter = this.tex.magFilter = NearestFilter
    this.update(0)
  }

  private sample(a: Float32Array, z: number): number {
    const f = Math.max(0, Math.min(this.n - 1.001, z - this.z0))
    const i = Math.floor(f)
    return a[i] + (a[i + 1] - a[i]) * (f - i)
  }

  heightAt(z: number): number {
    return this.sample(this.h, z)
  }

  /** 自転車がいま dist にいるとして、まわりの道の形を作り直す */
  update(dist: number): void {
    const yaw0 = this.sample(this.yaw, dist)
    const x0 = this.sample(this.px, dist)
    const z0 = this.sample(this.pz, dist)
    const h0 = this.sample(this.h, dist)
    this.nowYaw = yaw0
    this.nowH = h0
    this.pitch = Math.atan2(
      this.sample(this.h, dist + 3) - this.sample(this.h, dist - 1),
      4,
    )
    const c = Math.cos(yaw0)
    const s = Math.sin(yaw0)
    for (let i = 0; i < PATH_N; i++) {
      const z = dist - BACK + i * STEP_M
      const dx = this.sample(this.px, z) - x0
      const dz = this.sample(this.pz, z) - z0
      this.data[i * 4] = dx * c - dz * s
      this.data[i * 4 + 1] = this.sample(this.h, z) - h0
      this.data[i * 4 + 2] = -(dx * s + dz * c)
      this.data[i * 4 + 3] = this.sample(this.yaw, z) - yaw0
    }
    this.tex.needsUpdate = true
  }

  /** 前方 d m、道の中心から x m の所の、見た目の位置 */
  at(d: number, x: number, out: PathPoint): PathPoint {
    const f = Math.max(0, Math.min(PATH_N - 1.001, (d + BACK) / STEP_M))
    const i = Math.floor(f)
    const t = f - i
    const a = this.data
    const g = (k: number) => a[i * 4 + k] + (a[i * 4 + 4 + k] - a[i * 4 + k]) * t
    const yaw = g(3)
    out.x = g(0) + Math.cos(yaw) * x
    out.y = g(1)
    out.z = g(2) + Math.sin(yaw) * x
    out.yaw = yaw
    return out
  }
}

/** 頂点シェーダで使う、道に沿った置き方 */
export const PATH_GLSL = /* glsl */ `
uniform sampler2D uPath;
vec4 pathAt(float d) {
  float f = clamp((d + ${BACK.toFixed(1)}) / ${STEP_M.toFixed(1)}, 0.0, ${(PATH_N - 1.001).toFixed(3)});
  int i = int(floor(f));
  return mix(texelFetch(uPath, ivec2(i, 0), 0), texelFetch(uPath, ivec2(i + 1, 0), 0), fract(f));
}
// x = 道の中心から、d = 前方、y = 路面から
vec3 onPath(float x, float y, float d) {
  vec4 p = pathAt(d);
  return vec3(p.x + cos(p.w) * x, p.y + y, p.z + sin(p.w) * x);
}
`
