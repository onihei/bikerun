import {
  BASE_SPEED,
  BIG_AIR_SCORE,
  BIKE_BODY_Y,
  BIKE_HALF_LEN,
  BIKE_TOP,
  BOOST_DURATION,
  BOOST_MULT,
  CLOSE_CLEARANCE,
  CLOSE_SCORE,
  COIN_RANGE_X,
  COIN_RANGE_Y,
  COIN_SCORE,
  DESPAWN_BEHIND,
  DIFFICULTY_LENGTH,
  EDGE_SNAP,
  FALL_CRASH_Y,
  FLIP_DURATION,
  FLIP_SCORE,
  FLIP_TOLERANCE,
  GOOD_SCORE,
  GRAVITY,
  HOP_VY,
  JUMP_BUFFER_SEC,
  LIP_BONUS_VY,
  LIP_WINDOW_SEC,
  MAX_SPEED,
  PERFECT_COMBO_BONUS,
  PERFECT_COMBO_CAP,
  PERFECT_SCORE,
  PHYSICS_STEP,
  PIT_MARGIN,
  SPAWN_HORIZON,
  SPAWN_START,
  ZONE_LENGTH,
} from './constants'
import { generatePattern } from './patterns'
import {
  doubleVyAt,
  idealTakeoff,
  obstacleCenter,
  perfectTolerance,
  rampLaunchVy,
  rampSurface,
  speedAt,
} from './physics'
import type { Coin, JumpType, Obstacle, SpawnFn } from './types'

export type RunPhase = 'idle' | 'countdown' | 'running' | 'crashed'
export type CrashReason = 'hurdle' | 'pit' | 'flip' | 'roof'
export type Judge = 'perfect' | 'good'
export type TapResult = 'jump' | 'double' | 'lip' | 'flip' | 'buffer' | null

export interface RuntimeListeners {
  score?: (score: number) => void
  jump?: () => void
  doubleJump?: () => void
  /** ジャンプ台からの打ち上げ（自動・BIG AIR 共通） */
  launch?: () => void
  land?: (hard: boolean) => void
  judge?: (judge: Judge, combo: number, value: number) => void
  close?: (value: number) => void
  coin?: (streak: number, value: number) => void
  bigAir?: (value: number) => void
  flipStart?: () => void
  flip?: (count: number, value: number) => void
  comboBreak?: () => void
  zone?: (zone: number) => void
  crash?: (score: number, reason: CrashReason) => void
}

const TWO_PI = Math.PI * 2
const FLIP_RATE = TWO_PI / FLIP_DURATION

export class GameRuntime {
  phase: RunPhase = 'idle'
  /** コース上の自転車の位置（メートル） */
  traveled = 0
  speed = BASE_SPEED
  /** 接地点の高さ（路面 = 0） */
  y = 0
  vy = 0
  airborne = false
  /** ジャンプ台からの大ジャンプ中（空中タップでフリップ可） */
  bigAir = false
  flipAngle = 0
  flipTarget = 0
  /** PERFECT 直後の加速 0..1 */
  boost = 0
  zone = 0
  score = 0
  combo = 0
  bestCombo = 0
  perfectCount = 0
  coinCount = 0
  flipCount = 0
  doubleCount = 0
  coinStreak = 0
  jumpCount = 0
  obstacles: Obstacle[] = []
  coins: Coin[] = []
  listeners: RuntimeListeners = {}
  /** 現在のジャンプの踏切位置と速度（PERFECT 判定用） */
  takeoffX = 0
  takeoffSpeed = BASE_SPEED
  /** 現在のジャンプの種類。2回目のタップで 'double' になる */
  jumpType: JumpType = 'single'
  /** 踏切からの経過秒数 */
  airTimeElapsed = 0
  /** 接地中に乗っているジャンプ台（描画のピッチ用） */
  onRamp: Obstacle | null = null

  private falling = false
  private jumpBuffered = false
  private bonusScore = 0
  private nextSpawn = SPAWN_START
  private accumulator = 0
  private rnd: () => number = Math.random
  private spawner: SpawnFn

