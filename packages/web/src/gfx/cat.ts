import type { Sim } from '../core/sim'
import { sprite } from './atlas'
import type { Quads } from './quads'
import type { TowerView } from './tower'

/** 猫が跳ぶときの重さ。軽く、すばやく */
const G = 15
/** 箱が着く何秒前に、腰を落とし、跳ぶか */
const CROUCH = 0.26
const JUMP = 0.15
/** 足もとのせいろが抜けたときに、跳ねる速さ (m/s)。0.3 m 上がる */
const HOP = 3

/** 塔のてっぺんの三毛猫。揺れの大きさが顔に出て、箱が来ると跳んでよける */
export class Cat {
  private pose = 'cat_sit'
  private hold = 0
  /** てっぺんからの高さと、その速さ */
  private up = 0
  private v = 0
  /** 着地のつぶれ 1→0、跳ぶ前のしゃがみ 0→1 */
  private squash = 0
  private crouch = 0
  /** 静かになってからの秒 */
  private calm = 0
  /** 立ち直ってからの秒 */
  saveT = 9
  /** 冷や汗をかいている秒 */
  private hot = 0
  /** 足もとのせいろが抜けて、宙にいる */
  private fright = false
  /** 風の来るほうと、伏せるまで・伏せ終わるまでの秒 */
  private nose: { side: -1 | 1; in: number; out: number } | null = null

  reset(): void {
    this.pose = 'cat_sit'
    this.hold = this.up = this.v = this.squash = this.crouch = this.calm = this.hot = 0
    this.saveT = 9
    this.fright = false
    this.nose = null
  }

  /** 足もとのせいろが h m 抜けた。いまの所から跳ねて、低くなったてっぺんへ下りる */
  startle(h: number): void {
    this.up += h
    this.v = HOP
    this.fright = true
    this.crouch = 0
  }

  /** 風のにおい。secs 秒後に来る風の、1 秒前に起きて、風上を向いて伏せる */
  sniff(side: -1 | 1, secs: number): void {
    this.nose = { side, in: secs - 1.1, out: secs + 1.6 }
  }
  private get windy(): boolean {
    return !!this.nose && this.nose.in <= 0
  }

  private want(sim: Sim, joy: boolean): string {
    if (sim.crit || this.fright) return 'cat_panic'
    if (this.saveT < 1.2) return 'cat_phew'
    const r = sim.sway.reach(sim.n)
    if (sim.reeling > 0.5 || r > 0.72 || this.windy) return 'cat_low'
    if (joy || this.up > 0.02) return 'cat_cheer'
    if (r > 0.45 || sim.trim < 0.97) return 'cat_worry'
    // うとうとしたら、少しの揺れでは起きない
    const asleep = this.pose === 'cat_loaf' && r < 0.36
    return sim.phase === 'ride' && (asleep || this.calm > 1.6) ? 'cat_loaf' : 'cat_sit'
  }

  update(
    dt: number,
    sim: Sim,
    t: TowerView,
    q: Quads,
    ground: number,
    joy: boolean,
  ): void {
    this.saveT += dt
    this.hold -= dt
    const n = this.nose
    if (n) {
      n.in -= dt * sim.scale
      n.out -= dt * sim.scale
      if (n.out <= 0) this.nose = null
    }
    this.calm = sim.sway.reach(sim.n) < 0.24 && t.next > 9 ? this.calm + dt : 0
    const air = this.up > 0 || this.v > 0
    if (!air && t.next < JUMP) {
      // 続けて来る分が、みんな下に収まるまで
      this.v = (G * Math.max(0.24, t.last + 0.08)) / 2
      this.crouch = 0
    } else
      this.crouch +=
        ((!air && t.next < CROUCH ? 1 : 0) - this.crouch) * Math.min(1, 26 * dt)
    if (this.up > 0 || this.v > 0) {
      this.v -= G * dt
      this.up += this.v * dt
      if (this.up <= 0) {
        this.up = this.v = 0
        this.squash = 1
        this.fright = false
      }
    }
    this.squash = Math.max(0, this.squash - dt * 5.5)
    const want = this.want(sim, joy)
    if (
      want !== this.pose &&
      (this.hold <= 0 || want === 'cat_panic' || want === 'cat_cheer' || this.windy)
    ) {
      this.pose = want
      this.hold = 0.35
    }
    const sy =
      (1 - this.crouch * 0.2) *
      (1 - Math.sin(Math.min(1, this.squash) * Math.PI) * 0.24) *
      (1 + Math.min(0.1, Math.max(0, this.v) * 0.04))
    const { x, y, z } = t.top
    q.stand(
      this.pose,
      x + Math.sin(t.topRoll) * this.up,
      y - 0.01 + this.up,
      z + 0.05,
      ground,
      {
        roll:
          t.topRoll + (this.windy && this.pose === 'cat_low' ? (n?.side ?? 0) * 0.1 : 0),
        sy,
        sx: 2 - sy,
        flip: this.pose === 'cat_low' && this.windy && n?.side === 1,
      },
    )
    this.hot = sim.crit || this.saveT < 0.7 ? this.hot + dt : 0
    if (this.hot) this.sweat(t, q, ground)
  }

  /** 冷や汗。顔には掛けずに、左右のうしろから、かわるがわる飛ぶ。塔が傾いても、猫から離れない */
  private sweat({ top, topRoll: a }: TowerView, q: Quads, ground: number): void {
    const { w, h } = sprite(this.pose)
    for (const s of [-1, 1]) {
      const u = (this.hot * 2.4 + (s > 0 ? 0.5 : 0)) % 1
      const out = s * (w * 0.6 + 0.09 + u * 0.12)
      const up = h * 0.62 + this.up + u * 0.14
      q.center(
        'fx_sweat',
        top.x + out * Math.cos(a) + up * Math.sin(a),
        top.y - out * Math.sin(a) + up * Math.cos(a),
        top.z + 0.02,
        ground,
        { k: 0.56 * Math.min(1, u * 5, (1 - u) * 6), roll: a, flip: s < 0 },
      )
    }
  }
}
