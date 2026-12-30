import type { Kind, Obstacle } from '../core/course'

/** 物の絵。いくつかあるものは、番号で選ぶ。動く物は左を向いて描いてある */
export const ART: Record<Kind, readonly string[]> = {
  mikan: ['mikan'],
  bin: ['bin'],
  taru: ['taru'],
  sign: ['sign'],
  cart: ['cart'],
  dog: ['dog'],
  kid: ['kid'],
  oke: ['oke'],
  geta: ['geta'],
  // 子を背負った人とお年寄りは、道のまん中に立たせない
  umbrella: ['ub_man', 'ub_lady', 'ub_boy', 'ub_geisha'],
  taxi: ['taxi'],
  tram: ['tram'],
  pilgrim: ['p_furi', 'p_gaku', 'p_haori', 'p_dango', 'p_fuku'],
  stall: ['st_oden', 'st_daruma', 'st_amazake', 'st_kumade'],
  yukidaruma: ['yukidaruma'],
  drunk: ['drunk'],
  barrel: ['barrel'],
  kadomatsu: ['kadomatsu'],
  yuki: ['yuki'],
}

/** 道の上の物に、絵を割りふる。同じ人が続けて出ないよう、しばらく出ていない絵から選ぶ */
export function castOf(list: readonly Obstacle[]): Map<number, string> {
  const last = new Map<string, number>()
  const out = new Map<number, string>()
  for (const o of [...list].sort((a, b) => a.z - b.z)) {
    const l = ART[o.kind]
    const from = o.id % l.length
    const turn = [...l.slice(from), ...l.slice(0, from)]
    const name =
      o.kind === 'umbrella' && o.move
        ? 'umbrella'
        : turn.reduce((a, b) => ((last.get(b) ?? -1) < (last.get(a) ?? -1) ? b : a))
    last.set(name, o.z)
    out.set(o.id, name)
  }
  return out
}

/** 人と犬。ぶつかっても寝かせない。跳びのいて、立ったまま驚く */
export const ALIVE: ReadonlySet<Kind> = new Set<Kind>([
  'umbrella',
  'pilgrim',
  'kid',
  'dog',
  'drunk',
])
/** ぶつかっても倒れない、重い物。揺れるだけ */
export const HEAVY: ReadonlySet<Kind> = new Set<Kind>([
  'taxi',
  'stall',
  'geta',
  'cart',
  'tram',
])

/** 主役の手前を通るとき、網点になって透ける物。背の低い物は、主役を隠さないので、透けさせない */
export const SHEER: ReadonlySet<Kind> = new Set<Kind>([
  'umbrella',
  'pilgrim',
  'drunk',
  'taxi',
  'stall',
  'geta',
  'cart',
  'tram',
])

/** はねられたとき、飛び散る物 [絵, 大きさの倍率]。絵の名前ごと。はじめの 3 つは、押しのけたときにも出る */
export const SPILL: Record<string, readonly (readonly [string, number])[]> = {
  bin: [
    ['b_shinbun', 1],
    ['b_kan', 1],
    ['b_hone', 1.3],
    ['b_shinbun', 0.8],
  ],
  taru: [
    ['b_nawa', 1.2],
    ['b_shizuku', 1.2],
    ['b_shizuku', 0.9],
    ['b_shizuku', 1.4],
  ],
  sign: [
    ['b_ita', 0.9],
    ['b_ita', 1.2],
    ['b_ita', 1.1],
  ],
  oke: [
    ['b_taga', 1.3],
    ['b_oke', 1.1],
    ['b_oke', 1.3],
    ['b_oke', 1.2],
  ],
  yukidaruma: [
    ['b_yuki2', 1.2],
    ['b_yuki1', 0.9],
    ['b_yuki2', 0.9],
    ['b_yuki1', 1.2],
    ['b_yuki2', 1.4],
  ],
  kadomatsu: [
    ['b_matsu', 0.9],
    ['b_take', 1],
    ['b_nawa', 1.1],
    ['b_take', 1.3],
    ['b_matsu', 1.1],
  ],
  yuki: [
    ['b_yuki1', 1.5],
    ['b_yuki2', 1.6],
    ['b_yuki1', 1.1],
    ['b_yuki2', 1.2],
    ['b_yuki1', 1.8],
    ['b_yuki2', 1],
  ],
  taxi: [
    ['b_taga', 1.3],
    ['b_ita', 0.8],
  ],
  mikan: [
    ['b_mikan', 1],
    ['b_mikan', 1],
    ['b_mikan', 1],
    ['b_mikan', 1],
    ['b_mikan', 1],
  ],
  st_daruma: [
    ['b_daruma1', 1.2],
    ['b_daruma2', 1.2],
    ['b_daruma3', 1.2],
    ['b_daruma1', 0.9],
    ['b_daruma3', 0.9],
  ],
  st_oden: [
    ['b_kushi', 1.2],
    ['b_daikon', 1.3],
    ['b_egg', 1.3],
    ['b_kushi', 1.2],
    ['b_daikon', 1.3],
  ],
  st_amazake: [
    ['b_choko', 1.4],
    ['b_choko', 1.4],
    ['b_choko', 1.4],
    ['b_choko', 1.4],
  ],
  st_kumade: [
    ['b_okame', 1.3],
    ['b_koban', 1.1],
    ['b_koban', 1.1],
    ['b_tawara', 1.2],
    ['b_koban', 1.1],
  ],
  cart: [
    ['b_tawara', 2.2],
    ['b_tawara', 2],
  ],
  geta: [
    ['zori', 1],
    ['zori', 1],
    ['zori', 1],
  ],
}

/** 除夜の鐘で、雪の落ちる枝。幹と、枝の付け根の所 (道の中心から)、付け根の高さ (m) */
export const BOUGH = { trunk: 6.4, x: 5.9, y: 4.5 }

/** 走る犬と子ども、千鳥足の人。足を開いた絵と閉じた絵を、この長さ (m) 進むごとに入れ替える */
export const STRIDE: Partial<Record<Kind, number>> = { dog: 0.32, kid: 0.45, drunk: 0.42 }

/** 道に沿って動くとき、歩く (転がる) コマのある物 */
export const PACED: ReadonlySet<Kind> = new Set<Kind>(['umbrella', 'pilgrim', 'barrel'])

/** 道に沿って動く物の、いまのコマ。gone = その物が進んだ長さ (m)、+ は先を行く向き */
export function paceOf(kind: Kind, name: string, away: boolean, gone: number): string {
  // 樽は、手前の面が下から上へ回る
  if (kind === 'barrel') return `barrel_r${1 + (((Math.floor(gone / 0.88) % 3) + 3) % 3)}`
  return `${name}_${away ? 'b' : 'f'}${1 + (((Math.floor(gone / 0.62) % 2) + 2) % 2)}`
}
