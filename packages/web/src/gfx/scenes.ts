import type { Leg } from '../core/course'
import type { Omen } from '../core/omen'
import { makeRng, pick, range, type Rng } from '../core/rng'
import { sprite } from './atlas'
import type { CardSpec } from './cards'
import type { FarSpec, SkyCard } from './far'
import type { GroundSpec } from './ground'
import { repaint } from './faces'
import { LOOKS, type Look } from './look'
import { BOUGH, castOf } from './props'
import { TIDES, type Tide } from './weather'
import type { Span } from './wires'

/** 道ばたの人。自転車が近づくと、くるりと裏返って、塔を見上げる */
export interface Bystander {
  s: string
  up: string
  x: number
  z: number
  flip: boolean
  hop: number
}

export interface Water {
  z0: number
  z1: number
  left: number
  right: number
  /** 左の奥に、向こう岸の地面がある */
  shore?: boolean
}

export interface Scene {
  look: Look
  pages: string[]
  tiles: string[]
  ground: GroundSpec
  far: FarSpec[]
  sky: SkyCard[]
  weather: 'rain' | 'snow' | 'leaf' | null
  waters: Water[]
  /** 川の色 */
  tide: Tide
  cards: CardSpec[]
  people: Bystander[]
  wires: Span[]
  /** 道の上の物の絵 (番号ごと) */
  cast: Map<number, string>
}

const NO: [number, number] = [1e6, 1e6]
/**
 * 道の右の、目の高さに灯りや板のある物を立てる所 (m)。カメラは乗り手より 1 m 右にいて、
 * 乗り手が右の端へ寄ると 3 m あたりを通る。左と同じ 3.7 m に立てると、画面のまん中を横切る
 */
const NEAR_R = 4.5

class Stagehand {
  readonly cards: CardSpec[] = []
  readonly people: Bystander[] = []
  readonly wires: Span[] = []
  /** 道の上にいる人。すぐ脇に、同じ人を立たせない */
  onRoad: { s: string; z: number }[] = []
  /** 並べた店。向かいに同じ店が来ないように */
  private readonly built: { s: string; z: number }[] = []
  constructor(
    readonly rng: Rng,
    readonly L: number,
    /** 道ばたの人の多さ (倍) */
    private readonly throng = 1,
  ) {}

  /** 店の並び。舞台の袖のように、少しずつ客席 (こちら) を向く */
  row(
    side: -1 | 1,
    names: string[],
    x: number,
    o: {
      from?: number
      to?: number
      gap?: [number, number]
      yaw?: [number, number]
      y?: number
      skip?: [number, number][]
      tone?: number
      k?: number
      shadow?: boolean
      each?: (z: number) => void
    } = {},
  ): void {
    const { rng } = this
    let z = (o.from ?? -8) + (side > 0 ? 2.5 : 0)
    // 同じ店が、続けて見えないように。手前の並びは向かいも見て、いちばん離れている 3 つから選ぶ
    const row = o.shadow === false ? [] : this.built
    const near = (n: string) =>
      Math.min(999, ...row.filter((b) => b.s === n).map((b) => Math.abs(b.z - z)))
    while (z < (o.to ?? this.L + 128)) {
      const far = [...new Set(names)].sort((a, b) => near(b) - near(a))
      const s = pick(rng, far.slice(0, Math.max(1, Math.min(3, far.length - 1))))
      const g = range(rng, ...(o.gap ?? [5.0, 5.8]))
      row.push({ s, z })
      if (!o.skip?.some(([a, b]) => z > a - 5 && z < b + 5)) {
        this.cards.push({
          s,
          x: side * (x + range(rng, -0.12, 0.15)),
          y: o.y,
          z,
          yaw: side * range(rng, ...(o.yaw ?? [0.72, 0.86])),
          late: range(rng, -4, 6),
          tone: o.tone,
          k: o.k,
          shadow: o.shadow,
        })
        o.each?.(z)
      }
      z += g
    }
  }

  /** 家並みの奥に、重なって見える家。道が曲がったときに、裏ががらんと空かないように */
  back(
    side: -1 | 1,
    names: string[],
    xs: readonly number[],
    o: { y?: number; k?: number; gap?: [number, number]; skip?: [number, number][] } = {},
  ): void {
    xs.forEach((x, i) =>
      this.row(side, names, x, {
        gap: o.gap ?? [6, 8],
        yaw: [0.22 - i * 0.08, 0.42 - i * 0.12],
        y: o.y,
        k: (o.k ?? 1) + i * 0.16,
        tone: 0.9 - i * 0.07,
        skip: o.skip,
        shadow: false,
        from: 4 + i * 5,
      }),
    )
  }

