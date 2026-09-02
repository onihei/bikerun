import { BIKE_BODY_Y, GRAVITY, RAMP_HEIGHT, RAMP_LENGTH, ROOF_HEIGHT } from './constants'
import {
  airTime,
  idealTakeoff,
  jumpAirTime,
  jumpDistance,
  jumpDistanceFor,
  jumpYAt,
  rampLaunchVy,
  speedAt,
} from './physics'
import type { Coin, JumpType, Obstacle, ObstacleKind, PatternResult } from './types'

export const HURDLE_MIN_HEIGHT = 0.42
export const HURDLE_MAX_HEIGHT = 0.78
/** ダブルジャンプが必要な高い壁 */
export const WALL_MIN_HEIGHT = 1.1
export const WALL_MAX_HEIGHT = 1.35
export const WALL_VARIANT = 4
/** 見た目バリエーションごとの進行方向の長さ: cone / log / crate / bale / wall */
export const HURDLE_LENGTHS = [0.7, 0.9, 1.0, 1.1, 0.5]

const secs = (dist: number, s: number): number => speedAt(dist) * s

function makeObstacle(
  kind: ObstacleKind,
  dist: number,
  length: number,
  height: number,
  variant: number,
  jump: JumpType = 'single',
): Obstacle {
  return {
    kind,
    dist,
    length,
    height,
    variant,
    jump,
    passed: false,
    judged: false,
    clearance: Infinity,
  }
}

export function makeHurdle(
  dist: number,
  difficulty: number,
  rnd: () => number,
): Obstacle {
  const variant = Math.floor(rnd() * 4)
  const h =
    HURDLE_MIN_HEIGHT +
    (HURDLE_MAX_HEIGHT - HURDLE_MIN_HEIGHT) *
      Math.min(1, difficulty * (0.7 + rnd() * 0.5))
  return makeObstacle('hurdle', dist, HURDLE_LENGTHS[variant], h, variant)
}

/** 高い壁。1回のジャンプでは越えられない */
export function makeWall(dist: number, difficulty: number, rnd: () => number): Obstacle {
  const h =
    WALL_MIN_HEIGHT +
    (WALL_MAX_HEIGHT - WALL_MIN_HEIGHT) * Math.min(1, difficulty * (0.6 + rnd() * 0.6))
  return makeObstacle(
    'hurdle',
    dist,
    HURDLE_LENGTHS[WALL_VARIANT],
    h,
    WALL_VARIANT,
    'double',
  )
}

/** 穴。幅はその地点の速度で飛べる距離に対する割合で決める */
export function makePit(dist: number, difficulty: number, rnd: () => number): Obstacle {
  const jd = jumpDistanceFor(speedAt(dist), 'single')
  const frac = 0.35 + 0.35 * difficulty * (0.6 + rnd() * 0.4)
  return makeObstacle('pit', dist, jd * frac, 0, 0)
}

/** 広い穴。1回のジャンプでは届かず、ダブルなら余裕を持って届く幅 */
export function makeWidePit(
  dist: number,
  difficulty: number,
  rnd: () => number,
): Obstacle {
  const speed = speedAt(dist)
  const w = speed * (0.64 + 0.05 * difficulty * (0.5 + rnd() * 0.5)) + 0.5
  return makeObstacle('pit', dist, w, 0, 0, 'double')
}

export function makeRamp(dist: number): Obstacle {
  return makeObstacle('ramp', dist, RAMP_LENGTH, RAMP_HEIGHT, 0)
}

/** 天井。下でダブルジャンプすると頭をぶつける */
export function makeRoof(start: number, end: number): Obstacle {
  return makeObstacle('roof', start, end - start, ROOF_HEIGHT, 0)
}

/** 踏切位置 takeoff から初速 vy で飛んだ放物線に沿ったコイン列（ジャンプ台用） */
export function arcCoins(
  takeoff: number,
  speed: number,
  vy: number,
  count: number,
  baseY = 0,
): Coin[] {
  const total = airTime(vy)
  return Array.from({ length: count }, (_, i) => {
    const t = (total * (i + 1)) / (count + 1)
    return {
      dist: takeoff + speed * t,
      y: baseY + vy * t - (GRAVITY * t * t) / 2 + BIKE_BODY_Y,
      taken: false,
      missed: false,
    }
  })
}

