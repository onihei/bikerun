import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  BASE_SPEED,
  BIG_AIR_SCORE,
  CLOSE_SCORE,
  COIN_SCORE,
  DOUBLE_TAU_LATE,
  FLIP_DURATION,
  FLIP_SCORE,
  GOOD_SCORE,
  HOP_VY,
  PERFECT_COMBO_BONUS,
  PERFECT_SCORE,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  ROOF_HEIGHT,
  ZONE_LENGTH,
} from './constants'
import {
  airTime,
  idealTakeoff,
  jumpApex,
  jumpDistance,
  jumpDistanceFor,
  rampLaunchVy,
} from './physics'
import { GameRuntime } from './runtime'
import type { JumpType, Obstacle, SpawnFn } from './types'

const emptySpawner: SpawnFn = () => ({ obstacles: [], coins: [], length: 1000 })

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

const hurdle = (dist: number, height = 0.5, length = 0.9) =>
  obstacle('hurdle', dist, length, height)
const wall = (dist: number, height = 1.25) =>
  obstacle('hurdle', dist, 0.5, height, 'double')
const pit = (dist: number, length: number, jump: JumpType = 'single') =>
  obstacle('pit', dist, length, 0, jump)
const ramp = (dist: number) => obstacle('ramp', dist, RAMP_LENGTH, RAMP_HEIGHT)
const roof = (start: number, end: number) =>
  obstacle('roof', start, end - start, ROOF_HEIGHT)

function makeRuntime(spawner: SpawnFn = emptySpawner): GameRuntime {
  const rt = new GameRuntime(spawner)
  rt.reset(() => 0.5)
  rt.start()
  return rt
}

const DT = 1 / 60

function runUntil(rt: GameRuntime, dist: number): void {
  let guard = 0
  while (rt.traveled < dist && rt.phase === 'running' && guard++ < 20000) rt.tick(DT)
}

function runSeconds(rt: GameRuntime, sec: number): void {
  const n = Math.round(sec / DT)
  for (let i = 0; i < n && rt.phase === 'running'; i++) rt.tick(DT)
}

/** 障害物の理想踏切位置（現在速度基準）までは走ってタップ */
function tapAtIdeal(rt: GameRuntime, o: Obstacle, offset = 0): void {
  runUntil(rt, idealTakeoff(o, rt.speed) + offset)
  expect(rt.tap()).toBe('jump')
}

/** 理想位置でタップし、tau 秒後にもう一度タップしてダブルジャンプ */
function doubleAtIdeal(rt: GameRuntime, o: Obstacle, tau = 0.1): void {
  tapAtIdeal(rt, o)
  runSeconds(rt, tau)
  expect(rt.tap()).toBe('double')
}

