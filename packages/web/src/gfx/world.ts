import { Vector3 } from 'three'
import {
  moodOf,
  obstacleX,
  obstacleZ,
  SIZE,
  type Obstacle,
  type Pickup,
} from '../core/course'
import type { Sim, SimEvent } from '../core/sim'
import { BIKE, ROAD, WIND } from '../core/tuning'
import { CALM } from '../lib/calm'
import { hasSprite, isLoaded, sprite, texture } from './atlas'
import { Bell } from './bell'
import { Bits, type Bit } from './bits'
import { BoxBatch } from './boxes'
import { CardField, layCards } from './cards'
import { Cat } from './cat'
import { Debris } from './debris'
import { FarLayers, type SkyCard, skyAt, SkyCards } from './far'
import { Ground } from './ground'
import { applyLook, shared } from './look'
import { Path, type PathPoint } from './path'
import { Pools, poolOf } from './pools'
import { ALIVE, castOf, HEAVY, PACED, paceOf, SHEER, SPILL, STRIDE } from './props'
import { Quads } from './quads'
import { Rider } from './rider'
import { buildScene, type Scene } from './scenes'
import { Serve } from './serve'
import { Sky } from './sky'
import type { Stage } from './stage'
import { TowerView } from './tower'
import { Waves, Weather, WindLines } from './weather'
import { Wires } from './wires'

/** 裾を、いつも道の上に乗せておく、けむりと水柱 */
const LOW = /^fx_(puff|crown)/
/** 道に落ちたら、寝る物。箸や麺が立ったままだと、「×」や「S」の字に見える */
const LIES = new Set(
  (
    'chop noodle_fly noodle_heap zori shard b_koban b_kushi b_letter b_ita b_take b_nawa ' +
    'b_hone b_matsu b_okame'
  ).split(' '),
)
/** 先のとがった水。絵の中で飛んでいく向き (水平から上へ、rad) と、左向きに描いてあるか */
const JETS = [
  ['fx_jet1', 0.87, false],
  ['fx_jet2', 0.45, true],
  ['fx_jet4', 0.9, false],
  ['fx_jet3', 1.4, false],
] as const
/** 夜の色を掛けない、火花とハートと星と、そばの湯気 */
const LIT = new Set(['fx_burst', 'fx_heart', 'fx_stars', 'fx_steam'])
const giver = (p: Pickup) => (p.auto ? 'give_okami' : p.id % 2 ? 'give_boy' : 'give_cook')
/** お届けのとき、客は少し右、自転車は左に並ぶ */
const GUEST_X = 0.25
/**
 * 客の絵。k = 大きさ、voice = しゃべる人の頭のてっぺん (絵の高さに対して)。吹き出しの先が、ここを指す。
 * bench = 腰から上だけの絵の前に置く台。絵の切り口を隠す
 */
const GUEST = [
  { k: 0.94, voice: 0.71 },
  { k: 0.88, voice: 0.54, bench: true },
  { k: 0.94, voice: 0.69 },
  { k: 0.88, voice: 0.6, bench: true },
  { k: 0.94, voice: 0.48 },
]

interface Knocked {
  t: number
  dir: number
  /** ぶつかった所 */
  x: number
  /** 傾いたほうへ寄せて、押しのけた物。実時間で飛ぶ */
  push?: boolean
  /** ぶつかった所 (道のり)。歩いていた物も、ここで止まる */
  z?: number
  /** 鐘の雪。つっこんだ所に、切れ目ができる */
  snow?: boolean
}

/** 押しのけた物が飛ぶ、秒・横の幅・高さと、乗り手の先へ出る速さ (m/s) */
const PUSH = { secs: 0.5, wide: 0.95, high: 0.85, out: 13 }

/**
 * ぶつかった物。壊れた姿になって、自転車のいきおいのまま前へ飛び、すべって止まる。
 * secs = 宙にいる秒、high = 高さ (m)、throw・drag = はじめの速さ (m/s) と止まりかた、gap = 乗り手との横のすきま (m)。
 * 重い物は、横へ out (m/s) でずれ、前へ far (m) すべる。乗り手より手前へ来たら、aside (m) 外へどいて、shrink だけ縮む。
 * カメラのすぐ前で、画面の 3 分の 1 をふさがないように
 */
const BUST = {
  secs: 0.34,
  high: 0.55,
  throw: 7.2,
  drag: 3,
  gap: 0.2,
  heavy: { out: 7.5, far: 1.8, aside: 1.2, shrink: 0.45 },
}

/**
 * 人をはねた電車。speed (m/s) で走りつづけ、散らばる物より back (m) 奥を通る。
 * 積み荷は、drag (m/s) で横へ引きずられ、その場に落ちる
 */
const TRAM = { speed: 4.2, back: 1.35, drag: [0.4, 2.2] }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const ease = (now: number, to: number, k: number, dt: number) =>
  now + (to - now) * (1 - Math.exp(-k * dt))
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
/** 足もとに立つ、土けむり */
const dust = (i: number) => (i % 2 ? 'fx_puff' : 'fx_puffw')

const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** 立ち見の人の、小さな跳ね。0.12 秒跳んで、0.25 秒は足が着いている */
const hopOf = (t: number): number => {
  const u = (t % 0.37) / 0.12
  return u < 1 ? 4 * u * (1 - u) : 0
}
const HOP = 0.06

/**
 * 転ぶ場面の刻み (実時間、秒)。
 * 0〜lift 自転車ごと傾く → swap 投げ出されて、尻もち → gashan 積み荷が地面へ → cat 猫が頭に着く
 */
export const CRASH = {
  slow: 0.46,
  slowScale: 0.34,
  lift: 0.34,
  swap: 0.84,
  gashan: 0.98,
  cat: 1.5,
}
/** 渡し終えてから、乗り手がおじぎに・客が笑顔に裏返るまで */
const BOW = { rider: 0.06, guest: 0.3, turn: 0.28 }
/** 降りた人が立つ所の、自転車から左への遠さ (m)。猫が盆から荷台へ跳ぶ秒数 */
const OFF = { x: 0.78, hop: 0.34 }
/** 投げ出されるときの、自転車の傾き (rad)。横だおしの自転車の、尻もちの所からの横・前後 (m) */
const TOPPLE = 0.62
const DOWN = { x: 0.66, z: -0.98 }
/** 投げ出された乗り手の、体のまん中から、のばした腕の先まで (m)。転ぶカメラは、ここまで写す */
const HEAD = 1.05
/** 尻もちをつく所の、前後 (m) */
const SEAT = -0.36
/**
 * くれる人のほうを向く。着く near〜far 秒前のあいだ、most (rad) まで。間に合うように、lead 秒先の所も見る。
 * room = 札の分の幅 (m)、k = 向く速さ
 */
const GLANCE = { near: 0.9, far: 3.4, lead: 0.5, most: 0.08, room: 0.45, k: 2.8 }
/** 止まっているあいだの、ペダルの角度。右足が前の上にあって、すぐ踏み出せる */
const REST = 2.6

/** 計算の結果を、紙の町に映す */
export class World {
  readonly sky = new Sky()
  readonly ground: Ground
  readonly rider = new Rider()
  readonly boxes: BoxBatch
  readonly tower: TowerView
  readonly debris = new Debris()
  readonly serve = new Serve()
  readonly bits = new Bits()
  readonly cat = new Cat()
  readonly quads: Quads
  path!: Path
  scene!: Scene
  private fields: CardField[] = []
  private far: FarLayers | null = null
  private clouds: SkyCards | null = null
  private wires: Wires | null = null
  private weather: Weather | null = null
  private pools: Pools | null = null
  /** 空に見えている日か月。影は、いつもその反対へ落ちる */
  private light: SkyCard | null = null
  private waves: Waves[] = []
  /** 参道だけの、除夜の鐘 */
  private bell: Bell | null = null
  private readonly gusts: WindLines
  private readonly knocked = new Map<number, Knocked>()
  private readonly gone = new Map<number, number>()
  private readonly pt: PathPoint = { x: 0, y: 0, z: 0, yaw: 0 }
  private readonly at = new Vector3()
  private readonly tmp = new Vector3()
  /** 音のきっかけ (名前, 強さ 0〜1, 左右 -1〜1) */
  cue: (name: string, power: number, pan: number) => void = () => {}
  time = 0
  private crank = REST
  private lean = 0
  private yaw = 0
  private body = 0
  private head = 0
  private camX = 0
  private camD = 4.8
  private camH = 2.75
  private camTop = 2
  private camPitch = -0.1
  private camSide = 0
  private shake = 0
  private shift = 0
  private squat = 0
  private wind = 0
  leg = -1
  /** いま並べてある町は、何周めの物か。周が変わると、道の上の物も、刻限も変わる */
  lap = 0
  seed = -1
  /** 画面の中の、水平線の高さ (-1〜1) */
  get horizon(): number {
    return this.sky.horizon
  }

  /** 道の見えている上端 (-1〜1)。坂の途中では、水平線よりずっと下に来る。人の背たけまで入れる */
  get crest(): number {
    let y = -1
    for (let d = 16; d <= 70; d += 6) {
      const p = this.path.at(d, 0, this.pt)
      y = Math.max(y, this.tmp.set(p.x, p.y + 2, p.z).project(this.stage.camera).y)
    }
    return Math.min(y, this.sky.horizon)
  }
  /** 題の画面。自転車のそばから見上げる */
  intro = 0
  /** 転んでからの時間。負なら走っている */
  fallT = -1
  private fallDir = 1
  private fallX = 0
  /** 崩れた塔の高さ。0 = 低い、1 = 画面いっぱい */
  private fallTall = 0
  /** 転んだあと、すべって進んだ距離 */
  private slid = 0
  private slidV = 0
  private riseT = 9
  private riseSpan = 0.75
  private lastDist = 0
  private lastPick: Pickup | null = null
  /** 地面に下ろした足 0〜1 */
  private stand = 1
  /** 最後の 1 枚を置いてからの秒。負なら、まだ */
  servedT = -1
  /** 客のきげん。注文に足りなければ、喜ばない */
  private mood: ReturnType<typeof moodOf> = 'ok'
  /** 「読んだ!」のごほうびを、これから投げてくれる側 */
  private gift: -1 | 1 | 0 = 0
  /** はじめての人に、寄る所を見せる人。頭の上の札が大きく跳ね、道に、白墨の輪がある */
  readonly lure = new Set<number>()
  /** 前に落とした所の、立て札 */
  stake: { leg: number; z: number; side: -1 | 0 | 1 } | null = null

