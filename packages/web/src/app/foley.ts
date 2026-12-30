import type { Sound } from '../audio/sound'
import { feastOf, moodOf, type Kind } from '../core/course'
import type { Sim, SimEvent } from '../core/sim'
import { BUZZ } from '../core/tuning'
import type { World } from '../gfx/world'
import { BEAT } from './beat'

const HIT: Partial<Record<Kind, string>> = {
  mikan: 'hit_wood',
  sign: 'hit_wood',
  cart: 'hit_barrel',
  taru: 'hit_barrel',
  barrel: 'hit_barrel',
  oke: 'hit_barrel',
  stall: 'hit_wood',
  geta: 'hit_wood',
  bin: 'hit_metal',
  taxi: 'hit_metal',
  tram: 'hit_metal',
  yuki: 'hit_soft',
}
/** 当たったあとに続く音 [名前, 大きさ, 高さ, 何秒あと]。散らばる音と、怒る声 */
const MESSY: [string, number, number, number][] = [
  ['drop2', 0.4, 1.1, 0.14],
  ['drop4', 0.32, 1.25, 0.23],
  ['drop1', 0.26, 1.35, 0.36],
]
const AFTER: Partial<Record<Kind, [string, number, number, number][]>> = {
  mikan: MESSY,
  sign: MESSY,
  oke: MESSY,
  taru: MESSY,
  cart: MESSY,
  geta: MESSY,
  stall: [...MESSY, ['drop3', 0.4, 0.9, 0.06]],
  bin: [
    ['meow3', 0.8, 1.2, 0.08],
    ['drop3', 0.3, 1.3, 0.3],
  ],
  taxi: [
    ['brake', 0.5, 1, 0.02],
    ['horn', 0.7, 1, 0.22],
  ],
  yukidaruma: [['plop', 0.7, 0.8, 0.16]],
  yuki: [['dosa', 0.6, 1.3, 0.02]],
}
/** できごとへの、道ばたの声。くれる人の声や、野次には割り込む */
const REACT = { side: true, rank: 2 }
/** 場面ごとの、まわりの音 [名前, 大きさ] */
const AIR: [string, number][][] = [
  [['crowd_loop', 0.22]],
  [['river', 0.4]],
  [],
  [['rain', 0.42]],
  [['crowd_loop', 0.3]],
]
/** 車輪の音。二周めの商店街と坂は、粉雪が舞うだけで、道には積もっていない */
const ROLL = ['roll', 'roll', 'roll', 'wet', 'snow']
/** 電話の歪みで、人によって大きさが変わる。客ごとに、そろえるための割合 */
const PHONE = [0.3, 0.5, 0.3, 0.3, 0.42]

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** できごとに、音をつける */
export class Foley {
  private wowT = 0
  private creakT = 0
  /** 危機の一歩手前の、大きなきしみを鳴らした */
  private groaned = false
  private airT = 0
  private stackN = 0
  private heavy = false
  private go = 0
  private fallen = 0
  /** あとで話すつもりの声。場面が変わったら、取り消す */
  private later: number[] = []
  /** 鐘を鳴らし終えた電車と、その回数 */
  private readonly rung = new Map<number, number>()

  constructor(
    readonly s: Sound,
    readonly world: World,
  ) {
    world.cue = (name, power) => {
      if (name === 'serve')
        this.s.se(`serve${1 + Math.min(9, Math.floor(power / 3))}`, { v: 0.85 })
    }
    // せいろが地面に当たる音。いちどに鳴りすぎないように、間をあける
    let last = 0
    world.debris.onHit = (power, _kind, at) => {
      const now = performance.now()
      if (power < 0.16 || now - last < 45) return
      last = now
      this.s.any('drop', 4, {
        v: 0.22 + power * 0.5,
        pan: clamp(at.x * 0.25, -0.6, 0.6),
        rate: 0.9 + Math.random() * 0.25,
      })
    }
  }

