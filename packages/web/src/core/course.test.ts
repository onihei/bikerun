import { describe, expect, it } from 'vitest'
import {
  buildLeg,
  feastOf,
  GOAL,
  LEGS,
  meets,
  moodOf,
  obstacleX,
  obstacleZ,
  SIZE,
  TOSS,
  type Leg,
} from './course'
import { BELL, BIKE, HELP, ROAD, WALK, WIND } from './tuning'

const SEEDS = Array.from({ length: 24 }, (_, i) => 20000 + i * 7)

/** 横へ speed (m/s) までで動いて、どれにも当たらずに通れるか。通れなければ、行き詰まった所 */
function passable(leg: Leg, speed: number): number | null {
  const W = 0.1
  const cells = Math.round((ROAD.half * 2) / W) + 1
  const dz = 0.25
  const reach = (speed / leg.spec.speed) * dz
  let open = new Array<boolean>(cells).fill(true)
  let slack = 0
  for (let d = 0; d < leg.spec.length; d += dz) {
    slack += reach
    const step = Math.floor(slack / W + 1e-6)
    slack -= step * W
    const next = new Array<boolean>(cells).fill(false)
    for (let i = 0; i < cells; i++) {
      if (!open[i]) continue
      for (let j = Math.max(0, i - step); j <= Math.min(cells - 1, i + step); j++)
        next[j] = true
    }
    for (const o of leg.obstacles) {
      const { hw, hd } = SIZE[o.kind]
      if (Math.abs(obstacleZ(o, d) - d) > hd + 0.6) continue
      const ox = obstacleX(o, d)
      for (let i = 0; i < cells; i++) {
        const x = -ROAD.half + i * W
        if (Math.abs(x - ox) < hw + BIKE.half) next[i] = false
      }
    }
    open = next
    if (!open.some(Boolean)) return d
  }
  return null
}