  constructor(readonly stage: Stage) {
    this.ground = new Ground(stage)
    this.boxes = new BoxBatch(texture('boxes'))
    this.tower = new TowerView(this.boxes)
    this.quads = new Quads(stage)
    this.gusts = new WindLines()
    const s = stage.scene
    s.add(
      this.sky.mesh,
      this.ground.mesh,
      this.rider.batch.mesh,
      this.boxes.mesh,
      this.gusts.mesh,
    )
    stage.shade.add(this.rider.batch.shadeMesh, this.boxes.shadeMesh)
  }

  /** 区間の紙を、並べかえる。絵は先に読み込んでおくこと */
  setLeg(sim: Sim): void {
    const { stage } = this
    const old = this.scene
    this.leg = sim.leg
    this.lap = sim.fit.lap ?? 0
    this.seed = sim.seed
    for (const f of this.fields) {
      stage.scene.remove(f.mesh)
      stage.shade.remove(f.shadeMesh)
      f.dispose()
    }
    for (const x of [
      this.far,
      this.clouds,
      this.wires,
      this.weather,
      this.pools,
      ...this.waves,
    ]) {
      if (!x) continue
      for (const m of 'meshes' in x ? x.meshes : [x.mesh]) stage.scene.remove(m)
      x.dispose()
    }
    if (this.bell) {
      for (const m of this.bell.meshes) stage.scene.remove(m)
      this.bell.dispose()
      this.bell = null
    }
    this.path?.tex.dispose()
    this.path = new Path(sim.course)
    shared.uPath.value = this.path.tex
    const { lap, omen } = sim.fit
    this.scene = buildScene(sim.course, sim.seed, lap, omen)
    // 大風の日は、のぼりも木も、大きくはためく
    shared.uBreeze.value = omen?.wind ? 2.4 : 1
    if (old)
      for (const p of old.pages) if (!this.scene.pages.includes(p)) this.quads.drop(p)
    const S = this.scene
    this.fields = layCards(S.cards)
    for (const f of this.fields) {
      stage.scene.add(f.mesh)
      stage.shade.add(f.shadeMesh)
    }
    this.ground.set(S.ground)
    this.far = new FarLayers(S.far)
    this.clouds = new SkyCards(S.sky)
    this.wires = S.wires.length ? new Wires(stage, S.wires) : null
    this.weather = S.weather ? new Weather(stage, S.weather) : null
    this.waves = S.waters.map(
      (w) =>
        new Waves(
          w.z0,
          w.z1,
          w.left,
          w.right,
          S.tide,
          S.sky.find((c) => c.s === 'sun' || c.s === 'moon')?.az ?? null,
          w.shore,
        ),
    )
    // 濡れた路面には灯りが映るので、灯りの輪は置かない
    const pools = S.look.lamp > 0.9 && !S.look.wet ? S.cards.flatMap(poolOf) : []
    this.pools = pools.length ? new Pools(pools) : null
    this.light = S.sky.find((c) => c.s === 'sun' || c.s === 'moon') ?? null
    if (sim.course.tolls.length && isLoaded('bell')) {
      this.bell = new Bell(sim.course)
      stage.scene.add(...this.bell.meshes)
    }
    for (const x of [
      this.far,
      this.clouds,
      this.wires,
      this.weather,
      this.pools,
      ...this.waves,
    ]) {
      if (!x) continue
      for (const m of 'meshes' in x ? x.meshes : [x.mesh]) stage.scene.add(m)
    }
    stage.mirrorOn = this.wet = S.look.wet > 0
    stage.dry.length = 0
    stage.dry.push(this.ground.mesh)
    if (this.weather) stage.dry.push(this.weather.mesh)
    applyLook(S.look)
    this.sky.set(S.look)
    this.reset(sim)
  }

  reset(sim: Sim): void {
    this.scene.cast = castOf(sim.course.obstacles)
    this.knocked.clear()
    this.gone.clear()
    this.debris.clear()
    this.serve.clear()
    this.bits.clear()
    this.tower.reset(sim.n)
    this.bell?.reset()
    this.fallT = -1
    this.slid = this.slidV = 0
    this.lean = this.yaw = this.body = this.head = 0
    this.shake = this.shift = 0
    this.wind = 0
    this.stand = 1
    this.servedT = -1
    this.mood = 'ok'
    this.gift = 0
    this.tower.held = 1
    this.lastPick = null
    this.lastDist = sim.dist
    this.camX = sim.x * 0.95 - 0.06
    this.camSide = 0
    this.cat.reset()
    this.stage.print.uniforms.uDanger.value = 0
  }

  private giverAt(p: Pickup, dist: number): PathPoint {
    return this.path.at(p.z - dist, p.side * (ROAD.half + 0.62), this.pt)
  }

  /** 町を寝かせて、wait 秒待ってから (前の絵が引き抜かれるまで)、手前から起こす */
  unfold(secs = 0.75, wait = 0): void {
    this.riseT = -wait
    this.riseSpan = secs
  }

  handle(e: SimEvent, sim: Sim): void {
    if (e.type === 'pick') {
      this.gone.set(e.pickup.id, 0)
      this.lastPick = e.pickup
      this.gift = 0
    } else if (e.type === 'toss') {
      const p = this.lastPick
      // 「読んだ!」の分は、感心した町の人が、道ばたから投げる
      const g = this.gift
        ? this.path.at(5, this.gift * (ROAD.half + 0.5), this.pt)
        : p
          ? this.giverAt(p, sim.dist)
          : null
      this.tower.add(
        g ? this.at.set(g.x, g.y + 1.75, g.z).clone() : null,
        this.gift || p?.auto ? 1.3 : 0.5,
      )
    } else if (e.type === 'add') this.squat = 1
    else if (e.type === 'hit') this.bang(e, sim)
    else if (e.type === 'shove') {
      const snow = e.kind === 'yuki'
      this.knocked.set(e.id, {
        t: 0,
        dir: e.dir,
        x: snow ? sim.x : e.x,
        push: true,
        snow,
      })
      // 乗り手が寄りきる所の、すぐ先で散らす。手前で散らすと、追い越してしまう
      const far = e.dir * Math.max(e.x * e.dir, sim.target * e.dir + 0.5)
      if (this.wet) this.spurt(3, far, 0.1, 0.1, e.dir > 0 ? 1 : -1, 2, 0.8)
      for (let i = 0; i < 3 && !this.wet; i++) {
        this.at.set(far + rnd(-0.15, 0.25) * e.dir, rnd(0.1, 0.4), 0.1)
        this.bits.add(dust(i), this.at, {
          v: [e.dir * rnd(0.8, 2), rnd(0.4, 1.2), 0],
          life: rnd(0.2, 0.32),
          k: 0.6,
          grow: 2,
        })
      }
      this.at.set(far, 0.75, 0.12)
      this.bits.add('fx_stars', this.at, { v: [e.dir * 1.4, 1.2, 0], life: 0.2, k: 0.8 })
      this.spill(e.id, far, 3, e.dir)
    } else if (e.type === 'graze') {
      this.at.set(e.side * 0.45 + sim.x, 0.7, 0.1)
      this.bits.add('fx_sweat', this.at, {
        v: [e.side * 0.6, 1.6, 0],
        g: 5,
        life: 0.4,
        k: 0.7,
      })
    } else if (e.type === 'save') {
      this.cat.saveT = 0
    } else if (e.type === 'tidy') {
      this.tower.tidy()
      for (let i = 0; i < 2; i++) {
        this.at.set(
          this.tower.top.x + (i ? 0.34 : -0.34),
          this.tower.top.y - 0.25,
          this.tower.top.z + 0.1,
        )
        this.bits.add('fx_stars', this.at, {
          v: [i ? 0.4 : -0.4, 0.7, 0],
          life: 0.6,
          k: 0.6,
          stay: true,
        })
      }
    } else if (e.type === 'warn') {
      this.scraps(e.dir, e.gust ? 16 : 9)
      this.cat.sniff(e.dir > 0 ? -1 : 1, e.secs)
    } else if (e.type === 'read') {
      this.gift = sim.x > 0 ? 1 : -1
      for (let i = 0; i < 3; i++) {
        this.at.set(
          this.tower.top.x + rnd(-0.4, 0.4),
          this.tower.top.y + rnd(0.1, 0.5),
          this.tower.top.z,
        )
        this.bits.add('fx_stars', this.at, {
          v: [rnd(-0.6, 0.6), rnd(0.6, 1.2), 0],
          life: 0.7,
          k: rnd(0.6, 0.9),
          stay: true,
        })
      }
    } else if (e.type === 'toll') {
      this.bell?.toll(e.i)
      this.cat.sniff(e.side, e.secs)
      this.shake = Math.max(this.shake, 0.16)
      this.shift = Math.max(this.shift, 1.2)
      this.tower.rattle(0.25)
    } else if (e.type === 'dosa') {
      this.bell?.land(e.i, this.path, sim.dist, this.bits)
      this.shake = Math.max(this.shake, 0.6)
      this.shift = Math.max(this.shift, 1.6)
    } else if (e.type === 'wake') {
      this.scraps(e.dir, 12)
      for (let i = 0; i < 4; i++) {
        this.at.set(-e.dir * rnd(0, 2.5), rnd(0.2, 1.4), rnd(-3, 0.5))
        if (this.wet) {
          const { x, y, z } = this.at
          this.spurt(1, x, y, z, e.dir > 0 ? 1 : -1, 7.5, 1.3, [0.04, 0.22])
          continue
        }
        this.bits.add('fx_puffw', this.at, {
          v: [e.dir * rnd(6, 10), rnd(0, 0.6), 0],
          life: rnd(0.3, 0.5),
          k: 0.9,
          grow: 2,
        })
      }
    } else if (e.type === 'crit') {
      this.tower.rattle(0.7)
    } else if (e.type === 'back') {
      // 立て直したはずの塔が、反対へ返ってくる
      this.tower.rattle(1)
      this.shake = Math.max(this.shake, 0.35)
      if (e.slip) this.skid(sim.x, -e.dir as -1 | 1)
    } else if (e.type === 'arrive') {
      this.serve.begin(e.n)
      this.mood = moodOf(e.n, sim.spec.order)
    } else if (e.type === 'hand') for (const p of this.tower.take(1)) this.serve.add(p)
    else if (e.type === 'delivered') this.mood = moodOf(e.n, e.order)
    else if (e.type === 'fall') this.crash(sim)
  }