  /** 出直しの返事。毎回ちがう調子で */
  answer(falls: number): number {
    this.go = falls <= 0 ? 0 : [0, 2, 5, 3, 6, 1, 4, 7][(falls - 1) % 8]
    return this.go
  }

  depart(first: boolean, title = false): void {
    const { s } = this
    this.hushAll()
    // 題から出るときは、女将が電話をとって「いま出ましたよ!」。出るのは、これから
    if (title) {
      s.se('pickup', { v: 0.7 })
      s.say('okami.phone', { rank: 9, delay: 0.1 })
    } else {
      // 出直しは、言うなり切る。受話器を置いて「ガチャ、チン」
      s.say(`hero.go.${this.go + 1}`, { rank: 9 })
      s.se('hang', { v: 0.6 })
    }
    s.se('slide', { v: 0.8, delay: 0.05 })
    s.se('unfold', { v: 0.7, delay: first ? BEAT.rise : 0.12 })
    s.se('bell', { v: 0.55, delay: first ? 0.62 : 0.4 })
    s.se('st.go', { v: 0.7, delay: first ? 0.5 : 0.28 })
    this.heavy = false
    this.stackN = 0
    this.rung.clear()
  }

  /** 場面が変わる */
  leg(leg: number, delay: number): void {
    const { s } = this
    this.hushAll()
    s.tune(`leg${leg}`)
    s.intensity(0.2)
    // 前の人が話しおえてから、場面の名を告げる。2 軒目からは、乗り手が気合いを入れなおす
    this.after(Math.max(delay, s.talking + 0.12), () => {
      const secs = s.say(`kami.leg.${leg}`, { rank: 2, v: 0.9 })
      if (leg > 0 && secs > 0)
        this.after(secs + 0.12, () => s.sayAny('hero.start', 2, { rank: 1 }))
    })
    this.heavy = false
    this.stackN = 0
  }

  /** 手に返す。iPhone の Safari には、この仕組みがない */
  private buzz(p: number[]): void {
    if (!this.s.quiet) navigator.vibrate?.(p)
  }

  hushAll(): void {
    this.s.hush()
    this.forget()
  }

  private after(secs: number, f: () => void): void {
    this.later.push(window.setTimeout(f, secs * 1000))
  }

  private forget(): void {
    for (const id of this.later) clearTimeout(id)
    this.later = []
  }

