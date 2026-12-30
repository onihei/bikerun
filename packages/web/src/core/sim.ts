import {
  BELL,
  BIKE,
  DELIVER,
  handOf,
  HEAT,
  HIT,
  MESS,
  PICK,
  ROAD,
  SLOW,
  START,
  STEP,
  TOWER,
  WIND,
  type Hand,
} from './tuning'
import { perkOf } from './omen'
import {
  SIZE,
  LEGS,
  buildLeg,
  feastOf,
  heft,
  lull,
  obstacleX,
  obstacleZ,
  zoneAt,
  type Fit,
  type Kind,
  type Leg,
  type Pickup,
  type Zone,
} from './course'
import { makeRng, type Rng } from './rng'
import { Ledger, Sway, towerParams, type Stir } from './tower'

export type Phase = 'ready' | 'ride' | 'deliver' | 'fall' | 'clear'

/** 落としたわけ。greed = 札を取って押された、heavy = 注文より積みすぎた、mess = ずれたまま走った、swing = 自分で振った、idle = 揺れを放っておいた、wrong = 傾いたほうと逆へ切った */
export type Cause =
  'hit' | 'greed' | 'wind' | 'curve' | 'heavy' | 'mess' | 'swing' | 'idle' | 'wrong'

/** 塔を押した風。gust = 突風、snow = 鐘で落ちた雪、tram = 電車の行ったあと */
export type Blew = 'wind' | 'gust' | 'snow' | 'tram'

export interface FallReport {
  /** 落とした枚数 */
  n: number
  leg: number
  /** 何周めだったか (0 から) */
  lap: number
  /** 客の家まで、あと何 m だったか */
  toGo: number
  cause: Cause
  kind?: Kind
  /** 欲張りのとき、最後に積んだ枚数 */
  picked?: number
  /** 注文より、何枚多く積んでいたか */
  over: number
  /** 風のとき、何の風だったか */
  blew?: Blew
  /** よろけているうちの、2 度目の当たりだったか */
  reel?: boolean
  /** 返ってきた塔に、やられた。slip = ぬれた道で、寄せすぎて返った */
  back?: 'back' | 'slip'
  dir: -1 | 1
}

export type SimEvent =
  | { type: 'go' }
  | { type: 'pick'; pickup: Pickup }
  | { type: 'toss' }
  | { type: 'add'; n: number }
  | {
      type: 'hit'
      id: number
      kind: Kind
      lost: number
      dir: -1 | 1
      x: number
      reel: boolean
    }
  /** すれすれでかわした。side = 物のいた側 */
  | { type: 'graze'; id: number; side: -1 | 1; kind: Kind }
  /** 言われたとおりに寄せた先の、小さい物を押しのけた */
  | { type: 'shove'; id: number; kind: Kind; dir: -1 | 1; x: number }
  | { type: 'bump'; amt: number }
  | { type: 'crit' }
  /** 塔が返ってきた。こんどは dir へ寄せる。slip = 寄せすぎて、すべった */
  | { type: 'back'; dir: -1 | 1; slip: boolean }
  /** 風の予告。dir は吹いていく向き、secs は届くまでの秒 */
  | { type: 'warn'; dir: -1 | 1; gust: boolean; secs: number }
  /** 風上に寄って、危なげなく抜けた。bell = 除夜の鐘の雪を、みんなかわした */
  | { type: 'read'; dir: -1 | 1; gift: number; bell?: boolean }
  /** 除夜の鐘が鳴った。secs 秒後に着く所の、side の側に、雪が落ちる */
  | { type: 'toll'; i: number; side: -1 | 1; secs: number }
  /** 電車の尾が抜けた。dir は、電車の行ったほう */
  | { type: 'wake'; dir: -1 | 1 }
  /** その雪が、道に落ちた */
  | { type: 'dosa'; i: number; side: -1 | 1; id: number }
  /** quick = 傾いてすぐに寄せた。早わざ */
  | { type: 'save'; streak: number; quick: boolean }
  /** ずれていた塔が、そろった */
  | { type: 'tidy' }
  | { type: 'arrive'; leg: number; n: number }
  | { type: 'hand'; i: number; left: number }
  /** whole = この町で、一度も物に当たらなかった。flair = すれすれと早わざの分 */
  | {
      type: 'delivered'
      leg: number
      n: number
      order: number
      total: number
      whole: boolean
      flair: number
    }
  | { type: 'leg'; leg: number }
  | { type: 'fall'; report: FallReport }
  | { type: 'clear'; total: number }

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/**
 * 危機のあいだの塔。s と v は、傾いた側を + とする。寄せていなければ、ちょうど window 秒で落ちる所に届き、
 * 寄せた分 (answer) だけ起き上がる。はじめはこらえて、あとになるほど速く倒れる。
 * 半端な寄せ方だと、倒れる力とつり合って止まってしまう。時間がたつほど「足りた・足りない」をはっきりさせて、必ず決着をつける
 */
