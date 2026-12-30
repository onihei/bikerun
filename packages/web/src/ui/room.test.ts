import { describe, expect, it } from 'vitest'
import { roomFor, type Block, type Box } from './room'

const AREA: Box = [2, 14, 98, 100]
const hits = (p: { x: number; y: number; k: number }, w: number, h: number, b: Block) => {
  const [l, t, r, d] = b.box
  return (
    p.x + (w * p.k) / 2 > l + 0.01 &&
    p.x - (w * p.k) / 2 < r - 0.01 &&
    p.y + (h * p.k) / 2 > t + 0.01 &&
    p.y - (h * p.k) / 2 < d - 0.01
  )
}

describe('書き文字の置き場所', () => {
  it('じゃまがなければ、置きたい所に、そのままの大きさで', () => {
    const p = roomFor(50, 20, [50, 40], AREA, [])
    expect(p.k).toBe(1)
    expect(Math.hypot(p.x - 50, p.y - 40)).toBeLessThan(3)
  })
  it('塔と枚数の札をよける', () => {
    const tower: Block = { box: [22, 40, 48, 110], w: 3 }
    const tag: Block = { box: [52, 44, 88, 60], w: 3 }
    const p = roomFor(50, 20, [36, 48], AREA, [tower, tag])
    expect(hits(p, 50, 20, tower)).toBe(false)
    expect(hits(p, 50, 20, tag)).toBe(false)
  })
  it('入る所がなければ、小さくなる', () => {
    const tower: Block = { box: [30, 0, 56, 110], w: 3 }
    const p = roomFor(50, 20, [36, 48], AREA, [tower])
    expect(p.k).toBeLessThan(1)
    expect(hits(p, 50, 20, tower)).toBe(false)
  })
})
