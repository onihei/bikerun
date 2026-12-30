import { describe, expect, it } from 'vitest'
import { Sim } from './sim'
import { Sway, towerParams } from './tower'
import { LEGS } from './course'
import { BIKE, HIT, MESS, PICK, ROAD, SLOW, STEP, TOWER, WIND } from './tuning'

/** 注文より積みすぎると、待ってくれる秒が縮む */
const wait = (leg: number, n: number): number =>
  leg === 0
    ? SLOW.lesson
    : SLOW.window[leg] *
      Math.max(MESS.least, SLOW.overMin, 1 - SLOW.over * Math.max(0, n - LEGS[leg].order))

/** 自転車だけを、行き先 to へ動かす */
function move(to: number, secs: number): number[] {
  let x = 0
  let v = 0
  const out: number[] = []
  for (let t = 0; t < secs; t += STEP) {
    const a = Math.max(-BIKE.aMax, Math.min(BIKE.aMax, BIKE.k * (to - x) - BIKE.c * v))
    v = Math.max(-BIKE.vMax, Math.min(BIKE.vMax, v + a * STEP))
    x += v * STEP
    out.push(x)
  }
  return out
}

/** 静かに立っている塔を、指の動き xs で揺らして、その後の揺れの大きさを見る */
function residue(n: number, plan: (t: number) => number): number {
  const s = new Sway()
  const p = towerParams(n)
  let x = 0
  let v = 0
  let last = 0
  const T = (Math.PI * 2) / p.w
  for (let t = 0; t < T * 1.2; t += STEP) {
    const a = Math.max(
      -BIKE.aMax,
      Math.min(BIKE.aMax, BIKE.k * (plan(t) - x) - BIKE.c * v),
    )
    v += a * STEP
    x += v * STEP
    s.step(STEP, n, v - last, 0)
    last = v
  }
  return Math.sqrt(s.s ** 2 + (s.v / p.w) ** 2)
}

describe('自転車の手ざわり', () => {
  it('行き先の 9 割まで、0.26 秒以内に寄る', () => {
    const xs = move(1, 0.6)
    const i = xs.findIndex((x) => x >= 0.9)
    expect(i * STEP).toBeLessThan(0.26)
  })
  it('行きすぎは 6% まで', () => {
    expect(Math.max(...move(1, 1))).toBeLessThan(1.06)
  })
})

describe('塔の手ざわり', () => {
  it('揺れの周期は、4 枚で 1 秒ほど、12 枚で 1.3 秒、30 枚で 1.9 秒', () => {
    const T = (n: number) => (Math.PI * 2) / towerParams(n).w
    expect(T(4)).toBeCloseTo(1.05, 1)
    expect(T(12)).toBeCloseTo(1.3, 1)
    expect(T(30)).toBeCloseTo(1.88, 1)
  })
  it('何もしなくても、生きた揺れが続く。それだけでは倒れない', () => {
    for (const n of [4, 12, 22, 30, 40]) {
      const s = new Sway()
      s.v = 0.4
      let hi = 0
      for (let t = 0; t < 30; t += STEP) {
        s.step(STEP, n, 0, 0)
        if (t > 20) hi = Math.max(hi, Math.abs(s.s))
      }
      expect(hi).toBeGreaterThan(0.1)
      expect(hi).toBeLessThan(0.75)
    }
  })
  it('右へ動くと、塔は左へ取り残される', () => {
    const s = new Sway()
    s.step(STEP, 12, 1, 0)
    expect(s.v).toBeLessThan(0)
  })
  it('半周期あけて「トン、トン」と 2 歩で寄せると、ひと息に寄せるより揺れが残らない', () => {
    for (const n of [12, 22, 30]) {
      const half = Math.PI / towerParams(n).w
      const once = residue(n, () => 1.2)
      const twice = residue(n, (t) => (t < half ? 0.6 : 1.2))
      expect(twice).toBeLessThan(once * 0.72)
    }
  })
})

