import { SIZE, heft, lull, obstacleX, obstacleZ, zoneAt } from '../core/course'
import { makeRng, type Rng } from '../core/rng'
import type { Sim } from '../core/sim'
import { ease, settle, towerParams } from '../core/tower'
import { BIKE, HIT, PICK, ROAD, SLOW, TOWER, WIND } from '../core/tuning'

/** 人のまねをする遊び手。見てから手が動くまでの遅れと、指のずれを持つ */
export interface Skill {
  name: string
  /** 見えてから指が動くまで (実時間) */
  delay: number
  /** その遅れの分を、頭の中でどれだけ先読みできるか (0〜1) */
  predict: number
  /** 考え直す間隔 */
  every: number
  /** 先を読む長さ */
  horizon: number
  /** 指の止まる所のずれ (m) */
  slip: number
  /** 物の位置の読み違い (m) */
  blur: number
  /** 指の速さの限り (m/s) */
  finger: number
  /** 注文より、これだけ多くまでなら欲張る */
  brave: number
  /** 札 1 枚を、どれだけほしがるか (ふつうは 1) */
  lust?: number
  /** これより大きく揺れると、なだめにかかる */
  calm: number
  /** 決めたことを続ける強さ */
  stick: number
  /** 先を読むとき、手の出おくれをどれだけ見こむか (秒) */
  late: number
  /** 風と曲がり道の先読み。0 = いまの押しが続くと思っている、1 = のぼりのなびきを見て、先まで分かっている */
  wind: number
  /** 「おっとっと!」で、つい逆へ切ってしまう割合。1 回ごとに半分になり、2 軒目からは 4 割。0 でなければ、2% より下にはならない */
  err: number
  /**
   * 「おっとっと!」に息をのんで、手が止まる長さ (秒)。回ごとに 0.6〜1.8 倍にばらつく。
   * 遅れの 6 割と足して、手が動くまで、はじめての人 0.5〜1.1 秒、慣れた人 0.4〜0.85 秒、上手な人 0.27〜0.57 秒
   */
  gasp: number
  /** 1 秒あたり、気がそれる割合。猫を見たり、枚数を数えたり。そのあいだ、手は止まる */
  lapse: number
  /** 札を取ると塔が押されることを、どれだけ見こめるか (0〜1) */
  wary: number
  /** 「おっとっと!」で寄せる幅。要る幅の何倍か [小さいとき, 大きいとき] */
  lean: readonly [number, number]
  /** はじめて見る電車を、来た側へよければいいと分かる割合。2 本目からは、みんな分かっている */
  rail: number
}

export const SKILLS: Record<string, Skill> = {
  /** はじめての人。物はよけるが、塔のことはまだ分かっていない */
  novice: {
    name: 'novice',
    delay: 0.34,
    predict: 0.4,
    every: 0.22,
    horizon: 1.1,
    slip: 0.18,
    blur: 0.18,
    finger: 7,
    brave: 4,
    calm: 0.95,
    stick: 0.5,
    late: 0.06,
    wind: 0,
    err: 0.3,
    gasp: 0.5,
    lapse: 0.14,
    wary: 0.2,
    lean: [0.7, 1.9],
    rail: 0.92,
  },
  good: {
    name: 'good',
    delay: 0.2,
    predict: 0.9,
    every: 0.1,
    horizon: 1.9,
    slip: 0.05,
    blur: 0.05,
    finger: 11,
    brave: 9,
    calm: 0.5,
    stick: 0.2,
    late: 0.04,
    wind: 1,
    err: 0,
    gasp: 0.25,
    lapse: 0.02,
    wary: 1,
    lean: [1.05, 1.35],
    rail: 1,
  },
  normal: {
    name: 'normal',
    delay: 0.27,
    predict: 0.7,
    every: 0.16,
    horizon: 1.45,
    slip: 0.12,
    blur: 0.12,
    finger: 8,
    brave: 6,
    calm: 0.5,
    stick: 0.35,
    late: 0.12,
    wind: 0.6,
    err: 0.04,
    gasp: 0.38,
    lapse: 0.07,
    wary: 0.6,
    lean: [0.9, 1.6],
    rail: 1,
  },
  poor: {
    name: 'poor',
    delay: 0.36,
    predict: 0.35,
    every: 0.24,
    horizon: 1.05,
    slip: 0.2,
    blur: 0.2,
    finger: 6,
    brave: 2,
    calm: 0.55,
    stick: 0.45,
    late: 0.08,
    wind: 0,
    err: 0.35,
    gasp: 0.56,
    lapse: 0.18,
    wary: 0,
    lean: [0.6, 2],
    rail: 0.8,
  },
}