describe('コース', () => {
  it('注文は、ぜんぶで 108 枚', () => {
    expect(GOAL).toBe(108)
  })
  it('女将が投げる分だけでは、注文に足りない。道ばたの分を足すと、たっぷりある', () => {
    LEGS.forEach((l, i) => {
      const sure = l.base + TOSS[i].reduce((a, [, n]) => a + n, 0)
      expect(sure).toBeLessThan(l.order)
      expect(sure).toBeGreaterThan(l.order * 0.65)
      for (const seed of SEEDS) {
        const { pickups } = buildLeg(i, seed)
        const got = pickups.filter((p) => p.auto)
        expect(got.reduce((a, p) => a + p.count, 0)).toBe(sure - l.base)
        // 着く前に、ぜんぶ投げ終わる
        for (const p of got) expect(p.z).toBeLessThan(l.length - l.speed * 3)
        const extra = pickups.filter((p) => !p.auto).reduce((a, p) => a + p.count, 0)
        expect(extra).toBeGreaterThan((l.order - sure) * 2)
      }
    })
  })
  it('同じ種なら、同じ道', () => {
    expect(buildLeg(2, 7)).toEqual(buildLeg(2, 7))
    expect(buildLeg(2, 7).obstacles).not.toEqual(buildLeg(2, 8).obstacles)
  })
  it('電車で落とした次の 1 回も、道の並びは同じ。電車の尾だけが、0.6 m 先へ抜けている', () => {
    for (const seed of SEEDS)
      for (const lap of [0, 1, 2]) {
        const a = buildLeg(3, seed, { lap })
        const b = buildLeg(3, seed, { lap, early: true })
        const bare = (l: Leg) =>
          l.obstacles.map(({ move, ...o }) => (o.kind === 'tram' ? o : { ...o, move }))
        expect(bare(b)).toEqual(bare(a))
        expect(b.pickups).toEqual(a.pickups)
        expect(b.zones).toEqual(a.zones)
        a.obstacles.forEach((o, i) => {
          if (o.kind !== 'tram') return
          const tail = obstacleX(b.obstacles[i], o.z) - obstacleX(o, o.z)
          expect(tail * Math.sign(o.move!.v)).toBeCloseTo(HELP.tail, 5)
        })
      }
  })
  it('横へ毎秒 3 m で動ければ、当たらずに通れる道が必ずある', () => {
    const stuck: string[] = []
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        // 周が進んで速くなっても、同じ
        for (const lap of [0, 2, 4]) {
          const d = passable(buildLeg(i, seed, { brisk: lap > 0, lap }), 3)
          if (d !== null)
            stuck.push(`${lap + 1}周め 区間${i + 1} 種${seed} ${d.toFixed(0)}m`)
        }
      }
    expect(stuck).toEqual([])
  })
  it('同じ横の位置に、9 秒より長く居られることは、めったにない (1 割未満)。14 秒は、決してない', () => {
    let over = 0
    let all = 0
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        const l = buildLeg(i, seed)
        for (let x = -2.2; x <= 2.21; x += 0.2) {
          let last = 26
          let gap = 0
          const gusts = l.zones
            .filter((z) => z.type === 'wind' && z.gust)
            .map((z) => z.z0)
          for (const z of [
            ...l.obstacles.filter((o) => meets(o, x)).map((o) => o.z),
            ...gusts,
          ].sort((p, q) => p - q)) {
            gap = Math.max(gap, z - last)
            last = z
          }
          gap = Math.max(gap, l.finale - last)
          all++
          if (gap / l.spec.speed > 9) over++
          expect(gap / l.spec.speed).toBeLessThan(14)
        }
      }
    expect(over / all).toBeLessThan(0.1)
  })
  it('突風の前後には、物がない。寄せる先が空いている', () => {
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        const l = buildLeg(i, seed)
        const gusts = l.zones.filter((z) => z.type === 'wind' && z.gust)
        // 坂の町と電車通りには、突風のかわりに、つづら折りと電車がある
        if (i !== 2 && i !== 3) expect(gusts.length).toBeGreaterThan(0)
        for (const g of gusts)
          for (const o of l.obstacles)
            expect(
              o.z < g.z0 - WIND.before + 0.01 || o.z > g.z1 + WIND.after - 0.01,
            ).toBe(true)
      }
  })
  it('横切る犬や子どもは、自転車が着くとき、まだ道の中にいる。待っていれば、行きすぎる', () => {
    let n = 0
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS)
        for (const o of buildLeg(i, seed).obstacles) {
          if (!o.move || o.kind === 'tram') continue
          n++
          expect(obstacleX(o, o.z)).toBeCloseTo(o.x, 6)
          expect(Math.abs(o.x)).toBeLessThanOrEqual(1.2)
          // 真ん中を走っていても、よける間がある
          expect(o.move.lead / LEGS[i].speed).toBeGreaterThan(0.95)
          // 道ばたで待っているところから、見えている
          expect(Math.abs(obstacleX(o, o.z - o.move.lead - 1))).toBeGreaterThan(ROAD.half)
        }
    expect(n).toBeGreaterThan(100)
  })
  it('慣れた人の商店街は、速くて、塔も高い。周を重ねると、どの町も速くなる', () => {
    const [first] = LEGS
    const quick = buildLeg(0, 3, { brisk: true }).spec
    expect(quick.speed).toBeGreaterThan(first.speed * 1.15)
    expect(quick.base).toBeGreaterThan(first.base)
    expect(buildLeg(2, 3, { brisk: true }).spec.speed).toBe(LEGS[2].speed)
    expect(buildLeg(2, 3, { lap: 2 }).spec.speed).toBeGreaterThan(LEGS[2].speed * 1.1)
    expect(buildLeg(2, 3, { lap: 1 }).obstacles).not.toEqual(buildLeg(2, 3).obstacles)
  })
  it('除夜の鐘は参道だけ。3 打が 2 組、同じ間で、左右かわるがわる。そのあいだ、ほかの物は来ない', () => {
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        const l = buildLeg(i, seed)
        if (i !== 4) {
          expect(l.tolls).toHaveLength(0)
          continue
        }
        expect(l.tolls).toHaveLength(BELL.times * BELL.sets.length)
        const v = l.spec.speed
        BELL.sets.forEach(([, every], g) => {
          const set = l.tolls.slice(g * BELL.times, (g + 1) * BELL.times)
          expect(set.map((t) => t.last)).toEqual([false, false, true])
          set.slice(1).forEach((t, k) => {
            expect(t.side).toBe(-set[k].side)
            expect((t.z - set[k].z) / v).toBeCloseTo(every, 5)
          })
          // 鳴ってから、よけ終わるまで
          const z0 = set[0].z - BELL.before * v
          const z1 = set[BELL.times - 1].z + BELL.after * v
          const others = l.obstacles.filter((o) => o.kind !== 'yuki')
          expect(others.some((o) => o.z > z0 && o.z < z1)).toBe(false)
          expect(l.zones.some((q) => q.z1 > z0 && q.z0 < z1)).toBe(false)
        })
        // 真ん中まで、ふさぐ
        for (const o of l.obstacles)
          if (o.kind === 'yuki')
            expect(SIZE.yuki.hw - Math.abs(o.x)).toBeGreaterThan(-BIKE.half)
      }
  })
  it('走り出して 2 秒は、何も来ない', () => {
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        const l = buildLeg(i, seed)
        expect(l.obstacles[0].z / l.spec.speed).toBeGreaterThan(2)
      }
  })
  it('終わりの見せ場は、町ごとにちがう', () => {
    const ends = LEGS.map((_, i) => {
      const l = buildLeg(i, SEEDS[0])
      const late = l.zones.filter((z) => z.z0 > l.finale - 20)
      const gusts = late.filter((z) => z.type === 'wind' && z.gust).length
      const bends = late.filter((z) => z.type === 'curve').length
      const trams = l.obstacles.filter((o) => o.kind === 'tram' && o.z > l.finale).length
      // 最後の札は、見せ場の中にある
      expect(
        l.pickups.filter((p) => !p.auto && p.z > l.finale - 20).length,
      ).toBeGreaterThan(0)
      return `突風${gusts} 曲${bends} 電車${trams}`
    })
    expect(ends).toEqual([
      '突風1 曲0 電車0',
      '突風1 曲0 電車0',
      '突風0 曲3 電車0',
      '突風0 曲0 電車2',
      '突風2 曲0 電車0',
    ])
  })
  it('歩く人と転がる樽は、動いていても、組み立てたとおりの所ですれちがう', () => {
    let men = 0
    let barrels = 0
    for (const seed of SEEDS)
      for (let l = 0; l < LEGS.length; l++)
        for (const o of buildLeg(l, seed).obstacles) {
          if (!o.run || o.move) continue
          expect(obstacleZ(o, o.z)).toBe(o.z)
          // 横にはみ出さない
          expect(Math.abs(obstacleX(o, o.z))).toBeLessThan(ROAD.half + 0.3)
          if (o.kind !== 'barrel' || !o.weave) {
            men++
            continue
          }
          barrels++
          // 樽は、振れきって向きを変えるところ。前後で、横の位置がほとんど変わらない
          expect(Math.abs(obstacleX(o, o.z) - o.x)).toBeCloseTo(WALK.sway, 6)
          expect(Math.abs(obstacleX(o, o.z - 0.5) - obstacleX(o, o.z))).toBeLessThan(0.02)
        }
    expect(men).toBeGreaterThan(100)
    expect(barrels).toBeGreaterThan(20)
  })
  it('川の風は、吹いて、止んで、逆から吹き返す', () => {
    for (const seed of SEEDS) {
      const winds = buildLeg(1, seed).zones.filter((z) => z.type === 'wind')
      const back = winds.filter((z) => z.after)
      expect(back.length).toBeGreaterThanOrEqual(2)
      for (const z of back) {
        expect(winds).toContain(z.after)
        // 渡って待つだけの、止み間がある
        expect(z.z0 - z.after!.z1).toBeCloseTo(WIND.turn, 6)
      }
    }
  })
  it('動く物の多さは、町ごとにちがう。商店街はほとんど止まっていて、参道は人の流れを縫う', () => {
    const share = (l: number): number => {
      let all = 0
      let run = 0
      for (const seed of SEEDS)
        for (const o of buildLeg(l, seed).obstacles) {
          all++
          if (o.run || o.move || o.weave) run++
        }
      return run / all
    }
    expect(share(0)).toBeLessThan(0.15)
    expect(share(2)).toBeGreaterThan(0.3)
    expect(share(3)).toBeGreaterThan(0.45)
    expect(share(4)).toBeGreaterThan(0.45)
  })
  it('客の顔は、注文の 1.25〜1.36 倍で大盛り、ちょうどで満足、あと少しで「惜しい」', () => {
    expect(LEGS.map((l) => feastOf(l.order))).toEqual([17, 25, 28, 33, 38])
    for (const { order } of LEGS) {
      expect(moodOf(feastOf(order), order)).toBe('feast')
      expect(moodOf(feastOf(order) - 1, order)).toBe('ok')
      expect(moodOf(order, order)).toBe('ok')
      expect(moodOf(order - 1, order)).toBe('near')
      expect(moodOf(1, order)).toBe('short')
    }
  })
  it('大盛りは、道に出ている分で必ず届く', () => {
    for (const seed of SEEDS)
      for (let l = 0; l < LEGS.length; l++) {
        const leg = buildLeg(l, seed)
        const all = leg.spec.base + leg.pickups.reduce((a, p) => a + p.count, 0)
        expect(all, `種${seed} 区間${l + 1}`).toBeGreaterThanOrEqual(
          feastOf(leg.spec.order),
        )
      }
  })
  it('id は重ならない', () => {
    for (let i = 0; i < LEGS.length; i++)
      for (const seed of SEEDS) {
        const l = buildLeg(i, seed)
        const ids = [...l.obstacles, ...l.pickups].map((o) => o.id)
        expect(new Set(ids).size).toBe(ids.length)
      }
  })
})