  /** 電柱と電線 */
  /** 電柱と電線。skip は橋、over は道をまたぐ幕 (その綱の上を、少し張って通す) */
  poles(
    side: -1 | 1,
    x: number,
    from: number,
    step = 28,
    skip?: [number, number],
    over: { z: number; top: number }[] = [],
  ): void {
    let prev: number | null = null
    let ad = Math.floor(this.rng() * 9)
    for (let z = from; z < this.L + 128; z += step) {
      if (skip && z > skip[0] && z < skip[1]) continue
      this.cards.push({ s: 'pole', x: side * x, z, yaw: side * 0.12, late: 2 })
      // 看板は 1 本ごとに替える。9 つめは、柱にもとから付いている「質」
      ad = (ad + 4) % 9
      if (ad < 8)
        this.cards.push({
          s: `plate${ad}`,
          x: side * x + 0.2,
          y: 3.62,
          z: z - 0.08,
          yaw: side * 0.12,
          late: 2,
          shadow: false,
        })
      // 橋をまたぐ所では、電線を張らない
      if (prev !== null && !(skip && prev < skip[0] && z > skip[1]))
        // 絵の碍子の首に、ぴたりと掛ける
        for (const [dx, y] of [
          [-0.53, 7.84],
          [0.9, 7.84],
          [-0.53, 7.15],
          [0.9, 7.15],
        ]) {
          let sag = 0.5 + ((dx * 7 + y * 3) % 1) * 0.16
          for (const o of over) {
            const u = (o.z - prev) / (z - prev)
            if (u > 0 && u < 1) sag = Math.min(sag, (y - o.top - 0.1) / (4 * u * (1 - u)))
          }
          this.wires.push({
            a: [side * x + dx, y, prev - dx * Math.sin(side * 0.12)],
            b: [side * x + dx, y, z - dx * Math.sin(side * 0.12)],
            sag,
            w: 0.026,
          })
        }
      prev = z
    }
  }

  crowd(
    names: string[],
    x: [number, number],
    gap: [number, number],
    o: { skip?: [number, number][]; sides?: number[]; to?: number } = {},
  ): void {
    const { rng } = this
    for (const side of o.sides ?? [-1, 1]) {
      let z = 5 + rng() * 4
      while (z < (o.to ?? this.L + 34)) {
        // 同じ人が、いちどに 2 人見えないように。前にもうしろにも、いちばん離れている人から選ぶ
        const near = (n: string) =>
          Math.min(
            99,
            ...[...this.people, ...this.onRoad]
              .filter((p) => p.s === n)
              .map((p) => Math.abs(p.z - z)),
          )
        const far = [...names].sort((a, b) => near(b) - near(a)).slice(0, 2)
        const s = pick(rng, far)
        if (!o.skip?.some(([a, b]) => z > a && z < b))
          this.people.push({
            s,
            up: `${s}_up`,
            x: side * range(rng, ...x),
            z,
            flip: rng() < 0.5,
            hop: rng() * 6,
          })
        z += range(rng, ...gap) / this.throng
      }
    }
  }

  /** 路面に貼った、小さな絵 */
  floor(names: string[], gap: [number, number], skip?: [number, number]): void {
    const { rng } = this
    let last = ''
    for (let z = 7 + rng() * 6; z < this.L + 6; z += range(rng, ...gap)) {
      let s = pick(rng, names)
      if (s === last) s = pick(rng, names)
      last = s
      // 橋の板には、落ち葉しか載らない
      if (skip && s !== 'd_leaves' && z > skip[0] - 1 && z < skip[1] + 1) continue
      if (s === 'd_leaves') {
        // 散ったいちょう。手のひらより小さい葉が、かたまって落ちている
        const x = range(rng, -2.3, 2.3)
        for (let i = 0, n = 5 + Math.floor(rng() * 3); i < n; i++)
          this.cards.push({
            s,
            x: x + range(rng, -0.55, 0.55),
            z: z + range(rng, -0.8, 0.8),
            yaw: range(rng, -3.1, 3.1),
            sway: -2,
            shadow: false,
            k: range(rng, 0.12, 0.17),
          })
        continue
      }
      this.cards.push({
        s,
        x: range(rng, -2.1, 2.1),
        z,
        yaw: s === 'd_ken' ? 0 : range(rng, -0.7, 0.7),
        sway: -2,
        shadow: false,
        k: s === 'd_ken' ? 1.25 : 1.1,
      })
    }
  }

