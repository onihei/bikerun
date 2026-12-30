import { dayOf, type ScoreEntry } from '@perorian/shared'
import { Vector3 } from 'three'
import type { Sound } from '../audio/sound'
import { Bot, SKILLS } from '../bot/bot'
import { feastOf, LEGS, moodOf, type Obstacle } from '../core/course'
import {
  bonus,
  fameOf,
  FRESH,
  nextTimes,
  served,
  spilt,
  timesOf,
  type Streak,
} from '../core/fame'
import { omenOf, type Omen } from '../core/omen'
import { Sim, type FallReport, type SimEvent } from '../core/sim'
import { HEAT, HELP, WAKE, type Hand } from '../core/tuning'
import type { Assets } from '../gfx/assets'
import type { Stage } from '../gfx/stage'
import { ALIVE, HEAVY } from '../gfx/props'
import { CRASH, World } from '../gfx/world'
import { fetchHighscores, submitScore } from '../lib/api'
import { setNickname } from '../lib/nickname'
import {
  countSeals,
  saveProgress,
  sealOf,
  turnDay,
  type Count,
  type Progress,
} from '../lib/progress'
import { GO, SHUT, SWAPPED } from '../ui/lines'
import { overlap, roomFor, type Block, type Box } from '../ui/room'
import {
  nth,
  esc,
  type Best,
  type Loss,
  type Marks,
  type Pressed,
  type Slip,
  type Tip,
  type Ui,
  type Word,
} from '../ui/ui'
import { BEAT } from './beat'
import { Foley } from './foley'
import { Input } from './input'

export type Scene = 'gate' | 'title' | 'ride' | 'fall' | 'call' | 'clear'

/** 書き文字の絵の、縦横の比 */
const TALL: Partial<Record<Word, number>> = {
  otto: 0.381,
  tototo: 0.412,
  uoo: 0.512,
  yurari: 0.434,
  sorori: 0.436,
  tsuru: 0.47,
  safe: 0.46,
  yonda: 0.495,
  yoro: 0.433,
}
/** 危機の書き文字は、その町の手のまま。大きく投げ出される・すべる・返ってくる・川風にあおられる */
const cryOf = (h: Hand, leg: number): readonly [Word, number] =>
  h.need > 1.4
    ? ['uoo', 54]
    : h.hold > 0.4
      ? ['sorori', 50]
      : h.back
        ? ['yurari', 50]
        : [leg === 1 ? 'tototo' : 'otto', 50]

/**
 * 手ほどき。体で覚えるまでの回数と、なぞったとみなす長さ (m)・出しておく間 (秒)・電車の何秒前から言うか・
 * 危機の矢印を、少なくとも出しておく長さ (秒)・ぶつかった瞬間に、札を引っこめておく長さ (秒)。
 * first = はじめての人は、これだけ (m) なぞってみるまで、走り出さない。
 * pick = くれる人の札が大きく跳ねるのは、はじめの何人まで。hand = 危機で、足もとになぞる手を見せるのは、何回まで
 */
const LESSON = {
  drag: 2,
  first: 0.6,
  pick: 2,
  hand: 2,
  lean: 4,
  back: 2,
  town: 2,
  swap: 5,
  read: 2,
  rail: 3,
  bell: 1,
  mess: 3,
  moved: 2.2,
  from: 0.4,
  till: 7,
  tram: 2.3,
  hush: 0.3,
  hold: 3.4,
}
/** ふつうとちがう手 (tuning.ts の Hand) の、こつ。k は、覚えた回数を数える所 */
const trickOf = (h: Hand): { k: 'steep' | 'wet'; say: string } | null =>
  h.need > 1.4
    ? { k: 'steep', say: '坂では、|もっと大きく!' }
    : h.hold > 0.4
      ? { k: 'wet', say: '小さく寄せて、|こらえる!' }
      : null
/** 出直しは、少し先から (m)。同じ所を、何度も走らせない */
const SKIP = 6

/** 5 軒ぶんの、空の帳面 */
const blank = (): (number | null)[] => LEGS.map(() => null)
const unmarked = (): Marks[] => LEGS.map(() => ({ feast: false, whole: false }))
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** 場面の流れ。のれん → 題 → 走る → 落とす → 電話 → いま出ました! */
export class Game {
  scene: Scene = 'gate'
  t = 0
  sim: Sim
  readonly world: World
  readonly input: Input
  readonly foley: Foley
  bot: Bot | null = null
  name = ''
  falls = 0
  report: FallReport | null = null
  private readonly v = new Vector3()
  private slideT = 9
  private slideSpan = BEAT.slide
  private goIn = -1
  /** 同じ区間で、続けて落とした数 */
  private row = 0
  /** この通しで、それぞれの客に届けた枚数。落としても消えない */
  private got = blank()
  /** この通しの評判と、それに掛かる倍のもと */
  private fame = 0
  private streak: Streak = FRESH
  /** 何周めか (0 から)。1 度も落とさずに回りきった人は、そのまま次の周へ */
  private lap = 0
  /** この通しで、町ごとにもらった判 */
  private marks = unmarked()
  /** 前の周に、届けた分と判 */
  private past: { got: (number | null)[]; marks: Marks[] } | null = null
  /** 商店街から、一度も落としていない */
  private clean = true
  private rung = 0
  /** 走り出してから、横へ動いた長さ (m) */
  private moved = 0
  private tipped = false
  /** 風と、除夜の鐘の手ほどき。寄る側と、出しておく刻 */
  private hint: { side: -1 | 1; till: number; say: string } | null = null
  /** これから線路をわたる電車 */
  private tram: Obstacle | null = null
  /** 危機の矢印。何度めの危機の、どちらへ、いつまで出しておくか */
  private told: { crit: number; flips: number; tip: Tip | null } | null = null
  /** 危機の書き文字を出した刻 */
  private cryT = -9
  /** さいごにぶつかった時刻 */
  private hitT = -9
  /** ずれの話を、出しておく刻 */
  private messT = -1
  /** 渡し終えて、これから見せる伝票 */
  private bill: Slip | null = null
  private billed = 0
  /** よろけているところへ、もう一度当たった */
  private tottered = false
  /** きょうの番付 */
  private rivals: ScoreEntry[] = []
  /** 町の絵が、まだ届いていない */
  private bare: boolean

  constructor(
    readonly stage: Stage,
    readonly assets: Assets,
    /** 町の種。ふだんは、日の番号 */
    public seed: number,
    readonly ui: Ui,
    readonly sound: Sound,
    private readonly save: Progress,
    leg = 0,
    /** 日が替わったら、町も替える。種を指して開いたときは、替えない */
    private readonly daily = false,
  ) {
    this.bare = !assets.has(leg)
    this.divine()
    this.sim = this.fresh(leg)
    this.world = new World(stage)
    this.world.sim = this.sim
    this.world.setLeg(this.sim)
    this.foley = new Foley(this.sound, this.world)
    this.input = new Input(document.body)
    this.input.onTap = () => this.tap()
    this.ui.onEnter = (n, back) => this.enter(n, back)
    this.ui.onStart = (leg) => {
      if (this.scene === 'title' && this.t > 0.3) this.start(leg)
    }
    // 伝票を急かして続けて触れている人が、出てくるなり押してしまわないように
    const open = () =>
      this.scene === 'clear' && this.t > BEAT.close && !this.input.mashing
    this.ui.onAgain = () => {
      if (open()) this.toTitle()
    }
    this.ui.onOnward = () => {
      if (open()) this.onward()
    }
    this.ui.onSign = (name) => void this.sign(name)
    this.ui.onFirst = () => {
      if (this.scene === 'fall' || this.scene === 'call') this.start(0)
    }
    this.show()
    ui.setReady()
  }