  constructor(spawner: SpawnFn = generatePattern) {
    this.spawner = spawner
  }

  get speed01(): number {
    return Math.max(0, Math.min(1, (this.speed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED)))
  }

  get difficulty(): number {
    return Math.min(1, this.traveled / DIFFICULTY_LENGTH)
  }

  /** 胴体中心の高さ（コイン判定・カメラ用） */
  get bodyY(): number {
    return this.y + BIKE_BODY_Y
  }

  reset(rnd: () => number = Math.random): void {
    this.phase = 'countdown'
    this.traveled = 0
    this.speed = BASE_SPEED
    this.y = 0
    this.vy = 0
    this.airborne = false
    this.bigAir = false
    this.flipAngle = 0
    this.flipTarget = 0
    this.boost = 0
    this.zone = 0
    this.score = 0
    this.combo = 0
    this.bestCombo = 0
    this.perfectCount = 0
    this.coinCount = 0
    this.flipCount = 0
    this.doubleCount = 0
    this.coinStreak = 0
    this.jumpCount = 0
    this.obstacles = []
    this.coins = []
    this.takeoffX = 0
    this.takeoffSpeed = BASE_SPEED
    this.jumpType = 'single'
    this.airTimeElapsed = 0
    this.onRamp = null
    this.falling = false
    this.jumpBuffered = false
    this.bonusScore = 0
    this.nextSpawn = SPAWN_START
    this.accumulator = 0
    this.rnd = rnd
  }

  start(): void {
    if (this.phase === 'countdown') this.phase = 'running'
  }

  /** 画面タップ。状況に応じてジャンプ / ダブルジャンプ / BIG AIR / フリップ / 先行入力になる */
  tap(): TapResult {
    if (this.phase !== 'running') return null
    if (!this.airborne) {
      const ramp = this.onRamp
      if (
        ramp &&
        this.traveled >= ramp.dist + ramp.length - this.speed * LIP_WINDOW_SEC
      ) {
        this.launch(rampLaunchVy(this.speed) + LIP_BONUS_VY, true)
        this.bonusScore += BIG_AIR_SCORE
        this.listeners.bigAir?.(BIG_AIR_SCORE)
        this.listeners.launch?.()
        return 'lip'
      }
      this.launch(HOP_VY, false)
      this.listeners.jump?.()
      return 'jump'
    }
    if (this.bigAir) {
      // 1回転ぶんまでは先行予約できる
      if (this.flipTarget - this.flipAngle >= TWO_PI) return null
      this.flipTarget += TWO_PI
      this.listeners.flipStart?.()
      return 'flip'
    }
    if (this.vy < 0 && this.y <= -this.vy * JUMP_BUFFER_SEC) {
      // 着地直前は次のジャンプの先行入力として扱う（弱いダブルより役に立つ）
      this.jumpBuffered = true
      return 'buffer'
    }
    if (this.jumpType === 'single' && !this.falling) {
      // 空中での2回目のタップ → ダブルジャンプ（1ジャンプにつき1回、いつでも）
      this.jumpType = 'double'
      this.vy = Math.max(this.vy, doubleVyAt(this.airTimeElapsed))
      this.doubleCount++
      this.listeners.doubleJump?.()
      return 'double'
    }
    return null
  }

  tick(dt: number): void {
    if (this.phase !== 'running' || dt <= 0) return
    this.accumulator += Math.min(dt, 0.1)
    while (this.accumulator >= PHYSICS_STEP) {
      this.accumulator -= PHYSICS_STEP
      this.step(PHYSICS_STEP)
      if (this.phase !== 'running') {
        this.accumulator = 0
        return
      }
    }
  }

  private rampAt(x: number): Obstacle | null {
    for (const o of this.obstacles) {
      if (o.kind === 'ramp' && x >= o.dist && x <= o.dist + o.length) return o
    }
    return null
  }