  /** 道が、雨でぬれている */
  private wet = false
  /** はねた電車の、進む向き */
  private tramDir = 0

  /**
   * 足もとの水が、扇に飛び散る。n 本、side = 片寄る向き (0 = 左右へ)、v = 速さ (m/s)、k = 大きさ、
   * rise = 飛び出す角度の幅 (rad)。水の先は、いつも飛ぶ向きを指す
   */
  private spurt(
    n: number,
    x: number,
    y: number,
    z: number,
    side: -1 | 0 | 1,
    v: number,
    k: number,
    rise: readonly [number, number] = [0.25, 1.3],
  ): void {
    const from = Math.floor(rnd(0, JETS.length))
    for (let i = 0; i < n; i++) {
      const s = side || (i % 2 ? 1 : -1)
      const a = rise[0] + (rise[1] - rise[0]) * ((i + rnd(0.1, 0.9)) / n)
      const [name, slope, left] = JETS[(from + i) % JETS.length]
      const go = v * rnd(0.7, 1.25)
      this.at.set(x + s * rnd(0.02, 0.2), y + rnd(0, 0.1), z)
      this.bits.add(name, this.at, {
        v: [s * Math.cos(a) * go, Math.sin(a) * go, 0],
        g: 7,
        life: rnd(0.26, 0.44),
        k: k * rnd(0.6, 1.2),
        grow: 0.9,
        roll: s * (slope - a),
        flip: s < 0 !== left,
        stay: true,
      })
    }
  }

  /** ぬれた道で、車輪がすべった。すべったほう (dir) へ、水を跳ね上げる */
  private skid(x: number, dir: -1 | 1): void {
    this.spurt(7, x + dir * 0.1, 0.12, 0.08, dir, 2.8, 1)
    this.spurt(2, x, 0.1, 0.08, dir > 0 ? -1 : 1, 1.6, 0.7)
  }

  /** 風の先ぶれ。紙くずと落ち葉が、風上から道をわたっていく */
  private scraps(dir: -1 | 1, n: number): void {
    for (let i = 0; i < n; i++) {
      const z = -rnd(1, 26)
      this.at.set(-dir * rnd(2.6, 6.5), rnd(0.3, 2.6), z)
      this.bits.add(i % 3 === 0 ? 'b_letter' : 'd_leaves', this.at, {
        v: [dir * rnd(5, 8.5), rnd(0.2, 1.4), rnd(-7, -3)],
        g: rnd(0.4, 1.2),
        life: rnd(1.2, 2),
        spin: dir * rnd(5, 11),
        k: i % 3 === 0 ? rnd(1, 1.7) : rnd(0.2, 0.36),
      })
    }
  }

  private bang(e: Extract<SimEvent, { type: 'hit' }>, sim: Sim): void {
    const snow = e.kind === 'yuki'
    if (e.kind === 'tram')
      this.tramDir = Math.sign(
        sim.course.obstacles.find((o) => o.id === e.id)?.move?.v ?? 0,
      )
    else this.knocked.set(e.id, { t: 0, dir: -e.dir, x: snow ? sim.x : e.x, snow })
    this.shake = 1
    this.shift = 3
    const hx = e.kind === 'tram' ? sim.x - 0.3 : (e.x + sim.x) / 2
    this.at.set(hx, 0.75, 0.25)
    this.bits.add('fx_burst', this.at, {
      life: 0.2,
      k: 1.4,
      grow: 4.5,
      roll: rnd(-0.5, 0.5),
      stay: true,
    })
    if (this.wet) this.spurt(6, hx, 0.12, 0.1, 0, 2.4, 0.9)
    for (let i = 0; i < 3 && !this.wet; i++) {
      this.at.set(hx + rnd(-0.4, 0.4), 0.1, 0.1)
      this.bits.add(dust(i), this.at, {
        v: [rnd(-1, 1), rnd(0.3, 0.9), 0],
        life: rnd(0.4, 0.6),
        k: 0.6,
        grow: 1.4,
      })
    }
    this.spill(e.id, e.x, 9, 0, sim.speed)
    const v = new Vector3()
    const w = new Vector3()
    // せいろは、跳ねた猫の足の下から、横へ抜ける
    const lost = this.tower.take(e.lost)
    if (lost.length) this.cat.startle(lost.reduce((h, p) => h + p.h, 0))
    for (const p of lost) {
      v.set(-e.dir * rnd(2.2, 4.2), rnd(0.2, 1.2), -sim.speed * 0.45 + rnd(0, 1))
      w.set(rnd(-6, 6), rnd(-4, 4), e.dir * rnd(4, 10))
      this.debris.add(p, v, w)
    }
    this.tower.rattle(1)
  }

  /** 物の中身が、飛び散る */
  private spill(id: number, x: number, most = 9, dir = 0, speed = 3): void {
    for (const [s, k] of (SPILL[this.scene.cast.get(id) ?? ''] ?? []).slice(0, most)) {
      this.at.set(x + rnd(-0.3, 0.3), rnd(0.4, 0.9), 0)
      this.bits.add(s, this.at, {
        // ぶつかったいきおいで、前へ散る
        v: [
          dir ? dir * rnd(0.8, 3.4) : rnd(-2.4, 2.4),
          rnd(2, 3.8),
          rnd(-speed, speed * 0.1),
        ],
        g: 9.8,
        life: 2.4,
        spin: rnd(-9, 9),
        lands: true,
        k,
      })
    }
  }

  /** 塔が崩れる。せいろは物理で、丼とそばは紙で飛び散る */
  private crash(sim: Sim): void {
    this.fallT = 0
    this.fallDir = sim.report?.dir ?? 1
    this.shift = 2.4
    // 電車は壁と同じ。自転車はその場で止まり、積み荷は、電車の進むほうへ引きずられる
    const tram = sim.report?.kind === 'tram'
    const pull = tram ? this.tramDir : 0
    this.slidV = tram ? 0 : sim.speed * 0.5
    this.fallX = this.path.at(0, sim.x, this.pt).x
    const d = this.fallDir
    const all = this.tower.take(999)
    const v = new Vector3()
    const w = new Vector3()
    const base = this.rider.palm.y
    this.fallTall = clamp((this.tower.top.y - base - 1.9) / 2, 0, 1)
    all.forEach((p, i) => {
      const h = Math.max(0, p.at.y - base)
      // 上のせいろほど、大きく振られている。横より、前へ散る (画面からこぼれないように)
      v.set(
        sim.vx * 0.2 + d * (0.35 + h * rnd(0.5, 0.95)) + rnd(-0.35, 0.35),
        rnd(0.2, 1.2) - h * 0.1,
        tram ? rnd(-2.2, -0.3) : -sim.speed * rnd(0.2, 0.56) + rnd(-0.4, 0.4),
      )
      v.x += pull * rnd(TRAM.drag[0], TRAM.drag[1])
      w.set(rnd(-4, 4), rnd(-3, 3), -d * rnd(1.5, 6))
      this.debris.add(p, v, w)
      if (i % 3 === 0 && i < 36) {
        this.bits.add(['noodle_fly', 'bowl', 'noodle_fly', 'chop'][(i / 3) % 4], p.at, {
          v: [v.x + rnd(-1, 1), v.y + rnd(0.8, 2.4), v.z],
          g: 9.8,
          life: 9,
          spin: rnd(-8, 8),
          k: rnd(0.9, 1.25),
          lands: true,
        })
      }
    })
    // 盆も、いっしょに飛ぶ
    v.set(d * 0.9 + pull, 1.6, tram ? -0.6 : -sim.speed * 0.3)
    w.set(rnd(-3, 3), rnd(-2, 2), -d * 5)
    this.debris.add(this.tower.tray, v, w)
    this.catFrom.copy(this.tower.top)
  }

  /** 進んだ距離。転んだあとは、すべった分を足す */
  private dist(sim: Sim): number {
    return sim.dist + this.slid
  }

