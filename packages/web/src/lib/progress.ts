import { dayOf } from '@perorian/shared'

/** 端末に残す、遊びの記録 */
export interface Progress {
  /** 1 度の通しで上げた評判 (core/fame.ts) の、これまでの最高 */
  best: number
  /** きょうの最高と、そのうち番付に届いた分 */
  today: number
  sent: number
  /** 前に遊んだ日の、最高 */
  eve: number
  /** つづきから始められる区間 (その日のコースだけ) */
  leg: number
  day: number
  /**
   * 手ほどきのとおりにできた回数。なぞる・札に寄る・傾いたほうへ寄せる・返ってきた塔へ寄せる・坂で大きく・ぬれた道で小さく・
   * 風を読む・電車のうしろへ回る。mess は、ずれの話をした回数
   */
  drag: number
  pick: number
  back: number
  steep: number
  wet: number
  /** 二周めの、入れかわった手で立て直した町の数 */
  swap: number
  lean: number
  read: number
  rail: number
  /** 除夜の鐘の雪を、みんなかわした回数 */
  bell: number
  mess: number
  /** 判取帳に押してもらった判。町ごとに、大盛り・無傷の 2 つ */
  seals: number
  mute: boolean
}

/** 判の数。町が 5 つ、判が 2 つずつ */
export const SEALS = 10
export const sealOf = (leg: number, kind: 'feast' | 'whole'): number =>
  1 << (leg * 2 + (kind === 'feast' ? 0 : 1))
export const countSeals = (s: number): number =>
  Array.from({ length: SEALS }, (_, i) => (s >> i) & 1).reduce((a, b) => a + b, 0)

const KEY = 'perorian:hyouban'
const ZERO: Progress = {
  best: 0,
  today: 0,
  sent: 0,
  eve: 0,
  leg: 0,
  day: 0,
  drag: 0,
  pick: 0,
  back: 0,
  steep: 0,
  wet: 0,
  swap: 0,
  lean: 0,
  read: 0,
  rail: 0,
  bell: 0,
  mess: 0,
  seals: 0,
  mute: false,
}

export type Count = Exclude<keyof Progress, 'mute'>
/** 覚えた手ほどきの数。落として忘れたとき (saveProgress の forgot) のほかは、増えるだけ */
const LEARNED = 'drag pick back steep wet swap lean read rail bell mess'.split(
  ' ',
) as Count[]

/** 数でない物・はみ出した物を、そろえる。こわれた記録でも、入口で止めない */
export function tidy(raw: unknown): Progress {
  const p = { ...ZERO }
  if (typeof raw !== 'object' || raw === null) return p
  const o = raw as Record<string, unknown>
  for (const k of Object.keys(ZERO) as (keyof Progress)[]) {
    const v = o[k]
    if (k === 'mute') p.mute = v === true
    else if (typeof v === 'number' && Number.isFinite(v) && v > 0) p[k] = Math.floor(v)
  }
  p.leg = Math.min(p.leg, SEALS / 2 - 1)
  p.seals &= (1 << SEALS) - 1
  return p
}

function read(): Progress {
  try {
    return tidy(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    // 読めなければ、はじめから
    return { ...ZERO }
  }
}

/** 町は日替わり。つづきと番付は、その日かぎり */
export function turnDay(p: Progress, day: number): Progress {
  if (p.day !== day)
    Object.assign(p, { day, leg: 0, eve: p.today || p.eve, today: 0, sent: 0 })
  return p
}

export function loadProgress(day: number): Progress {
  return turnDay(read(), day)
}

/**
 * 端末に残す。ほかの窓で遊んだ分があれば、よいほうを取って、p にも入れる。
 * forgot = 忘れたので、回数を減らした手ほどき。now = ほんとうの、きょう
 */
export function saveProgress(
  p: Progress,
  forgot: readonly Count[] = [],
  now = dayOf(Date.now()),
): void {
  const old = read()
  for (const k of ['best', ...LEARNED] as const)
    if (!forgot.includes(k)) p[k] = Math.max(p[k], old[k])
  p.seals |= old.seals
  if (old.day === p.day)
    for (const k of ['today', 'sent'] as const) p[k] = Math.max(p[k], old[k])
  // きのうから開いたままの窓で、ほかの窓では、もうきょうが始まっている。または、種を指して開いた、練習の窓。
  // その日かぎりの分は、消さない
  const aside = p.day !== now && (old.day === now || p.day !== now - 1)
  const { day, leg, eve, today, sent } = aside ? old : p
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...p, day, leg, eve, today, sent }))
  } catch {
    // 残せなくても、遊べる
  }
}
