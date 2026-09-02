import {
  BASE_SPEED,
  BIKE_HALF_LEN,
  DOUBLE_MIN_VY,
  DOUBLE_TAU_REF,
  DOUBLE_VY,
  GRAVITY,
  HOP_VY,
  LIP_WINDOW_SEC,
  MAX_SPEED,
  PERFECT_TOL_MIN,
  PERFECT_TOL_SEC,
  PIT_MARGIN,
  RAMP_VY_BASE,
  RAMP_VY_PER_SPEED,
  SPEED_RAMP,
} from './constants'
import type { JumpType, Obstacle } from './types'

/** ブーストを除いた走行距離ごとの基本速度 */
export function speedAt(traveled: number): number {
  return (
    BASE_SPEED +
    (MAX_SPEED - BASE_SPEED) * (1 - Math.exp(-Math.max(0, traveled) / SPEED_RAMP))
  )
}

export function airTime(vy: number): number {
  return (2 * vy) / GRAVITY
}

export function apexHeight(vy: number): number {
  return (vy * vy) / (2 * GRAVITY)
}

/** 平地で初速 vy で踏み切ってから着地するまでに進む距離（ジャンプ台用） */
export function jumpDistance(speed: number, vy: number = HOP_VY): number {
  return speed * airTime(vy)
}

export function rampLaunchVy(speed: number): number {
  return RAMP_VY_BASE + speed * RAMP_VY_PER_SPEED
}

export function perfectTolerance(speed: number): number {
  return PERFECT_TOL_MIN + speed * PERFECT_TOL_SEC
}

export function obstacleCenter(o: Obstacle): number {
  return o.dist + o.length / 2
}

// ---- ジャンプの軌道（1回 / ダブル）----

/** 踏切から tau 秒後の2回目タップで与える鉛直速度。早いほど高く、遅くても小さなホップ */
export function doubleVyAt(tau: number): number {
  return Math.max(DOUBLE_VY - GRAVITY * tau, DOUBLE_MIN_VY)
}

const singleY = (t: number): number => HOP_VY * t - (GRAVITY / 2) * t * t

/** 踏切から t 秒後の高さ */
export function jumpYAt(t: number, type: JumpType, tau: number = DOUBLE_TAU_REF): number {
  if (type === 'single' || t <= tau) return singleY(t)
  const yTau = singleY(tau)
  const vTau = doubleVyAt(tau)
  const s = t - tau
  return yTau + vTau * s - (GRAVITY / 2) * s * s
}

/** 滞空時間 */
export function jumpAirTime(type: JumpType, tau: number = DOUBLE_TAU_REF): number {
  if (type === 'single') return airTime(HOP_VY)
  const yTau = singleY(tau)
  const vTau = doubleVyAt(tau)
  return tau + (vTau + Math.sqrt(vTau * vTau + 2 * GRAVITY * yTau)) / GRAVITY
}

export function jumpApex(type: JumpType, tau: number = DOUBLE_TAU_REF): number {
  if (type === 'single') return apexHeight(HOP_VY)
  const vTau = doubleVyAt(tau)
  return singleY(tau) + (vTau * vTau) / (2 * GRAVITY)
}

export function jumpDistanceFor(
  speed: number,
  type: JumpType,
  tau: number = DOUBLE_TAU_REF,
): number {
  return speed * jumpAirTime(type, tau)
}

/** 放物線の頂点が障害物の中心に来る踏切位置（障害物が要求するジャンプ種類で計算） */
export function idealTakeoff(
  o: Obstacle,
  speed: number,
  tau: number = DOUBLE_TAU_REF,
): number {
  return obstacleCenter(o) - jumpDistanceFor(speed, o.jump, tau) / 2
}

/** 初速 vy の放物線で高さ h を超えている時間区間 [t0, t1]。届かなければ null */
export function timeAbove(h: number, vy: number = HOP_VY): [number, number] | null {
  // vy t - (g/2) t^2 = h
  const a = GRAVITY / 2
  const disc = vy * vy - 4 * a * h
  if (disc <= 0) return null
  const s = Math.sqrt(disc)
  return [(vy - s) / (2 * a), (vy + s) / (2 * a)]
}

/** ジャンプ種類ごとの、高さ h を超えている時間区間 */
export function jumpTimeAbove(
  h: number,
  type: JumpType,
  tau: number = DOUBLE_TAU_REF,
): [number, number] | null {
  if (type === 'single') return timeAbove(h, HOP_VY)
  const yTau = singleY(tau)
  const vTau = doubleVyAt(tau)
  // 第2区間: vTau s - (g/2) s^2 = h - yTau
  const a = GRAVITY / 2
  const c = h - yTau
  const disc = vTau * vTau - 4 * a * c
  if (disc <= 0) return null
  const sq = Math.sqrt(disc)
  const end = tau + (vTau + sq) / (2 * a)
  if (c > 0) return [tau + (vTau - sq) / (2 * a), end]
  // 2回目のタップ時点で既に h より高い → 上昇中に h を越えた時刻から
  const first = timeAbove(h, HOP_VY)
  return [first ? first[0] : 0, end]
}

/** ハードルを飛び越えられる踏切位置の区間 [xMin, xMax]（自転車の前後長を考慮） */
export function hurdleTakeoffWindow(
  o: Obstacle,
  speed: number,
  tau: number = DOUBLE_TAU_REF,
): [number, number] | null {
  const t = jumpTimeAbove(o.height, o.jump, tau)
  if (!t) return null
  // 前端がハードルに達する時点で既に h より高く、後端が抜ける時点でまだ h より高い
  const xMax = o.dist - BIKE_HALF_LEN - speed * t[0]
  const xMin = o.dist + o.length + BIKE_HALF_LEN - speed * t[1]
  return xMin <= xMax ? [xMin, xMax] : null
}

/** 穴を飛び越えられる踏切位置の区間 */
export function pitTakeoffWindow(
  o: Obstacle,
  speed: number,
  tau: number = DOUBLE_TAU_REF,
): [number, number] | null {
  const xMax = o.dist + PIT_MARGIN
  const xMin = o.dist + o.length - PIT_MARGIN - jumpDistanceFor(speed, o.jump, tau)
  return xMin <= xMax ? [xMin, xMax] : null
}

/** ジャンプ台で BIG AIR になるタップ区間（リップ直前） */
export function lipWindow(o: Obstacle, speed: number): [number, number] {
  const end = o.dist + o.length
  return [Math.max(o.dist, end - speed * LIP_WINDOW_SEC), end]
}

export function takeoffWindow(o: Obstacle, speed: number): [number, number] | null {
  switch (o.kind) {
    case 'hurdle':
      return hurdleTakeoffWindow(o, speed)
    case 'pit':
      return pitTakeoffWindow(o, speed)
    case 'ramp':
      return lipWindow(o, speed)
    case 'roof':
      return null
  }
}

/** ジャンプ台の斜面の高さ */
export function rampSurface(o: Obstacle, x: number): number {
  const t = Math.max(0, Math.min(1, (x - o.dist) / o.length))
  return o.height * t
}
