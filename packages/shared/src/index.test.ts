import { describe, expect, it } from 'vitest'
import {
  dayOf,
  insertScore,
  sanitizeScore,
  validateNickname,
  type ScoreEntry,
} from './index'

const entry = (name: string, score: number): ScoreEntry => ({
  name,
  score,
  zone: 0,
  at: '2026-09-02T00:00:00.000Z',
})

describe('validateNickname', () => {
  it('trims and accepts a normal name', () => {
    expect(validateNickname('  ねこ  ')).toEqual({ ok: true, value: 'ねこ' })
  })
  it('rejects empty', () => {
    expect(validateNickname('   ').ok).toBe(false)
  })
  it('rejects over 20 chars', () => {
    expect(validateNickname('あ'.repeat(21)).ok).toBe(false)
    expect(validateNickname('あ'.repeat(20)).ok).toBe(true)
  })
  it('rejects control characters', () => {
    expect(validateNickname('a' + String.fromCharCode(1) + 'b').ok).toBe(false)
  })
})

describe('sanitizeScore', () => {
  it('floors valid numbers', () => {
    expect(sanitizeScore(123.9)).toBe(123)
  })
  it('rejects negative / non-finite / non-number', () => {
    expect(sanitizeScore(-1)).toBeNull()
    expect(sanitizeScore(Number.NaN)).toBeNull()
    expect(sanitizeScore('5' as unknown)).toBeNull()
    expect(sanitizeScore(1e12)).toBeNull()
  })
})

describe('dayOf', () => {
  it('日本時間の 0 時に、日が変わる', () => {
    const before = dayOf(Date.parse('2026-12-30T14:59:59Z'))
    expect(dayOf(Date.parse('2026-12-30T15:00:00Z'))).toBe(before + 1)
    expect(dayOf(0)).toBe(0)
  })
})

describe('insertScore', () => {
  it('inserts in descending order and returns 1-based rank', () => {
    const list = [entry('a', 300), entry('b', 200), entry('c', 100)]
    const r = insertScore(list, entry('x', 250))
    expect(r.rank).toBe(2)
    expect(r.list.map((e) => e.score)).toEqual([300, 250, 200, 100])
  })
  it('ties go after existing entries', () => {
    const list = [entry('a', 200)]
    const r = insertScore(list, entry('x', 200))
    expect(r.rank).toBe(2)
  })
  it('同じ名前は、いちばん良い記録だけを残す', () => {
    const list = [entry('a', 90), entry('x', 60), entry('b', 40)]
    const up = insertScore(list, entry('x', 108))
    expect(up.list.map((e) => [e.name, e.score])).toEqual([
      ['x', 108],
      ['a', 90],
      ['b', 40],
    ])
    expect(up.rank).toBe(1)
    const down = insertScore(list, entry('x', 50))
    expect(down.list).toEqual(list)
    expect(down.rank).toBe(2)
  })
  it('caps list length at keep', () => {
    const list = Array.from({ length: 5 }, (_, i) => entry(`p${i}`, 500 - i))
    const r = insertScore(list, entry('x', 1), 5)
    expect(r.list).toHaveLength(5)
    expect(r.rank).toBe(6)
  })
})