  /** きょうのお題。通しの途中では、変えない */
  private omen: Omen | undefined
  private divine(): void {
    this.omen = this.save.best > 0 ? omenOf(this.seed) : undefined
  }

  private fresh(leg: number): Sim {
    const { report: r } = this
    const s = new Sim(this.seed, leg, {
      // 一度でも届けたことのある人には、商店街を速く
      brisk: this.save.best > 0,
      omen: this.omen,
      lap: this.lap,
      early: this.row > 0 && r?.kind === 'tram' && r.leg === leg,
    })
    s.auto = false
    return s
  }

  /** 開いたまま日が替わっていたら、町も、つづきも、きょうの物にする */
  private renew(): boolean {
    const day = dayOf(Date.now())
    if (!this.daily || day === this.seed) return false
    // きのうの分を、まだ送れていなければ、いま送る
    void this.post(this.save.leg).catch(() => {})
    this.rank = null
    this.seed = day
    this.assets.renew(day)
    saveProgress(turnDay(this.save, day))
    return true
  }

  /** 裏から戻った */
  back(): void {
    if (this.scene === 'title' && !this.leaving && this.renew()) this.toTitle()
  }

  /** 町の絵が届いた。寝かせてあった紙を、いっせいに起こす */
  async raise(): Promise<void> {
    const waiting = () => this.bare && (this.scene === 'gate' || this.scene === 'title')
    await this.assets.push(0)
    if (!waiting()) return
    this.bare = false
    this.world.setLeg(this.sim)
    this.show()
    if (this.scene !== 'title') return
    this.world.unfold(1.3)
    this.sound.se('unfold', { v: 0.6 })
  }

  /** のれんをくぐる。ここで音の鍵が開く。名前が空なら、新入りのまま通す */
  private enter(name: string, back: boolean): void {
    this.name = name
    if (name) setNickname(name)
    const { sound } = this
    sound.unlock()
    sound.se('noren', { v: 0.75 })
    sound.se('door', { v: 0.45, delay: 0.12 })
    // 解錠の直後は、まだ動いていないことがある
    const greet = () => {
      // のれんの音が引いてから
      if (back) sound.sayAny('okami.back', 3, { rank: 3, delay: 0.55 })
      else sound.say(name ? 'okami.enter' : 'okami.pick.4', { rank: 3, delay: 0.55 })
      sound.tune('title')
      this.herald(sound.talking + 0.5)
    }
    if (sound.on) greet()
    else setTimeout(greet, 120)
    this.go('title')
    this.world.unfold(1.2)
    sound.se('unfold', { v: 0.45, delay: 0.3 })
  }

  /** 紙芝居屋が、題を読み上げる */
  private herald(delay: number): void {
    setTimeout(() => {
      if (this.scene === 'title') this.sound.say('kami.title', { rank: 2, v: 0.85 })
    }, delay * 1000)
  }

  /** 題の姿。山と積んだ塔を、見上げる */
  private show(): void {
    this.sim.n = 27
    this.world.reset(this.sim)
    this.world.intro = 1
    this.world.settle(this.sim)
  }

  /** 題の縦札に出す、成績とお題 */
  private get tally(): Best {
    const { save, name, omen = null } = this
    const { best: score, leg, seals, today, eve } = save
    return {
      score,
      leg,
      seals,
      unsigned: !name && today > 0,
      omen,
      eve,
      passed: today > eve,
    }
  }

  go(s: Scene): void {
    const u = this.ui
    const from = this.scene
    this.scene = s
    this.t = 0
    this.rung = 0
    if (!(s === 'title' && from === 'gate')) u.gate.hidden = true
    u.hide(u.title, u.slip, u.end)
    if (s !== 'call') u.call.hidden = true
    u.tip(null)
    // 飛んでいるとちゅうの評判も、これから鳴らすはずだった音も、次の場面へ持ちこまない
    if (s !== 'ride') u.land()
    if (from === 'clear') this.sound.cancel()
    this.bill = null
    if (s === 'title') {
      u.showTitle(this.tally)
      void this.lookUp()
    }
    u.hud.hidden = s !== 'ride'
    u.showHorn(s === 'gate' || s === 'title' || s === 'clear')
    if (s === 'call' && this.report) {
      const line = this.row - 1
      const a = this.foley.answer(this.falls)
      u.showCall(this.report, line, this.loss.shut ? SHUT : GO[a], this.loss)
      this.foley.call(this.report.leg, line)
    }
  }
  /** 落としたせいで、もらいそこねた物 */
  private loss: Loss = {
    stake: 0,
    times: 1,
    back: 1,
    miss: '',
    near: false,
    last: false,
    shut: false,
  }

  /** 走っている途中で、別の画面へ行った。戻ってきて、触れるまで待つ */
  private resting = false
  private wakeT: number = WAKE.secs
  rest(): void {
    // このまま閉じる人もいる。届けた分は、いま番付へ
    void this.post(this.served).catch(() => {})
    if (
      this.scene !== 'ride' ||
      (this.sim.phase !== 'ride' && this.sim.phase !== 'ready')
    )
      return
    this.resting = true
    this.sound.held = true
    this.ui.tip({ kind: 'back', say: 'さわって、つづける' })
  }

  private wake(): void {
    this.resting = false
    this.wakeT = 0
    this.ui.tip(null)
    this.sound.held = false
    this.sound.unlock()
  }

  tap(): void {
    if (this.resting) return this.wake()
    if (this.scene === 'gate') return this.ui.knock()
    if (!this.sound.on) this.sound.unlock()
    if (this.leaving) return
    if (this.scene === 'title' && this.t > 0.9) {
      if (!this.ui.unsign()) this.start(0)
    } else if (this.scene === 'fall' && this.t > BEAT.skip) {
      this.foley.answer(this.falls)
      this.again()
    } else if (this.scene === 'call' && this.t > 0.2) this.again()
    else if (this.scene === 'ride' && this.sim.phase === 'deliver') this.sim.hurry()
  }

  /** 落としたあと。いま出ました! 二周めからは、つづけて落とすと、店じまい */
  private again(): void {
    if (this.loss.shut) this.clear(this.sim.leg)
    else this.depart(this.sim.leg)
  }

  /** 題から出る。または、一軒目からやり直す */
  private start(leg: number): void {
    if (this.leaving) return
    if (this.renew()) leg = 0
    this.bring(leg, this.scene === 'title' ? 'go' : 'first', () => {
      this.got = blank()
      this.marks = unmarked()
      this.past = null
      this.fame = this.lap = 0
      this.streak = FRESH
      this.clean = leg === 0
      this.falls = 0
      this.row = 0
      this.record = this.save.best
      this.before = this.save.today
      this.divine()
      this.foley.answer(0)
      const home = this.scene === 'title'
      this.depart(leg)
      if (home) this.announce()
    })
  }

  /** 町の絵が手もとにあれば、すぐ go。なければ、読んでから。届かなければ、もう一度押してもらう */
  private bring(leg: number, on: Pressed, go: () => void): void {
    if (this.leaving) return
    if (this.assets.has(leg)) return go()
    this.leaving = true
    this.ui.busy(on)
    const done = () => {
      this.leaving = false
      this.ui.busy(null)
    }
    this.assets.load(leg).then(() => {
      done()
      go()
    }, done)
  }
  /** 電話は取ったが、町の絵がまだ届いていない */
  private leaving = false