interface Crisis {
  leg?: number
  n: number
  /** 塔が傾く向き */
  dir?: -1 | 1
  /** 自転車のいる所 */
  x?: number
  /** 吹きつづける風の強さ */
  wind?: number
  /** 傾いてから t 秒後の、指の行き先 (始まった所から、傾いた側へ何 m か)。塔が返ってきたら、そこから、また 0 秒 */
  hand: (t: number) => number
}

/** その町で、寄せれば足りる幅。ぬれた道でも、すべらない */
const enough = (leg: number): number => SLOW.need[leg] * 1.3

/**
 * 塔が限りを 1 割こえる勢いで振れた所から始めて、指を hand のとおりに動かす。
 * t = 決着までの秒。slips = 寄せすぎて、すべった回数
 */
function crisis(c: Crisis): {
  end: 'save' | 'fall'
  t: number
  again: boolean
  quick: boolean
  slips: number
} {
  const { leg = 1, n, dir = 1, x = 0, wind = 0 } = c
  const sim = new Sim(1, leg)
  sim.start()
  // 物に当たらない所で試す
  sim.course.obstacles.length = 0
  sim.course.pickups.length = 0
  sim.course.bumps.length = 0
  sim.course.zones.length = 0
  if (wind)
    sim.course.zones.push({ type: 'wind', z0: 0, z1: 999, push: wind, dir, gust: false })
  sim.x = sim.target = x
  sim.dist = 30
  sim.n = n
  sim.sway.s = 0.55 * dir
  sim.sway.v = towerParams(n).w * 0.62 * dir
  let t = -1
  let from = x
  let side = dir
  /** 傾いた側が決まってからの秒 */
  let since = 0
  let end: 'save' | 'fall' | null = null
  let at = 0
  let quick = false
  let slips = 0
  for (let i = 0; i < 120 * 6; i++) {
    sim.tick()
    for (const e of sim.drain()) {
      if (e.type === 'crit') {
        if (end) return { end, t: at, again: true, quick, slips }
        t = 0
        from = sim.x
      }
      if (e.type === 'back') {
        if (e.slip) slips++
        from = sim.x
        side = e.dir
        since = 0
      }
      if (e.type === 'save') {
        end = 'save'
        at = t
        quick = e.quick
        // 寄せたら、そこで止まる
        sim.target = sim.x
      }
      if (e.type === 'fall')
        return { end: end ?? 'fall', t: t, again: end !== null, quick, slips }
    }
    if (t >= 0) {
      t += STEP
      since += STEP
    }
    if (t >= 0 && !end) sim.target = from + side * c.hand(since)
    if (end && t > at + 1) return { end, t: at, again: false, quick, slips }
  }
  return { end: end ?? 'fall', t: 99, again: false, quick, slips }
}

const HEAVY = [5, 12, 20, 30, 38]

