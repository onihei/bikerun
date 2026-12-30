import type { Omen } from './omen'
import { BELL, BIKE, CROSS, HEAT, HELP, ROAD, WALK, WIND } from './tuning'
import { makeRng, pick, range, type Rng } from './rng'

export type Kind =
  | 'mikan' // みかん箱
  | 'bin' // ごみ箱
  | 'taru' // 酒樽
  | 'sign' // 立て看板
  | 'cart' // 大八車
  | 'dog'
  | 'kid'
  | 'oke' // 桶の山
  | 'geta' // 下駄屋の台
  | 'umbrella' // 傘の人
  | 'taxi'
  | 'tram' // 路面電車。当たれば全部落ちる
  | 'pilgrim' // 初詣の人
  | 'stall' // 屋台
  | 'yukidaruma'
  | 'drunk' // 折り詰めを提げた酔っ払い
  | 'barrel' // 坂を転がる樽
  | 'kadomatsu'
  | 'yuki' // 鐘の音で、杉の枝から落ちる雪

/** 当たりの幅・奥行きの半分 (m) */
export const SIZE: Record<Kind, { hw: number; hd: number }> = {
  mikan: { hw: 0.42, hd: 0.3 },
  bin: { hw: 0.36, hd: 0.3 },
  taru: { hw: 0.42, hd: 0.35 },
  sign: { hw: 0.4, hd: 0.15 },
  cart: { hw: 0.78, hd: 0.9 },
  dog: { hw: 0.36, hd: 0.25 },
  kid: { hw: 0.28, hd: 0.25 },
  oke: { hw: 0.5, hd: 0.35 },
  geta: { hw: 0.7, hd: 0.4 },
  umbrella: { hw: 0.42, hd: 0.3 },
  taxi: { hw: 0.85, hd: 1.9 },
  tram: { hw: 4.17, hd: 0.35 },
  pilgrim: { hw: 0.32, hd: 0.25 },
  stall: { hw: 0.85, hd: 0.6 },
  yukidaruma: { hw: 0.4, hd: 0.3 },
  drunk: { hw: 0.3, hd: 0.25 },
  barrel: { hw: 0.42, hd: 0.3 },
  kadomatsu: { hw: 0.42, hd: 0.3 },
  yuki: { hw: 1.45, hd: 0.45 },
}

export interface Obstacle {
  id: number
  kind: Kind
  /** 自転車とすれちがう所 */
  z: number
  x: number
  /** 横切る物。自転車が lead m 手前に来たら、from から v (自転車が 1 m 進むあいだの横の動き) で動き出す。着くときは x にいる */
  move?: { from: number; v: number; lead: number; to: number }
  /** 道に沿って動く物。自転車が 1 m 進むあいだに、何 m 近づいてくるか。負なら、同じ向きに進む */
  run?: number
  /** ふらつく物。横の幅と、1 往復で自転車が進む長さと、ずれ */
  weave?: { amp: number; len: number; ph: number }
  /** あとから、横へずらさない物 */
  pin?: boolean
}

export interface Pickup {
  id: number
  z: number
  side: -1 | 1
  count: number
  /** 注文の分。女将が、いやでも投げてよこす。偽なら、寄った人だけがもらえるおまけ */
  auto?: boolean
}

export type Zone =
  /**
   * 風。push は塔を押す強さ (傾きの釣り合いがずれる量)。dir は吹いていく向きで、予告のときに、
   * 自転車のいる側から空いている側へ決まる (0 = まだ決まっていない)。gust = 短くて強い突風
   */
  | {
      type: 'wind'
      z0: number
      z1: number
      push: number
      dir: -1 | 0 | 1
      gust: boolean
      /** この風のあとに、逆から吹き返す */ after?: Zone
    }
  /** 曲がり道。k は曲がる向きと強さ */
  | { type: 'curve'; z0: number; z1: number; k: number }
  /** 坂。f は速さの倍率 */
  | { type: 'slope'; z0: number; z1: number; f: number; h: number }

export interface Bump {
  z: number
  amt: number
}

/** 除夜の鐘の 1 打。落ちる雪は、同じ id で obstacles に入っている */
export interface Toll {
  id: number
  /** 雪の枝の下 */
  z: number
  /** 雪の落ちる側 */
  side: Side
  /** その組の、しまいの 1 打 */
  last: boolean
}

/** 走る人に合わせた、道の仕立て */
export interface Fit {
  /** もう届けたことのある人の、商店街 */
  brisk?: boolean
  /** 何周めか (0 から) */
  lap?: number
  /** いま電車で落としたばかり。次の 1 回は、尾が早めに抜ける */
  early?: boolean
  /** きょうのお題 */
  omen?: Omen
}

export interface LegSpec {
  id: number
  name: string
  hour: string
  client: string
  order: number
  /** 出るときに積んでいる数 */
  base: number
  speed: number
  length: number
  /** 路面のすべりにくさ。1 = 乾いた道 */
  grip: number
  small: readonly Kind[]
  wide: readonly Kind[]
  /** 横切る物 */
  mover: readonly Kind[]
  /** 続けて横切る 2 つ */
  chase: readonly [Kind, Kind]
}