  /** 次の町の絵を、先に読んでおく。届かなくても、ここでは止めない */
  private fetchLeg(leg: number): void {
    this.assets.load(leg).catch(() => {})
  }
  private askT = 0

  /** 開いてすぐの支度が、ひととおり済んだ。それまでは、要る順に読んでいるので、割りこまない */
  stocked = false
  /** 電波が途切れて届かなかった絵と音を、町を出るたびに、頼みなおす */
  private refill(): void {
    if (!this.stocked) return
    void this.assets.refill(this.sim.leg)
    void this.sound.refill()
  }

  /** いまの絵を引き抜いて、下から次の絵を出す */
  private slide(secs: number): void {
    this.stage.snap()
    this.ui.pull()
    this.slideT = 0
    this.slideSpan = secs
    // 次の絵は、もうこのコマから描かれる。前の絵を、すぐにかぶせておく
    this.pulled(1e-4)
  }

  /** f = 前の絵を引き抜いた割合。0 なら、もう引き終わっている */
  private pulled(f: number): void {
    this.stage.print.uniforms.uSlide.value = f
    this.ui.slide(f)
  }

  private toTitle(): void {
    this.renew()
    this.bring(0, this.scene === 'title' ? 'go' : 'again', () => {
      this.sound.tune('title')
      this.slide(BEAT.slide)
      // 題は、いつも一周めの、昼の商店街
      this.lap = 0
      this.divine()
      this.sim = this.fresh(0)
      this.world.sim = this.sim
      this.world.setLeg(this.sim)
      this.show()
      this.go('title')
      this.herald(0.6)
    })
  }

  /** いま出ました! */
  depart(leg: number): void {
    if (!this.assets.has(leg)) return
    const from = this.scene
    const { world } = this
    const turn =
      world.leg !== leg || world.lap !== this.lap || world.seed !== this.seed || this.bare
    this.bare = false
    // 同じ道の出直しは、間をつめる
    const again = !turn && (from === 'fall' || from === 'call')
    this.slide(again ? BEAT.again : BEAT.slide)
    this.sim = this.fresh(leg)
    const { report: r, sim } = this
    if (again) sim.dist = SKIP
    sim.mercy = this.row > 0
    // 何度も同じ町で落とした人は、落とした所の少し手前から
    if (again && r && this.helping)
      sim.resume(
        Math.max(SKIP, sim.spec.length - r.toGo - HELP.back),
        Math.max(sim.spec.base, Math.ceil(r.n * HELP.share)),
      )
    this.world.sim = this.sim
    if (turn) {
      this.world.setLeg(this.sim)
      this.assets.trim(leg)
    } else this.world.reset(this.sim)
    this.world.intro = 0
    this.world.settle(this.sim)
    this.input.target = 0
    this.moved = 0
    this.ui.clearWords()
    // 前に落とした所を、進み具合の棒に残しておく
    const { stake } = this.world
    this.ui.setLeg(LEGS[leg], stake?.leg === leg ? stake.z / LEGS[leg].length : -1)
    this.go('ride')
    if (again) this.world.unfold(0.5)
    else this.world.unfold(0.8, BEAT.rise)
    this.goIn = again ? BEAT.goAgain : BEAT.go
    this.foley.depart(!again, from === 'title')
    if (again) {
      this.sound.tune(`leg${leg}`)
      this.sound.intensity(0.2, true)
    } else this.foley.leg(leg, 1.0)
    this.fetchLeg(leg + 1)
    this.refill()
    void this.sound.fetchTune(`leg${leg + 1}`)
    this.tipped = this.tottered = false
    this.hint = this.told = null
    this.messT = -1
    this.tram = null
    this.guide()
  }
  /** はじめての人に、指の動かし方と、そばのもらい方を見せる支度 */
  private guide(): void {
    const { sim, save, world, busy } = this
    busy.till = -1
    busy.tip = null
    sim.leash = sim.leg === 0 && save.drag < 1 && !this.bot
    world.lure.clear()
    if (save.pick < LESSON.pick)
      for (const p of sim.course.pickups.filter((q) => !q.auto && q.z > sim.dist))
        if (world.lure.size < LESSON.pick - save.pick) world.lure.add(p.id)
  }
  /** 落とした所の、少し手前から走り直せる */
  private get helping(): boolean {
    return this.row >= HELP.row
  }

  setBot(name: string | null, seed = 1): void {
    this.bot = name ? new Bot(SKILLS[name], seed) : null
  }

  /** 画面の大きさが変わると、取っておいた前の絵は消える。引き抜いている途中なら、もう引き終える */
  cut(): void {
    this.slideT = this.slideSpan
  }

  step(dt: number): void {
    if (this.resting) {
      this.input.still()
      if (!this.input.keyed) return
      this.wake()
    }
    if (this.wakeT < WAKE.secs) {
      this.wakeT += dt
      dt *= WAKE.from + (1 - WAKE.from) * Math.min(1, this.wakeT / WAKE.secs)
    }
    this.t += dt
    this.input.update(dt)
    this.slideT += dt
    const u = Math.min(1, this.slideT / this.slideSpan)
    this.pulled(u < 1 ? Math.max(1e-4, u * u * (3 - 2 * u)) : 0)
    if (this.goIn > 0) {
      this.goIn -= dt
      if (this.goIn <= 0) this.sim.start()
    }
    const { sim } = this
    sim.hold = !this.assets.has(sim.leg + 1)
    // 次の町が、まだ届いていない。渡し終えて待っているあいだ、頼みなおす
    if (sim.hold && sim.phase === 'deliver' && (this.askT -= dt) <= 0) {
      this.askT = 2
      this.fetchLeg(sim.leg + 1)
    }
    if (this.scene === 'title' || this.scene === 'gate') this.idle()
    else if (this.scene === 'ride') this.ride(dt)
    else if (this.scene === 'fall') this.fallen()
    for (const e of sim.drain()) this.on(e)
    this.world.update(dt, this.sim)
    if (this.scene === 'ride') this.foley.ride(dt, this.sim)
    this.label()
  }