interface Seen {
  t: number
  x: number
  vx: number
  s: number
  v: number
  dist: number
}

const DT = 1 / 40
const XS = [-2.2, -1.65, -1.1, -0.55, 0, 0.55, 1.1, 1.65, 2.2]

export class Bot {
  private readonly rng: Rng
  private readonly seen: Seen[] = []
  private wait = 0
  private plan: readonly [number, number, number] = [0, 0, 0.3]
  private planAt = 0
  private hand = 0
  private t = 0
  private readonly ghost = new Map<number, number>()
  private was = false
  private crits = 0
  private slipT = 0
  /** 気がそれている残り */
  private away = 0
  private gaspT = 0
  /** 危機で寄せる行き先と、それでも起き上がらないときに、押し足すまで */
  private lean = 0
  private moreT = 0
  /** いま寄せている向き */
  private dir = 0

  constructor(
    readonly skill: Skill,
    seed = 1,
  ) {
    this.rng = makeRng(seed * 7919 + 13)
    this.brave = skill.brave * (0.75 + 0.5 * this.rng())
    this.rail = this.rng() < skill.rail
  }
  private rail: boolean
  /** この回の度胸 */
  readonly brave: number

  private noise(a: number): number {
    return (this.rng() + this.rng() - 1) * a * 1.6
  }

  /** 実時間で dt 進める。sim.target を書きかえる */
  drive(sim: Sim, dt: number): void {
    this.t += dt
    if (sim.phase !== 'ride') {
      this.seen.length = 0
      this.hand = sim.target
      this.wait = 0
      this.plan = [sim.target, sim.target, 0]
      this.ghost.clear()
      return
    }
    this.seen.push({
      t: this.t,
      x: sim.x,
      vx: sim.vx,
      s: sim.sway.s,
      v: sim.sway.v,
      dist: sim.dist,
    })
    while (this.seen.length > 2 && this.seen[1].t <= this.t - this.skill.delay)
      this.seen.shift()
    this.wait -= dt
    if (this.rng() < this.skill.lapse * dt) this.away = 0.3 + 0.5 * this.rng()
    this.away -= dt
    if (this.wait <= 0 && this.away <= 0 && !sim.crit) {
      this.wait = this.skill.every * (0.8 + 0.4 * this.rng())
      this.think(sim)
    }
    if (sim.crit && !this.was) {
      this.crits++
      const r = this.rng()
      this.gaspT = this.skill.delay * 0.6 + this.skill.gasp * (0.6 + 1.2 * r * r)
      this.slipT =
        this.rng() <
        Math.max(
          this.skill.err ? 0.02 : 0,
          this.skill.err * (sim.leg ? 0.4 : 1) * 0.5 ** (this.crits - 1),
        )
          ? this.gaspT + 0.3
          : 0
      this.moreT = 0
      this.dir = sim.plight.dir
    } else if (sim.crit && this.dir !== sim.plight.dir) {
      // 塔が返ってきた。こんどは身構えているので、息をのむのは半分
      this.dir = sim.plight.dir
      const r = this.rng()
      this.gaspT = this.skill.delay * 0.6 + this.skill.gasp * 0.5 * (0.6 + 1.2 * r * r)
      this.slipT = 0
      this.moreT = 0
    } else if (!sim.crit && this.was) {
      // 「セーフ!」を見てから、次を考える。それまでは、寄せたまま
      this.plan = [this.hand, this.hand, 0]
      this.wait = this.skill.delay
    }
    this.was = sim.crit
    this.slipT -= dt
    this.gaspT -= dt
    const since = this.t - this.planAt
    let goal = since < this.plan[2] ? this.plan[0] : this.plan[1]
    if (sim.crit)
      goal =
        this.gaspT > 0
          ? this.hand
          : this.slipT > 0
            ? sim.plight.x - sim.plight.dir * 1.2
            : this.brace(sim, dt)
    const d = goal - this.hand
    const lim = this.skill.finger * dt
    this.hand += Math.max(-lim, Math.min(lim, d))
    sim.target = Math.max(-sim.edge, Math.min(sim.edge, this.hand))
  }