describe('危機と立て直し', () => {
  it('寄せなければ、区間ごとに決めた秒数で落ちる。注文より積みすぎた分だけ、短い', () => {
    LEGS.forEach((_, leg) => {
      for (const n of HEAVY) {
        const r = crisis({ leg, n, hand: () => 0 })
        expect(r.end).toBe('fall')
        expect(Math.abs(r.t - wait(leg, n)), `区間${leg} ${n}枚`).toBeLessThan(0.1)
      }
    })
  })
  it('待ってくれる秒の半分までに寄せはじめれば、どの区間でも、強い風の中でも、必ず助かる', () => {
    LEGS.forEach((_, leg) => {
      for (const n of HEAVY)
        for (const dir of [-1, 1] as const)
          for (const wind of [0, WIND.lesson])
            expect(
              crisis({
                leg,
                n,
                dir,
                wind,
                hand: (t) => (t > wait(leg, n) * 0.48 ? enough(leg) : 0),
              }).end,
              `区間${leg} ${n}枚 ${dir} 風${wind}`,
            ).toBe('save')
    })
  })
  it('うっかり逆へ 1 m 切っても、0.2 秒で気づいて切り返せば間に合う。0.5 秒では、間に合わない', () => {
    for (const leg of [1, 2, 3, 4]) {
      const n = LEGS[leg].order
      expect(
        crisis({ leg, n, hand: (t) => (t < 0.35 ? 0 : t < 0.55 ? -1 : enough(leg)) }).end,
        `区間${leg}`,
      ).toBe('save')
      expect(
        crisis({ leg, n, hand: (t) => (t < 0.35 ? 0 : t < 0.85 ? -1 : enough(leg)) }).end,
        `区間${leg}`,
      ).toBe('fall')
    }
  })
  it('向きを見ずに、左右へ振り回しても助からない', () => {
    for (const leg of [1, 2, 3, 4])
      for (const [amp, half] of [
        [1, 0.25],
        [1.5, 0.35],
        [2, 0.5],
      ])
        for (const first of [-1, 1]) {
          // 大きく振る人の、はじめのひと振りが、たまたま合っていたときだけは助かる
          if (amp > 1 && first === 1) continue
          const r = crisis({
            leg,
            n: LEGS[leg].order,
            hand: (t) =>
              t < 0.3 ? 0 : amp * first * (Math.floor((t - 0.3) / half) % 2 ? -1 : 1),
          })
          expect(r.end, `区間${leg} ±${amp}m ${half}秒`).toBe('fall')
        }
  })
  it('道の端で、外へ寄せろと言われても、路肩があるから助かる', () => {
    for (const n of HEAVY)
      for (const dir of [-1, 1] as const)
        expect(
          crisis({
            leg: 4,
            n,
            dir,
            x: ROAD.half * dir,
            hand: (t) => (t > wait(4, n) * 0.48 ? enough(4) : 0),
          }).end,
        ).toBe('save')
  })
  it('雪の参道では、塔が必ず 1 度、返ってくる。はじめに寄せた所で止まっていると、落ちる', () => {
    const n = LEGS[4].order
    const go = (first: number, then: number) => {
      let phase = 0
      let was = 9
      return crisis({
        leg: 4,
        n,
        hand: (t) => {
          if (t < was) phase++
          was = t
          return t < 0.4 ? 0 : phase < 2 ? first : then
        },
      })
    }
    expect(go(enough(4), enough(4)).end).toBe('save')
    expect(go(enough(4), 0).end).toBe('fall')
    // ほかの町では、返ってこない
    expect(crisis({ leg: 1, n: 18, hand: (t) => (t > 0.4 ? 1.6 : 0) }).slips).toBe(0)
  })
  it('ぬれた道では、寄せすぎると、すべって返る。小さく寄せれば、すべらない', () => {
    const n = LEGS[3].order
    const wild = crisis({ leg: 3, n, hand: (t) => (t > 0.4 ? 2.6 : 0) })
    expect(wild.slips).toBeGreaterThan(0)
    const neat = crisis({ leg: 3, n, hand: (t) => (t > 0.4 ? enough(3) : 0) })
    expect([neat.slips, neat.end]).toEqual([0, 'save'])
    // ほかの町なら、同じだけ寄せても、すべらない
    expect(crisis({ leg: 2, n: 20, hand: (t) => (t > 0.4 ? 2.6 : 0) }).slips).toBe(0)
    // すべっても、すぐに小さく戻せば、助かる
    let slid = false
    let was = 9
    const back = crisis({
      leg: 3,
      n,
      hand: (t) => {
        if (t < was && was !== 9) slid = true
        was = t
        return t < 0.3 ? 0 : slid ? enough(3) : 2.6
      },
    })
    expect([back.slips, back.end]).toEqual([1, 'save'])
  })
  it('坂では、よその町で足りた幅 (1.2 m) では、足りない', () => {
    const go = (leg: number, far: number) =>
      crisis({ leg, n: LEGS[leg].order, hand: (t) => (t > 0.4 ? far : 0) }).end
    expect([go(1, 1.2), go(2, 1.2), go(2, 1.7)]).toEqual(['save', 'fall', 'save'])
  })
  it('傾いてすぐに寄せると「早わざ!」。0.6 秒おくれたら、ふつうの「セーフ!」', () => {
    for (const leg of [1, 2, 3, 4]) {
      const go = (at: number) =>
        crisis({
          leg,
          n: LEGS[leg].order,
          hand: (t) => (t > at ? enough(leg) : 0),
        })
      expect(go(0.35).quick, `区間${leg}`).toBe(true)
      expect(go(0.6), `区間${leg}`).toMatchObject({ end: 'save', quick: false })
    }
  })
  it('はじめて (区間 1) なら、逆へ 1 m 切ってしまっても、0.9 秒で気づけば間に合う', () => {
    for (const n of [4, 8, 12])
      expect(
        crisis({ leg: 0, n, hand: (t) => (t < 0.3 ? 0 : t < 0.9 ? -1 : 2) }).end,
      ).toBe('save')
  })
  it('寄せたのが 3 割では、助からない', () => {
    for (const n of HEAVY)
      expect(crisis({ n, hand: (t) => (t > 0.3 ? SLOW.need[1] * 0.3 : 0) }).end).toBe(
        'fall',
      )
  })
  it('寄せ方が半端でも、斜めのまま止まらない。秒数の 1.4 倍までに、必ず戻るか落ちる', () => {
    LEGS.forEach((_, leg) => {
      const ends = new Map<number, Set<string>>()
      for (const n of HEAVY)
        for (const wind of [0, WIND.lesson])
          for (let part = 0; part <= 1.001; part += 0.05) {
            const r = crisis({
              leg,
              n,
              wind,
              hand: (t) => (t > 0.2 ? SLOW.need[leg] * part : 0),
            })
            // 参道では、返ってきた分だけ、もう 1 度
            expect(
              r.t,
              `区間${leg} ${n}枚 風${wind} 寄せ${part.toFixed(2)}`,
            ).toBeLessThan((wait(leg, n) * SLOW.last + 0.4) * (1 + SLOW.back[leg]))
            const k = Math.round(part * 100)
            ends.set(k, (ends.get(k) ?? new Set()).add(r.end))
          }
      // 足りたとみなす割合 (SLOW.least) まで寄せれば戻り、その 7 割までなら落ちる。あいだは、早く寄せた人だけが助かる
      const need = SLOW.least[leg] * 100
      const split = [...ends].filter(([, e]) => e.size > 1).map(([k]) => k)
      expect(
        split.every((k) => k > need * 0.66 && k < need + 5),
        `区間${leg} 分かれる所 ${split}`,
      ).toBe(true)
      for (const [k, e] of ends)
        if (e.size === 1 && k !== need)
          expect([leg, k, ...e]).toEqual([leg, k, k < need ? 'fall' : 'save'])
    })
  }, 30000)
  it('立ち直ってすぐ自転車を止めても、1 秒のうちに、また危なくはならない', () => {
    for (const n of HEAVY)
      for (const wind of [0, 0.4])
        expect(crisis({ n, wind, hand: (t) => (t > 0.4 ? 2 : 0) }).again).toBe(false)
  })
  it('ゆっくりになるのは、世界だけ。自転車の横の動きは実時間', () => {
    expect(SLOW.scale).toBeLessThanOrEqual(0.4)
  })
})

describe('当たり', () => {
  it('札の +1 は怖くない。注文の高さまで積んだ塔では、+3 から先が賭けになる', () => {
    const push = (n: number, count: number) =>
      Array.from(
        { length: count },
        (_, i) => PICK.push0 + PICK.push1 * (n + i + 1),
      ).reduce((a, b) => a + b, 0)
    expect(push(12, 1)).toBeLessThan(0.15)
    expect(push(26, 3)).toBeGreaterThan(0.35)
  })
  it('まっすぐ立っている 12 枚の塔は、1 度当たっただけでは倒れない', () => {
    expect(HIT.i0 + HIT.i1 * 12).toBeLessThan(0.77)
    expect(TOWER.tip).toBe(1)
  })
  it('時間の止めは、0.05〜0.1 秒', () => {
    expect(HIT.stop).toBeGreaterThanOrEqual(0.05)
    expect(HIT.stop).toBeLessThanOrEqual(0.1)
  })
  it('投げてから載るまでは、0.4 秒より短い', () => {
    expect(PICK.flight).toBeLessThan(0.4)
  })
})