  private pitAt(x: number): Obstacle | null {
    for (const o of this.obstacles) {
      if (
        o.kind === 'pit' &&
        x >= o.dist + PIT_MARGIN &&
        x <= o.dist + o.length - PIT_MARGIN
      ) {
        return o
      }
    }
    return null
  }

  /** x 地点の地面の高さ。穴の上は -Infinity */
  private groundHeight(x: number): number {
    if (this.pitAt(x)) return -Infinity
    const ramp = this.rampAt(x)
    return ramp ? rampSurface(ramp, x) : 0
  }

  private launch(vy: number, bigAir: boolean): void {
    this.airborne = true
    this.falling = false
    this.vy = vy
    this.bigAir = bigAir
    this.flipAngle = 0
    this.flipTarget = 0
    this.takeoffX = this.traveled
    this.takeoffSpeed = this.speed
    this.jumpType = 'single'
    this.airTimeElapsed = 0
    this.onRamp = null
    this.jumpBuffered = false
    this.jumpCount++
  }

  private step(dt: number): void {
    this.boost = Math.max(0, this.boost - dt / BOOST_DURATION)
    this.speed = speedAt(this.traveled) * (1 + BOOST_MULT * this.boost)
    const prev = this.traveled
    const prevY = this.y
    this.traveled += this.speed * dt
    const x = this.traveled

    while (this.nextSpawn < x + SPAWN_HORIZON) {
      const p = this.spawner(this.nextSpawn, this.difficulty, this.rnd)
      this.obstacles.push(...p.obstacles)
      this.coins.push(...p.coins)
      this.nextSpawn += Math.max(8, p.length)
    }

    if (!this.airborne) {
      const ramp = this.rampAt(x)
      if (ramp) {
        this.onRamp = ramp
        this.y = rampSurface(ramp, x)
      } else if (this.onRamp) {
        // リップを抜けた → 自動で大ジャンプ
        this.y = this.onRamp.height
        this.launch(rampLaunchVy(this.speed), true)
        this.listeners.launch?.()
      } else if (this.pitAt(x)) {
        this.airborne = true
        this.falling = true
        this.bigAir = false
        this.vy = 0
      } else {
        this.y = 0
      }
    }

    if (this.airborne) {
      this.airTimeElapsed += dt
      this.vy -= GRAVITY * dt
      this.y += this.vy * dt
      if (this.flipAngle < this.flipTarget) {
        this.flipAngle = Math.min(this.flipTarget, this.flipAngle + FLIP_RATE * dt)
      }
      const groundNow = this.groundHeight(x)
      const groundPrev = this.groundHeight(prev)
      // 穴の上から向こう岸に差しかかるときは、縁の高さ付近にいないと落ちる
      const canLand =
        groundPrev > -Infinity
          ? prevY >= groundPrev - 1e-6
          : this.y >= groundNow - EDGE_SNAP
      if (this.vy <= 0 && groundNow > -Infinity && this.y <= groundNow && canLand) {
        this.land(groundNow, x)
        if (this.phase !== 'running') return
      } else if (
        this.y < FALL_CRASH_Y ||
        (this.y < -EDGE_SNAP && groundNow > -Infinity)
      ) {
        this.crash('pit')
        return
      }
    }

    const front = x + BIKE_HALF_LEN
    const back = x - BIKE_HALF_LEN
    for (const o of this.obstacles) {
      if (o.passed || o.kind === 'ramp') continue
      const end = o.dist + o.length
      if (o.kind === 'roof') {
        if (front >= o.dist && back <= end && this.y + BIKE_TOP > o.height) {
          this.crash('roof')
          return
        }
      } else if (o.kind === 'hurdle') {
        if (front >= o.dist && back <= end) {
          if (this.y < o.height) {
            this.crash('hurdle')
            return
          }
          o.clearance = Math.min(o.clearance, this.y - o.height)
        }
        // 中心を越えた時点で空中にいる = 飛び越え成功
        if (!o.judged && x >= obstacleCenter(o)) {
          o.judged = true
          if (this.airborne && !this.falling && !this.bigAir) this.judgeJump(o)
        }
      } else if (!o.judged && x >= end - PIT_MARGIN) {
        // 穴: 向こう岸に足がかかる位置で路面より上にいれば成功
        o.judged = true
        if (this.y >= -0.01 && !this.falling && !this.bigAir) this.judgeJump(o)
      }
      if (back > end) {
        o.passed = true
        if (o.kind === 'hurdle' && o.clearance < CLOSE_CLEARANCE) {
          this.bonusScore += CLOSE_SCORE
          this.listeners.close?.(CLOSE_SCORE)
        }
      }
    }

    const bodyY = this.y + BIKE_BODY_Y
    for (const c of this.coins) {
      if (c.taken || c.missed) continue
      if (Math.abs(c.dist - x) <= COIN_RANGE_X) {
        if (Math.abs(c.y - bodyY) <= COIN_RANGE_Y) {
          c.taken = true
          this.coinCount++
          this.coinStreak++
          this.bonusScore += COIN_SCORE
          this.listeners.coin?.(this.coinStreak, COIN_SCORE)
        }
      } else if (x - c.dist > COIN_RANGE_X) {
        c.missed = true
        this.coinStreak = 0
      }
    }

    const first = this.obstacles[0]
    if (first && first.dist + first.length < x - DESPAWN_BEHIND) {
      this.obstacles = this.obstacles.filter(
        (o) => o.dist + o.length >= x - DESPAWN_BEHIND,
      )
    }
    const firstCoin = this.coins[0]
    if (firstCoin && firstCoin.dist < x - DESPAWN_BEHIND) {
      this.coins = this.coins.filter((c) => c.dist >= x - DESPAWN_BEHIND)
    }

    const z = Math.floor(x / ZONE_LENGTH)
    if (z !== this.zone) {
      this.zone = z
      this.listeners.zone?.(z)
    }

    const s = Math.floor(x) + this.bonusScore
    if (s !== this.score) {
      this.score = s
      this.listeners.score?.(s)
    }
  }