  private ride(dt: number): void {
    const { sim } = this
    let left = dt
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120)
      if (this.bot) this.bot.drive(sim, h)
      else if (sim.phase === 'ride' || sim.phase === 'ready') {
        this.input.edge = sim.edge
        this.input.move(0)
        sim.target = this.input.target
      }
      sim.advance(h)
      left -= h
    }
    if (sim.phase !== 'ride' && sim.phase !== 'ready') this.input.target = sim.x
    this.billing()
    const board = this.placard
    if (board && this.t >= board.at) {
      this.placard = null
      const p = this.spot(58, 26, 0, [])
      this.busy.el = this.ui.round(board.say, board.note, p.x, p.y, 58 * p.k)
      this.busy.till = this.t + 2
      this.sound.se('clap_wood', { v: 0.8 })
      this.sound.se('clap_wood', { v: 0.55, delay: 0.24 })
    }
    this.yieldTo(dt)
    this.moved += Math.abs(sim.vx) * dt
    if (this.moved >= LESSON.first) sim.leash = false
    if (this.tram && sim.dist > this.tram.z + 1) {
      // 電車を、ぶつからずに抜けた
      if (sim.phase === 'ride') this.learn('rail')
      this.tram = null
    }
    if (!this.tram && sim.phase === 'ride')
      this.tram =
        sim.course.obstacles.find(
          (o) =>
            o.kind === 'tram' &&
            o.z > sim.dist &&
            o.z < sim.dist + sim.speed * LESSON.tram,
        ) ?? null
    if (this.ui.tips.dataset.kind === 'drag' && this.moved >= LESSON.moved)
      this.learn('drag')
    const card = this.t - this.hitT < LESSON.hush ? null : this.advice()
    // 急がない話は、塔も道も隠さない所に
    const fresh = this.ui.tip(card)
    if (!card || card.near) this.busy.tip = null
    else if (fresh || this.tipHit()) {
      const { tipW, tipH } = this.ui
      const side = card.kind === 'left' ? -1 : 1
      // 読んでいるあいだに、塔は左右へ振れる。その幅ごと、避けておく
      const p = this.spot(tipW, tipH, side, [1.35, 0, -0.7], 0, 'tip')
      this.ui.tipPut(p.x, p.y, p.k, !fresh)
      this.tipT = this.t
    } else this.ui.tipGlide(dt)
  }

  private tipT = 0
  /** 塔が揺れて、枚数の札か猫の顔が、読んでいる手ほどきに重なってきた。続けざまには動かさない */
  private tipHit(): boolean {
    const { tip } = this.busy
    if (!tip || this.t - this.tipT < 0.4) return false
    const { clientWidth, clientHeight } = this.stage.canvas
    const [W, H] = [clientWidth / this.unit, clientHeight / this.unit]
    const { cat } = this
    if (tip[2] > cat[0] && tip[0] < cat[2] && tip[3] > cat[1] && tip[1] < cat[3])
      return true
    return (
      tip[2] > this.tagLeft * W + 1 &&
      tip[0] < this.tagRight * W - 1 &&
      tip[3] > this.tagTop * H + 1 &&
      tip[1] < this.tagEnd * H - 1
    )
  }

  /** いま出す手ほどき。体で覚えた人には、もう出さない */
  private advice(): Tip | null {
    const { sim, save, hint } = this
    // 渡し終えたのに、次の町の絵が届かない
    if (sim.hold && this.world.servedT > LESSON.hold)
      return { kind: 'back', say: 'つぎの町を、支度中…' }
    if (sim.phase !== 'ride') return null
    if (sim.crit) {
      const { dir, x, flips } = sim.plight
      // 何を言うかは、危なくなった (返ってきた) 瞬間に決める。途中で決めなおすと、札がちらつく
      if (this.told?.crit !== sim.crits || this.told.flips !== flips) {
        // 道の端で、外へ寄せろと言われるのは、だれにとっても意外なので、いつも言う
        const out = x * dir > 1.2
        // 二周めは、手が入れかわる。町ごとに、はじめの 1 回だけ、もう一度言う
        const turn = this.swapped && sim.crits === 1 && save.swap < LESSON.swap
        const back = flips > 0 && (turn || save.back < LESSON.back)
        const trick = trickOf(sim.hand)
        const town = trick && (turn || save[trick.k] < LESSON.town) ? trick : null
        const known = save.lean >= LESSON.lean && !out && !back && !town && !turn
        this.told = {
          crit: sim.crits,
          flips,
          tip: known
            ? null
            : {
                kind: dir < 0 ? 'left' : 'right',
                say: back
                  ? flips > 1
                    ? 'また、返ってきた!|こんどは、こっち'
                    : '返ってきた!|こんどは、こっち'
                  : out
                    ? '歩道へ、|寄せる!'
                    : (town?.say ?? '傾いたほうへ、|寄せる!'),
                near: true,
                hand: save.lean < LESSON.hand ? dir : undefined,
              },
        }
      }
      if (this.told.tip) this.tipped = true
      return this.told.tip
    }
    // 赤い矢印は、危機のあいだだけ。残しておくと、次にぶつかったときに、前の向きのまま、よみがえる
    this.told = null
    const drag = save.drag < LESSON.drag && this.moved < LESSON.moved
    if (drag && sim.leash)
      return this.t > LESSON.from
        ? { kind: 'drag', say: '左右に、|なぞる', near: true, hand: 0 }
        : null
    if (drag && sim.reeling <= 0 && sim.real < LESSON.till)
      return { kind: 'drag', say: 'なぞって、|よける!', hand: 0 }
    const { tram } = this
    if (tram && save.rail < LESSON.rail)
      return { kind: tram.x < 0 ? 'left' : 'right', say: '電車の、|うしろへ!' }
    if (sim.time < this.messT)
      return { kind: 'say', say: 'ずれてきた!|静かに走れば、そろう' }
    if (hint && sim.time < hint.till)
      return { kind: hint.side < 0 ? 'left' : 'right', say: hint.say }
    return null
  }

  /** 町の手が、入れかわっている周 */
  private get swapped(): boolean {
    return this.lap % 2 === 1
  }

  /** 手ほどきのとおりに、できた */
  private learn(
    k:
      | 'drag'
      | 'pick'
      | 'lean'
      | 'back'
      | 'steep'
      | 'wet'
      | 'swap'
      | 'read'
      | 'rail'
      | 'bell',
  ): void {
    if (this.save[k] >= (k === 'steep' || k === 'wet' ? LESSON.town : LESSON[k])) return
    this.save[k]++
    saveProgress(this.save)
  }

  /** 渡し終えたら、まず「まいど!」、それから伝票 */
  private billing(): void {
    const { bill: b, ui, world } = this
    if (!b || world.servedT < 0) return
    if (this.billed === 0 && world.servedT >= BEAT.maido) {
      this.billed = 1
      const wide = !this.stage.portrait
      if (b.n >= b.order)
        ui.word('maido', wide ? 0.2 : 0.36, wide ? 0.32 : 0.2, 58, 1.7, -7)
    }
    if (this.billed === 1 && world.servedT >= BEAT.slip) {
      this.billed = 2
      ui.showSlip(b)
    }
    // しめの評判が、左上の合計まで飛ぶ
    if (this.billed === 2 && world.servedT >= BEAT.fly) {
      const k = (world.servedT - BEAT.fly) / BEAT.flight
      ui.fly(b.gain, Math.min(1, k))
      if (k < 1) return
      this.billed = 3
      this.sound.se('coin', { v: 0.5 })
    }
    if (this.billed === 3)
      this.paid = Math.min(1, (world.servedT - BEAT.fly - BEAT.flight) / BEAT.count)
  }
  /** 伝票の評判のうち、合計に足し終えた割合 */
  private paid = 0

  private fallen(): void {
    const { t, ui, foley } = this
    if (this.rung === 0 && t >= BEAT.why) {
      this.rung = 1
      ui.showFall(this.report!)
    }
    if (this.rung === 1 && t >= BEAT.skip) {
      this.rung = 2
      ui.askAgain(this.loss)
    }
    if (this.rung === 2 && t >= CRASH.gashan) {
      this.rung = 3
      foley.crash()
      ui.word('gashan', 0.5, 0.31, 88, 1.15, -5)
      ui.landed()
    }
    if (this.rung === 3 && t >= BEAT.sigh) {
      this.rung = 4
      foley.sigh()
    }
    if (t >= BEAT.ring) this.go('call')
  }

  /** 題の画面で、塔がゆっくり揺れる。電話が鳴る */
  private idle(): void {
    const w = this.sim.sway
    w.s = Math.sin(this.t * 1.15) * 0.3 + Math.sin(this.t * 0.53 + 1) * 0.12
    w.s2 = Math.sin(this.t * 2.9) * 0.12
    if (this.leaving) return
    if (this.scene === 'title' && this.t > 1.75 + this.rung * 2.6 && this.rung < 40) {
      // 鳴りつづけるとうるさいので、だんだん小さく。人が話しているあいだは、奥で鳴る
      this.sound.se('ring', {
        v: Math.max(0.16, 0.6 - this.rung * 0.1) * (this.sound.talking > 0 ? 0.35 : 1),
      })
      this.ui.ring()
      this.rung++
    }
  }

  private on(e: SimEvent): void {
    const { sim, world, ui, save } = this
    world.handle(e, sim)
    this.foley.on(e, sim)
    const shout = (w: Word, size: number, secs: number, tilt: number, side = 0) => {
      const r = (Math.abs(tilt) * Math.PI) / 180
      const high = size * (TALL[w]! * Math.cos(r) + Math.sin(r) * 0.8)
      // 立ち直った塔は、まっすぐへ。返ってくる塔は、反対へ。危ない塔は、もっと傾く
      const swing =
        e.type === 'back' ? [0, -1] : w === 'safe' || w === 'yonda' ? [0] : [1.35]
      const p = this.spot(size, high, side, swing)
      this.busy.el = ui.word(w, p.x, p.y, size * p.k, secs, tilt)
      this.busy.till = this.t + secs * 0.85
    }
    // びゅうっ、は、風の来るほうに出す
    if (e.type === 'warn') {
      ui.clearWords()
      const size = e.gust ? 44 : 36
      const p = this.spot(size, size * 0.68, -e.dir, [])
      this.busy.el = ui.gust(e.dir, p.x, p.y, size * p.k, 1.2)
      // 寄せるのを覚えた人には、次のこつを
      if (e.gust && save.lean > 0 && save.read < LESSON.read)
        this.hint = {
          side: e.dir > 0 ? -1 : 1,
          till: sim.time + e.secs,
          say: '風のくるほうへ、|寄って待つ!',
        }
    } else if (e.type === 'read') {
      ui.clearWords()
      shout('yonda', 44, 0.95, -5)
      this.learn(e.bell ? 'bell' : 'read')
    } else if (e.type === 'toll') {
      this.goon()
      if (save.bell < LESSON.bell)
        this.hint = {
          side: e.side > 0 ? -1 : 1,
          till: sim.time + e.secs,
          say: '雪が落ちる!|よけろ!',
        }
    } else if (e.type === 'dosa') {
      const wide = !this.stage.portrait
      const x = wide ? 0.24 : 0.31
      ui.word('dosa', 0.5 + e.side * x, wide ? 0.62 : 0.5, 30, 0.75, e.side * 6)
    } else if (e.type === 'crit') {
      // 当たって振られる向きが変わり、すぐまた危なくなったときは、もう一度叫ばない
      if (this.t - this.cryT < 0.9) return
      this.cryT = this.t
      // 言うことは 1 つだけ。ドカッ、だけは、別の所に出るので残す
      ui.clearWords('doka', 'dosa')
      const [cry, size] = this.tottered
        ? (['yoro', 50] as const)
        : cryOf(sim.hand, sim.leg)
      shout(cry, size, 1.1, -6)
    } else if (e.type === 'back') {
      ui.clearWords('doka', 'dosa')
      shout(e.slip ? 'tsuru' : 'yoro', 46, 1.1, 5)
    } else if (e.type === 'save') {
      ui.clearWords()
      shout('safe', 46, 0.95, -5)
      if (e.quick) this.praise('早わざ!', sim.perk.quick)
      this.tottered = false
      if (this.tipped) this.learn('lean')
      if (sim.plight.flips) this.learn('back')
      const trick = trickOf(sim.hand)
      if (trick) this.learn(trick.k)
      if (this.swapped && sim.crits === 1) this.learn('swap')
      // 待ってくれる長さが、縮みはじめた
      if (sim.trim < 1 && save.mess < LESSON.mess && this.messT < 0) {
        this.messT = sim.time + 2.6
        save.mess++
        saveProgress(save)
      }
    } else if (e.type === 'hit') {
      this.tottered = e.reel
      // 当たった瞬間は、ドカッ、だけ
      ui.clearWords()
      this.hitT = this.t
      // 小さい物は、この下を飛んでいく。屋台や車、人や犬は、顔が上にあるので、足もとに出す。
      // まだ手ほどきの要る人には、すぐに矢印が乗り手の横へ出るので、それも避ける
      const low =
        HEAVY.has(e.kind) ||
        ALIVE.has(e.kind) ||
        save.lean < LESSON.lean ||
        save[trickOf(sim.hand)?.k ?? 'lean'] < LESSON.town
      const p = this.spot(34, 23, e.dir > 0 ? -1 : 1, [], low ? 0.76 : 0.615)
      this.busy.el = ui.word('doka', p.x, p.y, 34 * p.k, 0.55, e.dir * 8)
    } else if (e.type === 'graze') this.praise('すれすれ', sim.perk.graze)
    else if (e.type === 'pick') {
      if (!e.pickup.auto) this.learn('pick')
    } else if (e.type === 'fall') this.drop(e.report)
    else if (e.type === 'arrive') ui.arrive()
    else if (e.type === 'delivered') this.delivered(e)
    else if (e.type === 'leg') this.next()
    else if (e.type === 'clear') this.clear()
  }

  /** 腕前をほめる。乗り手のすぐ横に、小さな札で */
  private praise(say: string, n: number): void {
    const p = this.where(this.world.tower.tray.at)
    // 塔は左肩にあるので、右のほうがあいている
    const x = clamp(p.x + (this.stage.portrait ? 0.27 : 0.1), 0.2, 0.82)
    // 手ほどきの矢印の、すぐ上
    const y = p.y - (7.5 * this.unit) / this.stage.canvas.clientHeight
    this.ui.praise(say, n, x, y)
  }

  private drop(r: FallReport): void {
    const { save, sim } = this
    this.report = r
    this.falls++
    this.row++
    const { stake, times } = this.worth(r.n)
    this.streak = spilt(this.streak, this.row > 1)
    this.loss = {
      stake,
      times,
      back: nextTimes(this.streak),
      miss: this.nearly(this.fame + stake),
      near: this.helping,
      last: this.lap > 0 && this.row === HEAT.shut - 1,
      shut: this.lap > 0 && this.row >= HEAT.shut,
    }
    void this.post(this.served).catch(() => {})
    this.clean = false
    save.leg = r.leg
    const forgot: Count[] = []
    // 逆へ切って落とした人には、もう一度、矢印で教える
    if (r.cause === 'wrong') {
      save.lean = Math.min(save.lean, LESSON.lean - 2)
      forgot.push('lean')
    }
    // 電車も
    if (r.kind === 'tram') {
      save.rail = Math.min(save.rail, LESSON.rail - 1)
      forgot.push('rail')
    }
    saveProgress(save, forgot)
    // 落とした所に、立て札を残す
    this.world.stake = { leg: r.leg, z: Math.max(12, sim.dist + 1.5), side: 0 }
    this.cryT = this.hitT = -9
    this.ui.clearWords()
    // 電車だけは、当たった音の字を、転んでも残す。いちばん重い 1 発
    if (r.kind === 'tram') {
      const wide = !this.stage.portrait
      // 縦の画面では、乗り手の手前の道。横の画面では、塔の倒れない側
      this.ui.word(
        'doka',
        0.5 + r.dir * (wide ? -0.2 : 0.06),
        wide ? 0.52 : 0.87,
        56,
        0.6,
        r.dir * -7,
      )
    }
    this.go('fall')
  }

  /** 落とさなければ、何に届いていたか */
  private nearly(n: number): string {
    const { save } = this
    const over = this.rivals.filter(
      (r) => r.name !== this.name && r.score > save.today && r.score < n,
    )
    if (over.length) return `届いていれば、<b>${esc(over[0].name)}</b>さんを抜いていた`
    // はじめての通しや、もう最高を超えている人には、言うまでもない
    const { record } = this
    return record > 0 && this.fame <= record && n > record
      ? '届いていれば、これまでの最高だった'
      : ''
  }

  /** いま n 枚を渡したら、掛かる倍と、上がる評判 */
  private worth(n: number): { times: number; stake: number } {
    const { spec, flair, perk } = this.sim
    const { order } = spec
    const times = timesOf(this.streak, n, order, perk.feast)
    return { times, stake: fameOf({ n, order, flair, times }) }
  }

  /** この通しで届けた軒数 */
  private get served(): number {
    return this.lap * LEGS.length + this.got.filter((n) => n !== null).length
  }

  /** 通しを始めたときの最高と、きょうの最高。届けるたびに記録は残すので、結びではこれと比べる */
  private record = 0
  private before = 0

  /** 最高なら、端末に残す */
  private keep(n: number): void {
    const { save } = this
    if (n <= save.today || this.bot) return
    save.today = n
    save.best = Math.max(save.best, n)
    saveProgress(save)
  }

  /** きょうの番付を見て、一番の人を題の画面に出す。つながらなければ、出さない */
  private async lookUp(): Promise<void> {
    // 電波が切れていて、まだ送れていなければ、先に
    const rank = await this.post(this.save.leg).catch(() => null)
    try {
      if (rank === null) this.rivals = (await fetchHighscores(this.save.day)).today
      if (this.scene === 'title') this.ui.showTop(this.rivals[0] ?? null, this.name)
    } catch {
      // 番付がなくても、遊べる
    }
  }

  /** まだ送っていない最高があれば、番付へ送る。つながらなければ、次の機会に送りなおす */
  private async post(zone: number): Promise<number | null> {
    const { save } = this
    // 種を指して開いた窓は、練習。きょうの町ではないので、送らない
    if (!this.name || this.bot || !this.daily || save.today <= save.sent) return null
    const { today: n, day } = save
    const r = await submitScore(this.name, n, zone, day)
    // 送っているあいだに日が替わったら、返ってきたのは、きのうの番付
    if (save.day === day) {
      save.sent = Math.max(save.sent, n)
      saveProgress(save)
      this.rivals = r.today
      this.rank = r.rank
    }
    return r.rank
  }

  /** さいごに送ったときの順位 */
  private rank: number | null = null
  /** もう送ってある分の、いまの順位。番付の下のほうなら、送ったときの順位 */
  private get place(): number | null {
    const { sent } = this.save
    const at = this.rivals.findIndex((r) => r.name === this.name && r.score === sent)
    return at < 0 ? this.rank : at + 1
  }

  private delivered(e: Extract<SimEvent, { type: 'delivered' }>): void {
    const { save } = this
    const { leg, n, order, whole, flair } = e
    this.got[leg] = n
    this.row = 0
    const { times, stake: gain } = this.worth(n)
    this.fame += gain
    this.keep(this.fame)
    // 注文に足りなければ、無傷でも判はもらえない
    const mood = moodOf(n, order)
    this.streak = served(this.streak, n, order)
    const m = (this.marks[leg] = {
      feast: mood === 'feast',
      whole: whole && (mood === 'feast' || mood === 'ok'),
    })
    const had = save.seals
    if (!this.bot)
      for (const k of ['feast', 'whole'] as const) if (m[k]) save.seals |= sealOf(leg, k)
    this.bill = {
      leg,
      n,
      order,
      bonus: bonus({ n, order }),
      flair,
      ...this.streak,
      times,
      gain,
      ...m,
      fresh: save.seals !== had,
      seals: countSeals(save.seals),
    }
    this.billed = this.paid = 0
    save.leg = Math.min(LEGS.length - 1, leg + 1)
    saveProgress(save)
    void this.assets.push(leg + 1)
  }

  private next(): void {
    const { sim, world, ui } = this
    this.slide(BEAT.slide)
    world.setLeg(sim)
    world.settle(sim)
    world.unfold(0.8, BEAT.rise)
    this.assets.trim(sim.leg)
    this.fetchLeg(sim.leg + 1)
    this.refill()
    ui.setLeg(LEGS[sim.leg])
    ui.slip.hidden = true
    this.bill = null
    this.tottered = false
    this.messT = -1
    this.tram = null
    this.guide()
    ui.clearWords()
    this.input.target = 0
    this.goIn = BEAT.go
    this.announce()
    this.foley.leg(sim.leg, 0.45)
    this.sound.se('slide', { v: 0.8 })
    this.sound.se('unfold', { v: 0.7, delay: BEAT.rise })
    this.sound.se('bell', { v: 0.5, delay: 0.6 })
    this.sound.keepTunes(['title', `leg${sim.leg}`, `leg${sim.leg + 1}`, 'dawn'])
    void this.sound.fetchTune(sim.leg + 1 < LEGS.length ? `leg${sim.leg + 1}` : 'dawn')
  }

  /** 1 度も落とさずに回りきった人は、評判も、続けた軒数もそのままで、次の周へ */
  private onward(): void {
    this.bring(0, 'onward', () => {
      this.lap++
      this.past = { got: this.got, marks: this.marks }
      this.got = blank()
      this.marks = unmarked()
      this.depart(0)
      this.announce()
    })
  }

  /**
   * 走り出しの大札。題から出るときは、きょうのお題。二周めからは、町に着くたびに、手が入れかわったことを言う。
   * もとの手に戻る周は、はじめの町でだけ
   */
  private announce(): void {
    const { leg } = this.sim
    const { omen } = this
    if (!this.lap && omen && this.scene === 'ride' && !this.served)
      this.placard = { say: omen.name, note: omen.say, at: this.t + BEAT.round }
    if (!this.lap || (leg && !this.swapped)) return
    const [face, note] = this.swapped ? SWAPPED[leg] : ['', '前より速い。待ったなし!']
    this.placard = {
      say: leg ? face : `${nth(this.lap + 1)}周め`,
      note,
      at: this.t + BEAT.round,
    }
  }
  private placard: { say: string; note: string; at: number } | null = null

  private clear(shut: number | null = null): void {
    const { ui, sound, save, past } = this
    // 店じまいで、まだ行っていない町には、前の周に届けた分を
    const seen = (i: number) => shut !== null && i > shut && past
    const isBest = this.fame > this.record
    save.leg = 0
    saveProgress(save)
    this.slide(BEAT.slide)
    this.go('clear')
    ui.showEnd({
      fame: this.fame,
      times: nextTimes(this.streak),
      lap: this.lap,
      got: this.got.map((n, i) => (seen(i) ? past!.got[i] : n)),
      falls: this.falls,
      clean: this.clean,
      shut,
      best: isBest,
      beat: save.eve > 0 && this.before <= save.eve && this.fame > save.eve,
      marks: this.marks.map((m, i) => (seen(i) ? past!.marks[i] : m)),
      seals: save.seals,
    })
    this.foley.hushAll()
    sound.tune('dawn')
    sound.se('bell_temple', { v: 0.9 })
    sound.say('kami.end', { rank: 5, delay: 1.4 })
    sound.say('hero.eat.1', { rank: 5, delay: 3.6 })
    sound.se('slurp', { v: 0.7, delay: 4.6 })
    sound.say('hero.eat.2', { rank: 5, delay: 5.8 })
    sound.se('meow1', { v: 0.6, delay: 7.4 })
    sound.se('purr', { v: 0.5, delay: 8.2 })
    if (isBest) sound.se('st.best', { v: 0.8, delay: 2.2 })
    // まず、食べているところを見てもらってから。題へ戻ったときに待たせないように、はじめの町も読んでおく
    setTimeout(() => {
      void this.board()
      this.assets.load(0).then(
        () => this.assets.push(0),
        () => {},
      )
    }, 3200)
  }

  private async board(): Promise<void> {
    try {
      const rank = await this.post(this.served)
      if (rank === null) this.rivals = (await fetchHighscores(this.save.day)).today
      if (this.scene !== 'clear') return
      if (this.name || !this.save.today)
        this.ui.showBoard(this.rivals, this.name, rank ?? this.place)
      else
        this.ui.askSign(this.rivals.filter((r) => r.score >= this.save.today).length + 1)
    } catch {
      // つながらなくても、結びは見せる
    }
  }

  /** あとから名前を書いた。きょうの記録を、番付へ */
  private async sign(name: string): Promise<void> {
    this.name = name
    setNickname(name)
    this.sound.se('write', { v: 0.9 })
    this.sound.se('clap_wood', { v: 0.7, delay: 1.05 })
    const { scene, ui, save } = this
    try {
      const rank = await this.post(scene === 'clear' ? this.served : save.leg)
      if (this.scene !== scene) return
      if (scene === 'clear') return ui.showBoard(this.rivals, name, rank)
      ui.showTitle(this.tally)
      ui.showTop(this.rivals[0] ?? null, name)
    } catch {
      ui.signFailed()
    }
  }

  /** 塔のてっぺんの、画面の中の割合 */
  private where(p = this.world.tower.top): { x: number; y: number } {
    this.v.copy(p).project(this.stage.camera)
    return { x: this.v.x * 0.5 + 0.5, y: 0.5 - this.v.y * 0.5 }
  }

  /** 枚数の札の、上の端と、すぐ下に書き文字を置ける所 (画面の割合) */
  private tagTop = 0
  private tagEnd = 0
  private tagLeft = 0
  private tagRight = 0

  /**
   * 書き文字の置き場所 (画面の割合)。塔のかたむきと猫の顔は、いちばん見たいものなので、隠さない。
   * w, h = 文字の大きさ (u)。side = 置きたい側 (−1 左、1 右)。0 なら、塔の上。
   * swing = 出ているあいだに、塔が動く先 (いまの傾きの何倍まで。1 = 動かない)。
   * low = 塔のまわりではなく、足もとに置くときの高さ (画面の割合)。
   * by = 書き文字か、急がない手ほどきの札か。先に出ているほうを避ける
   */
  private spot(
    w: number,
    h: number,
    side: number,
    swing: readonly number[],
    low = 0,
    by: 'word' | 'tip' = 'word',
  ): { x: number; y: number; k: number } {
    const { clientWidth, clientHeight } = this.stage.canvas
    const u = this.unit
    const W = clientWidth / u
    const H = clientHeight / u
    const { tower } = this.world
    const at = (p: Vector3): [number, number] => {
      const q = this.where(p)
      return [q.x * W, q.y * H]
    }
    const [fx, fy] = at(tower.tray.at)
    const [tx, ty] = at(tower.top)
    // 1 m の長さ
    const m = Math.abs(at(this.v2.copy(tower.tray.at).setX(tower.tray.at.x + 1))[0] - fx)
    const { signs } = this
    const blocks: Block[] = [
      // 客の顔と注文、評判
      ...signs.map((box) => ({ box, w: 9 })),
      // 乗り手と、先の道
      { box: [fx - 0.45 * m, fy, fx + 0.85 * m, H], w: 3 },
      {
        box: [W / 2 - 30, H * (0.5 - this.world.crest * 0.5) - 3, W / 2 + 30, H],
        w: 1.2,
      },
    ]
    for (const s of [1, ...swing]) {
      const heavy = s === 1 ? 4 : 2.4
      const face = s === 1 ? 9 : 4
      const lean = (tx - fx) * s
      const up = Math.sqrt(Math.max(1, (tx - fx) ** 2 + (fy - ty) ** 2 - lean * lean))
      for (let i = 0; i < 8; i++) {
        const f = (i + 0.5) / 8
        const x = fx + lean * f ** 1.4
        blocks.push({
          box: [
            x - 0.32 * m - 1.5,
            fy - (up * (i + 1)) / 8,
            x + 0.32 * m + 1.5,
            fy - (up * i) / 8,
          ],
          w: heavy,
        })
      }
      const x = fx + lean
      const y = fy - up
      // てっぺんの猫と、そのとなりの枚数の札
      blocks.push({
        box: [x - 0.24 * m - 1, y - 0.5 * m - 1, x + 0.24 * m + 1, y],
        w: face,
      })
      const tagX = Math.min(x + 12, W - 35)
      const tagY = s === 1 ? this.tagTop * H : y + 2
      blocks.push({
        box: [tagX - 1, tagY - 1, tagX + 33, tagY + this.ui.tagTall + 1],
        w: heavy,
      })
    }
    const { busy } = this
    if (by === 'word' && busy.tip) blocks.push({ box: busy.tip, w: 3.5 })
    if (by === 'tip' && this.t < busy.till) blocks.push({ box: busy.word, w: 4 })
    const top = ty - 0.5 * m - h / 2 - 2
    // 横の画面では上に余りがないので、塔の左どなり
    const want: [number, number] = this.stage.portrait
      ? [side ? W * (0.5 + side * 0.23) : tx, top]
      : [side ? W * (0.5 + side * 0.23) : tx - 0.17 * W, ty + 0.1 * H]
    const p = low
      ? roomFor(
          w,
          h,
          [W * (0.5 + side * 0.31), H * low],
          [2, H * low - h * 0.7, W - 2, H * low + h * 0.7],
          blocks,
        )
      : roomFor(w, h, want, [2, 14, W - 2, H * 0.66], blocks)
    const [hw, hh] = [(w * p.k) / 2, (h * p.k) / 2]
    const me: Box = [p.x - hw, p.y - hh, p.x + hw, p.y + hh]
    if (by === 'tip') busy.tip = me
    else {
      busy.word = me
      busy.signs = signs
      busy.till = this.t + 1.1
      busy.way = -1
      busy.clear = 1
    }
    return { x: p.x / W, y: p.y / H, k: p.k }
  }

  /** 客の顔と注文、評判 (u)。上の、進み具合の棒まで */
  private get signs(): Box[] {
    const u = this.unit
    // 注文に届くと、客の絵が替わって、札が下がる。いちばん低い所まで空けておく
    return this.ui.signs.map(([x0, , x1, y1], i) => [
      x0 / u - 1,
      0,
      x1 / u + 1,
      Math.max(y1 / u, i ? 0 : 31) + 0.5,
    ])
  }

  /** いま出ている書き文字 (till まで) と、急がない札の場所 (u)。way = 猫に押されて、どいている向き */
  private readonly busy: {
    word: Box
    el: HTMLElement | null
    way: number
    till: number
    tip: Box | null
    signs: readonly Box[]
    /** 字の濃さ。猫が下にいるあいだは、透ける */
    clear: number
  } = { word: [0, 0, 0, 0], el: null, way: -1, till: -1, tip: null, signs: [], clear: 1 }

  /** 猫の顔 (u)。塔のあぶなさは、この顔で知らせているので、字も札も、かぶせない */
  private get cat(): Box {
    const { top, topRoll } = this.world.tower
    const { clientWidth, clientHeight } = this.stage.canvas
    const W = clientWidth / this.unit
    const H = clientHeight / this.unit
    const at = this.where(top)
    const m = Math.abs(this.where(this.v2.copy(top).setX(top.x + 1)).x - at.x) * W
    const x = at.x * W + Math.sin(topRoll) * 0.28 * m
    const y = at.y * H - Math.cos(topRoll) * 0.28 * m
    const r = 0.21 * m
    return [x - r, y - r, x + r, y + r]
  }

  /** 書き文字が出ているあいだに塔が動いて、猫の顔が字の下へ入ってきた。字のほうが、押されて、どく */
  private yieldTo(dt: number): void {
    const { busy, cat } = this
    const run = dt > 0 ? (cat[0] - this.catX) / dt : 0
    this.catX = cat[0]
    if (!busy.el || this.t >= busy.till) return
    const { word: b } = busy
    /** 左・右・上へ、どくのに要る長さ */
    const out = [b[2] - cat[0], cat[2] - b[0], b[3] - cat[1]]
    const hit = Math.min(...out, cat[3] - b[1]) > 0
    const free = !hit || this.dodge(out, run, dt)
    // 逃げ場がなければ、猫が抜けるまで、字のほうが透ける
    busy.clear += ((free ? 1 : 0.25) - busy.clear) * Math.min(1, 18 * dt)
    busy.el.style.filter = busy.clear > 0.97 ? '' : `opacity(${busy.clear.toFixed(2)})`
  }

  /** 書き文字を、猫のいないほうへ寄せる。逃げ場がなければ、偽 */
  private dodge(out: readonly number[], run: number, dt: number): boolean {
    const { busy } = this
    const { word: b } = busy
    const { clientWidth, clientHeight } = this.stage.canvas
    const W = clientWidth / this.unit
    const H = clientHeight / this.unit
    /** 字を (dx, dy) ずらしたときに、注文と評判の札を隠す広さ */
    const hides = (dx: number, dy: number) =>
      busy.signs.reduce(
        (sum, s) => sum + overlap([b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy], s),
        0,
      )
    const most = hides(0, 0) * 1.4 + 2
    const room = [
      b[0] - out[0] > 0.5 && hides(-out[0], 0) < most,
      b[2] + out[1] < W - 0.5 && hides(out[1], 0) < most,
      b[1] - out[2] > 8 && hides(0, -out[2]) < most,
    ]
    // どきはじめたら、上へ逃げるほかは、向きを変えない。猫の前を横切ってしまう
    const ways = [0, 1, 2].filter(
      (i) => room[i] && (busy.way < 0 || i === busy.way || i === 2),
    )
    if (!ways.length) return false
    // 猫の来るほうへ逃げると、追いかけられる
    const cost = [
      out[0] + Math.max(0, -run) * 0.35,
      out[1] + Math.max(0, run) * 0.35,
      out[2],
    ]
    if (!ways.includes(busy.way))
      busy.way = ways.reduce((p, q) => (cost[q] < cost[p] ? q : p))
    const by = Math.min(out[busy.way], 150 * dt)
    const dx = [-by, by, 0][busy.way]
    const dy = busy.way === 2 ? -by : 0
    busy.word = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy]
    const [x0, y0, x1, y1] = busy.word
    this.ui.wordPut(busy.el!, (x0 + x1) / 2 / W, (y0 + y1) / 2 / H)
    return true
  }
  private catX = 0
  private readonly v2 = new Vector3()

  /** ゴォーン。鐘楼のそばの空に出す。塔が高くて、枚数の札がそこにいれば、札の下 */
  private goon(): void {
    const { ui, stage } = this
    const { clientWidth: w, clientHeight: h } = stage.canvas
    const u = this.unit
    const size = stage.portrait ? 38 : 46
    const hh = (size * 0.2 * u) / h
    const x = stage.portrait ? 0.71 : Math.min(0.5 + (62 * u) / w, 1 - (26 * u) / w)
    // 注文の札の下。届いたあとは、札が下がっている
    const under = Math.max(25.5 * u, (ui.signs[0]?.[3] ?? 0) + 0.8 * u) / h
    const y = stage.portrait ? under + hh : 0.24
    const clash =
      this.tagRight > x - ((size / 2) * u) / w &&
      this.tagTop < y + hh &&
      this.tagEnd > y - hh
    const at = clash ? this.tagEnd + hh + u / h : y
    ui.clearWords()
    this.busy.el = ui.word('goon', x, at, size, 1.15, -5)
    this.busy.way = -1
    this.busy.clear = 1
    // 「雪が落ちる! よけろ!」の札は、この字をよけて出る
    const [W, H] = [w / u, h / u]
    this.busy.word = [x * W - size / 2, (at - hh) * H, x * W + size / 2, (at + hh) * H]
    this.busy.till = this.t + 1.15
  }

  /** 画面の文字の単位。style.css の --u と同じ (px) */
  private get unit(): number {
    const { clientWidth: w, clientHeight: h } = this.stage.canvas
    return Math.min(w / 100, Math.max((0.56 * h) / 100, 2.9), (0.74 * h) / 100)
  }

  private label(): void {
    const { sim, ui, stage } = this
    if (ui.hud.hidden) {
      ui.frame(null, null)
      return
    }
    const p = this.where()
    const w = stage.canvas.clientWidth
    const h = stage.canvas.clientHeight
    const u = this.unit
    const hand = this.where(this.world.tower.tray.at)
    ui.tipAt(hand.x * w, this.where(this.world.rider.grip).x * w, hand.y * h, u, w)
    if (this.bill) {
      const v = this.where(this.world.voice)
      ui.voiceAt(v.x * w, v.y * h, u)
    }
    // 塔の右の角。ひもを結ぶ
    const { top } = this.world.tower
    const roll = this.world.tower.topRoll
    this.v
      .set(top.x + 0.25 * Math.cos(roll), top.y - 0.25 * Math.sin(roll) - 0.04, top.z)
      .project(stage.camera)
    // 札は、道の見えている上端より下へ下げない。下げると、来る物が隠れる
    const sky = (0.5 - this.world.crest * 0.5) * h - (ui.tagTall - 6) * u
    // 客の顔の下の「○枚」にも重ねない
    const y = Math.max(Math.min(p.y * h + 9 * u, sky), (stage.portrait ? 37.5 : 22) * u)
    this.tagTop = (y - 7 * u) / h
    this.tagEnd = (y + (ui.tagTall - 0.7) * u) / h
    const x = Math.min(p.x * w, w - 47 * u)
    this.tagLeft = (x + 9 * u) / w
    this.tagRight = (x + 43 * u) / w
    const show =
      this.scene === 'ride' &&
      sim.phase !== 'deliver' &&
      this.slideT > this.slideSpan * 0.8
    const at = show
      ? {
          x,
          y,
          lean: roll,
          tx: (this.v.x * 0.5 + 0.5) * w,
          ty: (0.5 - this.v.y * 0.5) * h,
          u,
        }
      : null
    const { bill } = this
    ui.frame(
      {
        n: sim.n,
        f: sim.dist / sim.spec.length,
        // 伝票の評判は、左上まで飛んできてから、足す
        fame: this.fame - (bill ? Math.round(bill.gain * (1 - this.paid)) : 0),
        // 渡し終えるまでは、いま渡したら掛かる倍。注文まで積むと、その場で 1 つ、大盛りで、もう 1 つ上がる
        next: nextTimes(this.streak),
        feast: timesOf(this.streak, Infinity, sim.spec.order, sim.perk.feast),
        ...(bill
          ? { times: bill.times, stake: bill.gain }
          : this.worth(sim.phase === 'deliver' ? sim.toHand : sim.n)),
        state: sim.crit ? 'crit' : sim.reeling > 0.35 ? 'reel' : '',
        loose: sim.trim < 0.97,
        back: this.row === 1 && this.streak.kept > 0,
      },
      at,
    )
  }
}