/** ジャンプ種類ごとの軌道に沿ったコイン列（タイミングと種類の目印） */
export function profileCoins(
  takeoff: number,
  speed: number,
  type: JumpType,
  count: number,
): Coin[] {
  const total = jumpAirTime(type)
  return Array.from({ length: count }, (_, i) => {
    const t = (total * (i + 1)) / (count + 1)
    return {
      dist: takeoff + speed * t,
      y: jumpYAt(t, type) + BIKE_BODY_Y,
      taken: false,
      missed: false,
    }
  })
}

function lineCoins(start: number, count: number, spacing = 2.2): Coin[] {
  return Array.from({ length: count }, (_, i) => ({
    dist: start + i * spacing,
    y: BIKE_BODY_Y,
    taken: false,
    missed: false,
  }))
}

/** 障害物 o を理想的に越えたときの着地位置 */
export function landingAfter(o: Obstacle): number {
  const speed = speedAt(o.dist)
  if (o.kind === 'ramp') {
    return o.dist + o.length + jumpDistance(speed, rampLaunchVy(speed))
  }
  return idealTakeoff(o, speed) + jumpDistanceFor(speed, o.jump)
}

/** prev の着地から gapSec 秒走ったところに next の理想踏切が来るよう、next の開始位置を決める */
function placeAfter(prev: Obstacle, gapSec: number, next: Obstacle): Obstacle {
  const landing = landingAfter(prev)
  const speed = speedAt(landing)
  const ideal = landing + speed * gapSec
  next.dist = ideal + jumpDistanceFor(speed, next.jump) / 2 - next.length / 2
  return next
}

function hopCoins(o: Obstacle, count: number): Coin[] {
  const speed = speedAt(o.dist)
  return profileCoins(idealTakeoff(o, speed), speed, o.jump, count)
}

/** 障害物列のあとの息継ぎ区間 */
const recovery = (dist: number, d: number, rnd: () => number): number =>
  secs(dist, 1.3 - 0.55 * d + rnd() * 0.4)

/** ハードル1本。理想の放物線にコインを並べて誘導する */
function patternSingle(dist: number, d: number, rnd: () => number): PatternResult {
  const h = makeHurdle(dist, d, rnd)
  return {
    obstacles: [h],
    coins: hopCoins(h, 5),
    length: h.length + recovery(dist, d, rnd),
  }
}

/** 高い壁1枚（ダブル） */
function patternWall(dist: number, d: number, rnd: () => number): PatternResult {
  const w = makeWall(dist, d, rnd)
  return {
    obstacles: [w],
    coins: hopCoins(w, 6),
    length: w.length + recovery(dist, d, rnd),
  }
}

/** ハードル2〜3本を一定のリズムで */
function patternRhythm(dist: number, d: number, rnd: () => number): PatternResult {
  const n = d > 0.45 && rnd() < 0.5 ? 3 : 2
  const obstacles: Obstacle[] = [makeHurdle(dist, d, rnd)]
  for (let i = 1; i < n; i++) {
    obstacles.push(
      placeAfter(
        obstacles[i - 1],
        0.32 + 0.3 * (1 - d) + rnd() * 0.1,
        makeHurdle(dist, d, rnd),
      ),
    )
  }
  const last = obstacles[n - 1]
  return {
    obstacles,
    coins: obstacles.flatMap((h) => hopCoins(h, 3)),
    length: last.dist + last.length - dist + recovery(last.dist, d, rnd),
  }
}

/** ハードルと壁が混ざったリズム。1回か2回かの判断を連続で迫る */
function patternMixed(dist: number, d: number, rnd: () => number): PatternResult {
  const n = d > 0.6 && rnd() < 0.5 ? 3 : 2
  const make = () => (rnd() < 0.5 ? makeHurdle(dist, d, rnd) : makeWall(dist, d, rnd))
  const obstacles: Obstacle[] = [make()]
  for (let i = 1; i < n; i++) {
    obstacles.push(
      placeAfter(obstacles[i - 1], 0.38 + 0.3 * (1 - d) + rnd() * 0.1, make()),
    )
  }
  const last = obstacles[n - 1]
  return {
    obstacles,
    coins: obstacles.flatMap((h) => hopCoins(h, 3)),
    length: last.dist + last.length - dist + recovery(last.dist, d, rnd),
  }
}

function patternPit(dist: number, d: number, rnd: () => number): PatternResult {
  const p = makePit(dist, d, rnd)
  return {
    obstacles: [p],
    coins: hopCoins(p, 5),
    length: p.length + recovery(dist, d, rnd),
  }
}