  /**
   * のぼり。風の向きが、遠くからでも見えるように、風の通り道へ、左右かわるがわる立てる。
   * 片側ごとに names を順に回し、向かいとは半分ずらすので、同じ文句は続かない
   */
  flags(
    names: string[],
    zones: Leg['zones'],
    o: { skip?: [number, number]; sides?: number[] } = {},
  ): void {
    const { skip, sides = [-1, 1] } = o
    const turn: Record<number, number> = { [-1]: 0, 1: names.length >> 1 }
    let i = 0
    for (const w of zones) {
      if (w.type !== 'wind') continue
      for (let z = w.z0 - 9; z < w.z1 + 8; z += 6.4) {
        const side = i++ % 2 ? 1 : -1
        if (!sides.includes(side) || (skip && z > skip[0] && z < skip[1])) continue
        if (this.people.some((p) => p.x * side > 0 && Math.abs(p.z - z) < 0.9)) z += 1.1
        const s = `nobori_${names[turn[side]++ % names.length]}`
        this.cards.push({ s, x: side * (3.45 + 0.24), z, sway: 0.085, late: 2, k: 0.95 })
      }
    }
  }

  every(
    from: number,
    step: number,
    f: (z: number, i: number) => void,
    to = this.L + 124,
  ): void {
    let i = 0
    for (let z = from; z < to; z += step) f(z, i++)
  }
}

/** 川沿いの町の、手前の岸と、向こう岸 (道の中心から) */
const BANK = -3.95
const SHORE = -32

/** 電車通りの、光る看板 */
const NEON = ['neon_bar', 'neon_pachi', 'neon_moon', 'neon_fish']
const FOLK = [
  'fish',
  'wife',
  'boy',
  'elder',
  'lady',
  'postman',
  'police',
  'girl',
  'mistress',
  'carp',
]
type Cloud = [
  s: string,
  az: number,
  el: number,
  size: number,
  drift: number,
  haze: number,
  flip?: boolean,
]
const clouds = (tone: number, ...l: Cloud[]): SkyCard[] =>
  l.map(([s, az, el, size, drift, haze, flip]) => ({
    s,
    az,
    el,
    size,
    drift,
    haze,
    flip,
    tone,
  }))