export function teeter(
  s: number,
  v: number,
  answer: number,
  t: number,
  window: number,
  least: number,
  scale: number,
  h: number,
): number {
  const p = Math.min(1, t / window)
  const down = ((TOWER.fall - s) / Math.max(0.04, window - t)) * (0.35 + 0.65 * p)
  const q = clamp((t / window - 0.5) / (SLOW.last - 0.5), 0, 1)
  const lo = 0.25 + (least - 0.25) * q
  const hi = 1 - (1 - least) * q
  const k = clamp((answer - lo) / Math.max(1e-6, hi - lo), 0, 1)
  const a = k * k * (3 - 2 * k)
  const want = (down * (1 - a) - (s / SLOW.up) * a) / scale
  return v + (want - v) * Math.min(1, 16 * h)
}

/** 走りの計算。描画も音も知らない。種と入力が同じなら、結果も同じ */
export class Sim {
  phase: Phase = 'ready'
  leg = 0
  course: Leg
  /** この区間を進んだ距離 */
  dist = 0
  speed = 0
  x = 0
  vx = 0
  ax = 0
  /** 指が示す、横の行き先 */
  target = 0
  n: number
  /** これから塔に載る分 */
  incoming = 0
  delivered = 0
  readonly sway = new Sway()
  /** 時間の速さ。1 = ふつう */
  scale = 1
  /** ゲームの中の時刻と、実時間 */
  time = 0
  real = 0
  crit = false
  /** この区間で、危なかった回数 */
  crits = 0
  saves = 0
  hits = 0
  /** そのうち、この区間の分 */
  dents = 0
  /** この区間の、腕前の分 */
  flair = 0
  /** 途中から走り出した。無傷の判は、つかない */
  helped = false
  maxN = 0
  /** いま塔を押している風・曲がり道の強さ */
  push = 0
  curve = 0
  /** いま寄れる限り。危機のあいだだけ、路肩まで広がる */
  edge = ROAD.half
  slope = 1
  events: SimEvent[] = []
  /** 次の区間へ進まずに待つ (絵の読み込みなど) */
  hold = false
  /** 次の区間で、合図 (start) を待たずに走り出す */
  auto = true
  /** はじめての人が、指で横へ動かしてみるまで、店の前で、そろそろと待つ */
  leash = false
  report: FallReport | null = null

  private acc = 0
  private stop = 0
  /** 危機に入ってからの、実時間 */
  critT = 0
  /**
   * いまの危機。始まった所・塔が傾いた側・寄せる幅・揺れの出どころ・札で載せた枚数。
   * back = これから返ってくる回数。flips・slips = もう返った回数と、そのうち、すべった回数。at = 傾いた側が決まった刻
   */
  plight: {
    x: number
    dir: -1 | 1
    need: number
    stir: Stir
    picked: number
    back: number
    flips: number
    slips: number
    at: number
  } = {
    x: 0,
    dir: 1,
    need: 1,
    stir: 'road',
    picked: 0,
    back: 0,
    flips: 0,
    slips: 0,
    at: 0,
  }
  /** いま、どれだけ傾いた側へ寄っているか 0〜1 */
  answer = 1
  /** 寄せた所で、こらえた秒 */
  held = 0
  /** この危機で、傾いてから寄せきるまでに、いちばんかかった秒 */
  private slowest = 0
  /** 逆へ寄っていた秒 */
  astray = 0
  /** 危機の本当の長さ。critT は、逆へ寄ると速く進む */
  private critReal = 0
  /** 立ち直ってからの、風よけ 1→0 */
  lee = 0
  /** せいろのずれ 0〜1 */
  mess = 0
  /** この町で、もう落としたことがある。ずれ方を手かげんする */
  mercy = false
  /** 目に見えるほど、ずれていた */
  private messy = false
  /** 立ち直ってから、次の危機が来ない残り */
  private guard = 0
  /** 寄せた先の物を、押しのけられる残り (実時間) */
  private pathT = 0
  /** 塔が返ってくる前に、寄せていた向き。返った直後は、まだそちら側にいる */
  private turned = { x: 0, dir: 1, t: 0 }
  readonly ledger = new Ledger()
  private addT = 0
  /** これから投げる分が、塔を押す向き (0 = そっと載る) */
  private readonly line: number[] = []
  /** 飛んでいる分が、載る時刻と、押す向き */
  private readonly air: { at: number; push: number }[] = []
  private dragT = 0
  private safeT = 0
  private phaseT = 0
  private handed = 0
  /** 着いたときに積んでいた枚数。渡しているあいだ、n は減っていく */
  toHand = 0
  private lastHit: { at: number; kind: Kind; reel: boolean } | null = null
  /** 風上で身構えていて、いまの風が弱く当たっている */
  braced = false
  /** 近ごろ、塔を押した風 */
  private blew: Blew = 'wind'
  /** 風ごとの、読めたかどうか */
  private readonly gusts = new Map<
    Zone,
    { braced: boolean; shaken: boolean; over: boolean }
  >()
  private lastPick: { at: number; count: number } | null = null
  readonly taken = new Set<number>()
  readonly struck = new Set<number>()
  private readonly passed = new Set<number>()
  private bumpI = 0
  /** 鳴った鐘と、落ちた雪と、組の終わりまで見とどけた数 */
  private rang = 0
  private fell = 0
  private tolled = 0
  /** 1 つ前の刻みの、自転車の横の速さ */
  private vb = 0
  private roughT = 0
  private roughA = 0
  private rng: Rng