export const LEGS: readonly LegSpec[] = [
  {
    id: 0,
    name: '商店街',
    hour: '昼',
    client: '大工の棟梁',
    order: 12,
    base: 6,
    speed: 8.8,
    length: 262,
    grip: 1,
    small: ['mikan', 'bin', 'taru', 'mikan', 'sign'],
    wide: ['cart'],
    mover: ['dog', 'kid'],
    chase: ['dog', 'kid'],
  },
  {
    id: 1,
    name: '川沿い',
    hour: '夕焼け',
    client: '銭湯',
    order: 18,
    base: 5,
    speed: 9.8,
    length: 318,
    grip: 1,
    small: ['oke', 'taru', 'bin', 'mikan'],
    wide: ['cart', 'geta'],
    mover: ['kid', 'dog'],
    chase: ['kid', 'kid'],
  },
  {
    id: 2,
    name: '坂の町',
    hour: '宵の口',
    client: '相撲部屋',
    order: 22,
    base: 6,
    speed: 10.4,
    length: 372,
    grip: 1,
    small: ['taru', 'kadomatsu', 'mikan', 'bin'],
    wide: ['cart'],
    mover: ['barrel', 'dog', 'barrel'],
    chase: ['barrel', 'barrel'],
  },
  {
    id: 3,
    name: '電車通り',
    hour: '夜の雨',
    client: '新聞社',
    order: 26,
    base: 7,
    speed: 11.2,
    length: 408,
    grip: 0.62,
    small: ['bin', 'umbrella', 'sign', 'umbrella'],
    wide: ['taxi'],
    mover: ['umbrella'],
    chase: ['umbrella', 'umbrella'],
  },
  {
    id: 4,
    name: '雪の参道',
    hour: '深夜',
    client: 'お寺',
    order: 30,
    base: 8,
    speed: 11.8,
    length: 440,
    grip: 0.7,
    small: ['yukidaruma', 'pilgrim', 'pilgrim'],
    wide: ['stall'],
    mover: ['pilgrim'],
    chase: ['pilgrim', 'dog'],
  },
]

export const GOAL = LEGS.reduce((a, l) => a + l.order, 0)

/** 注文の、この割合まで届けば、客は怒らない */
const NEAR = 0.7
/** ここまで積めば、大盛り。もとから多い注文では、割合を小さくする (17・25・28・33・38 枚) */
export const feastOf = (order: number): number =>
  Math.ceil(order * (order < 20 ? 1.36 : 1.25))
/** 届けた枚数への、客の返事。大盛り・足りた・もう少し・ぜんぜん足りない */
export type Mood = 'feast' | 'ok' | 'near' | 'short'
export const moodOf = (n: number, order: number): Mood =>
  n >= feastOf(order) ? 'feast' : n >= order ? 'ok' : n >= order * NEAR ? 'near' : 'short'

/** 路面の盛り上がり (見た目)。太鼓橋など */
export interface Hump {
  z: number
  len: number
  h: number
}

export interface Leg {
  spec: LegSpec
  obstacles: Obstacle[]
  pickups: Pickup[]
  zones: Zone[]
  bumps: Bump[]
  humps: Hump[]
  tolls: Toll[]
  /** 終わりの見せ場が始まる所 (m) */
  finale: number
}

type Side = -1 | 1

/** 1 区間を組み立てる。時刻 (秒) で書いて、速さで距離に直す */
class Builder {
  obstacles: Obstacle[] = []
  pickups: Pickup[] = []
  readonly zones: Zone[] = []
  readonly bumps: Bump[] = []
  readonly humps: Hump[] = []
  readonly tolls: Toll[] = []
  /** 物を置かない所 [手前, 奥] */
  readonly keep: [number, number][] = []
  /** いま書いている所 (m) */
  z: number
  constructor(
    readonly spec: LegSpec,
    readonly rng: Rng,
    start: number,
  ) {
    this.z = start
  }

