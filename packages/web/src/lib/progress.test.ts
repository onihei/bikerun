import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildLeg, feastOf, LEGS } from '../core/course'
import { fameOf, FRESH, served, timesOf } from '../core/fame'
import { nextRank, rankOf } from '../ui/lines'
import { listOf } from './api'
import { getNickname, setNickname, tidyName } from './nickname'
import {
  countSeals,
  loadProgress,
  saveProgress,
  SEALS,
  sealOf,
  tidy,
  turnDay,
} from './progress'

/** 端末の記録の、かわり */
const store = new Map<string, string>()
let full = false
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new DOMException('いっぱい', 'QuotaExceededError')
    store.set(k, v)
  },
})
beforeEach(() => {
  store.clear()
  full = false
})
const KEY = 'perorian:hyouban'

describe('端末の記録', () => {
  it('こわれた記録でも、入口で止まらない。数は数に、区間は 5 つのうちに', () => {
    for (const raw of [
      '{',
      'null',
      '[]',
      '7',
      '"x"',
      '{"leg":"a","best":"<b>","seals":-1}',
    ]) {
      store.set(KEY, raw)
      expect(loadProgress(5)).toMatchObject({ best: 0, leg: 0, seals: 0, day: 5 })
    }
    expect(tidy({ leg: 7, best: 12.5, seals: 1e6, mute: 1, drag: NaN })).toMatchObject({
      leg: 4,
      best: 12,
      seals: 1e6 & 1023,
      mute: false,
      drag: 0,
    })
  })
  it('日が替わると、つづきと、きょうの最高は白紙。通算の最高と判は残る', () => {
    const p = loadProgress(5)
    Object.assign(p, { best: 90, today: 90, sent: 90, leg: 3, seals: 5 })
    saveProgress(p, [], 5)
    expect(loadProgress(5)).toMatchObject({ best: 90, today: 90, leg: 3 })
    expect(loadProgress(6)).toMatchObject({
      best: 90,
      today: 0,
      sent: 0,
      leg: 0,
      seals: 5,
    })
    expect(turnDay(p, 6)).toMatchObject({ best: 90, today: 0, sent: 0, leg: 0, day: 6 })
  })
  it('前の晩の評判は、遊んだ日から持ち越す。休んだ日があっても、消えない', () => {
    const p = loadProgress(5)
    expect(p.eve).toBe(0)
    Object.assign(p, { best: 200, today: 120 })
    saveProgress(p, [], 5)
    expect(loadProgress(5).eve).toBe(0)
    const next = loadProgress(6)
    expect(next.eve).toBe(120)
    saveProgress(next, [], 6)
    // 6 日めは、開いただけ。前の晩は、5 日めのまま
    expect(loadProgress(9)).toMatchObject({ eve: 120, today: 0, best: 200 })
    // その日のうちに何度あそんでも、くらべる相手は、変わらない
    Object.assign(next, { today: 90 })
    saveProgress(next, [], 6)
    expect(loadProgress(6)).toMatchObject({ eve: 120, today: 90 })
    expect(loadProgress(7).eve).toBe(90)
  })
  it('二つの窓で遊んでも、よいほうの記録が残る', () => {
    const a = loadProgress(5)
    const b = loadProgress(5)
    Object.assign(b, { best: 354, today: 354, sent: 354, seals: 960, drag: 2 })
    saveProgress(b, [], 5)
    Object.assign(a, { best: 100, today: 100, seals: 3, lean: 1 })
    saveProgress(a, [], 5)
    const want = { best: 354, today: 354, sent: 354, seals: 963, drag: 2, lean: 1 }
    expect(a).toMatchObject(want)
    expect(loadProgress(5)).toMatchObject(want)
  })
  it('きのうから開いたままの窓は、きょうの窓の分を消さない', () => {
    const old = loadProgress(5)
    const now = loadProgress(6)
    Object.assign(now, { today: 40, best: 40, leg: 2 })
    saveProgress(now, [], 6)
    Object.assign(old, { today: 300, best: 300, leg: 4 })
    saveProgress(old, [], 6)
    expect(loadProgress(6)).toMatchObject({ today: 40, leg: 2, best: 300 })
    expect(old).toMatchObject({ day: 5, today: 300, leg: 4 })
  })
  it('日をまたいで遊んでいる窓でも、きょうの分がまだなければ、きのうの分を残す', () => {
    const p = loadProgress(5)
    Object.assign(p, { today: 70, best: 70, leg: 2 })
    saveProgress(p, [], 6)
    expect(loadProgress(6)).toMatchObject({ today: 0, eve: 70, best: 70 })
  })
  it('種を指して開いた練習の窓は、きょうの分にも、前の晩にも、さわらない', () => {
    const real = loadProgress(900)
    Object.assign(real, { today: 640, best: 640, sent: 640, leg: 3, eve: 200 })
    saveProgress(real, [], 900)
    const drill = loadProgress(101)
    Object.assign(drill, { today: 700, best: 700, leg: 1, seals: 4 })
    saveProgress(drill, [], 900)
    const left = { today: 640, sent: 640, leg: 3, eve: 200, best: 700, seals: 4 }
    expect(loadProgress(900)).toMatchObject(left)
    // 日が替わってから、練習だけした人にも、きのうの分が、前の晩として残る
    saveProgress(loadProgress(101), [], 901)
    expect(loadProgress(901)).toMatchObject({ today: 0, eve: 640, best: 700 })
  })
  it('時計が進んでいた端末でも、きょうの分は残る', () => {
    const wrong = loadProgress(6)
    Object.assign(wrong, { today: 300, best: 300, sent: 300 })
    saveProgress(wrong, [], 6)
    const p = loadProgress(5)
    Object.assign(p, { today: 466, best: 466, leg: 3 })
    saveProgress(p, [], 5)
    expect(loadProgress(5)).toMatchObject({ day: 5, today: 466, leg: 3, best: 466 })
  })
  it('落として忘れた手ほどきは、端末の記録からも減る。ほかは減らない', () => {
    const p = loadProgress(5)
    Object.assign(p, { lean: 4, rail: 3 })
    saveProgress(p, [], 5)
    Object.assign(p, { lean: 2, rail: 1 })
    saveProgress(p, ['lean'], 5)
    expect(p).toMatchObject({ lean: 2, rail: 3 })
    saveProgress(p, [], 5)
    expect(loadProgress(5)).toMatchObject({ lean: 2, rail: 3 })
  })
  it('書けない端末でも、止まらない', () => {
    full = true
    store.set('kaeru:userName', 'かえる')
    expect(() => saveProgress(loadProgress(5))).not.toThrow()
    expect(getNickname()).toBe('かえる')
    expect(() => setNickname('みそら')).not.toThrow()
  })
  it('名前は、番付に載る形にそろえる', () => {
    expect(tidyName('  そば  ')).toBe('そば')
    expect(tidyName(' \n\t ')).toBeNull()
    expect(tidyName(null)).toBeNull()
    expect([...tidyName('🍜'.repeat(30))!]).toHaveLength(20)
  })
})