  constructor(
    readonly seed = 1,
    startLeg = 0,
    readonly fit: Fit = {},
  ) {
    this.leg = startLeg
    this.perk = perkOf(fit.omen)
    this.flair = this.perk.tip
    this.rng = makeRng(seed * 101 + startLeg * 7 + 3)
    this.course = buildLeg(startLeg, seed, fit)
    this.n = this.course.spec.base
  }

  /** 途中の z から、n 枚で走り出す。手前の物は、もう済んだことにする */
  resume(z: number, n: number): void {
    const { obstacles, pickups, bumps, tolls, zones, spec } = this.course
    this.dist = z
    this.n = n
    this.helped = true
    for (const o of obstacles) if (o.z < z + 4) this.passed.add(o.id)
    for (const p of pickups) if (p.z - PICK.toss < z + 4) this.passed.add(p.id)
    this.bumpI = bumps.filter((b) => b.z < z).length
    const v = spec.speed
    this.rang = tolls.filter((t) => t.z - BELL.lead * v < z).length
    this.fell = tolls.filter((t) => t.z - BELL.land * v < z).length
    this.tolled = this.rang
    for (const q of zones)
      if (q.type === 'wind' && q.z0 - 6 < z) {
        q.dir = 0
        this.gusts.set(q, { braced: false, shaken: true, over: true })
      }
  }

  get spec() {
    return this.course.spec
  }
  /** よろけている度合い 1→0。0 でないうちに、もう 1 度当たると、ひどい */
  get reeling(): number {
    if (!this.lastHit || this.phase !== 'ride') return 0
    return clamp(1 - (this.time - this.lastHit.at) / HIT.again, 0, 1)
  }
  /** 客の家まで */
  get toGo(): number {
    return Math.max(0, this.spec.length - this.dist)
  }

  start(): void {
    if (this.phase !== 'ready') return
    this.phase = 'ride'
    this.phaseT = 0
    this.emit({ type: 'go' })
  }

  /** 実時間で dt 秒進める */
  advance(dt: number): void {
    this.acc += Math.min(dt, 0.1)
    while (this.acc >= STEP) {
      this.acc -= STEP
      this.tick()
    }
  }

  private emit(e: SimEvent): void {
    this.events.push(e)
  }

  drain(): SimEvent[] {
    const e = this.events
    this.events = []
    return e
  }

  /** 実時間の 1 刻み */
  tick(): void {
    this.real += STEP
    if (this.phase === 'fall' || this.phase === 'clear') return
    if (this.stop > 0) {
      this.stop -= STEP
      return
    }
    this.load()
    this.slow()
    const dt = STEP * this.scale
    this.time += dt
    this.phaseT += dt
    if (this.phase === 'deliver') this.deliver(dt)
    else if (this.phase === 'ride') this.ride(dt)
    else this.balance(dt)
  }

  /** 追加の分を、1 枚ずつ塔に載せる */
  private load(): void {
    while (this.air.length && this.air[0].at <= this.real) {
      const { push } = this.air.shift()!
      this.n++
      this.maxN = Math.max(this.maxN, this.n)
      // 札の分は、載るたびに塔を押す
      if (push) this.jumble(MESS.pick)
      if (push && !this.crit)
        this.stir('greed', push * (PICK.push0 + PICK.push1 * this.n))
      this.emit({ type: 'add', n: this.n })
    }
    if (this.incoming <= 0) return
    this.addT -= STEP
    if (this.addT > 0) return
    this.addT = PICK.every
    this.incoming--
    this.air.push({ at: this.real + PICK.flight, push: this.line.shift() ?? 0 })
    this.emit({ type: 'toss' })
  }

  /** count 枚が、これから飛んでくる。push = 載るたびに塔を押す向き */
  private queue(count: number, push: number): void {
    this.incoming += count
    for (let i = 0; i < count; i++) this.line.push(push)
  }

  /** 傾きのピークで amt だけ増えるように、塔をはじく */
  private stir(k: Stir, amt: number): void {
    this.sway.knock(this.n, amt)
    this.ledger.push(k, amt * towerParams(this.n).w)
  }

  /** 風よけ。危機のあいだと、立ち直ってからしばらく */
  get shelter(): number {
    return this.crit ? WIND.shelter : 1 - (1 - WIND.shelter) * this.lee
  }

  /** はじめての「おっとっと!」。逆へ切っても、待っている */
  private get lesson(): boolean {
    return this.leg === 0 && this.crits === 1
  }

  /**
   * はじめての人の、はじめの突風。たまたま風上にいても、弱まらない。だれもが、ここで「傾いたほうへ寄せる」を覚える。
   * 二周めからの商店街でも、同じ。走り出して 6 秒で、手が入れかわったと分かる
   */
  private get debut(): boolean {
    const { brisk, lap } = this.fit
    return this.leg === 0 && this.crits === 0 && (!brisk || !!lap)
  }

