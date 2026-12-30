import { describe, expect, it } from 'vitest'
import { Fineness } from './fineness'

/** secs 秒のあいだ回して、変わった細かさを順に返す。gap = その細かさでの、コマの間 (ms) */
function play(f: Fineness, secs: number, gap: (v: number) => number, calm = false) {
  const seen: number[] = []
  for (let t = 0; t < secs * 1000;) {
    const g = gap(f.value)
    t += g
    if (f.step(g, calm)) seen.push(+f.value.toFixed(2))
  }
  return seen
}

describe('絵の細かさ', () => {
  it('間に合っている端末では、変えない', () => {
    expect(play(new Fineness(), 60, () => 16.7)).toEqual([])
    expect(play(new Fineness(), 60, () => 8.3)).toEqual([])
  })
  it('いつも毎秒 30 コマの端末では、試してだめなら、元に戻して、もう下げない', () => {
    const f = new Fineness()
    expect(play(f, 6, () => 33.3)).toEqual([0.8, 0.64, 0.51, 1])
    expect(play(f, 120, () => 33.3, true)).toEqual([])
    expect(f.value).toBe(1)
  })
  it('絵のせいで遅い端末では、間に合う所まで下げて、とどまる', () => {
    const f = new Fineness()
    expect(play(f, 60, (v) => 5 + 22 * v * v)).toEqual([0.8])
    const g = new Fineness()
    expect(play(g, 60, (v) => 8 + 40 * v * v)).toEqual([0.8, 0.64, 0.51])
    // 粗くして速くなったのなら、あとで熱を持って遅くなっても、粗いまま
    expect(play(g, 60, (v) => 20 + 60 * v * v)).toEqual([])
    expect(g.value).toBeLessThan(0.55)
  })
  it('画面の書きかえに合わせて、30 と 60 のどちらかになる端末でも、60 になる所まで下げる', () => {
    const sync = (work: number) => (v: number) => (4 + work * v * v > 16.7 ? 33.3 : 16.7)
    expect(play(new Fineness(), 60, sync(19))).toEqual([0.8])
    expect(play(new Fineness(), 60, sync(40))).toEqual([0.8, 0.64, 0.51])
  })
  it('余裕が続けば、走っていないときに、1 段もどす。もどしてすぐ遅れたら、もう上げない', () => {
    const f = new Fineness()
    const heavy = (v: number) => (v > 0.9 ? 30 : 14)
    expect(play(f, 5, heavy)).toEqual([0.8])
    expect(play(f, 40, heavy)).toEqual([])
    expect(play(f, 60, heavy, true)).toEqual([1, 0.8])
    expect(play(f, 60, heavy, true)).toEqual([])
  })
})