/** lap = 何周めか (0 から)。二周めは、別の刻限の町になる */
export function buildScene(leg: Leg, seed: number, lap = 0, omen?: Omen): Scene {
  const id = leg.spec.id
  const L = leg.spec.length
  const rng = makeRng(seed * 13 + id * 331 + 77)
  const cast = castOf(leg.obstacles)
  const t = new Stagehand(rng, L, omen?.crowd)
  t.onRoad = leg.obstacles.map((o) => ({ s: cast.get(o.id)!, z: o.z }))
  const look = LOOKS[id]
  const out: Scene = {
    look,
    pages: [],
    tiles: [],
    ground: {
      road: 'road',
      roadM: 3.2,
      edge: 't_gutter',
      walk: 't_walk',
      walkM: 4,
      rail: 0,
      bank: -60,
      bridge: NO,
    },
    far: [],
    sky: [],
    weather: null,
    waters: [],
    tide: TIDES.sun,
    cards: t.cards,
    people: t.people,
    wires: t.wires,
    cast,
  }

  if (id === 0) {
    /** 道をまたぐ、歳末大売出しの幕 */
    const maku: number[] = []
    for (let z = 46; z < L - 10; z += 78) maku.push(z)
    const shops = [
      'yaoya',
      'sakana',
      'sake',
      'geta',
      'toy',
      'barber',
      'photo',
      'kusuri',
    ].map((s) => 'shop_' + s)
    for (const side of [-1, 1] as const) {
      t.row(side, shops, 6.6, {
        // 左の手前は、出てきた店
        skip: side < 0 ? [[7, 15]] : [],
        each: (z) => {
          if (rng() < 0.5)
            t.cards.push({
              s: 'cherry',
              x: side * range(rng, 8.6, 10),
              z: z + 3.4,
              sway: 0.03,
              late: 4,
            })
          if (rng() < 0.22)
            t.cards.push({
              s: 'pine',
              x: side * 5.1,
              z: z + 2.6,
              yaw: side * 0.25,
              sway: 0.02,
              k: 0.8,
              late: 3,
            })
        },
      })
      t.poles(
        side,
        3.5,
        side > 0 ? 10 : 24,
        28,
        undefined,
        maku.map((z) => ({ z, top: 6.85 })),
      )
      t.back(side, shops, [15, 23], { k: 1.1, skip: side < 0 ? [[4, 26]] : [] })
    }
    t.cards.push({ s: 'shop_soba', x: -6.2, z: 12.4, yaw: -0.52, k: 1.2, late: 0 })
    // 横に広い画面では、店の左奥まで見える。空き地に見えないように、裏の家と木
    t.cards.push(
      { s: 'cherry', x: -10.6, z: 14.2, sway: 0.03, late: 0 },
      { s: 'shop_kusuri', x: -14.2, z: 16.4, yaw: -0.4, late: 0 },
      { s: 'pine', x: -18.2, z: 15.2, sway: 0.02, late: 0 },
      { s: 'shop_geta', x: -20.8, z: 19.5, yaw: -0.4, late: 0 },
      { s: 'shop_toy', x: -13.6, z: 25.5, yaw: -0.5, late: 0 },
    )
    // 店の窓口の前には、立たない。電話をとる女将に、重なる
    t.crowd(FOLK, [3.8, 4.7], [2.6, 5.6], { sides: [-1], skip: [[6, 15.5]] })
    t.crowd(FOLK, [3.8, 4.7], [2.6, 5.6], { sides: [1] })
    t.floor(['d_ken', 'd_manhole', 'd_leaves'], [9, 19])
    t.flags(['uri', 'mikan', 'ichi', 'fuku', 'mochi'], leg.zones)
    for (const z of maku)
      t.cards.push({ s: 'banner', x: 0, y: 4.9, z, k: 1.18, shadow: false, late: 0 })
    out.far = [
      { tex: 'far_town', deg: 8.2, drop: 1.7, slide: 1, haze: 0.42, shift: 0.32 },
    ]
    out.sky = [
      ...clouds(
        0.75,
        ['cloud_a', -14, 13, 3.4, 0.05, 0.06],
        ['cloud_c', 9, 8.5, 2.4, 0.04, 0.2],
        ['cloud_e', 24, 18, 3.6, 0.07, 0.06],
        ['cloud_b', -31, 21, 3.2, 0.06, 0.06],
        ['cloud_d', 2, 27, 3.8, 0.09, 0.03],
      ),
      { s: 'kite_yakko', az: 5.4, el: 16.5, size: 4.6, bob: 0.7, wide: [-9.5, 11] },
      { s: 'kite_ryu', az: 12, el: 26, size: 4.2, bob: 0.9, wide: [8.5, 13] },
      { s: 'kite_musha', az: -23, el: 27, size: 3.6, bob: 0.8, wide: [-16, 13] },
    ]
    out.weather = 'leaf'
  }

  if (id === 1) {
    const hump = leg.humps[0]
    const deck: [number, number] = [hump.z - 11, hump.z + 11]
    /** 川べりの柳。石垣が、根もとだけ、川へ丸くせり出す */
    const willow = [9, 27] as const
    out.ground = { ...out.ground, bank: BANK, bridge: deck, nook: willow }
    t.row(1, ['funayado', 'nagaya', 'kura', 'senbei'], 6.9, {
      gap: [5.4, 6.4],
      skip: [deck],
    })
    t.poles(1, 3.55, 14, 28, [deck[0] - 3, deck[1] + 3])
    t.back(1, ['funayado', 'nagaya', 'kura', 'nagaya'], [14.5, 22, 31], {
      k: 1.1,
      skip: [[deck[0], deck[1] + 14]],
    })
    t.back(-1, ['kura', 'nagaya', 'funayado', 'nagaya', 'senbei'], [31, 39], {
      k: 1.05,
      y: -0.8,
      gap: [6.4, 8.4],
    })
    t.crowd(
      ['wife', 'boy', 'elder', 'lady', 'girl', 'mistress', 'carp', 'fish'],
      [3.8, 4.8],
      [3.6, 7.5],
      { sides: [1], skip: [deck] },
    )
    t.floor(['d_leaves', 'd_manhole', 'd_leaves', 'd_cat'], [11, 21], deck)
    // 川の側には、のぼりを立てない。川と夕日が見えるように
    t.flags(
      ['fune', 'mikan', 'unagi', 'yu', 'ichi'],
      leg.zones.filter((w) => w.z1 > 60),
      { skip: [deck[0] - 4, deck[1] + 4], sides: [1] },
    )
    // 川べりの手すりと、その向こうの柳
    t.every(-6, 2.92, (z) => {
      const on = z > deck[0] - 1.5 && z < deck[1] + 1.5
      t.cards.push({
        s: 'rail',
        x: BANK + 0.22,
        z,
        yaw: -Math.PI / 2,
        late: 4,
        shadow: on,
      })
      if (on) t.cards.push({ s: 'rail', x: 4.25, z, yaw: Math.PI / 2, late: 4 })
    })
    t.every(...willow, (z) => {
      if (z < deck[0] - 4 || z > deck[1] + 4)
        t.cards.push({ s: 'willow', x: BANK - 0.1, z, sway: 0.16, k: 0.98, late: 2 })
    })
    // 橋のたもと。擬宝珠の親柱と、名を彫った石
    for (const [z, k] of [
      [deck[0] - 0.35, 1],
      [deck[1] + 0.35, 1],
    ]) {
      t.cards.push(
        { s: 'bridge_l', x: BANK + 0.1, z, k, late: 3 },
        { s: 'bridge_r', x: 4.42, z, k, late: 3 },
      )
    }
    t.cards.push({
      s: 'bridge_stone',
      x: 3.72,
      z: deck[0] - 0.9,
      yaw: 0.1,
      k: 1.15,
      late: 3,
    })
    // 橋の右は、横から流れこむ堀。横に広い画面では、ここが奥まで見える。向こう岸に石垣と手すり、家と柳
    // 石垣は、道の高さまで積む (低いと、上のすきまに空が見える)
    for (let x = 9.6, i = 0; x < 60; x += 10.9, i++)
      t.cards.push({
        s: i % 3 === 1 ? 'bank_b' : 'bank_a',
        x,
        y: -1.72,
        z: deck[1] + 0.06,
        k: 1.8,
        shadow: false,
        late: 0,
      })
    for (let x = 6.2; x < 40; x += 2.92)
      t.cards.push({ s: 'rail', x, z: deck[1] + 0.9, late: 2 })
    ;['nagaya', 'kura', 'funayado', 'nagaya', 'senbei', 'kura', 'nagaya'].forEach(
      (s, i) =>
        t.cards.push({
          s,
          x: 13.6 + i * 6.1 + (i % 2) * 0.4,
          z: deck[1] + 4.6 + (i % 3) * 0.9,
          yaw: 0.1 + (i % 2) * 0.08,
          late: 0,
        }),
    )
    for (const [x, z] of [
      [11.2, 3.0],
      [23.2, 2.6],
      [35.4, 3.0],
    ])
      t.cards.push({ s: 'willow', x, z: deck[1] + z, sway: 0.16, k: 0.95, late: 0 })
    t.cards.push({
      s: 'boat_barge',
      x: 13.5,
      y: -1.78,
      z: deck[1] - 5.2,
      sway: -1,
      k: 1.2,
      shadow: false,
    })
    // 向こう岸。石垣の上に、家が並ぶ
    t.every(
      -2,
      6.05,
      (z, i) =>
        t.cards.push({
          s: i % 3 === 1 ? 'bank_b' : 'bank_a',
          x: SHORE + 0.1,
          y: -1.86,
          z,
          yaw: -Math.PI / 2,
          shadow: false,
          late: 0,
        }),
      L + 130,
    )
    t.every(
      1,
      7.6,
      (z, i) =>
        t.cards.push({
          s: ['kura', 'nagaya', 'funayado', 'nagaya', 'senbei'][i % 5],
          x: SHORE - 3.1 - (i % 3) * 1.1,
          y: -0.8,
          z,
          yaw: -0.62,
          k: 0.9,
          shadow: false,
          late: 0,
        }),
      L + 126,
    )
    // 屋形船の灯り、だるま船、はしけ。手前と沖を、かわるがわる
    t.every(20, 19, (z, i) =>
      t.cards.push({
        s: ['boat_yakata', 'boat_barge', 'boat_yakata', 'boat_tug'][i % 4],
        x: [-9.5, -14.5, -19.5][(i * 2) % 3],
        y: -1.78,
        z,
        sway: -1,
        k: 1.25,
        flip: i % 2 > 0,
        shadow: false,
      }),
    )
    out.waters = [
      { z0: -8, z1: L + 130, left: SHORE, right: BANK + 0.05, shore: true },
      { z0: deck[0] - 0.5, z1: deck[1] + 0.5, left: 4.4, right: 46 },
    ]
    out.far = [
      {
        tex: 'far_river',
        deg: 4.7,
        drop: 0.5,
        slide: 1,
        haze: 0.5,
        shift: 0.1,
        foot: 0xb99a78,
      },
    ]
    out.sky = [
      { s: 'sun', az: -10, el: 5.4, size: 11, slide: 1, tone: 0.25 },
      // 細い雲が、日をよこぎる
      ...clouds(
        0.3,
        ['cloud_yu1', 9.5, 6.4, 1.5, 0.05, 0.12],
        ['cloud_yu2', 1.5, 9.8, 1.7, 0.04, 0.1],
        ['cloud_yu1', -12, 12.5, 2.1, 0.06, 0.08, true],
        ['cloud_yu2', 24, 15, 2.2, 0.05, 0.08],
        ['cloud_yu1', -29, 19, 2.6, 0.08, 0.05],
      ),
      { s: 'kite_tsubame', az: -11, el: 23, size: 3.4, bob: 0.7, wide: [-22, 12] },
    ]
    out.weather = 'leaf'
  }

  if (id === 2) {
    out.ground = { ...out.ground, road: 't_stone', roadM: 5, walk: 't_walk' }
    for (const side of [-1, 1] as const) {
      // 石垣の上に、灯りのともる家
      t.every(side > 0 ? -5 : -3, 5.35, (z) =>
        t.cards.push({
          s: 'wall',
          x: side * 4.75,
          z,
          yaw: (side * Math.PI) / 2,
          late: 4,
          shadow: false,
          // 竹垣の黄は、灯りではない
          glow: 0,
        }),
      )
      t.row(side, ['house_a', 'house_b', 'house_a', 'yatai_house', 'house_b'], 8.0, {
        gap: [6.4, 7.6],
        y: 1.7,
        yaw: [0.6, 0.76],
      })
      // 坂の上へ、段々に重なる家
      t.back(side, ['house_a', 'house_b', 'yatai_house'], [16, 24, 33], {
        k: 1.15,
        y: 1.7,
      })
      t.every(side > 0 ? 9 : 18, 19, (z) =>
        t.cards.push({ s: 'globelamp', x: side > 0 ? NEAR_R : -3.75, z, late: 1 }),
      )
      t.every(side > 0 ? 30 : 58, 61, (z) =>
        t.cards.push({ s: 'pine', x: side * 5.6, y: 1.6, z, sway: 0.03 }),
      )
    }
    t.every(26, 44, (z, i) =>
      t.cards.push({
        s: i % 3 === 2 ? 'post' : 'jizo',
        x: (i % 2 ? 1 : -1) * 4.2,
        z,
        late: 1,
      }),
    )
    t.every(70, 130, (z, i) =>
      t.cards.push({ s: 'hinomi', x: (i % 2 ? -1 : 1) * 7.4, y: 1.6, z, k: 1.25 }),
    )
    t.crowd(['wife', 'elder', 'lady', 'girl', 'boy', 'mistress'], [3.7, 4.3], [7, 15])
    t.floor(['d_leaves', 'd_cat', 'd_leaves'], [12, 23])
    t.flags(['ama', 'oden', 'ichi', 'daruma'], leg.zones)
    out.far = [
      { tex: 'far_hill', deg: 9.6, drop: 1.9, slide: 0.9, haze: 0.5, shift: 0.55 },
      { tex: 'far_hill', deg: 6.6, drop: 3, slide: 1.05, haze: 0.2, shift: 0 },
    ]
    out.sky = [
      // 道が 80 度曲がっても、月は空の中ほどにとどまる
      { s: 'moon', az: 0, el: 10.6, size: 6.4, slide: 0.12, tone: 0, wide: [-19, 8] },
      ...clouds(
        0.8,
        ['cloud_yu2', -7.5, 11.6, 1.5, 0.04, 0.22],
        ['cloud_yu1', 14, 10, 1.8, 0.05, 0.3],
        ['cloud_yuki1', 27, 19, 2.8, 0.06, 0.3],
        ['cloud_yuki2', -29, 21, 3, 0.05, 0.3],
        ['cloud_yu1', 6, 24, 2.2, 0.08, 0.2, true],
      ),
    ]
  }

  if (id === 3) {
    // 線路が横切る所は、横道になっている
    const rails = leg.obstacles.filter((o) => o.kind === 'tram').map((o) => o.z)
    const street = rails.map((z) => [z - 2.4, z + 2.4] as [number, number])
    out.ground = {
      road: 't_asphalt',
      roadM: 6,
      edge: 't_setts',
      walk: 't_stone',
      walkM: 3.2,
      rail: 1,
      bank: -60,
      bridge: NO,
      cross: rails,
    }
    const clear = (z: number) => !street.some(([a, b]) => z > a - 1 && z < b + 1)
    let lit = 0
    for (const side of [-1, 1] as const) {
      t.row(
        side,
        ['depart', 'cinema', 'hotel', 'kissa', 'gekijo', 'beer', 'radio'],
        7.8,
        {
          gap: [6.2, 7.2],
          yaw: [0.66, 0.8],
          skip: street.map(([a, b]) => [a + 2.6, b - 0.6]),
          each: (z) => {
            if (rng() < 0.75)
              t.cards.push({
                // 同じ看板が、一目に並ばないように、順ぐりに
                s: NEON[lit++ % NEON.length],
                x: side * 4.85,
                y: 2.5,
                z: z - 1.4,
                glow: 2,
                late: 6,
                shadow: false,
              })
          },
        },
      )
      t.every(side > 0 ? 8 : 16, 17, (z) => {
        if (clear(z))
          t.cards.push({ s: 'citylamp', x: side > 0 ? NEAR_R + 0.2 : -3.7, z, late: 1 })
      })
      t.back(side, ['radio', 'depart', 'gekijo', 'hotel'], [17, 26], {
        k: 1.1,
        gap: [7, 9],
        skip: street,
      })
    }
    t.crowd(
      ['ub_man', 'ub_lady', 'ub_mother', 'ub_boy', 'ub_geisha'],
      [3.9, 4.9],
      [2.8, 5.6],
      { skip: street },
    )
    t.floor(['d_manhole'], [14, 30])
    // 電車が来る 3 秒前と、すぐ手前に、立て札
    for (const z of rails) {
      const far = [32, 26, 21].find((d) => clear(z - d)) ?? 32
      t.cards.push(
        { s: 'sign_tram', x: NEAR_R - 0.3, z: z - far, glow: 1, late: 2 },
        { s: 'sign_tram', x: -3.32, z: z - 4.6, glow: 1, late: 2 },
      )
    }
    // 電車の架線
    const end = (rails[rails.length - 1] ?? L) + 1
    t.every(-10, 24, (z) => {
      if (z > end - 20) return
      for (const x of [-0.05, 0.05])
        t.wires.push({ a: [x, 6.3, z], b: [x, 6.3, z + 24], sag: 0.12, w: 0.024 })
      t.wires.push({ a: [-6.4, 7.6, z], b: [6.4, 7.6, z], sag: 1.2, w: 0.022 })
    })
    out.far = [
      { tex: 'far_city', deg: 10.5, drop: 1.7, slide: 1, haze: 0.4, shift: 0.62 },
    ]
    out.sky = clouds(
      0.55,
      ['cloud_ame1', -8, 15, 5.4, 0.1, 0.08],
      ['cloud_ame2', 13, 13, 5, 0.08, 0.12],
      ['cloud_ame2', -26, 22, 6, 0.12, 0.05, true],
      ['cloud_ame1', 28, 23, 6.4, 0.11, 0.05, true],
      ['cloud_ame2', 3, 26, 6.6, 0.14, 0],
      ['cloud_ame1', -14, 8.4, 3, 0.05, 0.34],
    )
    out.weather = 'rain'
  }

  if (id === 4) {
    out.ground = {
      road: 't_snow',
      roadM: 5,
      edge: 't_snow',
      walk: 't_snow',
      walkM: 4.4,
      rail: 0,
      bank: -60,
      bridge: NO,
    }
    // 除夜の鐘の、雪の枝が付いた杉。枝と幹が見えるように、そこだけ屋台を置かない
    const { tolls } = leg
    /** 組ごとの、1 打めの所 */
    const firsts = tolls.filter((_, i) => !i || tolls[i - 1].last).map((q) => q.z)
    for (const { z, side } of tolls)
      t.cards.push({
        s: 'sugi_a',
        x: side * BOUGH.trunk,
        // 枝の切り口を、葉のうしろに隠す。道の側が、枝より手前へ来る向きに
        z: z - 0.06,
        yaw: -side * 0.12,
        k: 1.05,
        late: 0,
      })
    // 1 打めの 0.9 秒前に、両側の立て札のあいだを抜ける
    for (const first of firsts)
      for (const side of [-1, 1])
        t.cards.push({
          s: 'sign_yuki',
          x: side * 3.4,
          z: first - 27,
          yaw: side * 0.1,
          k: 1.1,
          late: 1,
        })
    for (const side of [-1, 1] as const) {
      const bough = tolls
        .filter((q) => q.side === side)
        .map((q): [number, number] => [q.z + 1.4, q.z - 1.4])
      t.row(side, ['sugi_a', 'sugi_b', 'sugi_a', 'tsubaki', 'sugi_b'], 9.4, {
        gap: [3.4, 4.8],
        yaw: [0.1, 0.3],
      })
      t.row(side, ['sugi_a', 'sugi_b'], 14, { gap: [4, 6], yaw: [0, 0.2], tone: 0.86 })
      t.back(side, ['sugi_a', 'sugi_b'], [20, 28], { k: 1.1, gap: [4.4, 6.4] })
      t.row(side, ['st_oden', 'st_daruma', 'st_amazake', 'st_kumade'], 5.2, {
        gap: [4.6, 7.4],
        yaw: [0.5, 0.7],
        skip: bough,
      })
      t.every(side > 0 ? 6 : 6, 12, (z) =>
        t.cards.push({ s: 'toro', x: side * 3.75, z, late: 1 }),
      )
    }
    t.every(
      40,
      88,
      (z) => {
        // 雪の枝と、その手前の立て札とは、重ねない
        const near = tolls.find((q) => Math.abs(q.z - z) < 11)
        const sign = firsts.find((q) => Math.abs(q - 27 - z) < 16)
        t.cards.push({
          s: 'torii',
          x: 0,
          z: sign ? sign - 45 : near ? near.z + 15 : z,
          k: 1.35,
          late: 0,
        })
      },
      L - 16,
    )
    t.crowd(
      [
        'p_obaa',
        'p_oya',
        'p_furi',
        'p_kid',
        'p_haori',
        'p_miko',
        'p_gaku',
        'p_fuku',
        'p_dango',
        'p_jii',
      ],
      [3.4, 4.5],
      [2.2, 4.4],
      {
        skip: [
          ...tolls.map((q): [number, number] => [q.z - 1.6, q.z + 1.6]),
          ...firsts.map((q): [number, number] => [q - 30, q - 25.5]),
        ],
      },
    )
    out.far = [{ tex: 'far_snow', deg: 11, drop: 1.9, slide: 1, haze: 0.38, shift: 0.3 }]
    out.sky = clouds(
      0.7,
      ['cloud_yuki1', -12, 17, 3.6, 0.06, 0.16],
      ['cloud_yuki2', 12, 15, 3.2, 0.05, 0.24],
      ['cloud_yuki2', -28, 24, 4, 0.08, 0.1, true],
      ['cloud_yuki1', 27, 23, 4.2, 0.07, 0.1, true],
      ['cloud_yuki2', 0, 28, 4.2, 0.09, 0.05],
    )
    t.flags(['hatsu', 'hama', 'ama', 'mamori', 'oden', 'daruma'], leg.zones)
    out.weather = 'snow'
  }
  repaint(out, id, lap)
  out.tiles = [
    out.ground.road,
    out.ground.edge,
    out.ground.walk,
    't_planks',
    't_setts',
    ...out.far.map((f) => f.tex),
  ]
  // 使う絵は、置いた紙から数える。手で書くと、書き忘れた絵が、走っている最中に捨てられて黒くなる
  const used = [
    ...t.cards.map((c) => c.s),
    ...t.people.map((p) => p.s),
    ...out.cast.values(),
    `client${id}`,
    ...(leg.tolls.length ? ['bough_a'] : []),
  ]
  out.pages = [
    ...new Set([
      ...['people', 'town', 'bust', 'cast', 'sky'],
      ...used.map((s) => sprite(s).page),
    ]),
  ]
  return out
}