  /** 注文より、何枚多く積んでいるか */
  get over(): number {
    return Math.max(0, this.n - this.spec.order)
  }

  /** お題で変わる、腕前の点 */
  readonly perk: ReturnType<typeof perkOf>

  /** いまの町の、危機の手 */
  get hand(): Hand {
    return handOf(this.leg, this.fit.lap)
  }

  /** 寄せずにいられる長さ (実時間) */
  get window(): number {
    if (this.lesson) return SLOW.lesson
    // よろけているうちに、もう 1 度当たると、待ってくれない。注文より積みすぎても、待ってくれない
    const reel = this.lastHit?.reel && this.time - this.lastHit.at < 1 ? HIT.hurry : 1
    const lap = Math.max(HEAT.least, 1 - HEAT.wait * (this.fit.lap ?? 0))
    // 周が進んで縮んだ分に、欲やずれが重なっても、もとの least 倍は待つ
    const least = Math.min(lap, MESS.least)
    return this.hand.window * Math.max(least, lap * reel * this.weight * this.trim)
  }

  /** 積みすぎた塔が、待ってくれる割合 */
  private get weight(): number {
    return Math.max(SLOW.overMin, 1 - SLOW.over * this.over)
  }

  /** ずれた塔が、待ってくれる割合。1 = そろっている */
  get trim(): number {
    const k = clamp((this.mess - MESS.from) / (1 - MESS.from), 0, 1)
    return 1 - MESS.cut * k * k * (3 - 2 * k)
  }

  /** せいろがずれる */
  private jumble(amt: number): void {
    this.mess = clamp(
      this.mess + amt * (1 + MESS.over * this.over) * (this.mercy ? MESS.mercy : 1),
      0,
      1,
    )
  }

  /** 立ち直ったとみなす、揺れの勢い */
  private get calm(): number {
    const a = towerParams(this.n).alive
    return clamp(SLOW.rest * Math.sqrt(2 * a * a - a ** 4), SLOW.off, SLOW.offMax)
  }

  private slow(): void {
    const sw = this.sway
    const reach = sw.reach(this.n)
    if (this.phase === 'ride' && !this.crit && reach > SLOW.on) {
      if (sw.danger > SLOW.from && (sw.s * sw.v > 0 || sw.danger > 1)) this.totter()
    }
    let want = 1
    if (this.crit) {
      this.critT += STEP
      this.critReal += STEP
      want = SLOW.scale
      if (reach < this.calm && this.held >= this.hand.hold) {
        if (this.plight.back > 0) {
          this.plight.back--
          this.flip(false)
          return
        }
        this.crit = false
        this.saves++
        const quick = this.slowest <= this.hand.quick
        if (quick) this.flair += this.perk.quick
        // はじめての 1 回は、おまけ。早わざでも、ずれない
        if (!this.lesson && !quick) this.jumble(MESS.crit)
        this.lee = 1
        this.guard = SLOW.guard
        this.pathT = SLOW.path
        this.emit({ type: 'save', streak: this.saves, quick })
      }
    }
    const k = want < this.scale ? SLOW.in : SLOW.out
    this.scale += (want - this.scale) * Math.min(1, k * STEP)
  }

  /** 傾いた側へ、寄せる幅。道の端では、寄せる所が狭い分だけ、短い */
  private reachable(dir: -1 | 1): number {
    const room = ROAD.half + ROAD.verge - this.x * dir
    return Math.max(0.2, Math.min(this.hand.need, room * 0.8))
  }

  /** 塔が返ってきた。いまいる所から、こんどは逆へ寄せる */
  private flip(slip: boolean): void {
    const p = this.plight
    const { window } = this
    this.turned = { x: p.x, dir: p.dir, t: SLOW.path }
    p.dir = p.dir > 0 ? -1 : 1
    p.x = this.x
    p.need = this.reachable(p.dir)
    p.at = this.critReal
    p.flips++
    if (slip) p.slips++
    this.critT = slip
      ? Math.max(0, Math.min(this.critT, window - SLOW.late))
      : window * (1 - SLOW.again)
    this.answer = this.held = 0
    this.emit({ type: 'back', dir: p.dir, slip })
  }

  /** 「おっとっと!」 */
  private totter(): void {
    const sw = this.sway
    this.crit = true
    this.crits++
    this.critT = this.critReal = this.held = this.astray = this.slowest = 0
    const dir = sw.s < 0 ? -1 : 1
    const by = this.ledger.shares(sw.s, sw.v, this.n)
    const stir = (Object.keys(by) as Stir[]).reduce((a, b) => (by[b] > by[a] ? b : a))
    const p = this.lastPick
    this.plight = {
      x: this.x,
      dir,
      need: this.reachable(dir),
      stir,
      picked: p && this.time - p.at < 5 ? p.count : 0,
      back: this.hand.back,
      flips: 0,
      slips: 0,
      at: 0,
    }
    this.answer = 0
    this.emit({ type: 'crit' })
  }