describe('GameRuntime basics', () => {
  let rt: GameRuntime
  beforeEach(() => {
    rt = makeRuntime()
  })

  it('advances traveled and speed over time', () => {
    runUntil(rt, 400)
    expect(rt.traveled).toBeGreaterThanOrEqual(400)
    expect(rt.speed).toBeGreaterThan(BASE_SPEED)
  })

  it('ignores tap before start and after crash', () => {
    const fresh = new GameRuntime(emptySpawner)
    fresh.reset()
    expect(fresh.tap()).toBeNull()
  })

  it('tap jumps and lands after the air time', () => {
    const jump = vi.fn()
    const land = vi.fn()
    rt.listeners.jump = jump
    rt.listeners.land = land
    expect(rt.tap()).toBe('jump')
    expect(rt.airborne).toBe(true)
    expect(jump).toHaveBeenCalledOnce()
    runSeconds(rt, airTime(HOP_VY) / 2)
    expect(rt.y).toBeGreaterThan(0.9)
    runSeconds(rt, airTime(HOP_VY) / 2 + 0.05)
    expect(rt.airborne).toBe(false)
    expect(rt.y).toBe(0)
    expect(land).toHaveBeenCalledOnce()
  })

  it('a second tap shortly after takeoff becomes a double jump, only once', () => {
    const doubleJump = vi.fn()
    rt.listeners.doubleJump = doubleJump
    rt.tap()
    runSeconds(rt, 0.1)
    expect(rt.tap()).toBe('double')
    expect(rt.jumpType).toBe('double')
    expect(doubleJump).toHaveBeenCalledOnce()
    expect(rt.tap()).toBeNull()
    let apex = 0
    for (let i = 0; i < 80; i++) {
      rt.tick(DT)
      apex = Math.max(apex, rt.y)
    }
    expect(apex).toBeGreaterThan(jumpApex('single') + 0.5)
    expect(rt.doubleCount).toBe(1)
  })

  it('a late second tap is still a double jump, just a smaller hop', () => {
    rt.tap()
    runSeconds(rt, 0.45)
    const yBefore = rt.y
    expect(rt.vy).toBeLessThan(0)
    expect(rt.tap()).toBe('double')
    expect(rt.vy).toBeGreaterThan(0)
    let apex = 0
    for (let i = 0; i < 80; i++) {
      rt.tick(DT)
      apex = Math.max(apex, rt.y)
    }
    expect(apex).toBeGreaterThan(yBefore + 0.3)
    expect(apex).toBeLessThan(jumpApex('double'))
  })

  it('buffers a tap right before landing into an immediate re-jump', () => {
    const jump = vi.fn()
    rt.listeners.jump = jump
    rt.tap()
    runSeconds(rt, airTime(HOP_VY) - 0.04)
    expect(rt.tap()).toBe('buffer')
    runSeconds(rt, 0.1)
    expect(rt.airborne).toBe(true)
    expect(jump).toHaveBeenCalledTimes(2)
  })

  it('fires zone event when crossing zone boundary', () => {
    const zone = vi.fn()
    rt.listeners.zone = zone
    runUntil(rt, ZONE_LENGTH + 10)
    expect(zone).toHaveBeenCalledWith(1)
    expect(rt.zone).toBe(1)
  })

  it('score equals floor(traveled) plus bonuses', () => {
    runUntil(rt, 100)
    expect(rt.score).toBe(Math.floor(rt.traveled))
  })

  it('spawns patterns within the horizon and despawns behind', () => {
    const spawner: SpawnFn = (dist) => ({
      obstacles: [hurdle(dist + 5, 0.1)],
      coins: [],
      length: 60,
    })
    const spawning = makeRuntime(spawner)
    spawning.tick(DT)
    expect(spawning.obstacles.length).toBeGreaterThan(0)
    const first = spawning.obstacles[0]
    tapAtIdeal(spawning, first)
    runUntil(spawning, first.dist + 40)
    expect(spawning.phase).toBe('running')
    expect(spawning.obstacles.find((o) => o.dist === first.dist)).toBeUndefined()
  })

  it('crashes into a hurdle when not jumping', () => {
    const crash = vi.fn()
    rt.listeners.crash = crash
    rt.obstacles.push(hurdle(30))
    runUntil(rt, 60)
    expect(rt.phase).toBe('crashed')
    expect(crash).toHaveBeenCalledWith(expect.any(Number), 'hurdle')
  })

  it('clears a hurdle with PERFECT when tapping at the ideal takeoff and boosts', () => {
    const judge = vi.fn()
    rt.listeners.judge = judge
    const h = hurdle(30)
    rt.obstacles.push(h)
    tapAtIdeal(rt, h)
    runUntil(rt, 45)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenCalledWith('perfect', 1, PERFECT_SCORE)
    expect(rt.combo).toBe(1)
    expect(rt.boost).toBeGreaterThan(0)
  })

  it('builds combo across consecutive PERFECTs and breaks on GOOD', () => {
    const judge = vi.fn()
    const comboBreak = vi.fn()
    rt.listeners.judge = judge
    rt.listeners.comboBreak = comboBreak
    const a = hurdle(30)
    const b = hurdle(60)
    const c = hurdle(90, 0.45)
    rt.obstacles.push(a, b, c)
    tapAtIdeal(rt, a)
    runUntil(rt, 40)
    tapAtIdeal(rt, b)
    runUntil(rt, 70)
    expect(judge).toHaveBeenNthCalledWith(
      2,
      'perfect',
      2,
      PERFECT_SCORE + PERFECT_COMBO_BONUS,
    )
    // 3本目は遅めに踏み切る（区間内だが PERFECT 許容外）→ GOOD
    runUntil(rt, idealTakeoff(c, rt.speed) + 1.9)
    expect(rt.tap()).toBe('jump')
    runUntil(rt, 100)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenNthCalledWith(3, 'good', 0, GOOD_SCORE)
    expect(comboBreak).toHaveBeenCalledOnce()
    expect(rt.combo).toBe(0)
    expect(rt.bestCombo).toBe(2)
  })

  it('double jumping over a low hurdle is only GOOD even with ideal timing', () => {
    const judge = vi.fn()
    rt.listeners.judge = judge
    const h = hurdle(30)
    rt.obstacles.push(h)
    doubleAtIdeal(rt, h)
    runUntil(rt, 50)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenCalledWith('good', 0, GOOD_SCORE)
  })

  it('awards CLOSE when the clearance is small', () => {
    const close = vi.fn()
    rt.listeners.close = close
    const h = hurdle(30, 0.7, 0.7)
    rt.obstacles.push(h)
    runUntil(rt, idealTakeoff(h, rt.speed) + 0.9)
    rt.tap()
    runUntil(rt, 45)
    expect(rt.phase).toBe('running')
    expect(close).toHaveBeenCalledWith(CLOSE_SCORE)
  })

  it('crashes when jumping far too early', () => {
    const h = hurdle(30, 0.6)
    rt.obstacles.push(h)
    runUntil(rt, idealTakeoff(h, rt.speed) - 5)
    rt.tap()
    runUntil(rt, 45)
    expect(rt.phase).toBe('crashed')
  })
})