  private made = 0
  private id(): number {
    return this.spec.id * 1000 + this.made++
  }
  at(t: number): number {
    return this.z + t * this.spec.speed
  }
  go(t: number): void {
    this.z += t * this.spec.speed
  }
  private last: Kind | null = null
  /** 同じ物が、続けて並ばないように選ぶ */
  private any(l: readonly Kind[]): Kind {
    let k = pick(this.rng, l)
    for (let i = 0; i < 4 && k === this.last; i++) k = pick(this.rng, l)
    this.last = k
    return k
  }
  put(t: number, x: number, kind = this.any(this.spec.small)): Obstacle {
    const lim = ROAD.half + 0.25
    const o: Obstacle = {
      id: this.id(),
      kind,
      z: this.at(t),
      x: Math.max(-lim, Math.min(lim, x)),
    }
    this.obstacles.push(o)
    return o
  }
  /** 並べずに、小さい物を 1 つ作る */
  spare(x: number): Obstacle {
    return { id: this.id(), kind: this.any(this.spec.small), z: this.z, x }
  }
  wide(t: number, x: number): void {
    this.put(t, x, pick(this.rng, this.spec.wide))
  }
  /**
   * 横切る物。side の側の道ばたで待っていて、反対の端まで渡る。自転車が着くとき、まだ道の中の
   * at (出てきた側が +) にいる。前へ回るか、うしろへ回るか。d が大きいほど速い
   */
  cross(
    t: number,
    side: Side,
    d: number,
    at: number,
    kind = pick(this.rng, this.spec.mover),
  ): void {
    const from = ROAD.half + CROSS.out
    const v = (CROSS.pace[0] + (CROSS.pace[1] - CROSS.pace[0]) * d) / this.spec.speed
    this.obstacles.push({
      id: this.id(),
      kind,
      z: this.at(t),
      x: at * side,
      move: { from: from * side, to: -from * side, lead: (from - at) / v, v: -v * side },
    })
  }
  /** 向かってくる (v > 0)、または先を行く (v < 0) 物。v は、その物の速さ (m/s) */
  run(t: number, x: number, v: number, kind: Kind): void {
    this.put(t, x, kind).run = v / this.spec.speed
  }
  /** ふらふらと、道いっぱいに揺れながら歩いてくる物 */
  weave(t: number, x: number, amp: number, secs: number, kind: Kind): void {
    const o = this.put(t, x, kind)
    o.run = 1 / this.spec.speed
    o.weave = { amp, len: secs * this.spec.speed, ph: this.rng() * Math.PI * 2 }
  }
  /**
   * 線路を横切る電車。道をふさいで from の側から進み、着くころに尾が抜ける。
   * tail = 自転車が線路に着いたときの、尾の位置 (来た側が +)
   */
  tram(z: number, side: Side, tail: number): void {
    const { hw } = SIZE.tram
    const from = 15
    const v = -0.3
    this.obstacles.push({
      id: this.id(),
      kind: 'tram',
      z,
      x: from * side,
      move: {
        from: from * side,
        to: -24 * side,
        lead: (tail - hw - from) / v,
        v: v * side,
      },
    })
  }
  give(t: number, side: Side, count: number): void {
    this.pickups.push({ id: this.id(), z: this.at(t), side, count })
  }
  /** 女将が投げてよこす、注文の分 */
  toss(z: number, side: Side, count: number): void {
    this.pickups.push({ id: this.id(), z, side, count, auto: true })
  }
  /** 突風。前後には物を置かない。寄せる先が、必ず空いている */
  gust(z: number, push: number): void {
    this.zones.push({ type: 'wind', z0: z, z1: z + WIND.gust, push, dir: 0, gust: true })
    this.keep.push([z - WIND.before, z + WIND.gust + WIND.after])
  }
  /** 吹きつづける風 */
  wind(z: number, len: number, push: number): Zone {
    const w: Zone = { type: 'wind', z0: z, z1: z + len, push, dir: 0, gust: false }
    this.zones.push(w)
    return w
  }
  /** 吹いて、すこし止んで、逆から吹き返す風 */
  gale(z: number, len: number, push: number): void {
    const after = this.wind(z, len, push)
    this.zones.push({
      type: 'wind',
      z0: z + len + WIND.turn,
      z1: z + len * 2 + WIND.turn,
      push,
      dir: 0,
      gust: false,
      after,
    })
  }

  /** 除夜の鐘。1 打ごとに、左右かわるがわる雪が落ちる。あいだの札は、次に渡る側にある */
  bell(z: number, side: Side, every: number): void {
    const v = this.spec.speed
    const step = every * v
    for (let i = 0; i < BELL.times; i++) {
      const s = (i % 2 ? -side : side) as Side
      const at = z + i * step
      const id = this.id()
      this.obstacles.push({ id, kind: 'yuki', z: at, x: s * BELL.x, pin: true })
      this.tolls.push({ id, z: at, side: s, last: i === BELL.times - 1 })
      const g = BELL.gifts[i]
      if (g) this.pickups.push({ id: this.id(), z: at + g[0] * v, side: s, count: g[1] })
    }
    this.keep.push([z - BELL.before * v, z + step * (BELL.times - 1) + BELL.after * v])
  }

  /** f を書いてみて、空けておく所に掛かったら取り消す */
  fits(f: () => void): boolean {
    const { z } = this
    const n = this.obstacles.length
    const m = this.pickups.length
    f()
    const hit = (q: { z: number }) => this.keep.some(([a, b]) => q.z > a && q.z < b)
    if (!this.obstacles.slice(n).some(hit) && !this.pickups.slice(m).some(hit))
      return true
    this.obstacles.length = n
    this.pickups.length = m
    this.z = z
    return false
  }
}

type Phrase = (b: Builder, m: Side, d: number) => void

/*
 * 組み立ての決まり
 * - どの横の位置も、MOVE 秒を超えて居つづけられない (最後に closeGaps が見て、ふさぐ)
 * - 追加は端にある。取ったあとの端は、すぐふさがる。だから取るたびに 2 度動く
 * - ふさがっていない道が、いつも 1 本はある
 */
const EDGE = 2.05