  on(e: SimEvent, sim: Sim): void {
    const { s } = this
    const pan = clamp(sim.x * 0.12, -0.4, 0.4)
    switch (e.type) {
      case 'pick': {
        const p = e.pickup
        const secs = s.sayAny(
          p.auto ? 'okami.pick' : p.id % 2 ? 'kozo.pick' : 'taisho.pick',
          p.auto ? 4 : 3,
          { side: true, pan: e.pickup.side * 0.55 },
        )
        this.stackN = 0
        // ときどき、声を返す。相手が言い終わるころに
        if (secs && Math.random() < 0.4)
          s.sayAny('hero.pick', 4, { rank: 1, delay: secs * 0.88, v: 0.9 })
        break
      }
      case 'warn':
        // 紙くずが鳴って、それから風が来る。どちらも、風上から
        s.any('paper', 3, { v: 0.55, pan: e.dir * -0.7 })
        s.se('wind', {
          v: e.gust ? 1.25 : 0.95,
          pan: e.dir * -0.65,
          delay: Math.max(0, e.secs - 1),
        })
        this.airT = e.secs + 0.8
        // 塔の上の猫が、先に気づく
        s.se('meow1', { v: 0.42, pan: e.dir * -0.4, delay: Math.max(0, e.secs - 1.15) })
        break
      case 'toll':
        // 奥の鐘楼から。枝の雪が、ずるりとすべって、落ちる
        s.se('bell_temple', { v: 1, pan: 0.3 })
        s.se('yukisuberi', { v: 0.7, pan: e.side * 0.6, delay: 0.28 })
        s.se('meow1', { v: 0.36, pan: e.side * 0.3, delay: 0.2 })
        break
      case 'dosa':
        this.buzz(BUZZ.dosa)
        s.se('dosa', { v: 1, pan: e.side * 0.55 })
        if (e.i === 0) s.sayAny('crowd.gasp', 3, { ...REACT, v: 0.4, delay: 0.12 })
        break
      case 'wake':
        s.se('wind', { v: 1.1, rate: 1.25, pan: e.dir * -0.5 })
        break
      case 'read':
        s.se('bell', { v: 0.5, rate: 1.22 })
        s.sayAny('crowd.wow', 8, { ...REACT, v: 0.5, delay: 0.1 })
        break
      case 'add':
        this.stackN++
        s.se(
          `stack${1 + Math.min(11, Math.floor(((sim.n - sim.spec.base) / Math.max(1, sim.spec.order + 6 - sim.spec.base)) * 11))}`,
          { v: 0.9 },
        )
        this.buzz(sim.n === sim.spec.order ? BUZZ.full : BUZZ.add)
        if (sim.n === sim.spec.order) s.se('st.save', { v: 0.5, delay: 0.06 })
        // 大盛りの高さになった
        if (sim.n === feastOf(sim.spec.order)) {
          this.buzz(BUZZ.full)
          s.se('st.save', { v: 0.62, rate: 1.19, delay: 0.06 })
          s.sayAny('crowd.cheer', 2, { ...REACT, v: 0.5, delay: 0.12 })
        }
        if (!this.heavy && sim.n >= sim.spec.order + 4) {
          this.heavy = true
          s.sayAny('hero.heavy', 3, { rank: 2, delay: 0.35 })
        }
        break
      case 'hit':
        this.buzz(e.reel ? BUZZ.reel : BUZZ.hit)
        s.se(HIT[e.kind] ?? 'hit_soft', { v: 1, pan })
        for (const [name, v, rate, delay] of AFTER[e.kind] ?? [])
          s.se(name, { v, rate, delay, pan })
        // そのまま「おっとっと!」や転倒になるなら、声はそちらに任せる
        this.after(0.13, () => {
          if (sim.crit || sim.phase !== 'ride') return
          s.sayAny('hero.hit', 4, { rank: 3 })
          s.sayAny('crowd.gasp', 3, { ...REACT, v: 0.4, delay: 0.05 })
        })
        break
      case 'shove':
        s.se(HIT[e.kind] ?? 'hit_soft', { v: 0.55, rate: 1.15, pan })
        break
      case 'graze':
        // 袖がかすって、チャリン
        s.se('paper1', { v: 0.45, rate: 1.5, pan: e.side * 0.5 })
        s.se('coin', { v: 0.26, rate: 1.3, delay: 0.05 })
        break
      case 'back':
        // 立て直したはずの塔が、反対へ返ってくる。ぬれた道なら、車輪がすべって
        this.buzz(BUZZ.crit)
        s.se('creak3', { v: 0.95, rate: 1.1 })
        if (e.slip) s.se('brake', { v: 0.75, rate: 1.3, pan: e.dir * -0.4 })
        s.sayAny('hero.crit', 4, { rank: 4, delay: 0.05, v: 1.1 })
        s.se('meow2', { v: 0.6, rate: 1.12, delay: 0.2 })
        break
      case 'bump':
        s.se('creak2', { v: 0.6 })
        break
      case 'crit':
        this.buzz(BUZZ.crit)
        s.se('slow', { v: 0.8 })
        s.sayAny('hero.crit', 4, { rank: 4, delay: 0.04, v: 1.15 })
        s.se('meow2', { v: 0.6, delay: 0.32 })
        break
      case 'save':
        this.buzz(BUZZ.save)
        s.se('release', { v: 0.7 })
        s.se('st.save', { v: 0.85, rate: e.quick ? 1.12 : 1 })
        // 早わざには、柝を一つ
        if (e.quick) s.se('clap_wood', { v: 0.6, rate: 1.3, delay: 0.1 })
        s.sayAny('hero.save', 4, { rank: 4, delay: 0.24 })
        // 道ばたが沸くのは、早わざのときだけ。声が、いちどに重ならないように
        if (e.quick) s.sayAny('crowd.cheer', 2, { ...REACT, v: 0.45, delay: 0.62 })
        // 起き上がった塔は、少しずれている。カタカタッ
        for (let i = 0; i < 3; i++)
          s.any('drop', 4, {
            v: 0.16 + sim.mess * 0.2,
            rate: 1.35 + i * 0.12,
            delay: 0.1 + i * 0.075,
            pan,
          })
        break
      case 'tidy':
        for (let i = 0; i < 4; i++)
          s.se(`stack${2 + i * 2}`, { v: 0.42, delay: i * 0.06 })
        break
      case 'arrive':
        this.hushAll()
        s.se('brake', { v: 0.6 })
        s.intensity(1)
        s.sayAny('hero.serve', 3, { rank: 5, delay: 0.1 })
        break
      case 'delivered': {
        // 最後の 1 枚が飛んで (0.36 秒)、乗り手が振り向き、客が笑い、伝票が出て、判が押される
        const mood = moodOf(e.n, e.order)
        s.se(mood === 'short' ? 'st.short' : 'st.deliver', {
          v: mood === 'near' ? 0.6 : 0.9,
          delay: 0.42,
        })
        s.se('slide', { v: 0.45, delay: 0.88 })
        // 判は、返事の判と、無傷の判。押すたびに、カン
        for (let i = 0; i < (e.whole ? 2 : 1); i++) {
          s.se('clap_wood', { v: 0.7, rate: 1 + i * 0.12, delay: 1.36 + i * 0.22 })
          this.after(1.36 + i * 0.22, () => this.buzz(BUZZ.stamp))
        }
        if (mood === 'feast')
          s.sayAny('crowd.cheer', 2, { ...REACT, v: 0.55, delay: 0.5 })
        if (mood === 'short') s.say('crowd.aww', { rank: 5, delay: 0.7 })
        else {
          s.say(`${mood === 'ok' ? 'happy' : mood}.${e.leg}`, { rank: 5, delay: 0.78 })
          s.se('slurp', { v: 0.5, delay: 1.2 })
        }
        break
      }
      case 'fall':
        s.scratch()
        this.hushAll()
        s.se('creak3', { v: 1 })
        // 客の声は、地面に着いてからの「あーあ」だけ
        s.sayAny('hero.fall', 4, { rank: 8, delay: 0.05 })
        s.se('meow3', { v: 0.6, delay: 0.22 })
        this.fallen = e.report.n
        break
    }
  }