describe('番付の返事', () => {
  it('「きょう」のない返事は、つながらなかったのと同じ。こわれた行は、とばす', () => {
    for (const v of [null, {}, 'x', { top: [] }, { today: 'x' }])
      expect(() => listOf(v)).toThrow()
    const ok = { name: '甲', score: 3, zone: 1, at: '' }
    expect(listOf({ today: [ok, null, 7, { name: '乙' }, { score: 1 }] }).today).toEqual([
      ok,
    ])
  })
})

describe('判取帳', () => {
  it('町が 5 つ、判が 2 つずつ。どれも別の場所に押される', () => {
    const all = LEGS.flatMap((_, l) => [sealOf(l, 'feast'), sealOf(l, 'whole')])
    expect(new Set(all).size).toBe(SEALS)
    expect(countSeals(all.reduce((a, b) => a | b, 0))).toBe(SEALS)
    // 同じ判を 2 度もらっても、増えない
    expect(countSeals(sealOf(2, 'feast') | sealOf(2, 'feast'))).toBe(1)
    expect(countSeals(0)).toBe(0)
  })
})

describe('呼び名', () => {
  it('次の呼び名まで、あといくつかが、いつも正しい', () => {
    for (let n = 0; n < 9000; n++) {
      const next = nextRank(n)
      if (!next) continue
      expect(next.need).toBeGreaterThan(0)
      expect(rankOf(n + next.need)).toBe(next.name)
      expect(rankOf(n + next.need - 1)).toBe(rankOf(n))
    }
  })
  /** 腕前なしで、ぴったり n 枚ずつ、落とさずに何周か続けたときの評判 */
  const run = (n: (order: number) => number, laps: number): number => {
    let sum = 0
    let streak = FRESH
    for (let k = 0; k < laps * LEGS.length; k++) {
      const { order } = LEGS[k % LEGS.length]
      const times = timesOf(streak, n(order), order)
      sum += fameOf({ n: n(order), order, flair: 0, times })
      streak = served(streak, n(order), order)
    }
    return sum
  }
  it('注文どおりに落とさず回れば「名人」。大盛りで回れば「そば屋の語り草」で、腕前を足せば、その上', () => {
    expect(run((o) => o, 1)).toBe(368)
    expect(rankOf(368)).toBe('名人')
    expect(run(feastOf, 1)).toBe(752)
    expect(rankOf(752)).toBe('そば屋の語り草')
    expect(nextRank(752)!.need).toBeLessThan(60)
  })
  it('いちばん上の呼び名は、大盛りのまま四周めまでに届く。二周では届かない', () => {
    expect(nextRank(run(feastOf, 2))).not.toBeNull()
    expect(nextRank(run(feastOf, 4))).toBeNull()
  })
})

describe('評判', () => {
  it('おまけは、もう一度数える。足りなくても、引かない', () => {
    expect(fameOf({ n: 12, order: 12, flair: 0, times: 1 })).toBe(12)
    expect(fameOf({ n: 17, order: 12, flair: 0, times: 1 })).toBe(22)
    expect(fameOf({ n: 9, order: 12, flair: 0, times: 1 })).toBe(9)
    expect(fameOf({ n: 17, order: 12, flair: 3, times: 4 })).toBe(100)
  })
  it('道に出ている札だけで、どの町も大盛りに届く。慣れた人の商店街でも', () => {
    for (const seed of [1, 20451, 20452, 20453, 20454, 20455])
      for (const fit of [{}, { brisk: true }, { brisk: true, lap: 1 }])
        LEGS.forEach((l, i) => {
          const leg = buildLeg(i, seed, fit)
          const all = leg.spec.base + leg.pickups.reduce((b, p) => b + p.count, 0)
          expect(all, `${l.name} 種${seed}`).toBeGreaterThanOrEqual(feastOf(l.order) + 3)
        })
  })
})