/** 真ん中に 1 つ。よけた側に追加。取ったら戻る */
const one: Phrase = (b, m, d) => {
  b.put(0, -m * range(b.rng, 0, 0.3)).pin = true
  b.give(1.0, m, d > 0.5 ? 2 : 1)
  b.put(2.0 - 0.3 * d, m * range(b.rng, 1.3, EDGE))
  b.go(2.7 - 0.4 * d)
}
/** 片側がずっとふさがっている。あいている側に追加 */
const wall: Phrase = (b, m, d) => {
  const n = d > 0.55 ? 3 : 2
  for (let i = 0; i < n; i++) {
    b.put(i * 0.62, -m * range(b.rng, 0.15, 0.45))
    b.put(i * 0.62 + 0.1, -m * range(b.rng, 1.2, EDGE))
  }
  b.give(n * 0.31, m, 2)
  b.put(n * 0.62 + 0.9, m * range(b.rng, 1.2, EDGE))
  b.go(n * 0.62 + 1.5)
}
/** すき間を 2 度。右、左 */
const gate: Phrase = (b, m, d) => {
  const w = 1.3 - 0.12 * d
  const c = range(b.rng, 0.7, 1.2)
  const T = 1.75 - 0.3 * d
  b.put(0, m * (c - w))
  b.put(0.05, m * Math.min(c + w, 2.4))
  b.give(0.75, m, 1)
  b.put(T, -m * (c - w))
  b.put(T + 0.05, -m * Math.min(c + w, 2.4))
  b.go(T + 1.1)
}
/** 右、左、右。塔の揺れと拍が合うと、すいすい抜ける */
const slalom: Phrase = (b, m, d) => {
  const gap = 1.55 - 0.3 * d
  for (let i = 0; i < 3; i++) {
    const s = i % 2 ? -m : m
    b.put(i * gap, -s * range(b.rng, 0.3, 0.6))
    b.put(i * gap + 0.08, -s * range(b.rng, 1.4, EDGE))
  }
  b.give(2 * gap + 0.85, m, 3)
  b.put(2 * gap + 1.7, -m * range(b.rng, 0.2, 0.7))
  b.go(2 * gap + 2.3)
}
/**
 * 欲張りの罠。大きな札を取ると、塔は道の真ん中へ傾く。寄せて戻りたい、その先に、物がある。
 * 道の端いっぱいまで寄って取った人だけ、1.2 m 戻っても当たらない
 */
const tempt: Phrase = (b, m, d) => {
  b.wide(0, m * range(b.rng, 1.2, 1.75))
  b.give(1.05, m, d > 0.5 ? 5 : 4)
  b.put(1.9 - 0.12 * d, -m * range(b.rng, 0.2, 0.55))
  b.put(2.85 - 0.25 * d, m * range(b.rng, 1.2, EDGE))
  b.go(3.4)
}
/** 横切る物の出てくる側。塔は乗り手の左にあって、左の道ばたを隠すので、たいてい右から */
const outOf = (b: Builder, m: Side): Side => (b.rng() < CROSS.right ? 1 : m)
/** 何かが横切る。うしろへ回れば広い。その先に、追加 */
const crosser: Phrase = (b, side, d) => {
  const m = outOf(b, side)
  b.cross(0.7, m, d, range(b.rng, ...CROSS.at))
  b.give(1.7, m, 2)
  b.put(2.6, m * range(b.rng, 1.2, EDGE))
  b.go(3.1)
}
/** 犬、つづいて子ども。1 つめのうしろへ回った所へ、2 つめが来る */
const chase: Phrase = (b, side, d) => {
  const [first, then] = b.spec.chase
  const m = outOf(b, side)
  b.cross(0.6, m, d, range(b.rng, ...CROSS.first), first)
  b.cross(1.45, m, d, range(b.rng, ...CROSS.then), then)
  b.give(2.4, m, 2)
  b.go(3.0)
}
/** 追加だけが、左右に続く。塔をなだめながら欲張る */
const sway: Phrase = (b, m, d) => {
  b.give(0.2, m, 2)
  b.put(1.2, m * range(b.rng, 0.9, EDGE))
  b.give(2.2, -m as Side, d > 0.5 ? 3 : 2)
  b.put(3.2, -m * range(b.rng, 0.9, EDGE))
  b.go(3.6)
}
/** 両側がふさがった細い道。動けないあいだ、塔をなだめておく */
const lane: Phrase = (b, m, d) => {
  const c = m * range(b.rng, 0.5, 1.1)
  const w = 1.5 - 0.1 * d
  for (let i = 0; i < 3; i++) {
    b.put(i * 0.6, c - w)
    b.put(i * 0.6 + 0.14, Math.max(-2.4, Math.min(2.4, c + w)))
  }
  b.go(2.3)
}
/** 酔っぱらいが、ふらふらと来る。どちらへ寄るか、見きわめる */
const drunk: Phrase = (b, m, d) => {
  b.weave(0.7, 0, 1.15, 2.3 - 0.4 * d, 'drunk')
  b.give(1.5, m, 2)
  b.put(2.4, m * range(b.rng, 1.2, EDGE))
  b.go(2.9)
}
/** 向かいから、前照灯をつけたタクシー。追加は、その後ろ */
const oncoming: Phrase = (b, _m, d) => {
  // 左側通行なので、対向車は右から来る
  b.run(0.8, range(b.rng, 0.75, 1.35), 8.5, 'taxi')
  b.put(1.0, -range(b.rng, 1.5, EDGE))
  b.give(1.75, 1, d > 0.6 ? 4 : 3)
  b.put(2.6, -range(b.rng, 0.2, 0.7))
  b.go(3.1)
}
/** 人の流れ。同じ速さでは歩いていない */
const stream: Phrase = (b, m, d) => {
  const k = b.spec.small.includes('pilgrim') ? 'pilgrim' : 'umbrella'
  const xs = [-1.5, 0.1, 1.6].map((x) => x * m)
  for (let i = 0; i < 3; i++)
    b.run(
      i * (0.95 - 0.12 * d),
      xs[(i * 2) % 3] + range(b.rng, -0.3, 0.3),
      i % 2 ? 1.2 : -1.3,
      k,
    )
  b.give(2.3, m, 2)
  b.go(3.0)
}

/**
 * 区間ごとの組み立て。open はこの順、mid は日ごとに並びが変わり、close は必ず終わりに来る。
 * 町ごとに、手の動きが変わるように選ぶ
 */