  update(dt: number, sim: Sim): void {
    this.time += dt
    const falling = this.fallT >= 0
    const wasT = this.fallT
    if (falling) this.fallT += dt
    // 崩れ始めだけ、時間がゆっくり
    const g = dt * (falling ? (this.fallT < CRASH.slow ? CRASH.slowScale : 1) : sim.scale)
    if (falling) {
      this.slidV *= Math.exp(-3.6 * g)
      this.slid += this.slidV * g
    }
    const dist = this.dist(sim)
    const drift = g > 1e-6 ? (dist - this.lastDist) / g : 0
    this.lastDist = dist
    shared.uTime.value = this.time
    shared.uDist.value = dist
    this.riseT += dt
    const open = clamp(this.riseT / this.riseSpan, 0, 1)
    const front = open * open * (3 - 2 * open) * 62 - 10
    shared.uRise.value.set(front, front + 22)
    shared.uFar.value = 48 * smooth(0.4, 1.5, this.riseT / this.riseSpan)
    this.wind = ease(this.wind, this.windOf(sim), 5, dt)
    shared.uWind.value = this.wind
    this.path.update(dist)
    // 自転車
    const speed = falling ? 0 : sim.phase === 'ready' ? 0 : sim.speed
    const { reeling } = sim
    // 当たったあとの、よろけ。ハンドルがふらつく
    const wob = falling ? 0 : Math.sin(this.time * 8.5) * reeling * reeling
    const still =
      !falling &&
      (this.intro > 0 ||
        sim.phase === 'ready' ||
        (sim.phase !== 'ride' && sim.speed < 1.2) ||
        (sim.leash && sim.speed < 0.3))
    this.stand = ease(this.stand, still ? 1 : 0, still ? 14 : 9, dt)
    // 時速 23 km で、1 秒に 1 回り。止まるときは、右のペダルを前の上に置いて、踏み出しを待つ
    this.crank += speed * 0.96 * g
    if (still)
      this.crank = ease(
        this.crank,
        REST + Math.ceil((this.crank - REST - 0.05) / (Math.PI * 2)) * Math.PI * 2,
        6,
        dt,
      )
    // 倒し込みは、横の速さに合わせる。加速度に合わせると、1 度寄せるたびに右左と 2 度振れて、塔の揺れが読めない
    this.lean = ease(
      this.lean,
      clamp(sim.vx * 0.034 + sim.ax * 0.0016, -0.2, 0.2) + wob * 0.1 - this.stand * 0.085,
      13,
      dt,
    )
    this.yaw = ease(this.yaw, clamp(sim.vx * 0.055, -0.3, 0.3) + wob * 0.12, 12, dt)
    const s = sim.sway.s
    this.body = ease(this.body, clamp(-s * 0.17 - this.lean * 0.5, -0.34, 0.34), 9, dt)
    // 首は、塔のてっぺんを追う
    this.head = ease(this.head, clamp(s * 0.12 - 0.02, -0.16, 0.2), 7, dt)
    this.squat = ease(this.squat, 0, 9, dt)
    const here = this.path.at(0, sim.x, this.pt)
    this.at.set(here.x, here.y, here.z)
    this.heroX = here.x
    const y0 = here.y
    const bob =
      Math.sin(this.crank * 2) * 0.012 * (1 - this.stand) +
      Math.sin(this.time * 2.1) * 0.005 * this.stand -
      this.squat * 0.022
    this.boxes.begin()
    this.quads.begin()
    this.serving(dt, sim)
    // タイヤの着いている所
    if (!falling) this.quads.base('people', here.x, 0, y0, 0, 0.045, 0, false, 1, 1, 0.26)
    const t = this.fallT
    // 渡し終えたら、乗り手は紙のように裏返って、おじぎに
    const bow =
      this.servedT < BOW.rider ? 0 : clamp((this.servedT - BOW.rider) / BOW.turn, 0, 1)
    const thrown = falling && t > CRASH.lift
    let roll = this.lean
    if (falling)
      roll +=
        this.fallDir *
        (t < CRASH.lift
          ? TOPPLE * (t / CRASH.lift) ** 2
          : TOPPLE + 0.45 * smooth(CRASH.lift, CRASH.lift + 0.24, t))
    const drop = smooth(CRASH.lift + 0.1, CRASH.lift + 0.3, t)
    if (thrown) {
      // 倒れながら、横だおしの絵のある所まで、すべっていく
      const away = smooth(CRASH.lift, CRASH.lift + 0.24, t)
      this.at.x += (this.dazeX - this.fallDir * DOWN.x - this.at.x) * away
      this.at.z += DOWN.z * away
    }
    this.rider.update(
      this.at,
      {
        lean: roll,
        yaw: this.yaw,
        body: falling ? this.fallDir * 0.2 : this.body,
        head: this.head,
        crank: this.crank,
        handY: -this.squat * 0.034,
        handX: clamp(s * 0.04, -0.06, 0.06),
        bob,
        time: this.time,
        flap: clamp(speed / 7, 0.12, 1) + Math.min(0.8, Math.abs(this.wind) * 0.4),
        face:
          falling || sim.crit || reeling > 0.7
            ? 'panic'
            : this.cat.saveT < 1.3
              ? 'phew'
              : 'up',
        stand: this.stand,
        turn: falling ? Math.min(drop, 0.5) * Math.PI : 0,
        off: bow > 0 ? [OFF.x * bow, bow * Math.PI] : undefined,
        alone: thrown || bow > 0.5,
        none: falling && drop > 0.5,
      },
      y0,
    )
    if (!falling) {
      // 塔の見た目の傾き。枚数が少ないうちは大きく、多いほど小さい角度で同じ危なさ
      const tip = 0.5 - 0.004 * Math.min(40, sim.n)
      this.tower.held = Math.max(0, Math.cos(bow * Math.PI))
      this.tower.update(
        dt,
        this.rider.palm,
        s * tip,
        sim.sway.s2 * 0.35,
        0,
        this.yaw,
        y0,
        sim.mess,
      )
    }
    this.client(dt, sim, dist)
    if (falling) this.tumble(sim, y0, wasT, drop)
    else if (this.servedT >= 0) this.dismount(bow, y0)
    else {
      this.catFrom.copy(this.tower.top)
      this.cat.update(
        dt,
        sim,
        this.tower,
        this.quads,
        y0,
        sim.phase === 'deliver' && this.glad,
      )
    }
    this.debris.ground = this.floor
    if (this.debris.list.length) this.debris.step(g, drift)
    this.debris.draw(this.boxes)
    this.bits.step(g, drift, this.floor, (b, y) => this.bit(b, y))
    this.boxes.end()
    this.objects(g, dt, dist)
    this.quads.end()
    this.cameraTo(dt, sim)
    this.backdrop(dt, drift * g)
    const pr = this.stage.print.uniforms
    this.shift = ease(this.shift, 0, 9, dt)
    // 紙の上の長さなので、画面の細かさに合わせる
    const fine = this.stage.size.y / 844
    pr.uShift.value.set((this.shift + 0.5) * fine, this.shift * 0.35 * fine)
    const crit = sim.crit && !falling
    pr.uDanger.value = ease(pr.uDanger.value, crit ? 0.85 : 0, crit ? 14 : 7, dt)
    const f = this.tmp.copy(this.tower.top).project(this.stage.camera)
    pr.uFocusAt.value.set(
      ease(pr.uFocusAt.value.x, f.x * 0.5 + 0.5, 10, dt),
      ease(pr.uFocusAt.value.y, f.y * 0.5 + 0.44, 10, dt),
    )
    this.spine(falling)
  }

  /** 道の高さ */
  private readonly floor = (x: number, z: number): number =>
    this.path.at(-z, x, this.under).y
  private readonly under: PathPoint = { x: 0, y: 0, z: 0, yaw: 0 }

  /** 川べりで、左を向く分 (rad) */
  private camTurn = 0
  /** 乗り手のいる所 (道が曲がった分も入れて) */
  private heroX = 0
  /** 主役の背骨を、画面の上に引く。ここに掛かる手前の紙は、透ける */
  private spine(falling: boolean): void {
    const { camera, size } = this.stage
    const px = (v: Vector3) =>
      v.project(camera).set((v.x * 0.5 + 0.5) * size.x, (v.y * 0.5 + 0.5) * size.y, 0)
    const x = falling ? this.dazeX : this.heroX
    const y = this.path.at(0, 0, this.pt).y
    const foot = px(this.tmp.set(x, y + 0.5, 0)).clone()
    const wide = px(this.tmp.set(x + (falling ? 1.1 : 0.62), y + 0.5, 0)).x - foot.x
    if (falling) px(this.tmp.set(x, y + 1.5, 0))
    else px(this.tmp.copy(this.tower.top).setY(this.tower.top.y + 0.2))
    shared.uHero.value.set(foot.x, foot.y, this.tmp.x, this.tmp.y)
    shared.uHeroR.value = wide
  }

  /** 風は、塔に届く前から、木とのぼりに見える。予告が出たらなびき始め、届くころに、いちばん強い */
  private windOf(sim: Sim): number {
    if (this.fallT > 0.4) return 0
    let w = 0
    const lead = 6 + WIND.warn * Math.max(4, sim.spec.speed)
    for (const z of sim.course.zones) {
      if (z.type !== 'wind' || !z.dir) continue
      const e = Math.min(
        clamp((sim.dist - z.z0 + lead) / (lead * 0.5), 0, 1),
        clamp((z.z1 + 8 - sim.dist) / 9, 0, 1),
      )
      w += z.dir * (0.9 + z.push) * (z.gust ? 1.1 : 0.9) * smooth(0, 1, e)
    }
    return w
  }

  private backdrop(dt: number, moved: number): void {
    const { stage } = this
    this.sky.update(stage, this.path.nowYaw * 1.6)
    const hz = this.sky.horizon
    this.far?.update(stage, hz, this.path.nowYaw, this.camX)
    this.clouds?.update(stage, hz, this.path.nowYaw, this.time)
    this.weather?.update(stage, moved)
    this.bell?.far(stage, hz, this.path.nowYaw, dt, this.lastDist)
    const turn = stage.camera.rotation.y
    for (const w of this.waves) w.aim(turn)
    if (this.light) {
      const sun = shared.uSun.value
      const at =
        (skyAt(this.light, stage.portrait)[0] * Math.PI) / 180 -
        this.path.nowYaw * (this.light.slide ?? 1) -
        turn
      const len = sun.length()
      sun.set(-Math.sin(at) * len, Math.cos(at) * len)
    }
    this.gusts.update(dt, this.wind, !stage.portrait)
  }

