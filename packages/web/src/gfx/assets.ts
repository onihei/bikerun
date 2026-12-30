import type { WebGLRenderer } from 'three'
import { buildLeg, LEGS } from '../core/course'
import { isLoaded, loadTexture, release, traffic, warm } from './atlas'
import { buildScene } from './scenes'

/** のれんをくぐる前に要る絵。空と、乗り手と、積み荷と、猫 */
const BASE = ['rider', 'boxes', 'sky', 'cast']
/** どの町でも使う絵。のれんの奥で、続けて読む */
const TOWN = ['town', 'people']
/**
 * 走り出してから要る絵。ぶつかって壊れた物と、転ぶ人。毎コマ置く絵なので、届くまでは、描かれないだけ。
 * 細い回線で、はじめの町に出るのを待たせないように、町が届いてから読む
 */
const LATE = ['bust', 'fall']
/** いつも手もとに置く絵 */
export const KEEP = [...BASE, ...TOWN, ...LATE]

/** 区間ごとの、要る絵 */
export function needs(leg: number, seed: number): { pages: string[]; tiles: string[] } {
  const s = buildScene(buildLeg(leg, seed), seed)
  return { pages: s.pages.filter((p) => !KEEP.includes(p)), tiles: [...new Set(s.tiles)] }
}

const tick = () => new Promise((ok) => requestAnimationFrame(ok))

/** 絵の出し入れ。走っている区間と、次の区間の分だけを持つ */
export class Assets {
  private readonly ready = new Set<number>()
  private readonly jobs = new Map<number, Promise<void>>()

  constructor(
    private seed: number,
    private readonly renderer: WebGLRenderer,
  ) {}

  /** 日が替わって、町も替わる。手もとの絵はそのまま使い、足りない分は、次に load したときに読む */
  renew(seed: number): void {
    this.trim(0)
    this.seed = seed
    this.ready.clear()
  }

  /** はじめの画面に要る分だけ。progress には、届いた割合を知らせる */
  async base(leg: number, progress: (f: number) => void = () => {}): Promise<void> {
    let far = 0
    const tell = setInterval(() => {
      // 量は、応えが返るたびに増える。戻って見えないように、進んだ所を覚えておく
      if (traffic.want) progress((far = Math.max(far, traffic.got / traffic.want)))
    }, 80)
    try {
      await Promise.all([
        ...BASE.map((p) => loadTexture(p)),
        ...needs(leg, this.seed).tiles.map((t) => loadTexture(t, true)),
      ])
    } finally {
      clearInterval(tell)
    }
    for (const p of BASE) warm(this.renderer, p)
  }

  /**
   * 1 区間ぶん、みんな。
   * opening は、ページを開いてはじめの町。走り出しに要る絵だけで「届いた」とする。
   * 残り (LATE と、客の家の人。見えてくるまで 15 秒ある) は、続けて rest で読む
   */
  load(leg: number, opening = false): Promise<void> {
    if (leg >= LEGS.length || this.ready.has(leg)) return Promise.resolve()
    const old = this.jobs.get(leg)
    if (old) return old
    const n = needs(leg, this.seed)
    const late = opening ? [...LATE, `guest${leg}`] : []
    const pages = [...TOWN, ...LATE, ...n.pages].filter((p) => !late.includes(p))
    const job = Promise.all([
      ...pages.map((p) => loadTexture(p)),
      ...n.tiles.map((t) => loadTexture(t, true)),
    ])
      .then(() => {
        this.ready.add(leg)
      })
      .finally(() => this.jobs.delete(leg))
    this.jobs.set(leg, job)
    return job
  }

  /** 走り出してから要る絵。届いたら、すぐ GPU へ送っておく。だめでも、次の町を読むときに、また頼む */
  async rest(pages: readonly string[] = LATE): Promise<void> {
    for (const p of pages) {
      try {
        await loadTexture(p)
        await tick()
        warm(this.renderer, p)
      } catch {
        // 届かなければ、その絵が出ないだけ
      }
    }
  }

  /** rest で届かなかった分を、もう一度頼む。届いている物は、素通り */
  refill(leg: number): Promise<void> {
    return this.rest([...LATE, `guest${leg}`])
  }

  has(leg: number): boolean {
    return leg >= LEGS.length || this.ready.has(leg)
  }

  /** GPU へ送る。1 コマに 1 枚ずつにして、画面を止めない */
  async push(leg: number): Promise<void> {
    if (leg >= LEGS.length || !this.ready.has(leg)) return
    const n = needs(leg, this.seed)
    for (const p of [...TOWN, ...LATE, ...n.pages, ...n.tiles]) {
      if (!isLoaded(p)) continue
      warm(this.renderer, p)
      await tick()
    }
  }

  /** leg とその次のほかは、降ろす */
  trim(leg: number): void {
    const keep = new Set<string>(KEEP)
    for (const l of [leg, leg + 1])
      if (l < LEGS.length)
        for (const n of Object.values(needs(l, this.seed))) for (const p of n) keep.add(p)
    for (const l of [...this.ready]) {
      if (l === leg || l === leg + 1) continue
      for (const n of Object.values(needs(l, this.seed)))
        for (const p of n) if (!keep.has(p)) release(p)
      this.ready.delete(l)
    }
  }
}