  /** 自転車の横の動きと、塔。dt は塔の時間で、自転車はいつも実時間で動く */
  private balance(dt: number, wind = 0, bend = 0): void {
    // 危機のあいだは、ぬれた道でも踏んばれる
    const grip = this.phase === 'ride' && !this.crit ? this.spec.grip : 1
    const k = BIKE.k * grip * grip
    const c = BIKE.c * grip
    const real = STEP
    // 危機のあいだは路肩まで。立ち直ったら、ゆっくり道へ戻る
    this.edge = this.crit
      ? ROAD.half + ROAD.verge
      : Math.max(ROAD.half, this.edge - ROAD.back * real)
    this.target = clamp(this.target, -this.edge, this.edge)
    this.ax = clamp(
      k * (this.target - this.x) - c * this.vx,
      -BIKE.aMax * grip,
      BIKE.aMax * grip,
    )
    this.vx = clamp(this.vx + this.ax * real, -BIKE.vMax, BIKE.vMax)
    this.x += this.vx * real
    if (Math.abs(this.x) > this.edge) {
      this.x = clamp(this.x, -this.edge, this.edge)
      this.vx = 0
    }
    const sw = this.sway
    let dv = this.vx - this.vb
    this.vb = this.vx
    // 立ち直った直後は、自転車を止めても揺れにくい
    if (dv * sw.s < 0) dv *= 1 - (1 - SLOW.mercy) * this.lee
    if (this.crit) dv = 0
    const rough = this.rough(dt)
    sw.step(dt, this.n, dv, wind + bend + rough, this.creep)
    const L = this.ledger
    L.push('wind', wind * dt)
    L.push('curve', bend * dt)
    L.push('road', rough * dt)
    L.push('swing', -towerParams(this.n).kick * dv)
    L.step(dt, this.n)
    if (this.crit) this.brace()
    else if (this.guard > 0) {
      // 立ち直ったばかりの塔は、限りの手前で止まる
      this.guard -= dt
      const r = sw.reach(this.n)
      if (r > SLOW.soft) {
        sw.s *= SLOW.soft / r
        sw.v *= SLOW.soft / r
      }
    }
  }

  /** 危機のあいだの塔。寄せれば起き上がり、戻せば倒れ、逆へ切れば、もっと早く倒れる */
  private brace(): void {
    const p = this.plight
    const sw = this.sway
    let go = (this.x - p.x) * p.dir
    // 手が動きだす前に流れた分は、逆とは数えない
    if (go < 0 && this.critReal - p.at < SLOW.grace) {
      p.x = this.x
      go = 0
    }
    // ぬれた道で、寄せすぎた
    const { need, least, slick: wet } = this.hand
    const slick = wet && (this.fit.lap ?? 0) > 1 ? HEAT.slick : wet
    const slid = slick > 0 && go > need * slick
    if (slid && p.slips < SLOW.slips) return this.flip(true)
    const off = clamp(-go / SLOW.slip, 0, 1)
    if (off > 0.4) this.astray += STEP
    if (!this.lesson) this.critT += STEP * SLOW.wrong * off
    this.answer = slid ? 0 : clamp(go / p.need, 0, 1)
    if (this.answer >= least) {
      if (!this.held) this.slowest = Math.max(this.slowest, this.critReal - p.at)
      this.held += STEP
    } else this.held = 0
    sw.v =
      p.dir *
      teeter(
        sw.s * p.dir,
        sw.v * p.dir,
        this.answer,
        this.critT,
        this.window,
        least,
        this.scale,
        STEP,
      )
  }

  /** 放っておいた揺れが、育つ速さ。立ち直ったばかりのときと、電車の手前では、育たない */
  get creep(): number {
    return this.phase === 'ride' && !this.crit
      ? TOWER.creep[this.leg] * (1 - this.lee)
      : 0
  }

  /** 路面のざらつき。種と時刻で決まる */
  private rough(dt: number): number {
    if (this.phase !== 'ride') return 0
    this.roughT -= dt
    if (this.roughT <= 0) {
      this.roughT = 0.09
      this.roughA = (this.rng() * 2 - 1) * TOWER.rough
    }
    const w = towerParams(this.n).w
    return this.roughA * w * w * 0.12
  }