  private judgeJump(o: Obstacle): void {
    const delta = this.takeoffX - idealTakeoff(o, this.takeoffSpeed)
    const rightType = this.jumpType === o.jump
    if (rightType && Math.abs(delta) <= perfectTolerance(this.takeoffSpeed)) {
      this.combo++
      this.bestCombo = Math.max(this.bestCombo, this.combo)
      this.perfectCount++
      const value =
        PERFECT_SCORE + PERFECT_COMBO_BONUS * Math.min(this.combo - 1, PERFECT_COMBO_CAP)
      this.bonusScore += value
      this.boost = 1
      this.listeners.judge?.('perfect', this.combo, value)
    } else {
      if (this.combo > 0) {
        this.combo = 0
        this.listeners.comboBreak?.()
      }
      this.bonusScore += GOOD_SCORE
      this.listeners.judge?.('good', 0, GOOD_SCORE)
    }
  }

  private land(ground: number, x: number): void {
    const hard = this.vy < -9
    this.y = ground
    this.airborne = false
    this.falling = false
    this.vy = 0
    this.onRamp = this.rampAt(x)
    if (this.bigAir) {
      const rem = this.flipAngle - Math.round(this.flipAngle / TWO_PI) * TWO_PI
      if (Math.abs(rem) > FLIP_TOLERANCE) {
        this.crash('flip')
        return
      }
      const n = Math.round(this.flipAngle / TWO_PI)
      if (n > 0) {
        this.flipCount += n
        const value = (FLIP_SCORE * n * (n + 1)) / 2
        this.bonusScore += value
        this.listeners.flip?.(n, value)
      }
    }
    this.bigAir = false
    this.flipAngle = 0
    this.flipTarget = 0
    this.listeners.land?.(hard)
    if (this.jumpBuffered) {
      this.jumpBuffered = false
      this.launch(HOP_VY, false)
      this.listeners.jump?.()
    }
  }

  private crash(reason: CrashReason): void {
    this.phase = 'crashed'
    this.listeners.crash?.(this.score, reason)
  }
}

export const runtime = new GameRuntime()
