import { NICKNAME_MAX } from '@perorian/shared'

// susipero サイト共通のニックネーム（nasbi/kaeru/tuberun と共有）
const STORAGE_KEY_NICKNAME = 'susipero:nickname'
const LEGACY_KEYS = ['nasbi:userName', 'kaeru:userName', 'sumomo:userName']

/** 番付に載る形にそろえる。ほかの遊びで付けた長い名前は、断らずに縮める */
export function tidyName(raw: string | null): string | null {
  // eslint-disable-next-line no-control-regex
  const v = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return [...v].slice(0, NICKNAME_MAX).join('').trim() || null
}

export function getNickname(): string | null {
  try {
    const current = tidyName(localStorage.getItem(STORAGE_KEY_NICKNAME))
    if (current) return current
    for (const key of LEGACY_KEYS) {
      const legacy = tidyName(localStorage.getItem(key))
      if (!legacy) continue
      setNickname(legacy)
      return legacy
    }
  } catch {
    // 記録に触れない端末でも、遊べる
  }
  return null
}

export function setNickname(name: string): void {
  try {
    localStorage.setItem(STORAGE_KEY_NICKNAME, name)
  } catch {
    // いっぱいの端末では、残せない
  }
}
