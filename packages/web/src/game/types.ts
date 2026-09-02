export type ObstacleKind = 'hurdle' | 'pit' | 'ramp' | 'roof'
/** 越えるのに必要なジャンプの種類 */
export type JumpType = 'single' | 'double'

export interface Obstacle {
  kind: ObstacleKind
  /** コース上の開始位置（メートル） */
  dist: number
  /** 進行方向の長さ */
  length: number
  /** hurdle: 天面の高さ / ramp: リップの高さ / roof: 天井の高さ / pit: 0 */
  height: number
  /** 見た目のバリエーション（hurdle のみ。4 = 高い壁） */
  variant: number
  /** hurdle/pit: 越えるのに必要なジャンプ。ramp/roof は 'single'（未使用） */
  jump: JumpType
  /** 後方へ抜けた */
  passed: boolean
  /** PERFECT/GOOD 判定済み */
  judged: boolean
  /** 通過中の最小クリアランス（hurdle の CLOSE 判定用） */
  clearance: number
}

export interface Coin {
  dist: number
  /** 路面からの高さ（自転車の胴体中心と比較する） */
  y: number
  taken: boolean
  missed: boolean
}

export interface PatternResult {
  obstacles: Obstacle[]
  coins: Coin[]
  /** このパターンが消費するコース長（次のスポーン位置までの距離） */
  length: number
}

export type SpawnFn = (
  dist: number,
  difficulty: number,
  rnd: () => number,
) => PatternResult