const SCORE: readonly {
  open: readonly Phrase[]
  mid: readonly Phrase[]
  close: readonly Phrase[]
}[] = [
  // はじめの突風のあと、つぎの突風まで 10 秒ある。そのまん中で、必ず 1 つ、横切らせる
  {
    open: [one, gate, crosser],
    mid: [tempt, sway, chase, slalom, gate],
    close: [tempt],
  },
  {
    open: [gate, tempt],
    mid: [chase, sway, slalom, crosser, wall, tempt],
    close: [tempt],
  },
  {
    open: [drunk, tempt],
    mid: [slalom, crosser, chase, lane, sway, drunk, tempt],
    close: [slalom],
  },
  {
    open: [oncoming],
    mid: [stream, tempt, oncoming, slalom, wall, sway, stream, gate],
    close: [oncoming],
  },
  {
    open: [stream, tempt],
    mid: [stream, slalom, crosser, sway, lane, tempt, chase, gate],
    close: [tempt],
  },
]

/**
 * 女将が投げてよこす分 [道のりの割合, 枚数]。base と足すと、注文にあと 1〜2 枚。
 * 札を 1 つ取れば足りる。そこから先は、欲
 */
export const TOSS: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0.15, 1],
    [0.4, 2],
    [0.68, 2],
  ],
  [
    [0.13, 2],
    [0.34, 3],
    [0.54, 3],
    [0.74, 3],
  ],
  [
    [0.13, 3],
    [0.33, 3],
    [0.53, 4],
    [0.7, 4],
  ],
  [
    [0.12, 4],
    [0.38, 4],
    [0.52, 4],
    [0.76, 5],
  ],
  [
    [0.11, 5],
    [0.29, 5],
    [0.54, 5],
    [0.81, 5],
  ],
]

/** 客の家の目の前にある、大きな札。いちばん危ない所に立っている */
const LAST_GREED = [3, 4, 5, 5, 6]

/** どの横の位置も、これだけの秒を超えて居つづけられない (突風が来れば、いやでも動くので、そこで切れる)。区間ごと */
export const MOVE = [5.2, 6, 6, 6, 5.6] as const
/** 道の端では、もっと短い。端に居座って、札だけもらうことはできない */
export const RIM = { from: 1.5, share: 0.62 } as const

/** 走る人に合わせて、速さと積みはじめを変える */
function fitted(leg: number, { brisk = false, lap = 0, omen }: Fit): LegSpec {
  const l = LEGS[leg]
  const quick = brisk && leg === 0
  return {
    ...l,
    base: quick ? HEAT.base : l.base,
    speed: (quick ? HEAT.speed : l.speed) * (1 + HEAT.lap * lap) * (omen?.speed ?? 1),
  }
}