  private bit(b: Bit, ground: number): void {
    const sp = sprite(b.s)
    const left = b.life - b.t
    const k = b.k * Math.min(1, left / 0.12) * Math.min(1, b.t / 0.04 + 0.35)
    // 落ち着くまでの 0.14 秒で、箸や麺は道に寝て、椀や蜜柑は、いちばん近い向きに起きる
    const rest = b.flat ? smooth(0, 0.14, b.t - b.downT) : 0
    if (b.flat && LIES.has(b.s)) {
      const a = Math.PI / 2 + (0.16 - Math.PI / 2) * rest
      this.quads.lay(b.s, b.p.x, b.p.z, a, this.floor, { k, roll: b.roll })
      return
    }
    const up = Math.round(b.roll / (Math.PI * 2)) * Math.PI * 2
    const roll = b.roll + (up - b.roll) * rest
    // 斜めの紙は、角が下へ出る分だけ、浮かせておく
    const tall =
      b.lands && b.s !== 'fx_burst'
        ? (Math.abs(sp.w * Math.sin(roll)) + Math.abs(sp.h * Math.cos(roll))) * k * 0.5
        : 0
    if (b.flat)
      this.quads.center(b.s, b.p.x, b.p.y + tall, b.p.z, ground, {
        k,
        roll,
        shadow: sp.h < 0.3,
      })
    else
      this.quads.center(
        b.s,
        b.p.x,
        // 土けむりは、裾が道にめりこむと、一直線に切れて見える。いつも、道の上に乗せておく
        LOW.test(b.s) ? Math.max(b.p.y, ground + sp.h * k * 0.48) : b.p.y + tall,
        b.p.z,
        ground,
        {
          k,
          roll: b.roll,
          flip: b.flip,
          glow: LIT.has(b.s) ? 2 : 0,
          sx:
            b.s === 'b_letter' || b.s === 'd_leaves'
              ? 0.35 + 0.65 * Math.abs(Math.cos(b.t * 9 + b.roll))
              : 1,
        },
      )
  }

  /** 渡し終えた。乗り手は、降りながら紙のように裏返って、頭をかいて、おじぎ。猫は、盆から荷台へ跳ぶ */
  private dismount(bow: number, y0: number): void {
    const sorry = this.mood === 'short'
    if (bow > 0.5) {
      // 足りなかったら、膝に手をついて深く。二度、三度と頭を下げる
      const dip = sorry ? Math.max(0, Math.sin(this.time * 4.4)) ** 2 * 0.035 : 0
      this.quads.stand(
        sorry ? 'rider_sorry' : 'rider_bow',
        this.at.x - OFF.x * bow,
        y0,
        0.1,
        y0,
        {
          turn: (1 - bow) * Math.PI,
          sy: 1 - dip + (sorry ? 0 : Math.sin(this.time * 5) * 0.008),
          sx: 1 + dip * 0.5,
        },
      )
    }
    const u = clamp(this.servedT / OFF.hop, 0, 1)
    const to = this.tmp.set(this.at.x - 0.075, y0 + 0.93, 0.12)
    if (u < 1) {
      const p = this.at.copy(this.catFrom).lerp(to, u)
      p.y += Math.sin(u * Math.PI) * 0.26
      this.quads.stand('cat_fly', p.x, p.y, p.z, y0, {
        roll: Math.sin(u * Math.PI) * 0.22,
        k: 1 - 0.08 * u,
      })
      return
    }
    const land = clamp((this.servedT - OFF.hop) / 0.2, 0, 1)
    const hop = this.glad && land === 1 ? Math.max(0, Math.sin(this.time * 6)) * 0.035 : 0
    this.quads.stand(
      this.glad ? 'cat_cheer' : sorry ? 'cat_worry' : 'cat_sit',
      to.x,
      to.y + hop,
      to.z,
      y0,
      { k: 0.92, sy: 0.74 + 0.26 * land + Math.sin(land * Math.PI) * 0.14 },
    )
  }

  private readonly catFrom = new Vector3()

  /** 積み荷を、みんな置き終えたか */
  private serving(dt: number, sim: Sim): void {
    const l = this.serve.list
    if (sim.phase !== 'deliver' && sim.phase !== 'clear') this.servedT = -1
    else if (this.servedT >= 0) this.servedT += dt
    else if (sim.n === 0 && l.length && l.every((d) => d.t >= 1)) this.servedT = 0
  }

  /** 客が喜んでいる */
  private get glad(): boolean {
    return this.mood === 'ok' || this.mood === 'feast'
  }

  /** お届け先。最後の 1 枚が置かれると、くるりと裏返って、喜ぶ姿になる */
  /** しゃべる客の、頭のてっぺん */
  readonly voice = new Vector3()

  private client(dt: number, sim: Sim, dist: number): void {
    const d = sim.spec.length + 6.6 - dist
    if (d > 88) return
    const turn = this.glad ? clamp((this.servedT - BOW.guest) / BOW.turn, 0, 1) : 0
    const ok = turn > 0.5
    // ぜんぜん足りないときは、首を横にふる。もう少しのときは、うなずく
    const said = this.servedT > BOW.guest
    const no = this.mood === 'short' && said ? Math.sin(this.time * 11) * 0.02 : 0
    const name = `client${sim.leg}${ok ? '_ok' : ''}`
    // 大盛りなら、もっと跳ねて、頭の上にハートと湯気
    const feast = ok && this.mood === 'feast'
    if (
      feast &&
      this.servedT < 2.4 &&
      Math.floor(this.servedT * 9) !== Math.floor((this.servedT - dt) * 9)
    ) {
      const p = this.path.at(d - 0.3, GUEST_X + rnd(-2.1, 2.1), this.pt)
      this.tmp.set(p.x, p.y + rnd(1.9, 2.5), p.z)
      this.bits.add(rnd(0, 1) < 0.6 ? 'fx_heart' : 'fx_steam', this.tmp, {
        v: [rnd(-0.25, 0.25), rnd(0.7, 1.2), 0],
        life: rnd(0.8, 1.2),
        k: rnd(0.7, 1.05),
        roll: rnd(-0.25, 0.25),
        stay: true,
      })
    }
    const joy = ok
      ? Math.abs(Math.sin(this.time * (feast ? 8.5 : 7))) * (feast ? 0.09 : 0.05)
      : this.mood === 'near' && said
        ? Math.sin(this.time * 5) * 0.015
        : 0
    const spot = this.path.at(d, GUEST_X, this.pt)
    const { yaw } = spot
    const { k, voice, bench } = GUEST[sim.leg]
    this.voice.set(spot.x, spot.y + sprite(name).h * k * voice, spot.z)
    if (bench)
      this.quads.card(this.path, `bench${sim.leg}`, d - 0.5, GUEST_X, { glow: 1.7 })
    this.quads.card(this.path, name, d, GUEST_X, {
      k,
      // 客は、店の灯りの中にいる。夜の色を、そのまま掛けない
      glow: 1.8,
      turn: (ok ? 1 - turn : turn) * Math.PI,
      sy: 1 + joy,
      roll: no,
    })
    if (this.serve.list.length) {
      const f = this.path.at(d - 1.15, GUEST_X, this.pt)
      const { x, y, z } = f
      for (const p of this.serve.piles)
        this.quads.base(
          'people',
          x + p * Math.cos(yaw),
          z + p * Math.sin(yaw) + 0.05,
          y,
          yaw,
          0.24,
          0,
          false,
          1,
          1,
          0.3,
        )
      this.serve.update(dt, this.tmp.set(f.x, f.y, f.z).clone(), yaw, this.boxes, (i) =>
        this.cue('serve', i, 0),
      )
    }
  }

  /** 尻もちをつく所。投げ出された側の、道の上 */
  private get dazeX(): number {
    return clamp(this.fallX + this.fallDir * 0.5, -1.5, 1.5)
  }

