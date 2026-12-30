import { FLAIR } from './tuning'

/**
 * きょうのお題。町の機嫌か、点の付き方が、日ごとに 1 つだけ変わる。
 * 一度でも届けたことのある人だけ。はじめての人は、いつも同じ町から
 */
export interface Omen {
  /** 題の縦札と、走り出しの大札に出す */
  name: string
  say: string
  /** 風の強さ・町の速さ (倍) */
  wind?: number
  speed?: number
  /** 道ばたの人が、これだけ多くくれる */
  gift?: number
  /** 腕前。早わざ・すれすれ・1 軒届けるごと */
  quick?: number
  graze?: number
  tip?: number
  /** 大盛りにしたとき、その軒だけ増える倍 */
  feast?: number
  /** 道ばたの人の多さ (倍)。見た目だけ */
  crowd?: number
}

export const OMENS: readonly Omen[] = [
  { name: '大風の日', say: '早わざは、四点', wind: 1.35, quick: 4 },
  { name: 'おすそわけの日', say: '一枚ずつ、多くくれる', gift: 1 },
  { name: '人出の日', say: 'すれすれは、三点', graze: 3, crowd: 1.8 },
  { name: '大急ぎの日', say: '一軒ごとに、六点', speed: 1.08, tip: 6 },
  { name: 'ご祝儀の日', say: '大盛りの倍、もう一つ', feast: 2 },
]

/** その日のお題。日の番号で、順ぐりに */
export const omenOf = (day: number): Omen => OMENS[day % OMENS.length]

/** 腕前の点と、大盛りの倍。お題がなければ、ふだんのまま */
export const perkOf = (o?: Omen) => ({
  quick: o?.quick ?? FLAIR.quick,
  graze: o?.graze ?? FLAIR.graze,
  tip: o?.tip ?? 0,
  feast: o?.feast ?? 1,
})