  private ride(dt: number): void {
    const { spec, zones } = this.course
    // 風・曲がり道・坂
    this.braced = false
    for (const z of zones) if (z.type === 'wind') this.forecast(z)
    if (
      this.course.obstacles.some(
        (o) => o.kind === 'tram' && o.z > this.dist && o.z < this.dist + WIND.tram,
      )
    )
      this.lee = 1
    if (this.leash) {
      this.phaseT = 0
      this.lee = 1
    }
    const { wind, curve, slope, gust } = zoneAt(zones, this.dist)
    this.curve = curve
    this.slope = slope
    const w = towerParams(this.n).w
    const h = heft(this.n) * this.shelter
    if (Math.abs(wind) > 0.12) this.blew = gust ? 'gust' : 'wind'
    // 危機のあいだは、風がやわらぐ。言われたとおりに寄せた人が、押し負けないように
    const blow =
      wind * (this.crit ? 1 : lull(wind, this.vx)) * (this.braced ? WIND.brace : 1) * h
    this.push = blow - curve * h
    this.lee = Math.max(0, this.lee - dt / WIND.lee)
    // 前への速さ
    if (this.dragT > 0) this.dragT -= dt
    const drag = this.dragT > 0 ? 1 - HIT.drag * Math.min(1, this.dragT / HIT.dragT) : 1
    const ramp = Math.min(1, this.phaseT / START.rampT)
    this.speed =
      spec.speed * slope * drag * (START.creep + (1 - START.creep) * ramp * (2 - ramp))
    if (this.leash) this.speed *= clamp((START.wait - this.dist) / START.soft, 0, 1)
    this.dist += this.speed * dt
    // 風上で踏んばっているあいだは、揺れも静まる
    if (this.braced && !this.crit) this.sway.v *= Math.exp(-WIND.still * dt)
    this.balance(dt, blow * w * w, -curve * h * w * w)
    // 静かに走っていれば、せいろは少しずつそろう
    if (!this.crit)
      this.mess = Math.max(
        0,
        this.mess -
          MESS.mend *
            dt *
            clamp((MESS.busy - this.sway.reach(this.n)) / (MESS.busy - MESS.calm), 0, 1),
      )
    if (this.mess > MESS.seen) this.messy = true
    else if (this.messy && this.mess < MESS.neat) {
      this.messy = false
      this.emit({ type: 'tidy' })
    }
    if (this.safeT > 0) this.safeT -= dt
    if (this.pathT > 0) this.pathT -= STEP
    if (this.turned.t > 0) this.turned.t -= STEP
    this.collide()
    if (this.phase !== 'ride') return
    this.bumps()
    this.bells()
    this.gather()
    if (this.sway.danger >= TOWER.fall - 0.01 || this.n <= 0) return this.fall()
    if (this.dist >= spec.length) this.arrive()
  }

  /** 風が来る warn 秒前に、吹く向きを決めて知らせる。抜けたあとで、読めていたかを見る */
  private forecast(z: Extract<Zone, { type: 'wind' }>): void {
    const speed = Math.max(4, this.spec.speed)
    if (z.dir === 0) {
      if (this.dist < z.z0 - 6 - WIND.warn * speed || this.gusts.has(z)) return
      // いる側から、空いている側へ。吹くまでに追加があれば、そこへ寄るものとみる
      const lure = this.course.pickups
        .filter((p) => !p.auto && p.z > this.dist && p.z < z.z0 + 4)
        .pop()
      const at = lure ? lure.side : Math.abs(this.x) < 0.1 ? this.rng() - 0.5 : this.x
      // 吹き返しは、必ず、いまの風の逆から
      const before = z.after?.type === 'wind' ? z.after.dir : 0
      z.dir = before ? (before > 0 ? -1 : 1) : at > 0 ? -1 : 1
      this.gusts.set(z, { braced: false, shaken: false, over: false })
      this.emit({
        type: 'warn',
        dir: z.dir,
        gust: z.gust,
        secs: Math.max(0, (z.z0 - 6 - this.dist) / speed),
      })
      return
    }
    const g = this.gusts.get(z)
    if (!g || g.over) return
    if (this.dist < z.z0 - 3) g.braced = -this.x * z.dir > WIND.read
    else if (this.crit) g.shaken = true
    if (g.braced && !this.debut && this.dist > z.z0 - 6 && this.dist < z.z1 + 6)
      this.braced = true
    if (this.dist > z.z1 + 6) {
      g.over = true
      if (g.braced && !g.shaken) {
        this.queue(WIND.gift, 0)
        this.emit({ type: 'read', dir: z.dir, gift: WIND.gift })
      }
    }
  }

  private bumps(): void {
    const { bumps } = this.course
    while (this.bumpI < bumps.length && bumps[this.bumpI].z <= this.dist) {
      const b = bumps[this.bumpI++]
      // 傾いているときほど、こたえる
      this.stir('road', b.amt * clamp(this.sway.s * 2.2, -1, 1))
      this.emit({ type: 'bump', amt: b.amt })
    }
  }

  /** 除夜の鐘。鳴って、枝の雪が落ちる。1 組を、みんなかわしたら「読んだ!」 */
  private bells(): void {
    const { tolls } = this.course
    if (this.tolled >= tolls.length) return
    const v = this.spec.speed
    const near = (i: number, secs: number) =>
      i < tolls.length && tolls[i].z - this.dist <= secs * v
    while (near(this.rang, BELL.lead)) {
      const { z, side } = tolls[this.rang]
      this.emit({ type: 'toll', i: this.rang++, side, secs: (z - this.dist) / v })
    }
    while (near(this.fell, BELL.land)) {
      const { id, side } = tolls[this.fell]
      this.emit({ type: 'dosa', i: this.fell++, side, id })
      // 雪の風。危機のあいだと、立ち直ったばかりのときは、塔まで届かない
      if (this.crit) continue
      const off = (SIZE.yuki.hw - BELL.x - this.x * side) / BELL.far
      const near = 1 - (1 - BELL.least) * clamp(off, 0, 1)
      this.stir('wind', -side * BELL.blast * near * (1 - this.lee))
      this.blew = 'snow'
    }
    const end = tolls.findIndex((t, i) => i >= this.tolled && t.last)
    if (end < 0 || !near(end, -BELL.after)) return
    const set = tolls.slice(this.tolled, end + 1)
    this.tolled = end + 1
    // 途中から走り出して、1 つめを見ていない組は、数えない
    if (set.length < BELL.times || set.some((t) => this.struck.has(t.id))) return
    this.queue(BELL.prize, 0)
    this.emit({ type: 'read', dir: this.x > 0 ? 1 : -1, gift: BELL.prize, bell: true })
  }

