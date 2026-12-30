/** 1 段の倍率と、いちばん粗い所 */
const STEP = 0.8
const COARSE = 0.55
/** これより長いコマの間 (ms) は、間に合っていない。LATE だけ続いたら、1 段下げる */
const SLOW = 21
const LATE = 1100
/** これだけ余裕が続いたら、1 段もどす。もどして AGAIN のうちに、また間に合わなくなったら、もう上げない */
const EASY = 15000
const AGAIN = 12000

/**
 * 絵の細かさ (解像度の倍率) を、端末の力に合わせる。間に合わなければ下げ、しばらく余裕があれば、もどす。
 * いちばん粗くしても、コマの間が縮まないなら、絵のせいで遅いのではない (電池を長持ちさせる設定の iPhone は、
 * いつも毎秒 30 コマ)。元の細かさに戻して、もう下げない
 */
export class Fineness {
  value = 1
  private late = 0
  private easy = 0
  private raised = Infinity
  private retry = true
  /** コマの間を、ならした長さ */
  private mean = 16
  /** 続けて下げはじめたときの、細かさとコマの間。lowered は、さいごに下げてから */
  private from = 1
  private before = 16
  private lowered = Infinity
  private capped = false

  /** gap = 前のコマからの間 (ms)、calm = いま変えても、目立たない。細かさを変えたら true */
  step(gap: number, calm: boolean): boolean {
    this.raised += gap
    this.lowered += gap
    // 裏に回っていた間は、数えない
    if (gap >= 200) return false
    const slow = gap > SLOW
    this.mean += (gap - this.mean) * 0.05
    this.late = Math.max(0, this.late + (slow ? gap : -gap * 0.5))
    this.easy = slow ? Math.max(0, this.easy - gap * 6) : this.easy + gap
    if (this.easy > EASY) this.capped = false
    if (this.late > LATE && !this.capped) return this.lower()
    return this.easy > EASY && calm && this.raise()
  }

  private lower(): boolean {
    if (this.lowered > LATE * 3) {
      this.from = this.value
      this.before = this.mean
    }
    this.late = this.easy = this.lowered = 0
    if (this.value > COARSE) {
      // 上げてすぐ、また間に合わなくなったのなら、この端末には、ここまで
      if (this.raised < AGAIN) this.retry = false
      this.value *= STEP
      return true
    }
    if (this.mean < this.before * 0.85) this.from = this.value
    if (this.from === this.value) return false
    this.capped = true
    this.value = this.from
    return true
  }

  private raise(): boolean {
    if (this.value === 1 || !this.retry) return false
    this.late = this.easy = this.raised = 0
    this.value = Math.min(1, this.value / STEP)
    return true
  }
}
