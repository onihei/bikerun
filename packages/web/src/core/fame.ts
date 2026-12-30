import { feastOf } from './course'

/** 1 軒ぶんの、届けた中身 */
export interface Haul {
  /** 届けた枚数と、注文 */
  n: number
  order: number
  /** 腕前。すれすれでかわした・早わざで立て直した */
  flair: number
  /** 掛かる倍 (timesOf) */
  times: number
}

/** 注文より多い分。大晦日のおまけは、もう一度数える */
export const bonus = (h: Pick<Haul, 'n' | 'order'>): number => Math.max(0, h.n - h.order)

/** 評判 = (枚数 + おまけ + 腕前) × 倍 */
export const fameOf = (h: Haul): number => (h.n + bonus(h) + h.flair) * h.times

/** 倍のもと */
export interface Streak {
  /** 落とさずに、続けて注文どおりに届けた軒数 */
  chain: number
  /** 落としたあとに、取り返した分 */
  kept: number
}
export const FRESH: Streak = { chain: 0, kept: 0 }

/** 次の軒に、注文どおりに届けたら掛かる倍。続けた軒数 (その軒も) に、取り返した分を足す */
export const nextTimes = (s: Streak): number => s.kept + s.chain + 1

/**
 * いま n 枚届けたら掛かる倍。注文に足りなければ、この軒では伸びない。大盛りなら、その軒だけ、もう 1 つ (お題しだいで 2 つ)。
 * 足りなくても同じだけ伸びるなら、「1 枚も取らずに、軽い塔で走る」のが、いちばん得になってしまう
 */
export const timesOf = (s: Streak, n: number, order: number, feast = 1): number =>
  Math.max(1, nextTimes(s) - (n < order ? 1 : 0)) + (n >= feastOf(order) ? feast : 0)

/**
 * 落とした。倍は、はじめから。ただし、その町でまだ 1 度めなら、次の 1 回で注文を届ければ、半分 (切り上げ) が戻る。
 * again = 同じ町で、もう落としている
 */
export const spilt = (s: Streak, again: boolean): Streak => ({
  chain: 0,
  kept: again ? 0 : Math.ceil(nextTimes(s) / 2) - 1,
})

/** 届けた。注文に足りなければ、倍は据え置き */
export const served = (s: Streak, n: number, order: number): Streak =>
  n < order ? s : { ...s, chain: s.chain + 1 }
