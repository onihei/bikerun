import { describe, expect, it } from 'vitest'
import { feastOf, LEGS } from './course'
import {
  bonus,
  fameOf,
  FRESH,
  nextTimes,
  served,
  spilt,
  timesOf,
  type Streak,
} from './fame'

/** n 軒、落とさずに、注文どおり届けたあと */
const after = (n: number): Streak => {
  let s = FRESH
  for (let i = 0; i < n; i++) s = served(s, 12, 12)
  return s
}

describe('評判', () => {
  it('おまけは 2 度数え、腕前を足して、倍を掛ける', () => {
    expect(bonus({ n: 10, order: 12 })).toBe(0)
    expect(fameOf({ n: 10, order: 12, flair: 0, times: 1 })).toBe(10)
    expect(fameOf({ n: 17, order: 12, flair: 3, times: 2 })).toBe((17 + 5 + 3) * 2)
  })

  it('倍は、続けた軒数。大盛りなら、その軒だけ 1 つ多い', () => {
    expect([0, 1, 4, 5].map((n) => timesOf(after(n), 12, 12))).toEqual([1, 2, 5, 6])
    expect(timesOf(after(2), feastOf(12), 12)).toBe(4)
    expect(nextTimes(served(after(2), feastOf(12), 12))).toBe(4)
  })

  it('注文に足りない軒では、倍は伸びない。減りもしない', () => {
    expect([0, 1, 4, 5].map((n) => timesOf(after(n), 11, 12))).toEqual([1, 1, 4, 5])
    expect(served(after(3), 11, 12)).toEqual(after(3))
    // 1 枚も取らずに、軽い塔で走りとおすより、注文を積むほうが、ずっと得
    const lap = (full: boolean) =>
      LEGS.reduce(
        ({ s, sum }, { order, base }) => {
          const n = full ? order : base
          return {
            s: served(s, n, order),
            sum: sum + fameOf({ n, order, flair: 0, times: timesOf(s, n, order) }),
          }
        },
        { s: FRESH, sum: 0 },
      ).sum
    expect(lap(true)).toBeGreaterThan(lap(false) * 5)
  })

  it('落とした次の 1 回で届ければ、倍の半分 (切り上げ) が戻る。2 度つづけて落とすと、はじめから', () => {
    const back = [1, 2, 3, 4, 5, 6, 10].map((t) => nextTimes(spilt(after(t - 1), false)))
    expect(back).toEqual([1, 1, 2, 2, 3, 3, 5])
    const s = spilt(after(4), false)
    expect(nextTimes(spilt(s, true))).toBe(1)
    // 取り返したら、そこから、また 1 つずつ
    expect(nextTimes(served(s, 12, 12))).toBe(4)
  })

  it('落とさずに回れば、注文どおりで 368、ぜんぶ大盛りで 752', () => {
    const run = (feast: boolean) => {
      let s = FRESH
      let sum = 0
      for (const { order } of LEGS) {
        const n = feast ? feastOf(order) : order
        sum += fameOf({ n, order, flair: 0, times: timesOf(s, n, order) })
        s = served(s, n, order)
      }
      return sum
    }
    expect([run(false), run(true)]).toEqual([368, 752])
  })
})