export function buildLeg(leg: number, seed: number, fit: Fit = {}): Leg {
  const spec = fitted(leg, fit)
  const quick = !!fit.brisk && leg === 0
  const rng = makeRng(seed * 31 + leg * 977 + 5 + (fit.lap ?? 0) * 4177)
  const L = spec.length
  const v = spec.speed
  const start = 2.05 * v
  const b = new Builder(spec, rng, start)
  /** 仕掛けの所。日ごとに、道のりの ±4% ずれる */
  const spot = (a: number, j = 0.04) => L * (a + range(rng, -j, j))
  /** 終わりの見せ場が始まる所。ここから先は、組み立てを置かない */
  let end: number
  /** 客の家の目の前の、大きな札 [所, 側]。側が 0 なら、おまかせ */
  let last: [number, Side | 0]
  const trams: [number, Side][] = []

  // ---- 仕掛けと、終わりの見せ場。町ごとに、終わり方がちがう
  if (leg === 0) {
    // 走り出して 6 秒で、いちど塔を怖がらせる。「傾いたほうへ寄せる」を、ここで体で覚える
    b.gust(spot(0.2, 0.012), WIND.lesson)
    b.gust(spot(0.56), WIND.first * (quick ? HEAT.gust : 1))
    // 終わり: 客の顔が見えてからの突風。そのまっただ中に、札
    end = L - 3 * v - 2
    b.gust(end + 2, WIND.goal * (quick ? HEAT.gust : 1))
    last = [L - 2.5 * v, 0]
  } else if (leg === 1) {
    // 川風は、吹いて、止んで、逆から吹き返す。風上で待ち、風に乗って渡る。塔が低いうちは、強め
    b.gale(spot(0.15, 0.012), 24, WIND.river * 1.7)
    b.gale(spot(0.385, 0.012), 24, WIND.river * 1.15)
    b.gale(spot(0.62, 0.012), 24, WIND.river)
    // 終わり: 太鼓橋。上りきった所で、ふわりと浮いて、そこへ川風のかたまり
    const z = L - 36
    b.humps.push({ z, len: 13, h: 1.5 })
    b.bumps.push({ z: z - 12, amt: 0.2 }, { z: z + 2, amt: 0.3 })
    b.gust(z - 1, WIND.crest)
    b.keep.push([z - 14, z + 14])
    end = z - 14
    last = [L - 1.7 * v, 0]
  } else if (leg === 2) {
    let k: Side = rng() < 0.5 ? -1 : 1
    for (const [a, len, f] of [
      [0.13, 32, 1.35],
      [0.24, 32, 1.35],
      [0.44, 32, 1],
      [0.55, 32, 1],
    ]) {
      // 二つで一組。右へ曲がって、すぐ左へ
      const z = L * a
      b.zones.push({ type: 'curve', z0: z, z1: z + len, k: WIND.curve * f * k })
      k = -k as Side
    }
    b.zones.push({ type: 'slope', z0: L * 0.1, z1: L * 0.32, f: 1.22, h: -1 })
    b.zones.push({ type: 'slope', z0: L * 0.4, z1: L * 0.5, f: 0.84, h: 1 })
    b.zones.push({ type: 'slope', z0: L * 0.54, z1: L * 0.84, f: 1.26, h: -1 })
    // 終わり: 風のない、つづら折り。左、右、左と、つづけて振られる
    for (const d of [63, 41, 19]) {
      b.zones.push({ type: 'curve', z0: L - d - 4, z1: L - d + 4, k: WIND.bend * k })
      k = -k as Side
    }
    end = L - 76
    // 最後の曲がりの、振られる側に立っている
    last = [L - 25, k]
  } else if (leg === 3) {
    let side: Side = rng() < 0.5 ? -1 : 1
    const tram = (z: number, tail: number) => {
      // 線路をまたぐ所には、ほかの物を置かない。電車だけを見せる
      b.keep.push([z - 15, z + 8])
      b.bumps.push({ z: z - 0.7, amt: 0.2 }, { z: z + 0.7, amt: 0.2 })
      b.tram(z, side, tail)
      trams.push([z, side])
    }
    tram(spot(0.28, 0.03), -0.7)
    side = (rng() < 0.75 ? -side : side) as Side
    // 雨まじりの風。はじめは、塔が低いので強く
    b.wind(spot(0.125, 0.012), 14, WIND.rain * 2)
    b.wind(spot(0.42, 0.02), 20, WIND.rain * 1.3)
    tram(spot(0.59, 0.03), 0.2)
    b.wind(spot(0.71, 0.015), 22, WIND.rain)
    // 終わり: 電車が 2 本、左右から。1 本目の尾をかわしたら、すぐ反対へ
    side = -side as Side
    tram(L - 5.2 * v, 0)
    side = -side as Side
    tram(L - 2.3 * v, 0.3)
    end = L - 5.2 * v - 15
    last = [L - 1.35 * v, side]
  } else {
    b.wind(spot(0.16, 0.015), 28, WIND.snow * 1.6)
    let side: Side = rng() < 0.5 ? -1 : 1
    for (const [a, every] of BELL.sets) {
      b.bell(spot(a, 0.01), side, every)
      side = (rng() < 0.7 ? -side : side) as Side
    }
    // 石畳の段
    const z = spot(0.56, 0.01)
    for (let i = 0; i < 4; i++) b.bumps.push({ z: z + i * 1.6, amt: 0.14 })
    // 終わり: 突風が、つづけて 2 つ。あいだに、いちばん大きな札
    b.gust(L - 5.1 * v, WIND.twin)
    b.gust(L - 2.3 * v, WIND.twin)
    end = L - 5.1 * v - 2
    last = [L - 3.3 * v, 0]
  }

  b.keep.push([end, L + 40])

  // ---- 組み立て
  const { open, mid, close } = SCORE[leg]
  const queue = [...open, ...shuffle(rng, mid)]
  const tail = 3.4 * close.length
  const N = queue.length + close.length
  let m: Side = rng() < 0.5 ? -1 : 1
  let done = 0
  const write = (f: Phrase) => {
    const d = Math.min(1, 0.12 + leg * 0.16 + (done / N) * 0.5)
    const ok = b.fits(() => f(b, m, d))
    if (!ok) return false
    done++
    // 同じ側ばかり続かない
    m = (rng() < 0.7 ? -m : m) as Side
    b.go(0.25 * (1 - d))
    return true
  }
  /** 次の「物を置かない所」の向こうへ */
  const hop = () => {
    const next = b.keep.filter(([, z1]) => z1 > b.z).sort((p, q) => p[0] - q[0])[0]
    b.z = next ? Math.max(b.z + 1, next[1]) : b.z + 3
  }
  while (queue.length && b.z < end - tail * v) {
    // 入るものを、先に入れる。どれも入らなければ、向こう側から書く
    const i = queue.findIndex((f) => write(f))
    if (i >= 0) queue.splice(i, 1)
    else hop()
  }
  for (const f of close) {
    for (let i = 0; i < 6 && b.z < end - 2.2 * v; i++) {
      if (write(f)) break
      hop()
    }
  }
  // 電車の来た側に、置きみやげ。遠まわりして待った人は、取りに戻る。つづけて 2 本来る所には、ない
  for (const [z, side] of trams) {
    if (z > end) continue
    b.z = z
    b.give(0.85, side, 3)
  }
  b.z = last[0]
  b.give(0, last[1] || m, LAST_GREED[leg])

  // ---- 女将
  for (const [a, n] of TOSS[leg]) {
    let z = L * a
    // おまけの人と、重ならない所に立つ
    while (b.pickups.some((p) => Math.abs(p.z - z) < 7)) z += 1
    b.toss(z, m, quick ? HEAT.toss : n)
    m = -m as Side
  }

  const byZ = (p: { z: number }, q: { z: number }) => p.z - q.z
  b.pickups.sort(byZ)
  // 追加の台の目の前は、物で完全にはふさがない。橋の上りぎわにも置かない
  const blocks = (o: Obstacle) =>
    !o.move &&
    o.kind !== 'yuki' &&
    b.pickups.some((p) => !p.auto && Math.abs(p.z - o.z) < 3.4 && o.x * p.side > 0.7)
  // 吹きつづける風と曲がり道の中は、止まっている物を減らす
  const swept = (o: Obstacle) =>
    still(o) &&
    b.zones.some(
      (q) =>
        (q.type === 'curve' || (q.type === 'wind' && !q.gust)) &&
        o.z > q.z0 - 2 &&
        o.z < q.z1 + 2,
    ) &&
    rng() < WIND.clear
  b.obstacles = b.obstacles.filter((o) => !blocks(o) && !swept(o)).sort(byZ)
  closeGaps(b, MOVE[leg] * v, start, end)
  enliven(b)
  // 尾を早く抜くのは、道を組みおえてから。組みかたが変わると、建ててある町と食いちがう
  if (fit.early)
    b.obstacles = b.obstacles.map((o) => (o.kind === 'tram' ? sooner(o, HELP.tail) : o))
  b.obstacles.sort(byZ)
  // お題は、組みおえた道の、風の強さと札の枚数だけを変える。札の絵は 6 枚まで
  const { wind = 1, gift = 0 } = fit.omen ?? {}
  for (const q of b.zones) if (q.type === 'wind') q.push *= wind
  for (const p of b.pickups) if (!p.auto) p.count = Math.min(6, p.count + gift)
  return {
    spec,
    obstacles: b.obstacles,
    pickups: b.pickups,
    zones: b.zones,
    bumps: b.bumps,
    humps: b.humps,
    tolls: b.tolls,
    finale: end,
  }
}