  /** 投げ出されて、尻もちをつき、目を回す */
  private tumble(sim: Sim, ground: number, was: number, drop: number): void {
    const { quads: q, fallT: T, fallDir: D, dazeX: x } = this
    const fx = this.path.at(0, sim.x, this.pt).x
    // 自転車は、倒れながら裏返って、横だおしの絵になる
    if (drop > 0.5) {
      const land = clamp((T - CRASH.lift - 0.28) / 0.2, 0, 1)
      const hop = Math.sin(land * Math.PI) * 0.09
      const bx = x - D * DOWN.x
      // 坂では、奥ほど高い。乗り手と同じ高さに置くと、車輪の下が道に切られる
      const under = this.floor(bx, DOWN.z)
      q.base('cast', bx, DOWN.z + 0.04, under, 0, 0.62, 1 - land, false, 1, 1, 0.16)
      q.stand('bike_down', bx, under + hop, DOWN.z, under, {
        flip: D < 0,
        turn: (1 - drop) * Math.PI,
        roll: D * (1 - land) * 0.22,
      })
    }
    if (was < CRASH.lift && T >= CRASH.lift) {
      this.at.set(fx + D * 0.3, ground + 0.7, 0.1)
      this.bits.add('zori', this.at, {
        v: [-D * 1.5, 4.4, -1.6],
        g: 9.8,
        life: 9,
        spin: -D * 12,
        k: 1.05,
        lands: true,
        stay: true,
      })
    }
    if (T >= CRASH.lift && T < CRASH.swap) {
      // 自転車ごと傾いた、その姿勢と位置から、宙へ。絵の人は、はじめから 0.6 rad ほど傾けて描いてある
      const u = (T - CRASH.lift) / (CRASH.swap - CRASH.lift)
      const sx = fx + D * Math.sin(TOPPLE) * 1.2
      const sy = Math.cos(TOPPLE) * 1.2
      q.center(
        'rider_tumble',
        sx + (x - sx) * u,
        ground + sy + (0.7 - sy) * u + Math.sin(u * Math.PI) * 0.46,
        0.03 - 0.28 * u,
        ground,
        { flip: D < 0, roll: D * (u * 0.62 - 0.02) },
      )
    }
    this.fly(ground)
    if (was < CRASH.swap && T >= CRASH.swap) this.thud(x, ground)
    if (was < CRASH.gashan && T >= CRASH.gashan) {
      this.shake = 1.6
      this.shift = 3.4
      this.cue('crash', 1, 0)
    }
    const t = T - CRASH.swap
    if (t < 0) return
    const k = Math.min(1, t / 0.2)
    const pop = 1 - Math.pow(1 - k, 3)
    const land = T - CRASH.cat
    const dip = land > 0 && land < 0.25 ? Math.sin((land / 0.25) * Math.PI) * 0.07 : 0
    // 尻と足の着いている所。影が足より手前に出ると、宙に座って見える
    const seat = this.floor(x, SEAT)
    q.base('cast', x, SEAT - 0.16, seat, 0, 0.5 * pop, 0, false, 1, 1, 0.2)
    q.stand('rider_fall', x, seat, SEAT, seat, {
      k: 0.8 + 0.2 * pop,
      sy: 0.72 + 0.28 * pop + Math.sin(k * Math.PI) * 0.16 - dip,
      sx: 1.2 - 0.2 * pop,
    })
    // 頭のまわりの星。猫の体のうしろを回る
    if (t > 0.3) {
      const a = this.time * 2.6
      q.stand(
        'fx_stars',
        x + Math.sin(a) * 0.12,
        seat + 1.02 + Math.cos(a * 1.4) * 0.03,
        SEAT + 0.02,
        seat,
        { roll: Math.sin(a) * 0.2, k: 0.9, glow: 2 },
      )
    }
  }

  /** 塔が崩れたら、猫は宙へ跳んで、尻もちをついた人の頭に着く */
  private fly(ground: number): void {
    const q = this.quads
    const u = clamp((this.fallT - 0.08) / (CRASH.cat - 0.08), 0, 1)
    const to = this.tmp.set(this.dazeX, this.floor(this.dazeX, SEAT) + 0.98, SEAT + 0.04)
    if (u < 1) {
      const p = this.at.copy(this.catFrom).lerp(to, u)
      p.y += Math.sin(u * Math.PI) * (0.9 + this.catFrom.y * 0.12)
      q.stand('cat_fly', p.x, p.y, p.z, ground, {
        roll: Math.sin(u * 5) * 0.4 * this.fallDir,
        k: 1.15,
      })
      return
    }
    const land = clamp((this.fallT - CRASH.cat) / 0.2, 0, 1)
    q.stand('cat_sit', to.x + 0.02, to.y, to.z + 0.02, ground, {
      sy: 0.72 + 0.28 * land + Math.sin(land * Math.PI) * 0.16,
    })
  }

  /** 尻もち。土煙が、絵の入れ替わりを隠す */
  private thud(x: number, ground: number): void {
    this.shake = 0.8
    this.shift = 2.6
    if (this.wet) {
      // 水たまりに尻もち。大きな水柱が、うしろに 1 つ。手前へは、とがった水が左右に
      this.tmp.set(x + this.fallDir * 0.1, ground, -0.62)
      this.bits.add('fx_crown', this.tmp, {
        life: 0.5,
        k: 0.62,
        grow: 1.5,
        flip: this.fallDir < 0,
        stay: true,
      })
      this.spurt(12, x, ground + 0.12, 0.05, 0, 3.4, 1.35)
    }
    for (let i = 0; i < 4 && !this.wet; i++) {
      this.tmp.set(x + (i - 1.5) * 0.34, ground + rnd(0.12, 0.4), -0.1 + i * 0.03)
      this.bits.add(dust(i), this.tmp, {
        v: [(i - 1.5) * 1.3, rnd(0.2, 0.7), 0],
        life: rnd(0.3, 0.42),
        k: rnd(1.5, 2),
        grow: 1.6,
        stay: true,
      })
    }
    for (let i = 0; i < 8 && !this.wet; i++) {
      const s = i % 2 ? 1 : -1
      this.tmp.set(x + s * rnd(0.3, 1), ground + 0.1, rnd(-0.5, 0.35))
      this.bits.add(dust(i), this.tmp, {
        v: [s * rnd(0.9, 2.4), rnd(0.3, 1.1), 0],
        life: rnd(0.4, 0.75),
        k: rnd(0.4, 0.75),
        grow: 0.8,
        stay: true,
      })
    }
    for (let i = 0; i < 8; i++) {
      this.tmp.set(x + rnd(-0.7, 0.7), ground + rnd(0.3, 0.8), rnd(-0.6, 0.2))
      this.bits.add(['bowl_l', 'bowl_r', 'shard', 'lid'][i % 4], this.tmp, {
        v: [rnd(-3, 3), rnd(2, 4.4), rnd(-2.4, 0.6)],
        g: 9.8,
        life: 9,
        spin: rnd(-10, 10),
        k: rnd(0.9, 1.2),
        lands: true,
        stay: true,
      })
    }
    this.tmp.set(x + this.fallDir * 0.78, ground, 0.12)
    this.bits.add('noodle_heap', this.tmp, { life: 9, k: 1.2, lands: true, stay: true })
  }

  private objects(dt: number, real: number, dist: number): void {
    const far = 84
    const { path, quads: q } = this
    const { course, leg } = this.sim!
    for (const k of this.knocked.values()) if (k.snow) k.t += real
    this.bell?.draw(
      q,
      path,
      dist,
      this.time,
      this.bits,
      (id) => this.knocked.get(id),
      this.fallT,
    )
    for (const o of course.obstacles) {
      if (o.kind === 'yuki') continue
      const hit = this.knocked.get(o.id)
      const d = (hit ? (hit.z ??= obstacleZ(o, dist)) : obstacleZ(o, dist)) - dist
      if (d < -8 || d > far) continue
      this.obstacle(o, d, dist, dt, real)
    }
    for (const p of course.pickups) {
      const d = p.z - dist
      if (d < -8 || d > far) continue
      const t = this.gone.get(p.id)
      if (t !== undefined) this.gone.set(p.id, t + real)
      // 渡す瞬間に、くるりと裏返って、両手を上げる
      const turn = t === undefined ? 0 : clamp((t - 0.02) / 0.13, 0, 1)
      const up = turn > 0.5
      const wave = t === undefined ? 1 : smooth(0.45, 0.7, t)
      const heave = t === undefined ? 0 : Math.sin(clamp(t / 0.34, 0, 1) * Math.PI)
      const hop = hopOf(this.time + (p.z % 3)) * HOP * wave + heave * 0.12
      const x = p.side * (ROAD.half + 0.62)
      const g = giver(p)
      // カメラのすぐ前を通っても、網点では消さない。顔が欠けると、虫食いに見える
      q.card(path, up ? `${g}_up` : g, d, x, {
        lift: hop,
        flip: p.side < 0,
        turn: (up ? 1 - turn : turn) * Math.PI,
        yaw: p.side * 0.25,
        k: 1.06,
        sy: 1 + heave * 0.08,
      })
      const lure = this.lure.has(p.id)
      // 札は、通りすぎたら、しぼむ。画面のすぐ手前まで来ると、画面をふさぐ
      const shown = clamp((d + 0.3) / 0.8, 0, 1)
      if (!up && turn === 0 && shown > 0) {
        const s = (1 + Math.sin(this.time * 7 + p.z) * 0.05) * shown
        const leap = lure ? Math.abs(Math.sin(this.time * 6.5)) * 0.3 : 0
        q.card(path, `tag${p.count}`, d + 0.02, x, {
          lift: 1.98 + hop + leap,
          k:
            s *
            (p.count > 3 ? 1.25 : 1) *
            (lure ? 1 + 0.55 * clamp((d - 2) / 6, 0, 1) : 1),
          roll: Math.sin(this.time * 3 + p.z) * 0.08,
          glow: 2,
          tab: null,
        })
      }
      if (lure && d > -1) {
        const beat = (this.time * 1.6) % 1
        q.card(path, 'd_ring', d + 0.6, p.side * (ROAD.half - 0.5), {
          tip: Math.PI / 2 - 0.02,
          lift: 0.02,
          k: t === undefined ? 1 + 0.12 * Math.sin(beat * Math.PI) : 1 + t * 1.4,
          tab: null,
          shadow: false,
        })
      }
    }
    for (const b of this.scene.people) {
      const d = b.z - dist
      if (d < -6 || d > far) continue
      // 近づくと、くるりと裏返って、驚いた姿になる
      const near = clamp((13 - d) / 3, 0, 1)
      const up = near > 0.5
      // 路肩へ飛びこむと、跳びのく
      const side = Math.sign(b.x)
      const flee = smooth(1.9, 2.9, this.sim!.x * side) * clamp((9 - d) / 5, 0, 1)
      const hop = up ? hopOf(this.time + b.hop) * HOP : 0
      q.card(path, up && hasSprite(b.up) ? b.up : b.s, d, b.x + side * flee * 1.4, {
        thin: true,
        turn: (up ? 1 - near : near) * Math.PI,
        lift: hop,
        flip: b.flip,
      })
    }
    // 前に落とした所
    const { stake } = this
    if (stake && stake.leg === leg) {
      const d = stake.z - dist
      // 縦長の画面では、向こう側の歩道は見えない。近づいたら、自転車のいる側に立てる。渡す人とは重ねない
      if (d > 36) stake.side = 0
      else if (!stake.side && this.sim) {
        const side = this.sim.x < 0 ? -1 : 1
        stake.side = this.sim.course.pickups.some(
          (p) => p.side === side && Math.abs(p.z - stake.z) < 4,
        )
          ? (-side as -1 | 1)
          : side
      }
      if (stake.side && d > -6 && (this.fallT < 0 || d > 3))
        q.card(path, 'stake', d, stake.side * (ROAD.half + 0.62), {
          roll: Math.sin(this.time * 1.3) * 0.015,
        })
    }
  }