  /** 「おっとっと!」。塔を見て、傾いたほうへ寄せ、起き上がるまで待つ。物が見えていれば、当たらない所を選ぶ */
  private brace(sim: Sim, dt: number): number {
    const { dir, need, x } = sim.plight
    if (this.moreT === 0) {
      const [a, b] = this.skill.lean
      const want = a + (b - a) * this.rng()
      const sure = this.skill.wary
      let best = Infinity
      for (const k of [want, 0.9, 1.15, 1.45, 1.8]) {
        const to = Math.max(-sim.edge, Math.min(sim.edge, x + dir * need * k))
        const hit = sim.course.obstacles.some((o) => {
          if (sim.struck.has(o.id) || o.z < sim.dist || o.z > sim.dist + sim.speed * 0.9)
            return false
          return (
            Math.abs(to + this.noise(this.skill.blur) - obstacleX(o, o.z)) <
            SIZE[o.kind].hw + BIKE.half + 0.05
          )
        })
        const c = (hit ? sure * 5 : 0) + Math.abs(k - want)
        if (c < best) {
          best = c
          this.lean = to
        }
      }
    }
    this.moreT += dt
    if (this.moreT > 0.35 && sim.answer < 0.85) {
      this.moreT = 0.01
      this.lean += dir * 0.35
    }
    return this.lean
  }

  private think(sim: Sim): void {
    const sk = this.skill
    const o = this.seen[0]
    const lag = (this.t - o.t) * sk.predict
    const slow = sim.scale
    const from = {
      x: o.x + o.vx * lag,
      vx: o.vx,
      s: o.s + o.v * lag * slow,
      v: o.v,
      dist: o.dist + sim.speed * lag * slow,
    }
    const near = sim.course.obstacles.filter(
      (b) => b.z > from.dist - 1 && b.z < from.dist + sim.speed * sk.horizon * 1.25 + 3,
    )
    const gifts = sim.course.pickups.filter(
      (p) =>
        !sim.taken.has(p.id) &&
        p.z > from.dist &&
        p.z < from.dist + sim.speed * sk.horizon * 1.25,
    )
    for (const b of near)
      if (!this.ghost.has(b.id)) this.ghost.set(b.id, this.noise(sk.blur))
    const load = sim.n + sim.incoming
    const p = towerParams(load)
    // 先の風
    const steps = Math.round(sk.horizon / DT)
    const air: { wind: number; curve: number }[] = []
    const now = zoneAt(sim.course.zones, from.dist)
    for (let i = 0; i < steps; i++) {
      const z = zoneAt(sim.course.zones, from.dist + sim.speed * DT * (i + 1))
      air.push({
        wind: now.wind + (z.wind - now.wind) * sk.wind,
        curve: now.curve + (z.curve - now.curve) * sk.wind,
      })
    }
    // 風上で身構えれば弱く当たることを、知っている人だけが待つ
    this.gate = null
    if (sk.wind > 0.5)
      for (const z of sim.course.zones)
        if (z.type === 'wind' && z.dir && z.z1 + 6 > from.dist) {
          this.gate = { at: z.z0 - 3, dir: z.dir, end: z.z1 + 6 }
          break
        }
    // 電車は、遠くから見えている。来た側の、尾のうしろへ
    const tram = sim.course.obstacles.find(
      (b) => b.kind === 'tram' && b.z > from.dist && b.z < from.dist + sim.speed * 3,
    )
    let xs = XS
    if (tram && this.rail) {
      const side = Math.sign(tram.move!.from)
      const tail = obstacleX(tram, tram.z) * side + SIZE.tram.hw + BIKE.half + 0.15
      const free = XS.filter((x) => x * side > tail)
      xs = free.length ? free : [side * 2.2]
    } else if (sim.course.obstacles.some((b) => b.kind === 'tram' && b.z < from.dist))
      this.rail = true
    const cost = (x1: number, x2: number, T1: number, best: number) =>
      this.roll(sim, from, near, gifts, load, p, air, x1, x2, T1, best)
    // いまの心づもりを続けた場合。人は、少しくらい良い手が見えても、すぐには変えない
    const left = Math.max(0, this.plan[2] - (this.t - this.planAt))
    const keep = cost(this.plan[0], this.plan[1], left, Infinity) - sk.stick
    let best = keep
    let bestPlan: readonly [number, number, number] | null = null
    for (const x1 of [...xs, this.hand])
      for (const x2 of xs)
        for (const T1 of [0.26, 0.55]) {
          if (x1 === x2 && T1 > 0.3) continue
          const c = cost(x1, x2, T1, best)
          if (c < best) {
            best = c
            bestPlan = [x1, x2, T1]
          }
        }
    if (!bestPlan) return
    this.plan = [
      bestPlan[0] + this.noise(sk.slip),
      bestPlan[1] + this.noise(sk.slip),
      bestPlan[2],
    ]
    this.planAt = this.t
  }

  /** 次に来る風。at の所で風上にいれば、end まで弱く当たる */
  private gate: { at: number; dir: number; end: number } | null = null

