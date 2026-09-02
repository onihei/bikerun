import { describe, expect, it } from 'vitest'
import {
  BASE_SPEED,
  BIKE_HALF_LEN,
  BIKE_TOP,
  DOUBLE_TAU_LATE,
  DOUBLE_TAU_REF,
  GRAVITY,
  HOP_VY,
  PIT_MARGIN,
  ROOF_HEIGHT,
} from './constants'
import {
  airTime,
  apexHeight,
  hurdleTakeoffWindow,
  idealTakeoff,
  jumpAirTime,
  jumpApex,
  jumpDistance,
  jumpDistanceFor,
  jumpTimeAbove,
  jumpYAt,
  pitTakeoffWindow,
  rampSurface,
  speedAt,
  timeAbove,
} from './physics'
import type { JumpType, Obstacle } from './types'

const obstacle = (
  kind: Obstacle['kind'],
  dist: number,
  length: number,
  height: number,
  jump: JumpType = 'single',
): Obstacle => ({
  kind,
  dist,
  length,
  height,
  variant: 0,
  jump,
  passed: false,
  judged: false,
  clearance: Infinity,
})

describe('speedAt', () => {
  it('starts at BASE_SPEED and increases monotonically', () => {
    expect(speedAt(0)).toBeCloseTo(BASE_SPEED)
    expect(speedAt(500)).toBeGreaterThan(speedAt(100))
    expect(speedAt(100000)).toBeLessThanOrEqual(32)
  })
})

describe('single jump arc', () => {
  it('airTime / apexHeight / jumpDistance are consistent', () => {
    const t = airTime(HOP_VY)
    expect(t).toBeCloseTo((2 * HOP_VY) / GRAVITY)
    expect(apexHeight(HOP_VY)).toBeCloseTo((HOP_VY * HOP_VY) / (2 * GRAVITY))
    expect(jumpDistance(BASE_SPEED)).toBeCloseTo(BASE_SPEED * t)
    expect(jumpDistanceFor(BASE_SPEED, 'single')).toBeCloseTo(jumpDistance(BASE_SPEED))
  })

  it('timeAbove is symmetric around the apex and null when too high', () => {
    const t = timeAbove(0.5)!
    const total = airTime(HOP_VY)
    expect(t[0]).toBeGreaterThan(0)
    expect(t[1]).toBeLessThan(total)
    expect(t[0] + t[1]).toBeCloseTo(total)
    expect(timeAbove(apexHeight(HOP_VY) + 0.01)).toBeNull()
  })
})

describe('double jump arc', () => {
  it('flies higher and longer than a single jump when the second tap is early', () => {
    for (const tau of [0, 0.05, 0.1, 0.15, DOUBLE_TAU_LATE]) {
      expect(jumpApex('double', tau)).toBeGreaterThan(jumpApex('single') + 0.4)
      expect(jumpAirTime('double', tau)).toBeGreaterThan(jumpAirTime('single') + 0.15)
    }
  })

  it('has a nearly constant air time for early second taps', () => {
    const a = jumpAirTime('double', 0)
    const b = jumpAirTime('double', DOUBLE_TAU_LATE)
    expect(Math.abs(a - b)).toBeLessThan(0.08)
  })

  it('a late second tap is a lower extra hop that still extends the air time', () => {
    const late = 0.45
    expect(jumpApex('double', late)).toBeLessThan(jumpApex('double', DOUBLE_TAU_REF) - 0.4)
    expect(jumpApex('double', late)).toBeGreaterThan(jumpApex('single'))
    expect(jumpAirTime('double', late)).toBeGreaterThan(jumpAirTime('double', DOUBLE_TAU_REF))
    // 早いほど高い
    expect(jumpApex('double', 0.05)).toBeGreaterThan(jumpApex('double', 0.2))
  })

  it('jumpYAt is continuous at the second tap and lands at the air time', () => {
    const tau = 0.1
    expect(jumpYAt(tau, 'double', tau)).toBeCloseTo(jumpYAt(tau, 'single'))
    expect(jumpYAt(jumpAirTime('double', tau), 'double', tau)).toBeCloseTo(0, 5)
    expect(jumpYAt(jumpAirTime('single'), 'single')).toBeCloseTo(0, 5)
  })

  it('clears a tall wall that a single jump cannot', () => {
    expect(jumpTimeAbove(1.3, 'single')).toBeNull()
    const t = jumpTimeAbove(1.3, 'double')!
    expect(t[1] - t[0]).toBeGreaterThan(0.2)
  })

  it('a single jump stays under the roof and a double jump hits it', () => {
    expect(jumpApex('single') + BIKE_TOP).toBeLessThan(ROOF_HEIGHT)
    expect(jumpApex('double', DOUBLE_TAU_LATE) + BIKE_TOP).toBeGreaterThan(ROOF_HEIGHT)
  })
})

describe('takeoff windows', () => {
  it('hurdle window contains the ideal takeoff', () => {
    const h = obstacle('hurdle', 100, 0.9, 0.6)
    const w = hurdleTakeoffWindow(h, BASE_SPEED)!
    const ideal = idealTakeoff(h, BASE_SPEED)
    expect(w[0]).toBeLessThan(ideal)
    expect(w[1]).toBeGreaterThan(ideal)
    // 前端がハードルに触れる前に踏み切る必要がある
    expect(w[1]).toBeLessThan(h.dist - BIKE_HALF_LEN)
  })

  it('hurdle window is null when the hurdle is unclearable', () => {
    const h = obstacle('hurdle', 100, 0.9, apexHeight(HOP_VY) + 0.1)
    expect(hurdleTakeoffWindow(h, BASE_SPEED)).toBeNull()
  })

  it('wall window uses the double jump arc', () => {
    const w = obstacle('hurdle', 100, 0.5, 1.3, 'double')
    const win = hurdleTakeoffWindow(w, BASE_SPEED)!
    expect(win[1] - win[0]).toBeGreaterThan(1)
    expect(idealTakeoff(w, BASE_SPEED)).toBeLessThan(
      idealTakeoff({ ...w, jump: 'single' }, BASE_SPEED),
    )
  })

  it('pit window width equals jump distance minus inner width', () => {
    const p = obstacle('pit', 100, 4, 0)
    const w = pitTakeoffWindow(p, BASE_SPEED)!
    expect(w[1] - w[0]).toBeCloseTo(
      jumpDistance(BASE_SPEED) - (p.length - 2 * PIT_MARGIN),
    )
    expect(w[1]).toBeCloseTo(p.dist + PIT_MARGIN)
  })
})

describe('rampSurface', () => {
  it('rises linearly and clamps', () => {
    const r = obstacle('ramp', 10, 4, 1)
    expect(rampSurface(r, 10)).toBe(0)
    expect(rampSurface(r, 12)).toBeCloseTo(0.5)
    expect(rampSurface(r, 14)).toBe(1)
    expect(rampSurface(r, 99)).toBe(1)
  })
})
