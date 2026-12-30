/** 画面の四角 [左, 上, 右, 下]。単位は、使うところでそろえる */
export type Box = readonly [number, number, number, number]
/** 書き文字を重ねたくない所。w = 重さ */
export interface Block {
  box: Box
  w: number
}

/** 入る所がなければ、この順に小さくする */
const SIZES = [1, 0.9, 0.8, 0.7, 0.6]
/** 置きたい所から 1 画面分はなれるごとの損と、小さくするごとの損 */
const FAR = 0.55
const SMALL = 1.1
/** 候補の刻み (画面の幅・高さに対して) */
const STEPS = 28

/** 重なっている広さ */
export const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))

/**
 * 書き文字の置き場所。area の中で、いちばん物に重ならず、want に近い所を選ぶ。
 * w, h = 文字の大きさ。返すのは、真ん中と、縮める割合
 */
export function roomFor(
  w: number,
  h: number,
  want: readonly [number, number],
  area: Box,
  blocks: readonly Block[],
): { x: number; y: number; k: number } {
  const wide = area[2] - area[0]
  const tall = area[3] - area[1]
  let best = { x: want[0], y: want[1], k: 1 }
  let least = Infinity
  for (const k of SIZES) {
    const hw = (w * k) / 2
    const hh = (h * k) / 2
    if (hw * 2 > wide || hh * 2 > tall) continue
    for (let i = 0; i <= STEPS; i++)
      for (let j = 0; j <= STEPS; j++) {
        const x = area[0] + hw + ((wide - hw * 2) * i) / STEPS
        const y = area[1] + hh + ((tall - hh * 2) * j) / STEPS
        const me: Box = [x - hw, y - hh, x + hw, y + hh]
        let bad =
          FAR * Math.hypot((x - want[0]) / wide, (y - want[1]) / tall) + SMALL * (1 - k)
        for (const b of blocks) {
          bad += (b.w * overlap(me, b.box)) / (hw * hh * 4)
          if (bad >= least) break
        }
        if (bad < least) {
          least = bad
          best = { x, y, k }
        }
      }
  }
  return best
}