  private collide(): void {
    for (const o of this.course.obstacles) {
      const { hw, hd } = SIZE[o.kind]
      if (o.z - this.dist > 4) break
      const dz = obstacleZ(o, this.dist) - this.dist
      if (dz > hd + 0.6) continue
      if (dz < -hd - 0.6 || this.passed.has(o.id)) continue
      const ox = obstacleX(o, this.dist)
      const gap = Math.abs(this.x - ox) - hw - BIKE.half
      if (gap < 0 && !this.struck.has(o.id) && this.safeT <= 0) {
        if (this.shoves(o.kind, ox)) {
          this.struck.add(o.id)
          this.emit({
            type: 'shove',
            id: o.id,
            kind: o.kind,
            dir: this.plight.dir,
            x: ox,
          })
          continue
        }
        this.strike(o.id, o.kind, ox)
        if (this.phase !== 'ride') return
        continue
      }
      if (dz < -hd - 0.4) {
        this.passed.add(o.id)
        if (o.kind === 'tram') this.wake(o.move!.v > 0 ? 1 : -1)
        if (!this.struck.has(o.id) && gap < BIKE.graze) {
          this.flair += this.perk.graze
          this.emit({
            type: 'graze',
            id: o.id,
            side: ox > this.x ? 1 : -1,
            kind: o.kind,
          })
        }
      }
    }
  }

  /** 電車の行ったあとの風 */
  private wake(dir: -1 | 1): void {
    this.emit({ type: 'wake', dir })
    if (this.crit) return
    this.stir('wind', dir * WIND.wake)
    this.blew = 'tram'
  }

  /** 傾いたほうへ寄せているところか。その先の、小さい物だけ。やわらかい雪は、つっきれる */
  private shoves(kind: Kind, ox: number): boolean {
    if (!this.crit && this.pathT <= 0) return false
    if (kind !== 'yuki' && SIZE[kind].hw > 0.55) return false
    const along = (p: { x: number; dir: number }) =>
      (this.x - p.x) * p.dir > SLOW.push && (ox - p.x) * p.dir > 0
    return along(this.plight) || (this.turned.t > 0 && along(this.turned))
  }

  private strike(id: number, kind: Kind, ox: number): void {
    this.struck.add(id)
    this.hits++
    this.dents++
    this.safeT = HIT.safe
    this.jumble(MESS.hit)
    this.stop = HIT.stop
    this.dragT = HIT.dragT
    // 物と反対側へ、塔が振られる
    const dir: -1 | 1 = this.x < ox ? -1 : 1
    const before = this.n
    const reel = this.lastHit !== null && this.time - this.lastHit.at < HIT.again
    const lost = Math.min(
      before,
      HIT.max,
      Math.max(HIT.min, Math.ceil(before * HIT.share)) * (reel ? 2 : 1),
    )
    this.n = before - lost
    this.lastHit = { at: this.time, kind, reel }
    if (kind === 'tram') {
      // 電車だけは、当たれば終わり
      this.n = before
      this.emit({ type: 'hit', id, kind, lost: 0, dir, x: ox, reel: false })
      return this.fall()
    }
    // 振られる向きが変わるので、危機は見なおす
    this.crit = false
    this.guard = 0
    this.sway.knock(before, dir * (HIT.i0 + HIT.i1 * before))
    if (reel) this.sway.fling(this.n, dir, HIT.reel)
    this.ledger.only('hit', this.sway.s, this.sway.v)
    this.emit({ type: 'hit', id, kind, lost, dir, x: ox, reel })
  }

  private gather(): void {
    for (const p of this.course.pickups) {
      if (p.z - PICK.toss > this.dist) break
      if (!p.auto && p.z > this.dist) continue
      if (this.taken.has(p.id) || this.passed.has(p.id)) continue
      this.passed.add(p.id)
      if (p.auto) {
        this.taken.add(p.id)
        this.queue(p.count, 0)
        this.addT = 0
        this.emit({ type: 'pick', pickup: p })
        continue
      }
      const px = p.side * (ROAD.half + 0.25)
      if (Math.abs(this.x - px) > PICK.reach) continue
      this.taken.add(p.id)
      this.queue(p.count, -p.side)
      this.addT = 0.04
      this.lastPick = { at: this.time, count: p.count }
      this.emit({ type: 'pick', pickup: p })
    }
  }