  /** いまの計算。描くあいだだけ使う */
  sim: Sim | null = null

  private obstacle(
    o: Obstacle,
    ahead: number,
    dist: number,
    dt: number,
    real: number,
  ): void {
    const { path, quads: q } = this
    // 電車は、線路の手前のレールに車輪を乗せる (レールは、線路の中心から ±0.66 m)
    let d = o.kind === 'tram' ? ahead - 0.64 : ahead
    // 電車は、人をはねても止まらない。散らばる物のうしろを、そのまま走りぬける
    const past = o.kind === 'tram' && this.fallT >= 0 && d > -0.3
    if (past) d = Math.max(d, d + (TRAM.back - d) * smooth(0, 0.12, this.fallT))
    const x = obstacleX(
      o,
      past ? dist + (TRAM.speed / Math.abs(o.move!.v)) * this.fallT : dist,
    )
    const knocked = this.knocked.get(o.id)
    const name = this.scene.cast.get(o.id)
    if (!name) return
    const gone = (dist - o.z) * 0.8
    const thin = SHEER.has(o.kind)
    const glow =
      o.kind === 'stall' || o.kind === 'taxi' || o.kind === 'tram' || o.kind === 'geta'
        ? 1
        : 0
    // 転んだら、主役より手前の物は、すっと縮んで場所をあける
    // すぐうしろの物も。猫の帽子や、頭から生えた傘に見える
    const T = this.fallT
    const behind = !knocked && d < 4.8 && Math.abs(x - this.dazeX) < 1.1
    const k =
      T < 0 || past || (d > 1.7 && !behind)
        ? 1
        : 1 - clamp((T - (d > 1.7 ? 0.5 : 0.06)) / 0.16, 0, 1)
    if (k <= 0) return
    // 転んだ人を見て、道にいる人も、近い人から、くるりと驚く
    const shock =
      T > 0 && !knocked && ALIVE.has(o.kind) && hasSprite(`${name}_up`)
        ? clamp((T - CRASH.swap - Math.max(0, d) * 0.03) / 0.2, 0, 1)
        : 0
    if (shock > 0.5) {
      q.card(path, `${name}_up`, d, x, {
        thin,
        turn: (1 - shock) * Math.PI,
        lift: hopOf(this.time + (o.id % 5) * 0.09) * HOP * (T < 2.2 ? 1 : 0),
        k,
      })
      return
    }
    if (!knocked) {
      if (o.kind === 'barrel' && o.move) {
        // 樽は、進んだ分だけ転がる
        q.card(path, name, d, x, {
          thin,
          roll: (x - o.move.from) / 0.44,
          flip: o.move.v > 0,
          k,
          tab: false,
        })
        return
      }
      if (o.run && PACED.has(o.kind)) {
        // 道に沿って歩く人と、坂を転がる樽。進んだ長さで、コマが替わる
        const gone = -o.run * dist + (o.id % 7) * 0.31
        const beat =
          o.kind === 'barrel'
            ? Math.abs(Math.sin(gone * 2.6)) * 0.03 - 0.06
            : Math.abs(Math.sin((gone / 0.62) * Math.PI)) * 0.035
        const w = o.weave
        const veer = w ? Math.cos(((o.z - dist) / w.len) * Math.PI * 2 + w.ph) : 0
        q.card(path, paceOf(o.kind, name, o.run < 0, gone), d, x, {
          thin,
          turn: shock * Math.PI,
          lift: beat,
          roll: veer * 0.1,
          // 転がる物に、紙の台は付けない
          tab: o.kind !== 'barrel',
          k,
        })
        return
      }
      const calm = o.kind === 'umbrella' || o.kind === 'pilgrim' || o.kind === 'drunk'
      // 走る犬と子ども、千鳥足の人は、足を開いた絵と閉じた絵が入れ替わる
      const pace = STRIDE[o.kind]
      const gait = !pace
        ? -1
        : o.move
          ? Math.abs(x - o.move.from) / pace
          : o.weave
            ? (x + 9) / pace
            : -1
      const other = gait >= 0 && Math.floor(gait) % 2 === 1 && hasSprite(`${name}_b`)
      const step =
        gait >= 0
          ? Math.sin((gait % 1) * Math.PI)
          : Math.abs(Math.sin(gone * (calm ? 0.5 : 1)))
      const lift =
        o.kind === 'tram'
          ? step * 0.02
          : o.kind === 'taxi'
            ? Math.abs(Math.sin(this.time * 17)) * 0.012
            : o.move || o.run
              ? step * (calm ? 0.04 : 0.08)
              : 0
      // ふらつく人は、行くほうへ体が傾く
      const w = o.weave
      const veer = w ? Math.cos(((o.z - dist) / w.len) * Math.PI * 2 + w.ph) : 0
      q.card(path, other ? `${name}_b` : name, d, x, {
        thin,
        turn: shock * Math.PI,
        lift,
        roll: w ? -veer * 0.24 : 0,
        glow,
        flip: o.move ? o.move.v > 0 : w ? veer < 0 : false,
        k,
        tab: o.kind !== 'tram' && o.kind !== 'taxi',
      })
      return
    }
    knocked.t += knocked.push ? real : dt
    const { t, dir, push } = knocked
    if (push) {
      // 乗り手は、ゆっくりの世界でも、いつもの速さで寄る。押された物は、いつも、その先にいる
      const edge = this.sim!.x + dir * (SIZE[o.kind].hw + BIKE.half + 0.1)
      knocked.x += dir * clamp((edge - knocked.x) * dir, 0, PUSH.out * real)
    }
    const flip = o.move ? o.move.v > 0 : false
    if (ALIVE.has(o.kind)) {
      // 紙のようにくるりと裏返って、ひと跳びで脇へのき、立ったまま着地する
      const u = clamp(t / 0.42, 0, 1)
      const half = clamp(t / 0.2, 0, 1)
      const up = `${name}_up`
      const both = hasSprite(up)
      const land = Math.sin(clamp((t - 0.42) / 0.16, 0, 1) * Math.PI) * 0.12
      q.card(
        path,
        both && half > 0.5 ? up : name,
        d,
        knocked.x + dir * 1.4 * (1 - (1 - u) ** 2),
        {
          thin,
          turn: both ? (half > 0.5 ? 1 - half : half) * Math.PI : u * Math.PI * 2,
          lift: Math.sin(u * Math.PI) * 0.35 + (t > 0.7 ? hopOf(t) * HOP : 0),
          sy: 1 - land,
          sx: 1 + land * 0.6,
          flip,
          glow,
          k,
        },
      )
    } else if (push || o.kind === 'barrel') {
      // くるりと 1 回転して、脇に、立ったまま着地する。丸い樽は、ぶつかったときも、倒れずにはずむ
      const u = clamp(t / PUSH.secs, 0, 1)
      const land = Math.sin(clamp((t - PUSH.secs) / 0.16, 0, 1) * Math.PI) * 0.14
      q.card(path, name, d, knocked.x + dir * PUSH.wide * (1 - (1 - u) ** 2), {
        thin,
        roll: dir * Math.PI * 2 * smooth(0, 1, u),
        lift: Math.sin(u * Math.PI) * PUSH.high,
        sy: 1 - land,
        sx: 1 + land * 0.6,
        glow,
        flip,
        k,
        // 紙の台は、足が着いてから
        tab: u >= 1,
      })
    } else this.wreck(o, name, knocked, d, real, glow, k)
  }

  /** ぶつかった物が、壊れた姿になって、乗り手の前から脇へどく */
  private wreck(
    o: Obstacle,
    name: string,
    hit: Knocked,
    d: number,
    real: number,
    glow: number,
    k: number,
  ): void {
    const { path, quads: q } = this
    const { t, dir } = hit
    const heavy = HEAVY.has(o.kind)
    const thin = SHEER.has(o.kind)
    const bust = `${name}_x`
    // 乗り手は、ゆっくりの世界でも、いつもの速さで動く。体を通り抜けないよう、いつも横をあける
    if (d > -1.2) {
      const edge = this.sim!.x + dir * (sprite(bust).w / 2 + BIKE.half + BUST.gap)
      const out = heavy ? BUST.heavy.out : PUSH.out
      hit.x += dir * clamp((edge - hit.x) * dir, 0, out * real)
    }
    if (heavy) {
      // 重い物は、前へのめって、ゆさゆさ揺れる
      const rock = Math.exp(-t * 3.6) * Math.cos(t * 15)
      const land = Math.sin(clamp((t - 0.24) / 0.16, 0, 1) * Math.PI) * 0.07
      const at = d + BUST.heavy.far * (1 - Math.exp(-t * 4.5))
      const back = this.fallT < 0 ? smooth(0.9, -1.6, at) : 0
      q.card(path, bust, at, hit.x + dir * BUST.heavy.aside * back, {
        thin,
        roll: dir * rock * (o.kind === 'taxi' ? 0.07 : 0.13),
        lift: Math.sin(clamp(t / 0.24, 0, 1) * Math.PI) * 0.16,
        sy: 1 - land,
        sx: 1 + land * 0.6,
        glow,
        k: k * (1 - BUST.heavy.shrink * back),
        tab: o.kind !== 'taxi',
      })
      return
    }
    // 軽い物は、もんどり打って飛び、落ちて 1 度はずむ
    const u = clamp(t / BUST.secs, 0, 1)
    const again = clamp((t - BUST.secs) / 0.2, 0, 1)
    const land = Math.sin(clamp((t - BUST.secs) / 0.12, 0, 1) * Math.PI) * 0.2
    const far = (BUST.throw / BUST.drag) * (1 - Math.exp(-BUST.drag * t))
    q.card(path, bust, d + far, hit.x, {
      thin,
      roll: dir * (1.5 * (1 - u) ** 1.4 - 0.12 * Math.sin(again * Math.PI)),
      lift: Math.sin(u * Math.PI) * BUST.high + Math.sin(again * Math.PI) * 0.1,
      sy: 1 - land,
      sx: 1 + land * 0.6,
      glow,
      k,
      tab: false,
    })
  }

