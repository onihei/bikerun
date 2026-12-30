import type {
  HighscoreListPayload,
  ScoreEntry,
  SubmitScoreResponse,
} from '@perorian/shared'

// 本番は /perorian/ 配下で配信されるため、APIはベースパス相対で叩く
// （nginx が /perorian/api/* → :10500/api/* に rewrite する）
const API_BASE = `${import.meta.env.BASE_URL}api`

const rows = (v: unknown): ScoreEntry[] =>
  Array.isArray(v)
    ? v.filter(
        (e: Partial<ScoreEntry> | null): e is ScoreEntry =>
          typeof e?.name === 'string' && Number.isFinite(e.score),
      )
    : []

/**
 * 返ってきた番付の形を確かめる。サーバーを入れ替えているあいだは、前の版の形で返ることがある。
 * 「きょう」がなければ、つながらなかったのと同じに扱う
 */
export function listOf(v: unknown): HighscoreListPayload {
  const o = v as Partial<HighscoreListPayload> | null
  if (!Array.isArray(o?.today)) throw new Error('番付の形がちがう')
  return { top: rows(o.top), today: rows(o.today) }
}

/** day = 遊んでいる町の日。日をまたいで遊んでいる人には、その日の番付を返してもらう */
export async function fetchHighscores(day: number): Promise<HighscoreListPayload> {
  const res = await fetch(`${API_BASE}/highscores?day=${day}`)
  if (!res.ok) throw new Error(`highscores fetch failed: ${res.status}`)
  return listOf(await res.json())
}

export async function submitScore(
  name: string,
  score: number,
  zone: number,
  day: number,
): Promise<SubmitScoreResponse> {
  const res = await fetch(`${API_BASE}/highscores`, {
    method: 'POST',
    // 閉じながらでも、送りきる
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, score, zone, day }),
  })
  if (!res.ok) throw new Error(`score submit failed: ${res.status}`)
  const v: unknown = await res.json()
  const { rank } = v as Partial<SubmitScoreResponse>
  if (!Number.isInteger(rank)) throw new Error('順位がない')
  return { ...listOf(v), rank: rank! }
}