/** 電車の尾が、m だけ先へ抜けている */
function sooner(o: Obstacle, m: number): Obstacle {
  const v = -Math.abs(o.move!.v)
  return { ...o, move: { ...o.move!, lead: o.move!.lead - m / v } }
}

/** 止まっている、小さい物 */
const still = (o: Obstacle): boolean =>
  !o.move && !o.run && !o.pin && SIZE[o.kind].hw < 0.6

/**
 * 人は歩き、下り坂では樽が転がる。横の位置は、すれちがうときに、組み立てたとおりの所にいる。
 * だから、通れる幅も、居つづけられない決まりも、そのまま
 */
function enliven(b: Builder): void {
  const { rng } = b
  const v = b.spec.speed
  const down = b.zones.filter((q) => q.type === 'slope' && q.f > 1)
  b.obstacles = b.obstacles.map((o) => {
    if (o.move || o.run || o.weave) return o
    const ahead = WALK.ahead[o.kind]
    if (ahead !== undefined)
      return { ...o, run: (rng() < ahead ? WALK.pace[0] : WALK.pace[1]) / v }
    if (!still(o) || !down.some((q) => o.z > q.z0 && o.z < q.z1) || rng() > WALK.barrel)
      return o
    // 振れきって、向きを変えるところで、すれちがう
    const s = rng() < 0.5 ? -1 : 1
    return {
      ...o,
      kind: 'barrel',
      x: o.x - s * WALK.sway,
      run: WALK.roll / v,
      weave: { amp: WALK.sway, len: WALK.secs * v, ph: (s * Math.PI) / 2 },
    }
  })
}