/** 広い穴（ダブル） */
function patternWidePit(dist: number, d: number, rnd: () => number): PatternResult {
  const p = makeWidePit(dist, d, rnd)
  return {
    obstacles: [p],
    coins: hopCoins(p, 6),
    length: p.length + recovery(dist, d, rnd),
  }
}

/** 天井の下にハードル。1回ジャンプでだけ抜けられる */
function patternRoof(dist: number, d: number, rnd: () => number): PatternResult {
  const speed = speedAt(dist)
  const h = makeHurdle(dist, d, rnd)
  const ideal = dist + speed * 0.45
  h.dist = ideal + jumpDistanceFor(speed, 'single') / 2 - h.length / 2
  const roof = makeRoof(dist, ideal + speed * 0.75)
  return {
    obstacles: [roof, h],
    coins: hopCoins(h, 4),
    length: roof.length + recovery(dist, d, rnd),
  }
}

/** ジャンプ台。高難度では着地後に穴が続く */
function patternRamp(dist: number, d: number, rnd: () => number): PatternResult {
  const r = makeRamp(dist)
  const speed = speedAt(dist)
  const coins = arcCoins(r.dist + r.length, speed, rampLaunchVy(speed), 7, RAMP_HEIGHT)
  const obstacles: Obstacle[] = [r]
  let end = landingAfter(r)
  if (d > 0.45 && rnd() < 0.5) {
    const p = placeAfter(r, 0.5 + 0.3 * (1 - d), makePit(end, d, rnd))
    obstacles.push(p)
    coins.push(...hopCoins(p, 4))
    end = p.dist + p.length
  }
  return { obstacles, coins, length: end - dist + secs(end, 1.1 - 0.3 * d + rnd() * 0.4) }
}

/** ハードル → 穴 */
function patternHurdlePit(dist: number, d: number, rnd: () => number): PatternResult {
  const h = makeHurdle(dist, d, rnd)
  const p = placeAfter(
    h,
    0.4 + 0.3 * (1 - d) + rnd() * 0.1,
    makePit(landingAfter(h), d, rnd),
  )
  return {
    obstacles: [h, p],
    coins: [...hopCoins(h, 3), ...hopCoins(p, 4)],
    length: p.dist + p.length - dist + recovery(p.dist, d, rnd),
  }
}

/** 障害物なしのコイン列（息継ぎ） */
function patternBreather(dist: number, d: number, rnd: () => number): PatternResult {
  const count = 5 + Math.floor(rnd() * 4)
  const spacing = 2.2
  return {
    obstacles: [],
    coins: lineCoins(dist, count, spacing),
    length: count * spacing + secs(dist, 0.5 + rnd() * 0.4 - 0.2 * d),
  }
}

interface WeightedPattern {
  fn: (dist: number, difficulty: number, rnd: () => number) => PatternResult
  weight: (difficulty: number) => number
}

const PATTERNS: WeightedPattern[] = [
  { fn: patternSingle, weight: (d) => 1.0 - 0.45 * d },
  { fn: patternRhythm, weight: (d) => 0.15 + 0.6 * d },
  { fn: patternPit, weight: (d) => 0.5 + 0.2 * d },
  { fn: patternRamp, weight: (d) => (d < 0.08 ? 0.25 : 0.5) },
  { fn: patternHurdlePit, weight: (d) => (d < 0.25 ? 0 : 0.3 + 0.4 * d) },
  { fn: patternBreather, weight: (d) => 0.45 - 0.35 * d },
  { fn: patternWall, weight: (d) => (d < 0.06 ? 0 : 0.5 + 0.5 * d) },
  { fn: patternWidePit, weight: (d) => (d < 0.15 ? 0 : 0.3 + 0.5 * d) },
  { fn: patternRoof, weight: (d) => (d < 0.12 ? 0 : 0.4 + 0.5 * d) },
  { fn: patternMixed, weight: (d) => (d < 0.35 ? 0 : 0.3 + 0.9 * d) },
]

export function generatePattern(
  dist: number,
  difficulty: number,
  rnd: () => number = Math.random,
): PatternResult {
  const weights = PATTERNS.map((p) => p.weight(difficulty))
  const total = weights.reduce((a, b) => a + b, 0)
  let roll = rnd() * total
  for (let i = 0; i < PATTERNS.length; i++) {
    roll -= weights[i]
    if (roll <= 0) return PATTERNS[i].fn(dist, difficulty, rnd)
  }
  return patternSingle(dist, difficulty, rnd)
}
