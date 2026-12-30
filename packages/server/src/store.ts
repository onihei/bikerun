import { mkdirSync, readFileSync, renameSync } from 'node:fs'
import { rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  dayOf,
  HIGHSCORE_TOP,
  insertScore,
  type HighscoreListPayload,
  type ScoreEntry,
} from '@bikerun/shared'

const here = dirname(fileURLToPath(import.meta.url))
const dataDir = process.env.BIKERUN_DATA_DIR ?? join(here, '..', 'data')
// 旧作「BIKE RUN」の highscores.json とは得点の決まりが違うので、別のファイルにする
const dataFile = join(dataDir, 'hyouban.json')

/** 番付の帳面。町は日替わりなので、きょうの分を分けて付ける。日をまたいで遊ぶ人のために、きのうの分も残す */
interface Book {
  all: ScoreEntry[]
  day: number
  today: ScoreEntry[]
  eve: ScoreEntry[]
}

const rows = (v: unknown): ScoreEntry[] =>
  Array.isArray(v)
    ? v.filter(
        (e): e is ScoreEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof (e as ScoreEntry).name === 'string' &&
          typeof (e as ScoreEntry).score === 'number',
      )
    : []

function load(): Book {
  let text = 'null'
  try {
    text = readFileSync(dataFile, 'utf8')
  } catch {
    // まだ、だれも載っていない
  }
  try {
    const raw = JSON.parse(text) as Partial<Book> | null
    return {
      all: rows(raw?.all),
      day: Number(raw?.day) || 0,
      today: rows(raw?.today),
      eve: rows(raw?.eve),
    }
  } catch (err) {
    // 読めない帳面を、次の 1 件で上書きして消さないように、名を変えて取っておく
    const aside = `${dataFile}.${Date.now()}.broken`
    console.error(`highscore file is broken, kept as ${aside}:`, err)
    renameSync(dataFile, aside)
    return { all: [], day: 0, today: [], eve: [] }
  }
}

let book: Book = load()
let pendingWrite: Promise<void> = Promise.resolve()

function persist(): void {
  const snapshot = JSON.stringify(book)
  // 書いている途中で止まっても、前の帳面が残るように、別の名で書いてから差し替える
  const draft = `${dataFile}.tmp`
  pendingWrite = pendingWrite
    .then(() => writeFile(draft, snapshot, 'utf8'))
    .then(() => rename(draft, dataFile))
    .catch((err) => {
      console.error('highscore persist failed:', err)
    })
}

/** 日が変わったら、きょうの番付は白紙から */
function turn(now: number): void {
  const day = dayOf(now)
  if (book.day === day) return
  book = { ...book, day, today: [], eve: book.day === day - 1 ? book.today : [] }
}

/** 遊んでいるのは、きのうの町か。ほかの日を言ってきたら、きょうの町とみなす */
const pageOf = (day: number): 'eve' | 'today' => (day === book.day - 1 ? 'eve' : 'today')

/** day = 遊んでいる町の日。その日の番付を、「きょう」として返す */
export function getScores(day = NaN, now = Date.now()): HighscoreListPayload {
  turn(now)
  return {
    top: book.all.slice(0, HIGHSCORE_TOP),
    today: book[pageOf(day)].slice(0, HIGHSCORE_TOP),
  }
}

/** 書き入れて、その日の順位を返す */
export function addScore(entry: ScoreEntry, day = NaN, now = Date.now()): number {
  turn(now)
  const page = pageOf(day)
  const { list, rank } = insertScore(book[page], entry)
  book = { ...book, all: insertScore(book.all, entry).list, [page]: list }
  persist()
  return rank
}

mkdirSync(dataDir, { recursive: true })