function shuffle<T>(rng: Rng, l: readonly T[]): T[] {
  const a = [...l]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  // 同じ手が、続けて来ない
  for (let i = 1; i < a.length; i++) {
    if (a[i] !== a[i - 1]) continue
    const j = a.findIndex((x, q) => x !== a[i] && a[q - 1] !== a[i] && a[q + 1] !== a[i])
    if (j >= 0) [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 居つづけられるかを見る、横の位置 */
const RAILS = Array.from({ length: 23 }, (_, i) => -2.2 + i * 0.2)

/** 横の位置 x に居つづけると、その物に当たるか */
export function meets(o: Obstacle, x: number): boolean {
  const { hw, hd } = SIZE[o.kind]
  for (let d = o.z - hd - 0.6; d <= o.z + hd + 0.6; d += 0.3) {
    if (Math.abs(obstacleZ(o, d) - d) > hd + 0.6) continue
    if (Math.abs(x - obstacleX(o, d)) < hw + BIKE.half) return true
  }
  return false
}

/** 横の位置ごとに、当たるかどうか。止まっている物は、奥行きによらない */
function cover(o: Obstacle): boolean[] {
  return RAILS.map((x) => meets(o, x))
}

/**
 * どの横の位置も、続けて span (m) は居られないようにする。
 * 空いた筋のそばの小さい物を横へずらし、だめなら 1 つ足す。空きすぎが減ったときだけ、受け入れる
 */
function closeGaps(b: Builder, span: number, start: number, end: number): void {
  const { rng } = b
  const v = b.spec.speed
  const from = start - 0.4 * v
  const seen = new Map<Obstacle, boolean[]>()
  const see = (o: Obstacle) => {
    let h = seen.get(o)
    if (!h) seen.set(o, (h = cover(o)))
    return h
  }
  type Gap = { i: number; a: number; len: number }
  const scan = (l: Obstacle[]): { e: number; gaps: Gap[] } => {
    let e = 0
    const gaps: Gap[] = []
    for (let i = 0; i < RAILS.length; i++) {
      let last = from
      const most = Math.abs(RAILS[i]) > RIM.from ? span * RIM.share : span
      const note = (z: number) => {
        const len = z - last
        if (len > most) {
          e += (len - most) * (len - most)
          gaps.push({ i, a: last, len })
        }
        last = z
      }
      let k = 0
      for (const o of l) {
        while (k < gusts.length && gusts[k] < o.z) note(gusts[k++])
        if (see(o)[i]) note(o.z)
      }
      while (k < gusts.length && gusts[k] < end) note(gusts[k++])
      note(end)
    }
    return { e, gaps }
  }
  const gusts = b.zones
    .filter((q) => q.type === 'wind' && q.gust)
    .map((q) => q.z0)
    .sort((p, q) => p - q)
  /** そこに置いてよいか。空けておく所と、追加の目の前をさけ、通れる幅を必ず残す */
  const fair = (l: Obstacle[], o: Obstacle) => {
    if (o.z < start || o.z > end || b.keep.some(([p, q]) => o.z > p && o.z < q))
      return false
    if (b.pickups.some((p) => !p.auto && Math.abs(p.z - o.z) < 3.4 && o.x * p.side > 0.7))
      return false
    const near = l.filter((q) => q !== o && Math.abs(q.z - o.z) < 0.5 * v)
    if (near.some((q) => Math.abs(q.z - o.z) < 1.2 && Math.abs(q.x - o.x) < 0.8))
      return false
    // 残った通り道の、いちばん広い幅
    const wall = [...near, o]
      .map((q) => [q.x - SIZE[q.kind].hw - BIKE.half, q.x + SIZE[q.kind].hw + BIKE.half])
      .sort((p, q) => p[0] - q[0])
    let x = -ROAD.half
    let free = 0
    for (const [p, q] of wall) {
      free = Math.max(free, p - x)
      x = Math.max(x, q)
    }
    return Math.max(free, ROAD.half - x) > 0.7
  }
  let now = scan(b.obstacles)
  let room = Math.round(b.obstacles.length * 0.3)
  for (let r = 0; r < 700 && now.gaps.length; r++) {
    const g = now.gaps[Math.floor(rng() * now.gaps.length)]
    const z = g.a + g.len * range(rng, 0.2, 0.8)
    const x = Math.max(-2.45, Math.min(2.45, RAILS[g.i] + range(rng, -0.42, 0.42)))
    // はじめは、ずらすだけ。それでも残るなら、足す
    const old = r > 160 && rng() < 0.5 ? null : nearest(b.obstacles.filter(still), z)
    if (!old && room <= 0) continue
    b.z = z
    const o: Obstacle =
      old && Math.abs(old.z - z) < g.len * 0.3 ? { ...old, x } : b.spare(x)
    const rest = o.id === old?.id ? b.obstacles.filter((q) => q !== old) : b.obstacles
    if (!fair(rest, o)) continue
    const l = [...rest, o].sort((p, q) => p.z - q.z)
    const next = scan(l)
    if (next.e >= now.e - (o.id === old?.id ? 0 : v * v * 0.5)) continue
    if (o.id !== old?.id) room--
    b.obstacles = l
    now = next
  }
}

function nearest(l: Obstacle[], z: number): Obstacle | null {
  let best: Obstacle | null = null
  for (const o of l) if (!best || Math.abs(o.z - z) < Math.abs(best.z - z)) best = o
  return best
}

/** その所で吹いている風と、曲がり道の強さ。向きの決まっていない風は 0 */
export function zoneAt(
  zones: readonly Zone[],
  dist: number,
): { wind: number; curve: number; slope: number; gust: boolean } {
  const r = { wind: 0, curve: 0, slope: 1, gust: false }
  for (const z of zones) {
    const m = z.type === 'wind' && z.gust ? WIND.gustEdge : WIND.edge
    if (dist < z.z0 - m || dist > z.z1 + m) continue
    const e = Math.max(0, Math.min(1, Math.min(dist - z.z0 + m, z.z1 + m - dist) / m))
    const f = e * e * (3 - 2 * e)
    if (z.type === 'wind') {
      r.wind += z.push * z.dir * f
      r.gust ||= z.gust
    } else if (z.type === 'curve') r.curve += z.k * f
    else r.slope += (z.f - 1) * f
  }
  return r
}

/** 風が、いまの自転車に当たる割合。風に乗って動いているあいだは、あまりこたえない (見かけの風) */
export function lull(wind: number, vx: number): number {
  const along = Math.max(0, Math.min(1, (vx * Math.sign(wind)) / WIND.run))
  return 1 - (1 - WIND.shelter) * along
}

/** 積むほど、風と曲がり道がこたえる */
export const heft = (n: number): number => Math.max(0.35, Math.min(1.5, 0.35 + n / 34))

/** 動く物の、いまの横の位置。自転車の進みだけで決まる */
export function obstacleX(o: Obstacle, dist: number): number {
  if (o.weave)
    return (
      o.x +
      o.weave.amp * Math.sin(((o.z - dist) / o.weave.len) * Math.PI * 2 + o.weave.ph)
    )
  if (!o.move) return o.x
  const m = o.move
  const run = m.lead - (o.z - dist)
  if (run <= 0) return m.from
  const x = m.from + m.v * run
  return m.v > 0 ? Math.min(m.to, x) : Math.max(m.to, x)
}

/** いまの奥の位置。向かってくる物は、すれちがう所より遠くから来る */
export function obstacleZ(o: Obstacle, dist: number): number {
  return o.run ? o.z + (o.z - dist) * o.run : o.z
}
