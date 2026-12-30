import { ROAD, TOUCH } from '../core/tuning'

/** 指・マウス・キーを、横の行き先に直す */
export class Input {
  target = 0
  /** 寄れる限り。危機のあいだだけ、路肩まで広がる */
  edge = ROAD.half
  /** 触れた・押した */
  onTap: (() => void) | null = null
  /** 触れている指 (とマウス) の、さいごの x と、まだ舵に移していない動き (px) */
  private readonly held = new Map<number, { x: number; dx: number }>()
  private left = false
  private right = false
  /** 押した刻 (ms)。新しい 3 つだけ */
  private readonly presses: number[] = []
  /** 指 1 本で画面の幅だけ動かしたときの m */
  private get perPx(): number {
    return TOUCH.span / Math.min(this.el.clientWidth, 460)
  }

  constructor(private readonly el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      this.presses.push(e.timeStamp)
      if (this.presses.length > 3) this.presses.shift()
      // 押す物の上では、舵を取らない (指を取ると、押したことが届かなくなる)
      if (e.button > 0 || (e.target as Element).closest?.('button, input, form, .gate'))
        return
      this.held.set(e.pointerId, { x: e.clientX, dx: 0 })
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // 合成した触れ方では取れない
      }
      this.onTap?.()
    })
    el.addEventListener('pointermove', (e) => {
      const p = this.held.get(e.pointerId)
      if (p) {
        p.dx += e.clientX - p.x
        p.x = e.clientX
      } else if (e.pointerType === 'mouse')
        // マウスは、押さなくても動く
        this.held.set(e.pointerId, { x: e.clientX, dx: 0 })
    })
    const end = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.type !== 'pointerleave') return
      this.steer()
      this.held.delete(e.pointerId)
    }
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
    // 窓の外へ出たマウスが、反対の端から戻っても、舵は飛ばない
    el.addEventListener('pointerleave', end)
    addEventListener('keydown', (e) => {
      const at = e.target as Element
      // 名前を書いているあいだは、舵も出発もなし
      if (e.repeat || at.closest?.('input')) return
      if (e.key === 'ArrowLeft' || e.key === 'a') this.left = true
      else if (e.key === 'ArrowRight' || e.key === 'd') this.right = true
      // 札を選んでいるなら、その札を押したことになる
      else if ((e.key === ' ' || e.key === 'Enter') && !at.closest?.('button, form'))
        this.onTap?.()
    })
    addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') this.left = false
      if (e.key === 'ArrowRight' || e.key === 'd') this.right = false
    })
    addEventListener('blur', () => {
      this.left = this.right = false
    })
  }

  /** 続けざまに触れているさいちゅう (1 秒に 3 回)。急かしているだけで、札を選んだのではない */
  get mashing(): boolean {
    const p = this.presses
    return p.length > 2 && p[2] - p[0] < 1000
  }

  get keyed(): boolean {
    return this.left || this.right
  }

  move(dx: number): void {
    // 端より先へは溜めない。返した指に、すぐ付いてくる
    this.target = Math.max(-this.edge, Math.min(this.edge, this.target + dx))
  }

  /**
   * 指の動きを、舵に移す。2 本以上触れていたら、このコマでいちばん大きく動いた指だけ。
   * 手のひらが触れていても、親指を替えても、動かした指がいつも舵になる
   */
  private steer(): void {
    let dx = 0
    for (const p of this.held.values()) {
      if (Math.abs(p.dx) > Math.abs(dx)) dx = p.dx
      p.dx = 0
    }
    if (dx) this.move(dx * this.perPx)
  }

  /** 止まっているあいだの指の動きは、捨てる */
  still(): void {
    for (const p of this.held.values()) p.dx = 0
  }

  update(dt: number): void {
    this.steer()
    if (this.left !== this.right) this.move((this.right ? 1 : -1) * TOUCH.key * dt)
  }
}