  private roll(
    sim: Sim,
    f: { x: number; vx: number; s: number; v: number; dist: number },
    near: Sim['course']['obstacles'],
    gifts: Sim['course']['pickups'],
    load: number,
    p: ReturnType<typeof towerParams>,
    air: readonly { wind: number; curve: number }[],
    x1: number,
    x2: number,
    T1: number,
    best: number,
  ): number {
    let { x, vx, s, v, dist } = f
    let hand = this.hand
    let cost = 0
    const sp = sim.speed
    const { grip } = sim.spec
    const h = heft(load) * sim.shelter
    let y0 = dist
    let base = sim.sway.base
    let load0 = load
    // 札の分が載って、塔を押すまでの間
    const kicks: { at: number; dv: number }[] = []
    const k = BIKE.k * grip * grip
    const c = BIKE.c * grip
    // ゆっくりのあいだ、自分だけは速く動ける
    let q = sim.scale
    const steps = Math.round(this.skill.horizon / DT)
    const hit = new Set<number>()
    let vb = vx
    let real = 0
    const gate = this.gate
    let ready = sim.braced
    for (let i = 0; i < steps; i++) {
      const rt = DT / q
      const lim = this.skill.finger * rt
      // 思ってから手が出るまでの間。先延ばしが、ただではなくなる
      const goal =
        real < this.skill.late ? this.hand : real < T1 + this.skill.late ? x1 : x2
      real += rt
      hand += Math.max(-lim, Math.min(lim, goal - hand))
      for (let j = 0; j < 3; j++) {
        const a = Math.max(
          -BIKE.aMax * grip,
          Math.min(BIKE.aMax * grip, k * (hand - x) - c * vx),
        )
        vx += (a * rt) / 3
        x += (vx * rt) / 3
      }
      q += (1 - q) * 0.15
      let dv = vx - vb
      vb = vx
      if (dv * s < 0) dv *= 1 - (1 - SLOW.mercy) * sim.lee
      const amp = Math.sqrt(s * s + (v * v) / (p.w * p.w))
      base = settle(base, amp, p.alive, sim.creep * DT)
      const acc =
        -p.w * p.w * s * (1 - s * s) +
        ease(amp, base, p) * v +
        (air[i].wind * lull(air[i].wind, vx) * (ready ? WIND.brace : 1) - air[i].curve) *
          h *
          p.w *
          p.w
      v += acc * DT - p.kick * dv
      s += v * DT
      dist += sp * DT
      if (gate && y0 < gate.at && dist >= gate.at) ready = -x * gate.dir > WIND.read
      if (gate && dist > gate.end) ready = false
      // 札。取れば枚数、そして塔が押される
      for (const g of gifts) {
        if (g.z <= y0 || g.z > dist || g.auto) continue
        if (Math.abs(x - g.side * (ROAD.half + 0.25)) > PICK.reach) continue
        const over = load0 + g.count - sim.spec.order - this.brave
        cost -= over <= 0 ? 0.35 * g.count * (this.skill.lust ?? 1) : -0.4 * over
        load0 += g.count
        kicks.push({
          at: i + Math.round(0.42 / DT),
          dv:
            -g.side * g.count * (PICK.push0 + PICK.push1 * load) * p.w * this.skill.wary,
        })
      }
      y0 = dist
      for (const w of kicks) if (w.at === i) v += w.dv
      const as = Math.abs(s)
      if (amp > this.skill.calm)
        cost +=
          (amp - this.skill.calm) * (amp - this.skill.calm) * 30 * DT * (as > 1 ? 4 : 1)
      if (as > TOWER.fall) return cost + 60 + (steps - i) * 0.1
      for (const b of near) {
        const { hw, hd } = SIZE[b.kind]
        if (Math.abs(obstacleZ(b, dist) - dist) > hd + 0.6 + sp * DT || hit.has(b.id))
          continue
        const gap =
          Math.abs(x - obstacleX(b, dist) - (this.ghost.get(b.id) ?? 0)) - hw - BIKE.half
        if (gap < 0) {
          hit.add(b.id)
          cost += b.kind === 'tram' ? 60 : 12 + load * 0.4
          v += (x < b.x ? -1 : 1) * (HIT.i0 + HIT.i1 * load) * p.w
        } else if (gap < 0.24) cost += (0.24 - gap) * 8 * DT * sp
      }
      if (cost > best) return cost
    }
    // 動かずにすむなら、動かない
    cost +=
      Math.abs(x1 - this.hand) * 0.1 +
      Math.abs(x2 - x1) * 0.1 +
      Math.abs(x2) * 0.03 +
      Math.abs(s) * 0.25
    return cost
  }
}
