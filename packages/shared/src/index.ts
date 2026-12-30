export const NICKNAME_MAX = 20

export type NicknameResult = { ok: true; value: string } | { ok: false; reason: string }

export function validateNickname(raw: string): NicknameResult {
  const value = raw.trim()
  if (!value) return { ok: false, reason: '名前を入力してください' }
  if ([...value].length > NICKNAME_MAX) {
    return { ok: false, reason: `${NICKNAME_MAX}文字以内で入力してください` }
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, reason: '使用できない文字が含まれています' }
  }
  return { ok: true, value }
}

export interface ScoreEntry {
  name: string
  /** 評判 */
  score: number
  /** 届けた軒数 (次の周へ続けると、5 を超える) */
  zone: number
  at: string
}

export interface HighscoreListPayload {
  /** これまでの番付 */
  top: ScoreEntry[]
  /** きょうの番付 (日本時間)。町は日替わりなので、くらべるのは同じ日の記録 */
  today: ScoreEntry[]
}

export interface SubmitScoreResponse extends HighscoreListPayload {
  /** きょうの番付での順位 */
  rank: number
}

/** 日本時間での、日の番号。町の種にも、番付の日付にも使う */
export function dayOf(ms: number): number {
  return Math.floor((ms + 9 * 3600e3) / 86400e3)
}

export const HIGHSCORE_KEEP = 100
export const HIGHSCORE_TOP = 20
/** 一度も落とさずに 10 周しても、ここまでは届かない */
export const SCORE_MAX = 99999

export function sanitizeScore(n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null
  const v = Math.floor(n)
  if (v < 0 || v > SCORE_MAX) return null
  return v
}

export function sanitizeZone(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0
  return Math.max(0, Math.min(999, Math.floor(n)))
}

export interface InsertResult {
  list: ScoreEntry[]
  rank: number
}

/**
 * スコア降順リストへ挿入し、1始まりの順位を返す（同点は先着優先）。
 * 同じ名前は、いちばん良い記録だけを残す。
 */
export function insertScore(
  list: ScoreEntry[],
  entry: ScoreEntry,
  keep: number = HIGHSCORE_KEEP,
): InsertResult {
  const mine = list.findIndex((e) => e.name === entry.name)
  if (mine >= 0 && list[mine].score >= entry.score) return { list, rank: mine + 1 }
  const next = list.filter((e) => e.name !== entry.name)
  let i = next.findIndex((e) => entry.score > e.score)
  if (i === -1) i = next.length
  next.splice(i, 0, entry)
  return { list: next.slice(0, keep), rank: i + 1 }
}
