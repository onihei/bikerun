import { TOWER } from './tuning'

export interface TowerParams {
  /** 揺れの角速度 */
  w: number
  /** すばやく 1 m 動いたときの傾き */
  kick: number
  zeta: number
  /** 生きた揺れの大きさ */
  alive: number
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

export function towerParams(n: number): TowerParams {
  const T = TOWER
  const period = Math.min(T.pMax, T.p0 + T.p1 * n)
  return {
    w: (Math.PI * 2) / period,
    kick: Math.min(T.kMax, T.k0 + T.k1 * n),
    zeta: T.zeta0 + (T.zeta1 - T.zeta0) * clamp(n / T.zetaN, 0, 1),
    alive: Math.min(T.aMax, T.a0 + T.a1 * n),
  }
}

/** 揺れの落ち着く先。放っておくと大きくなり、静めれば、いまの揺れのすぐ上まで下がる */
export const settle = (base: number, amp: number, alive: number, up: number): number =>
  clamp(Math.min(base + up, amp + TOWER.slack), alive, TOWER.baseMax)

/** 揺れが落ち着く先より小さければ育ち、大きければ収まる。速さ v に掛ける */
export function ease(amp: number, base: number, p: TowerParams): number {
  const over = clamp((amp - base) / (base + 0.12), -1, 1)
  return -2 * (over > 0 ? p.zeta : TOWER.grow) * over * p.w
}

/**
 * 塔の揺れ。s は傾き (右が +)。
 * 自転車が右へ加速すると、てっぺんは取り残されて左へ傾く。
 * 傾いたほうへ自転車を寄せると立ち直る。傾きが 1 を越えると、ひとりでには戻らない。
 */
export class Sway {
  s = 0
  v = 0
  /** 2 次の揺れ (くの字)。見た目のためだけに使う */
  s2 = 0
  v2 = 0
  /** 揺れの落ち着く先。放っておくと、じわじわ大きくなる */
  base = 0

  reset(): void {
    this.s = this.v = this.s2 = this.v2 = this.base = 0
  }

  /**
   * dt = 塔の時間。dv = そのあいだに変わった自転車の横の速さ (塔の時間で測ったもの)。
   * push = 風や曲がり道が塔を押す加速度 (傾きの単位)。creep = 落ち着く先が大きくなる速さ
   */
  step(dt: number, n: number, dv: number, push: number, creep = 0): void {
    const p = towerParams(n)
    const { s, v } = this
    const back = -p.w * p.w * s * (1 - (s * s) / (TOWER.tip * TOWER.tip))
    const amp = Math.sqrt(s * s + (v * v) / (p.w * p.w))
    this.base = settle(this.base, amp, p.alive, creep * dt)
    this.v += (back + ease(amp, this.base, p) * v + push) * dt - p.kick * dv
    this.s += this.v * dt
    const w2 = p.w * 3.4
    this.v2 += (-w2 * w2 * this.s2 - 2 * 0.09 * w2 * this.v2) * dt - p.kick * dv * 0.55
    this.s2 += this.v2 * dt
  }

  /** 傾きのピークで amount だけ増えるように、はじく */
  knock(n: number, amount: number): void {
    const p = towerParams(n)
    this.v += amount * p.w
    this.v2 += amount * p.w * 1.6
  }

  /** いまの傾きがどうであれ、ちょうど reach = r の勢いで、dir へ振られるようにする */
  fling(n: number, dir: -1 | 1, r: number): void {
    const s2 = this.s * this.s
    this.v =
      dir * towerParams(n).w * Math.sqrt(Math.max(0, (r * r) / 2 - s2 + (s2 * s2) / 2))
  }

  get danger(): number {
    return Math.abs(this.s) / TOWER.tip
  }

  /** 揺れの勢い。1 = このまま放っておくと、ちょうど限りまで行く */
  reach(n: number): number {
    const p = towerParams(n)
    const s2 = this.s * this.s
    if (s2 >= 1) return 1.01
    const e = (this.v * this.v) / (p.w * p.w) + s2 - (s2 * s2) / 2
    return Math.sqrt(Math.max(0, e * 2))
  }
}

/** 揺れの出どころ。wind 風、curve 曲がり道、hit 当たり、greed 札、swing 自分の舵、road 路面、idle 放っておいて、ひとりでに育った分 */
export const STIRS = ['wind', 'curve', 'hit', 'greed', 'swing', 'road', 'idle'] as const
export type Stir = (typeof STIRS)[number]

/**
 * 揺れの帳面。押しごとに、それが作った揺れを別々に追いかける (揺れは、足し合わせられる)。
 * 「おっとっと!」になったとき、いまの傾きにいちばん効いている押しが、そのわけになる
 */
export class Ledger {
  private readonly s = STIRS.map(() => 0)
  private readonly v = STIRS.map(() => 0)

  reset(): void {
    this.s.fill(0)
    this.v.fill(0)
  }

  /** 押しが、揺れの速さを dv だけ変えた */
  push(k: Stir, dv: number): void {
    this.v[STIRS.indexOf(k)] += dv
  }

  /** ほかの揺れを忘れて、これだけにする (当たって、振られる向きが変わったとき) */
  only(k: Stir, s: number, v: number): void {
    this.reset()
    this.s[STIRS.indexOf(k)] = s
    this.v[STIRS.indexOf(k)] = v
  }

  step(dt: number, n: number): void {
    const p = towerParams(n)
    for (let i = 0; i < STIRS.length; i++) {
      this.v[i] += (-p.w * p.w * this.s[i] - 2 * p.zeta * p.w * this.v[i]) * dt
      this.s[i] += this.v[i] * dt
    }
  }

  /** いまの揺れ (s, v) に、それぞれが、どれだけ効いているか。足すと、だいたい 1 */
  shares(s: number, v: number, n: number): Record<Stir, number> {
    const { w } = towerParams(n)
    const all = Math.max(1e-6, s * s + (v * v) / (w * w))
    const l = STIRS.map((_, i) => (this.s[i] * s + (this.v[i] * v) / (w * w)) / all)
    // だれのせいでもない残りは、ひとりでに育った分
    l[STIRS.indexOf('idle')] = 1 - l.reduce((a, b) => a + b, 0)
    return Object.fromEntries(STIRS.map((k, i) => [k, l[i]])) as Record<Stir, number>
  }
}
