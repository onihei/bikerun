import { describe, expect, it } from 'vitest'
import { BIKE_BODY_Y, BIKE_TOP, DOUBLE_TAU_LATE } from './constants'
import { generatePattern, landingAfter, WALL_VARIANT } from './patterns'
import {
  hurdleTakeoffWindow,
  idealTakeoff,
  jumpAirTime,
  jumpYAt,
  pitTakeoffWindow,
  speedAt,
  takeoffWindow,
} from './physics'
import type { Obstacle } from './types'

function seededRnd(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

/** 踏切可能区間の時間幅（秒） */
function windowSeconds(o: Obstacle, tau?: number): number {
  const speed = speedAt(o.dist)
  const w =
    o.kind === 'hurdle'
      ? hurdleTakeoffWindow(o, speed, tau)
      : o.kind === 'pit'
        ? pitTakeoffWindow(o, speed, tau)
        : takeoffWindow(o, speed)
  if (!w) return 0
  return (w[1] - w[0]) / speed
}

const SEEDS = 500
const cases = (mul: number) =>
  Array.from({ length: SEEDS }, (_, i) => {
    const seed = i + 1
    return {
      seed,
      rnd: seededRnd(seed * mul),
      difficulty: (seed % 11) / 10,
      dist: 40 + (seed % 7) * 400,
    }
  })

describe('generatePattern', () => {
  it('every hurdle/pit has a takeoff window of at least 0.12s with the required jump', () => {
    for (const c of cases(1)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      for (const o of p.obstacles) {
        if (o.kind === 'ramp' || o.kind === 'roof') continue
        expect(
          windowSeconds(o),
          `seed ${c.seed} ${o.kind}/${o.jump}`,
        ).toBeGreaterThanOrEqual(0.12)
      }
    }
  })

  it('double obstacles stay clearable even with a late second tap', () => {
    for (const c of cases(3)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      for (const o of p.obstacles) {
        if (o.jump !== 'double') continue
        expect(
          windowSeconds(o, DOUBLE_TAU_LATE),
          `seed ${c.seed}`,
        ).toBeGreaterThan(0.05)
      }
    }
  })

  it('double obstacles cannot be cleared with a single jump', () => {
    for (const c of cases(5)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      for (const o of p.obstacles) {
        if (o.jump !== 'double') continue
        const asSingle: Obstacle = { ...o, jump: 'single' }
        const speed = speedAt(o.dist)
        const w =
          o.kind === 'hurdle'
            ? hurdleTakeoffWindow(asSingle, speed)
            : pitTakeoffWindow(asSingle, speed)
        expect(w, `seed ${c.seed} ${o.kind}`).toBeNull()
        if (o.kind === 'hurdle') expect(o.variant).toBe(WALL_VARIANT)
      }
    }
  })

  it('roof sections: a single hop from the ideal fits under, a double jump hits the roof', () => {
    let roofs = 0
    for (const c of cases(11)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      const roof = p.obstacles.find((o) => o.kind === 'roof')
      if (!roof) continue
      roofs++
      const inside = p.obstacles.filter((o) => o.kind === 'hurdle')
      expect(inside.length).toBeGreaterThan(0)
      for (const h of inside) {
        expect(h.jump).toBe('single')
        const speed = speedAt(h.dist)
        const ideal = idealTakeoff(h, speed)
        expect(ideal).toBeGreaterThan(roof.dist)
        expect(h.dist + h.length).toBeLessThan(roof.dist + roof.length)
        // ダブルジャンプの頂点は天井の下にあり、頭をぶつける
        const apexT = jumpAirTime('double') / 2
        const apexX = ideal + speed * apexT
        expect(apexX).toBeLessThan(roof.dist + roof.length)
        expect(jumpYAt(apexT, 'double') + BIKE_TOP).toBeGreaterThan(roof.height)
      }
    }
    expect(roofs).toBeGreaterThan(10)
  })

  it('obstacles are ordered and leave ground time between landing and the next takeoff', () => {
    for (const c of cases(7919)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      const jumps = p.obstacles.filter((o) => o.kind !== 'roof')
      for (let i = 1; i < jumps.length; i++) {
        const a = jumps[i - 1]
        const b = jumps[i]
        expect(b.dist).toBeGreaterThan(a.dist + a.length)
        const landing = landingAfter(a)
        const speed = speedAt(landing)
        const nextTakeoff = b.kind === 'ramp' ? b.dist : idealTakeoff(b, speedAt(b.dist))
        expect((nextTakeoff - landing) / speed, `seed ${c.seed}`).toBeGreaterThanOrEqual(
          0.22,
        )
      }
    }
  })

  it('pattern length covers all obstacles and is positive', () => {
    for (const c of cases(31)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      expect(p.length).toBeGreaterThan(0)
      for (const o of p.obstacles) {
        expect(o.dist).toBeGreaterThanOrEqual(c.dist)
        expect(o.dist + o.length).toBeLessThanOrEqual(c.dist + p.length + 1e-6)
      }
    }
  })

  it('never places a ground-level coin inside a hurdle or over a pit', () => {
    for (const c of cases(101)) {
      const p = generatePattern(c.dist, c.difficulty, c.rnd)
      for (const coin of p.coins) {
        for (const o of p.obstacles) {
          if (o.kind === 'ramp' || o.kind === 'roof') continue
          const inside = coin.dist >= o.dist && coin.dist <= o.dist + o.length
          if (!inside) continue
          const minY = o.kind === 'hurdle' ? o.height + BIKE_BODY_Y : BIKE_BODY_Y + 0.05
          expect(coin.y, `seed ${c.seed}`).toBeGreaterThan(minY)
        }
      }
    }
  })
})