  /**
   * 落としたわけ。言われて「しまった」と思えることから言う。
   * 逆へ切った → 当たった → 札で押された → 積みすぎていた → 風・曲がり道・自分の舵
   */
  private why(): Cause {
    if (this.lastHit && (this.lastHit.kind === 'tram' || this.n <= 0)) return 'hit'
    const { stir, picked } = this.plight
    if (this.astray > 0.12) return 'wrong'
    if (stir === 'hit') return 'hit'
    if (stir === 'greed' && picked > 0) return 'greed'
    // ずれと積みすぎは、待ってくれる長さをよけいに縮めたほうのせい
    if (this.trim < Math.min(MESS.blame, this.weight)) return 'mess'
    if (this.over >= 3) return 'heavy'
    return stir === 'road' ? 'idle' : stir === 'greed' ? 'swing' : stir
  }

  private fall(): void {
    const cause = this.why()
    this.phase = 'fall'
    this.report = {
      n: this.n + this.incoming + this.air.length,
      leg: this.leg,
      lap: this.fit.lap ?? 0,
      toGo: this.toGo,
      cause,
      kind: cause === 'hit' ? this.lastHit?.kind : undefined,
      reel: cause === 'hit' ? this.lastHit?.reel : undefined,
      picked: cause === 'greed' ? this.plight.picked : undefined,
      blew: cause === 'wind' ? this.blew : undefined,
      over: this.over,
      back:
        cause !== 'hit' && this.crit && this.plight.flips
          ? this.plight.slips
            ? 'slip'
            : 'back'
          : undefined,
      dir: this.sway.s < 0 ? -1 : 1,
    }
    this.emit({ type: 'fall', report: this.report })
  }

  private arrive(): void {
    this.n += this.incoming + this.air.length
    this.unload()
    this.maxN = Math.max(this.maxN, this.n)
    this.crit = false
    this.phase = 'deliver'
    this.phaseT = 0
    this.handed = 0
    this.toHand = this.n
    this.emit({ type: 'arrive', leg: this.leg, n: this.n })
  }

  /** 投げる分と、飛んでいる分を、なかったことにする */
  private unload(): void {
    this.incoming = 0
    this.air.length = this.line.length = 0
  }

  private deliver(dt: number): void {
    const D = DELIVER
    // 止まるまで
    this.speed = Math.max(0, this.speed - (this.spec.speed / D.brake) * dt)
    this.dist += this.speed * dt * 0.55
    const go = DELIVER.stand - this.target
    this.target += clamp(go, -DELIVER.drift * STEP, DELIVER.drift * STEP)
    this.sway.v -= this.sway.v * 3.4 * dt
    this.sway.s -= this.sway.s * 2.6 * dt
    this.balance(dt)
    const each = Math.max(D.eachMin, Math.min(D.each, D.spanMax / this.toHand))
    const t = this.phaseT - D.brake
    while (this.handed < this.toHand && t > this.handed * each) {
      this.handed++
      this.n--
      this.delivered++
      this.emit({ type: 'hand', i: this.handed, left: this.n })
      if (this.handed === this.toHand)
        this.emit({
          type: 'delivered',
          leg: this.leg,
          n: this.toHand,
          order: this.spec.order,
          total: this.delivered,
          whole: this.whole,
          flair: this.flair,
        })
    }
    const treat = this.toHand >= feastOf(this.spec.order) || this.whole ? D.treat : 0
    if (t > this.toHand * each + D.rest + treat && !this.hold) this.next()
  }

  /** 一度も当たらずに、はじめから走りきった */
  private get whole(): boolean {
    return this.dents === 0 && !this.helped
  }

  /** この客に、もう渡した枚数 */
  get handedNow(): number {
    return this.phase === 'deliver' ? this.handed : 0
  }

  /** 渡し終えたあとの、ひと息をとばす */
  hurry(): void {
    if (this.phase !== 'deliver' || this.handed < this.toHand) return
    this.phaseT = Math.max(
      this.phaseT,
      DELIVER.brake + this.toHand * DELIVER.each + DELIVER.rest + DELIVER.treat,
    )
  }

  private next(): void {
    if (this.leg + 1 >= LEGS.length) {
      this.phase = 'clear'
      this.emit({ type: 'clear', total: this.delivered })
      return
    }
    this.leg++
    this.course = buildLeg(this.leg, this.seed, this.fit)
    this.dist = 0
    this.speed = 0
    this.phase = this.auto ? 'ride' : 'ready'
    this.phaseT = 0
    this.n = this.spec.base
    this.bumpI = this.rang = this.fell = this.tolled = 0
    this.flair = this.perk.tip
    this.helped = false
    this.taken.clear()
    this.struck.clear()
    this.passed.clear()
    this.lastHit = this.lastPick = null
    this.gusts.clear()
    this.blew = 'wind'
    this.edge = ROAD.half
    this.lee = this.guard = this.astray = this.mess = this.pathT = this.turned.t = 0
    this.mercy = this.messy = false
    this.braced = false
    this.crits = this.dents = 0
    this.unload()
    this.sway.reset()
    this.ledger.reset()
    this.emit({ type: 'leg', leg: this.leg })
  }
}