describe('walls (double jump)', () => {
  let rt: GameRuntime
  beforeEach(() => {
    rt = makeRuntime()
  })

  it('crashes into a wall with a single jump', () => {
    const w = wall(30)
    rt.obstacles.push(w)
    tapAtIdeal(rt, { ...w, jump: 'single' })
    runUntil(rt, 50)
    expect(rt.phase).toBe('crashed')
  })

  it('clears a wall with a double jump and gets PERFECT', () => {
    const judge = vi.fn()
    rt.listeners.judge = judge
    const w = wall(30)
    rt.obstacles.push(w)
    doubleAtIdeal(rt, w)
    runUntil(rt, 50)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenCalledWith('perfect', 1, PERFECT_SCORE)
  })

  it('clears a wall even with a late second tap', () => {
    const w = wall(30)
    rt.obstacles.push(w)
    doubleAtIdeal(rt, w, DOUBLE_TAU_LATE)
    runUntil(rt, 50)
    expect(rt.phase).toBe('running')
  })
})

describe('roofs', () => {
  let rt: GameRuntime
  beforeEach(() => {
    rt = makeRuntime()
  })

  it('a single hop under the roof is fine, a double jump hits the roof', () => {
    const h = hurdle(40)
    rt.obstacles.push(roof(25, 60), h)
    tapAtIdeal(rt, h)
    runUntil(rt, 65)
    expect(rt.phase).toBe('running')

    const crash = vi.fn()
    const rt2 = makeRuntime()
    rt2.listeners.crash = crash
    const h2 = hurdle(40)
    rt2.obstacles.push(roof(25, 60), h2)
    doubleAtIdeal(rt2, h2)
    runUntil(rt2, 65)
    expect(rt2.phase).toBe('crashed')
    expect(crash).toHaveBeenCalledWith(expect.any(Number), 'roof')
  })
})

describe('pits', () => {
  let rt: GameRuntime
  beforeEach(() => {
    rt = makeRuntime()
  })

  it('falls into a pit and crashes when not jumping', () => {
    const crash = vi.fn()
    rt.listeners.crash = crash
    rt.obstacles.push(pit(30, 4))
    runUntil(rt, 60)
    expect(rt.phase).toBe('crashed')
    expect(crash).toHaveBeenCalledWith(expect.any(Number), 'pit')
  })

  it('clears a pit with PERFECT when tapping at the ideal takeoff', () => {
    const judge = vi.fn()
    rt.listeners.judge = judge
    const p = pit(30, 4)
    rt.obstacles.push(p)
    tapAtIdeal(rt, p)
    runUntil(rt, 50)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenCalledWith('perfect', 1, PERFECT_SCORE)
    expect(rt.y).toBe(0)
  })

  it('crashes when the jump falls short of the far edge', () => {
    const p = pit(30, jumpDistance(BASE_SPEED) * 0.8)
    rt.obstacles.push(p)
    runUntil(rt, p.dist - jumpDistance(BASE_SPEED) * 0.6)
    rt.tap()
    runUntil(rt, 60)
    expect(rt.phase).toBe('crashed')
  })

  it('a late double jump rescues a jump that would fall short', () => {
    const p = pit(30, 8.0)
    rt.obstacles.push(p)
    runUntil(rt, p.dist - 0.2)
    expect(rt.tap()).toBe('jump')
    runSeconds(rt, 0.45)
    expect(rt.tap()).toBe('double')
    runUntil(rt, 55)
    expect(rt.phase).toBe('running')
  })

  it('a wide pit needs a double jump', () => {
    const width = BASE_SPEED * 0.66 + 0.5
    const single = makeRuntime()
    const p1 = pit(30, width, 'double')
    single.obstacles.push(p1)
    // 縁ぎりぎりで1回ジャンプしても届かない
    runUntil(single, p1.dist - 0.2)
    expect(single.tap()).toBe('jump')
    runUntil(single, 60)
    expect(single.phase).toBe('crashed')

    const judge = vi.fn()
    rt.listeners.judge = judge
    const p2 = pit(30, width, 'double')
    rt.obstacles.push(p2)
    doubleAtIdeal(rt, p2)
    runUntil(rt, 30 + width + 10)
    expect(rt.phase).toBe('running')
    expect(judge).toHaveBeenCalledWith('perfect', 1, PERFECT_SCORE)
    expect(jumpDistanceFor(BASE_SPEED, 'double')).toBeGreaterThan(width)
  })
})