  private cameraTo(dt: number, sim: Sim): void {
    const cam = this.stage.camera
    const falling = this.fallT >= 0
    const wide = this.stage.portrait ? 0 : 1
    const top = this.tower.top.y - this.path.at(0, 0, this.pt).y
    const give = sim.phase === 'deliver' || sim.phase === 'clear'
    // 渡しているあいだは、低くなっていく塔に、ぴったり付いていく
    // 高い塔は、てっぺんの猫まで入る所から、崩れきるまで見せる。寄るのは、そのあと
    const hold = falling && this.fallT < CRASH.slow + 0.36 * this.fallTall
    const long = hold ? this.fallTall : 0
    if (!long)
      this.camTop = ease(
        this.camTop,
        falling ? 2.2 : Math.max(2, top),
        falling ? 3 : give ? 5 : 1.6,
        dt,
      )
    const tall = Math.max(0, this.camTop - 2.3)
    let wantD = 5.0 + wide * 0.6 + tall * 0.95
    let wantH = 2.75 + tall * 0.22
    let pitch = -0.1
    // 30 枚を超えたら、もっと引いて、少し見上げる。猫が、進み具合の棒より上へ出ないように
    const over = Math.max(0, tall - 2)
    wantD += over * (wide ? 0.8 : 0.42)
    pitch += over * (wide ? 0.02 : 0.03)
    // 肩ごしに見る。真うしろからだと、高い塔が、よける物を隠してしまう。
    // 幅のない縦の画面では、塔の左の道が見える所まで、もっと右へ
    let side = falling || give ? 0 : wide ? 0.42 : 1
    // 縦の画面は、幅がない。そばをくれる人が、画面の外で待っていたら、そちらを向く
    // 川べりでは、ふだん少し左を向く。正面だけだと、川がほとんど写らない
    const river = sim.leg === 1 ? 0.05 : 0
    const turn = wide || falling || give ? 0 : this.glance(sim, river)
    if (river && turn >= river) side += 0.2
    this.camTurn = ease(this.camTurn, turn, turn < 0 ? GLANCE.k : 1.6, dt)
    let k = 2
    // 坂の町は、少し高い所から。坂のてっぺんの向こうが見えるように
    if (!falling && !give && sim.leg === 2) {
      wantH += 0.6
      pitch -= 0.055
    }
    if (falling) {
      k = 3.4
      if (!hold) {
        // 散らばったせいろを、上から見おろす
        const call = this.fallT > 2.3
        // 背の低い画面では、電話と札のすきまが狭い。もっと見おろして、乗り手をすきまへ上げる
        const squat = call && !wide ? clamp((cam.aspect - 0.5) / 0.06, 0, 1) : 0
        // 二軒目からは、「一軒目から」の札の分だけ、電話が高い所にある
        const more = call && !wide && sim.leg > 0 ? 0.05 * (1 - squat) : 0
        wantD = 4.6 + wide * 0.5 + squat * 0.9
        wantH = call ? 3.2 : 3.0
        pitch = (call ? -0.37 : -0.28) - squat * 0.1 - more
      } else {
        wantD += 1.5 * long - 0.7 * (1 - long)
        k += 2.6 * long
      }
    } else if (give) {
      // 渡し終えたら、おじぎする乗り手と、食べる客が、そろって入る所まで引く
      const after = this.servedT < 0 ? 0 : smooth(0, 0.45, this.servedT)
      // まだ高いうちは、猫が切れない所にとどまる。寄るのは、低くなってから
      const high = smooth(0.2, 1.4, tall)
      wantH = 3.0 + (wantH - 3.0) * high
      wantD = Math.max(5.9 + 0.55 * after, wantD * high)
      pitch = -0.13 + (pitch + 0.13) * high
    } else if (sim.crit) {
      wantD -= 0.5
      k = 6
    }
    // 塔が倒れかけたら、そちらへ振って、てっぺんの猫を、画面に入れておく。寄せる側の道も見える
    let pan = 2.4
    if (!wide && !falling && !give) {
      side -= (0.9 + 0.25 * tall) * smooth(0.4, 1.05, -sim.sway.s)
      side += 0.3 * smooth(0.4, 1.05, sim.sway.s)
      if (sim.crit) pan = 5
    }
    if (this.intro > 0) {
      wantD += (4.4 - wantD) * this.intro
      wantH += (1.35 - wantH) * this.intro
      pitch += (0.09 - pitch) * this.intro
      side += (0.55 - side) * this.intro
    }
    this.camD = ease(this.camD, wantD, k, dt)
    this.camH = ease(this.camH, wantH, falling ? 3.4 : 2, dt)
    this.camPitch = ease(this.camPitch, pitch, falling ? 3.4 : 2.4, dt)
    this.camSide = ease(this.camSide, side, pan, dt)
    // 転ぶ瞬間は、崩れていく塔のほうへ、さっと振る
    const early = falling ? 1 - smooth(CRASH.gashan, CRASH.cat, this.fallT) : 0
    // 盆は、左手の上にある。右へ転んだとき、乗り手といっしょに右へ振ると、塔が画面の左へ置き去りになる。
    // だから右では、はじめから、散らばるせいろと乗り手の、まん中を写す。左では、投げ出されてから
    const right = falling && this.fallDir > 0
    const both =
      early &&
      (right ? smooth(0, 0.2, this.fallT) : smooth(0.34, 0.6, this.fallT)) * early
    const chase = right
      ? 0
      : this.fallDir * (0.8 + 0.5 * this.fallTall) * smooth(0, 0.25, this.fallT) * early
    // 正方形に近い窓では、右下に出る電話が、まん中の乗り手に重なる。乗り手を左へ
    const aside =
      wide && this.fallT > CRASH.cat ? clamp((1.35 - cam.aspect) / 0.35, 0, 1) : 0
    const man = this.fallX + (this.dazeX - this.fallX) * clamp(this.fallT / 0.5, 0, 1)
    let lookX = falling
      ? man + this.fallDir * -0.1 + chase + aside
      : give
        ? this.servedT < 0
          ? -0.1
          : -0.32
        : sim.x * 0.95 - 0.06
    if (both > 0) {
      // 自転車ごと傾くと、上げた手は、足もとより 1 m も右へ出る
      const lean = Math.sin(TOPPLE * clamp(this.fallT / CRASH.lift, 0, 1) ** 2) * 1.6
      const hand = this.fallX + this.fallDir * lean
      const body = hand + (this.dazeX - hand) * smooth(CRASH.lift, CRASH.swap, this.fallT)
      // 塔が低いと、カメラが近くて、写る幅が狭い。乗り手の頭が切れる分は、乗り手のほうへ寄せる
      const half = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * this.camD
      const mid = Math.max((this.debris.midX + body) / 2, body + HEAD - half)
      lookX += (mid - this.camSide - lookX) * both
    }
    this.camX = ease(this.camX, lookX, give ? 3.4 : falling ? 7 + 9 * both : 15, dt)
    this.shake = ease(this.shake, 0, 9, dt)
    const j = CALM ? 0 : this.shake * 0.12
    const slope = this.path.pitch
    cam.position.set(
      this.camX + this.camSide + Math.sin(this.time * 71) * j,
      this.camH + Math.sin(this.time * 93) * j - slope * this.camD * 0.55,
      this.camD,
    )
    shared.uEye.value.set(
      cam.position.x - this.path.at(-this.camD, 0, this.pt).x,
      wide ? 1.1 : 0.55,
    )
    cam.rotation.set(
      this.camPitch + slope * 0.45,
      (Math.atan2(this.camSide, this.camD + 3) * 0.8 + this.camTurn) * (1 - both),
      (-this.lean * 0.12 - (falling ? 0 : clamp(sim.sway.s, -1, 1) * 0.02)) *
        (CALM ? 0.35 : 1),
      'YXZ',
    )
    cam.updateMatrixWorld()
  }

  /** つぎにそばをくれる人が、画面に入るまで、横を向く分 (rad、左が +)。だれも待っていなければ rest */
  private glance(sim: Sim, rest: number): number {
    const cam = this.stage.camera
    const { near, far, lead, most, room } = GLANCE
    const v = Math.max(5, sim.speed)
    let p: Pickup | null = null
    for (const q of sim.course.pickups) {
      const t = (q.z - sim.dist) / v
      if (!q.auto && !sim.taken.has(q.id) && t > near && t < far && (!p || q.z < p.z))
        p = q
    }
    if (!p) return rest
    const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect)
    const face = Math.atan2(this.camSide, this.camD + 3) * 0.8
    const d = p.z - sim.dist
    let over = 0
    for (const s of [d, Math.max(d - v * lead, v * near)]) {
      const at = this.path.at(s, p.side * (ROAD.half + 0.62 + room), this.pt)
      const a = Math.atan2(at.x - this.camX - this.camSide, this.camD - at.z)
      over = clamp(a * p.side - half + face * p.side, over, most)
    }
    return p.side > 0 ? -over : Math.max(rest, over)
  }

  /** 場面を変えるとき、カメラを決めた所へすぐ置く */
  settle(sim: Sim): void {
    for (let i = 0; i < 40; i++) this.cameraTo(0.1, sim)
  }
}
