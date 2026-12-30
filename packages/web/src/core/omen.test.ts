import { describe, expect, it } from 'vitest'
import { buildLeg, LEGS, type Leg, type Zone } from './course'
import { fameOf, FRESH, served, timesOf } from './fame'
import { OMENS, omenOf, perkOf } from './omen'
import { FLAIR } from './tuning'

const SEEDS = Array.from({ length: 12 }, (_, i) => 20000 + i * 7)
const [gale, share, crowd, rush, gift] = OMENS

/** 風と、その吹き返しの、強さ */
const push = (z?: Zone): number => (z?.type === 'wind' ? z.push : 0)
const winds = (l: Leg): number[] =>
  l.zones.flatMap((z) => (z.type === 'wind' ? [push(z), push(z.after)] : []))

describe('きょうのお題', () => {
  it('5 つが、日ごとに順ぐり。あしたは、必ずちがう', () => {
    for (let day = 20800; day < 20840; day++) {
      expect(omenOf(day)).toBeDefined()
      expect(omenOf(day)).not.toBe(omenOf(day + 1))
      expect(omenOf(day)).toBe(omenOf(day + 5))
    }
    expect(new Set(OMENS.map((o) => o.name)).size).toBe(5)
  })

  it('お題がなければ、ふだんの点。お題は、点か町の機嫌を、1 つだけ変える', () => {
    const usual = { quick: FLAIR.quick, graze: FLAIR.graze, tip: 0, feast: 1 }
    expect(perkOf()).toEqual(usual)
    expect(perkOf(gale)).toEqual({ ...usual, quick: 4 })
    expect(perkOf(share)).toEqual(usual)
    expect(perkOf(crowd)).toEqual({ ...usual, graze: 3 })
    expect(perkOf(rush)).toEqual({ ...usual, tip: 6 })
    expect(perkOf(gift)).toEqual({ ...usual, feast: 2 })
  })

  it('大風の日は、風だけが 1.35 倍。川の吹き返しも、同じだけ強い', () => {
    let after = 0
    for (let leg = 0; leg < LEGS.length; leg++)
      for (const seed of SEEDS) {
        const a = buildLeg(leg, seed)
        const b = buildLeg(leg, seed, { omen: gale })
        const [u, w] = [winds(a), winds(b)]
        expect(w).toHaveLength(u.length)
        u.forEach((p, i) => expect(w[i]).toBeCloseTo(p * 1.35, 6))
        after += b.zones.filter((z) => z.type === 'wind' && z.after).length
        expect(b.obstacles).toEqual(a.obstacles)
        expect(b.pickups).toEqual(a.pickups)
      }
    expect(after).toBeGreaterThan(0)
  })

  it('おすそわけの日は、道ばたの札が 1 枚ずつ多い。6 枚まで。女将が投げる分は、変わらない', () => {
    for (let leg = 0; leg < LEGS.length; leg++)
      for (const seed of SEEDS) {
        const a = buildLeg(leg, seed).pickups
        buildLeg(leg, seed, { omen: share }).pickups.forEach((p, i) => {
          expect(p.count).toBe(p.auto ? a[i].count : Math.min(6, a[i].count + 1))
        })
      }
  })

  it('大急ぎの日は、町が 8% 速いだけ。1 軒の長さも、注文も、同じ', () => {
    LEGS.forEach((l, leg) => {
      const { spec } = buildLeg(leg, 3, { omen: rush })
      expect(spec.speed).toBeCloseTo(l.speed * 1.08, 6)
      expect(spec).toMatchObject({ length: l.length, order: l.order, base: l.base })
    })
  })

  it('ご祝儀の日は、大盛りの軒だけ、倍がもう 1 つ増える。次の軒へは、持ち越さない', () => {
    const { feast } = perkOf(gift)
    const two = served(served(FRESH, 12, 12), 18, 18)
    expect(timesOf(two, 28, 22, feast)).toBe(timesOf(two, 28, 22) + 1)
    expect(timesOf(two, 22, 22, feast)).toBe(timesOf(two, 22, 22))
    expect(served(two, 28, 22)).toEqual(served(two, 22, 22))
    expect(
      fameOf({ n: 28, order: 22, flair: 0, times: timesOf(two, 28, 22, feast) }),
    ).toBe((28 + 6) * 5)
  })
})