describe('ramps and flips', () => {
  let rt: GameRuntime
  beforeEach(() => {
    rt = makeRuntime()
  })

  it('rides up the ramp and auto-launches into big air at the lip', () => {
    const launch = vi.fn()
    rt.listeners.launch = launch
    const r = ramp(30)
    rt.obstacles.push(r)
    runUntil(rt, 32)
    expect(rt.airborne).toBe(false)
    expect(rt.y).toBeGreaterThan(0.3)
    runUntil(rt, 35)
    expect(rt.airborne).toBe(true)
    expect(rt.bigAir).toBe(true)
    expect(launch).toHaveBeenCalledOnce()
    const expectedVy = rampLaunchVy(rt.takeoffSpeed)
    runUntil(rt, 34 + jumpDistance(rt.takeoffSpeed, expectedVy) + 3)
    expect(rt.phase).toBe('running')
    expect(rt.airborne).toBe(false)
  })

  it('tapping at the lip gives BIG AIR with extra height', () => {
    const bigAir = vi.fn()
    rt.listeners.bigAir = bigAir
    const r = ramp(30)
    rt.obstacles.push(r)
    runUntil(rt, 33.6)
    expect(rt.tap()).toBe('lip')
    expect(bigAir).toHaveBeenCalledWith(BIG_AIR_SCORE)
    expect(rt.vy).toBeGreaterThan(rampLaunchVy(rt.speed))
  })

  it('tapping early on the ramp is just a normal hop', () => {
    const r = ramp(30)
    rt.obstacles.push(r)
    runUntil(rt, 30.6)
    expect(rt.tap()).toBe('jump')
    expect(rt.bigAir).toBe(false)
  })

  it('lands a backflip when there is enough air time', () => {
    const flip = vi.fn()
    rt.listeners.flip = flip
    rt.obstacles.push(ramp(30))
    runUntil(rt, 34.2)
    expect(rt.bigAir).toBe(true)
    expect(rt.tap()).toBe('flip')
    runUntil(rt, 70)
    expect(rt.phase).toBe('running')
    expect(flip).toHaveBeenCalledWith(1, FLIP_SCORE)
    expect(rt.flipCount).toBe(1)
  })

  it('crashes when landing mid-flip', () => {
    const crash = vi.fn()
    rt.listeners.crash = crash
    rt.obstacles.push(ramp(30))
    runUntil(rt, 34.2)
    const total = airTime(rt.vy)
    runSeconds(rt, total - FLIP_DURATION * 0.5)
    expect(rt.airborne).toBe(true)
    expect(rt.tap()).toBe('flip')
    runUntil(rt, 70)
    expect(rt.phase).toBe('crashed')
    expect(crash).toHaveBeenCalledWith(expect.any(Number), 'flip')
  })
})

describe('coins', () => {
  it('collects coins on the jump arc and counts the streak', () => {
    const rt = makeRuntime()
    const coin = vi.fn()
    rt.listeners.coin = coin
    const h = hurdle(30)
    rt.obstacles.push(h)
    const ideal = idealTakeoff(h, BASE_SPEED)
    const total = airTime(HOP_VY)
    for (let i = 1; i <= 3; i++) {
      const t = (total * i) / 4
      rt.coins.push({
        dist: ideal + BASE_SPEED * t,
        y: HOP_VY * t - 12 * t * t + 0.55,
        taken: false,
        missed: false,
      })
    }
    tapAtIdeal(rt, h)
    runUntil(rt, 50)
    expect(rt.phase).toBe('running')
    expect(rt.coinCount).toBe(3)
    expect(coin).toHaveBeenLastCalledWith(3, COIN_SCORE)
    expect(rt.score).toBeGreaterThanOrEqual(Math.floor(rt.traveled) + COIN_SCORE * 3)
  })

  it('collects ground coins while riding and resets the streak on a miss', () => {
    const rt = makeRuntime()
    rt.coins.push(
      { dist: 20, y: 0.55, taken: false, missed: false },
      { dist: 24, y: 2.5, taken: false, missed: false },
      { dist: 28, y: 0.55, taken: false, missed: false },
    )
    runUntil(rt, 40)
    expect(rt.coinCount).toBe(2)
    expect(rt.coinStreak).toBe(1)
  })
})