  /** 地面に着いた瞬間から先 */
  crash(): void {
    const { s } = this
    const n = this.fallen
    const id = n >= 25 ? 'crash_l' : n >= 10 ? 'crash_m' : 'crash_s'
    this.buzz(BUZZ.crash)
    s.se(id, { v: 1 })
    s.se('spin', { v: 0.6, delay: n >= 10 ? 0.9 : 0.5 })
    s.se('plop', { v: 0.8, delay: 0.62 })
    s.say('crowd.aww', { ...REACT, v: 0.5, delay: 0.7 })
  }

  sigh(): void {
    this.s.se('crow', { v: 0.5 })
    this.s.sayAny('hero.sigh', 3, { rank: 2, delay: 0.2 })
  }

  call(leg: number, line: number): void {
    const { s } = this
    s.se('ring', { v: 0.85 })
    s.se('pickup', { v: 0.6, delay: 1.0 })
    s.say(`call.${leg}.${'abc'[Math.min(2, line)]}`, {
      phone: true,
      rank: 6,
      delay: 1.12,
      v: PHONE[leg],
    })
  }

  /** 走っているあいだ、毎コマ */
  ride(dt: number, sim: Sim): void {
    const { s } = this
    const leg = sim.leg
    const on = sim.phase === 'ride'
    const f = clamp(sim.speed / sim.spec.speed, 0, 1.3)
    const slow = sim.crit ? 0.6 : 1
    // 太鼓橋の上だけ、板がゴトゴト鳴る
    const [b0, b1] = this.world.scene.ground.bridge
    const deck = sim.dist > b0 && sim.dist < b1
    s.loop(ROLL[leg], on && !deck ? 0.34 * f * slow : 0, 0.7 + 0.35 * f * slow)
    s.loop('wood', on && deck ? 0.42 * f * slow : 0, 0.75 + 0.3 * f * slow)
    for (const [id, v] of AIR[leg]) s.loop(id, on ? v * slow : 0)
    const reach = sim.sway.reach(sim.n)
    // ずれた塔は、静かに走っていても、カタカタ鳴る
    s.loop(
      'rattle',
      on
        ? clamp((reach - 0.42) * 0.9 + (1 - sim.trim) * 0.35, 0, 0.6) *
            clamp(sim.n / 14, 0.3, 1)
        : 0,
      0.8 + reach * 0.4,
    )
    s.loop('roll_drum', on && sim.crit ? 0.48 : 0)
    s.speed(sim.crit ? 0.62 : 1)
    s.intensity(
      clamp(0.2 + (sim.n / sim.spec.order) * 0.62 + (reach > 0.7 ? 0.2 : 0), 0, 1),
    )
    if (!on) return
    // 風
    const w =
      Math.abs(sim.push) > 0.05 &&
      sim.course.zones.some(
        (z) => z.type === 'wind' && sim.dist > z.z0 - 16 && sim.dist < z.z1,
      )
    this.airT -= dt
    if (w && this.airT <= 0) {
      this.airT = 1.7
      s.se('wind', { v: 1, pan: sim.push > 0 ? -0.5 : 0.5 })
    }
    // 電車。鐘を鳴らしながら、来るほうの側から
    let rail = 0
    for (const o of sim.course.obstacles) {
      if (o.kind !== 'tram') continue
      const d = o.z - sim.dist
      if (d > 50 || d < -26) continue
      rail = Math.max(rail, clamp(1 - Math.abs(d) / 46, 0, 1) * (d < 0 ? 0.6 : 1))
      const n = this.rung.get(o.id) ?? 0
      if (n < 3 && d > 0 && d < [46, 31, 16][n]) {
        this.rung.set(o.id, n + 1)
        s.se('tram_bell', {
          v: 0.55 + n * 0.15,
          pan: (o.move && o.move.v > 0 ? -1 : 1) * (0.6 - n * 0.25),
        })
      }
    }
    if (leg === 3) s.loop('tram', rail * 0.6 * slow, slow < 1 ? 0.7 : 1)
    // しなり。限りの手前まで来たら、ひときわ大きくきしむ。「おっとっと!」の先ぶれ
    this.creakT -= dt
    if (reach < 0.6) this.groaned = false
    if (reach > 0.8 && !this.groaned && !sim.crit) {
      this.groaned = true
      this.creakT = 0.6
      s.se('creak3', { v: 0.75, rate: 1.12, pan: clamp(sim.sway.s * 0.5, -0.5, 0.5) })
      this.world.tower.rattle(0.3)
    } else if (reach > 0.62 && this.creakT <= 0 && Math.abs(sim.sway.s) > 0.4) {
      this.creakT = 0.75
      s.any('creak', 3, {
        v: clamp(reach, 0.4, 0.9),
        pan: clamp(sim.sway.s * 0.5, -0.5, 0.5),
      })
    }
    // 道ばたの声。高く積むほど、よく声がかかる
    this.wowT -= dt
    // 立ち直った瞬間は、乗り手の声と、早わざの歓声だけ。野次は、ひと息おいてから
    if (sim.crit) this.wowT = Math.max(this.wowT, 2.5)
    if (this.wowT <= 0 && sim.n >= 9 && !sim.crit) {
      this.wowT = 2.4 + Math.random() * 3 - clamp(sim.n / 30, 0, 1)
      s.sayAny('crowd.wow', 8, {
        side: true,
        rank: 0,
        v: 0.65,
        pan: Math.random() < 0.5 ? -0.7 : 0.7,
      })
    }
  }
}
