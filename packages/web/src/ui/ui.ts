import type { Omen } from '../core/omen'
import { NICKNAME_MAX, validateNickname, type ScoreEntry } from '@bikerun/shared'
import { feastOf, LEGS, moodOf, type LegSpec } from '../core/course'
import type { FallReport } from '../core/sim'
import { CALM } from '../lib/calm'
import { media } from '../lib/media'
import { countSeals, SEALS, sealOf } from '../lib/progress'
import { blame, CLIENTS, nextRank, rankOf, spirit } from './lines'
import type { Box } from './room'

const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = '',
  html = '',
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  return e
}
const art = (n: string) => media(`art/ui/${n}.webp`)
const img = (n: string, cls = '', alt = '') =>
  `<img class="${cls}" src="${art(n)}" alt="${alt}" decoding="sync" draggable="false">`
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** 字の幅の見積もり。約物は半分 */
const ems = (s: string) =>
  [...s].reduce((n, c) => n + (/[、。!?「」 ]/.test(c) ? 0.55 : 1), 0)
/** 動いている物の姿。写しにも、そのまま写す */
const POSE = ['opacity', 'transform', 'scale', 'translate', 'rotate', 'filter'] as const
/** 札や棒を、いまの姿のまま写し取る。写しは、もう動かない (style.css の .old) */
const still = (e: HTMLElement): Node => {
  const copy = e.cloneNode(true) as HTMLElement
  const to = [copy, ...copy.querySelectorAll<HTMLElement>('*')]
  ;[e, ...e.querySelectorAll<HTMLElement>('*')].forEach((f, i) => {
    if (!f.getAnimations().length) return
    const now = getComputedStyle(f)
    for (const p of POSE) to[i].style[p] = now[p]
  })
  return copy
}
/** アニメーションを、頭からかけ直す */
const replay = (e: HTMLElement, cls: string) => {
  e.classList.remove(cls)
  void e.offsetWidth
  e.classList.add(cls)
}

/** 左向きの矢印。色は、赤 (危機) か、山吹 (ただの案内)。style.css */
const ARROW = `<svg viewBox="0 0 120 80" aria-hidden="true"><path d="M6 40 52 6v19h62v30H52v19z" fill="#f7ecd2" stroke="#f7ecd2" stroke-width="12" stroke-linejoin="round"/><path class="ink" d="M6 40 52 6v19h62v30H52v19z" stroke="#1d2237" stroke-width="6" stroke-linejoin="round"/></svg>`

/** 風の矢印。先が太く、尾は 3 すじに裂けた筆あと。右向き */
const STREAM = `<svg viewBox="0 0 200 54" aria-hidden="true"><path d="M4 14C52 5 118 9 194 27C150 31 98 40 14 47c30-1 46-4 60-8C48 40 26 38 8 32c24 0 42-1 62-6C46 23 24 20 4 14z" fill="#f7ecd2" stroke="#f7ecd2" stroke-width="9" stroke-linejoin="round"/><path d="M4 14C52 5 118 9 194 27C150 31 98 40 14 47c30-1 46-4 60-8C48 40 26 38 8 32c24 0 42-1 62-6C46 23 24 20 4 14z" fill="#a8d5cc" stroke="#1d2237" stroke-width="4.5" stroke-linejoin="round"/></svg>`

const HORN = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 18v12h8l11 9V9L17 18z" fill="currentColor"/><g class="on" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M33.5 17.5c3.4 3.6 3.4 9.400 0 13"/><path d="M38.500 12c6.400 6.800 6.400 17.200 0 24"/></g><g class="off" stroke="#d8412c" stroke-width="5" stroke-linecap="round"><path d="m34 18 10 12"/><path d="m44 18-10 12"/></g></svg>`

const WORDS = [
  'gashan',
  'otto',
  'tototo',
  'uoo',
  'yurari',
  'sorori',
  'tsuru',
  'safe',
  'doka',
  'ring',
  'maido',
  'medetai',
  'byuu',
  'yonda',
  'yoro',
  'goon',
  'dosa',
] as const
export type Word = (typeof WORDS)[number]
/** 何周め、の数。10 より先は、算用数字 */
export const nth = (n: number) => '一二三四五六七八九十'[n - 1] ?? `${n}`
/** 手ほどきの札 */
export interface Tip {
  /** left・right は、そちらへの矢印が付く。back は、別の画面から戻ってきたとき */
  kind: 'drag' | 'left' | 'right' | 'say' | 'back'
  /** | で、行を分ける */
  say: string
  /** 乗り手のすぐ横に出す。矢印は赤い。危機と、走り出す前だけ。ほかは、道を隠さない所に出す (tipPut) */
  near?: boolean
  /** 足もとに、なぞる手を見せる。左へ・左右に・右へ */
  hand?: -1 | 0 | 1
}

/** 結びに見せる、この通しのあらまし */
export interface Ending {
  /** 評判。番付に載る数 */
  fame: number
  /** 次の軒に掛かる倍と、何周めか (0 から) */
  times: number
  lap: number
  got: (number | null)[]
  falls: number
  /** 商店街から、一度も落としていない */
  clean: boolean
  /** 二周めからの、店じまいになった町 */
  shut: number | null
  best: boolean
  /** 前に遊んだ日の自分を、はじめて越えた */
  beat: boolean
  /** この通しで、町ごとにもらった判 */
  marks: Marks[]
  /** 判取帳にたまった判 (Progress.seals と同じ 10 ビット) */
  seals: number
}

/** 町でもらう判。大盛りと、無傷 */
export interface Marks {
  feast: boolean
  whole: boolean
}

export interface Slip extends Marks {
  leg: number
  n: number
  order: number
  /** おまけで、もう一度数える分・腕前・続けて何軒めか・取り返した倍・掛かった倍・それで上がった評判 */
  bonus: number
  flair: number
  chain: number
  kept: number
  times: number
  gain: number
  /** はじめてもらった判が、混じっている */
  fresh: boolean
  seals: number
}

/** 落としたせいで、もらいそこねた物 */
export interface Loss {
  /** 届いていれば上がった評判と、掛かっていた倍 */
  stake: number
  times: number
  /** 次の 1 回で注文を届ければ、掛かる倍 */
  back: number
  /** 惜しかったこと */
  miss: string
  /** 落とした所の、少し手前から走り直せる */
  near: boolean
  /** 二周めから。次に落としたら店じまい・いま、店じまいになった */
  last: boolean
  shut: boolean
}

/** 走っているあいだの、札と進み具合 */
export interface Live {
  n: number
  /** 道のりの割合 */
  f: number
  fame: number
  /** いま届けたら掛かる倍と、上がる評判。next = 注文まで、feast = 大盛りまで積んだときの倍 */
  times: number
  stake: number
  next: number
  feast: number
  state: '' | 'reel' | 'crit'
  /** せいろがずれて、次に危なくなったとき、待ってくれない */
  loose: boolean
  /** 落とした直後の 1 回。届ければ、倍を取り返せる */
  back: boolean
}

/** 判取帳の 10 個の判。1 段が 1 つの町で、左が大盛り、右が無傷 */
const stamps = (seals: number): string =>
  `<div class="stamps">${Array.from({ length: SEALS }, (_, i) => `<i${(seals >> i) & 1 ? ' class="on"' : ''}></i>`).join('')}</div>`

/** 倍が掛かっていた人には、もらえるはずだった評判を */
const lossOf = (o: Loss): string =>
  o.times > 1 ? `<p class="gone">×${o.times}で<b>${o.stake}</b>が、水の泡</p>` : ''

/** 触れば、どうなるか。取り返せる倍があれば、それを。二周めからは、あとがないことも */
const stakes = (o: Loss): string =>
  o.shut
    ? '二度つづけて、落とした'
    : o.last
      ? `落とせば、店じまい。${o.back > 1 ? `届ければ、<b>×${o.back}</b>に戻る` : 'あとがない'}`
      : o.back > 1
        ? `つぎで注文を届ければ、<b>×${o.back}</b>に戻る`
        : ''

/** 縦の札の中の評判。けたが多いほど、小さく */
const count = (n: number): string => `<b style="--len:${String(n).length}">${n}</b>`

/** 次に、何を狙えばいいか。まだない判は、町の名で言う */
const aimOf = (seals: number): string => {
  for (const [k, say] of [
    ['whole', '無傷'],
    ['feast', '大盛'],
  ] as const) {
    const leg = LEGS.findIndex((l) => !(seals & sealOf(l.id, k)))
    if (leg >= 0) return `${LEGS[leg].name}の「${say}」の判が、まだない`
  }
  return '判取帳、そろい踏み!'
}

export interface Best {
  score: number
  /** つづきから始められる区間 */
  leg: number
  /** 押してもらった判 (Progress.seals と同じ 10 ビット) */
  seals: number
  /** 名前がないので、番付に載っていない */
  unsigned: boolean
  /** きょうのお題と、前に遊んだ日の最高。それを、きょう越えたか */
  omen: Omen | null
  eve: number
  passed: boolean
}

/** 押した札。題の「電話をとる」、電話の「一軒目から」、結びの「店じまい」と「二周めへ」 */
export type Pressed = 'go' | 'first' | 'again' | 'onward'

export class Ui {
  readonly root = h('div', 'ui')
  readonly gate = h('section', 'gate')
  readonly title = h('section', 'title')
  readonly hud = h('section', 'hud')
  readonly call = h('section', 'call')
  readonly slip = h('section', 'slip')
  readonly end = h('section', 'end')
  readonly tips = h('section', 'tips')
  private readonly words = h('section', 'words')
  private readonly count = h('div', 'count', '<i></i><b></b><span></span><em></em>')
  private readonly way = h(
    'div',
    'way',
    '<i class="line"></i><i class="done"></i><i class="last"></i><i class="me"></i>',
  )
  private readonly face = h('div', 'face')
  private readonly sum = h('div', 'sum')
  private lastN = -1
  private lastStake = -1
  private lastTimes = 1
  /** 札の穴から、右のふち・上下のふちまで (px)。大きさの単位 u が変わったら測り直す */
  private tagW = 0
  private tagH = 0
  private tagU = 0
  private lastSum = ''
  private order = 0
  onEnter: ((name: string, back: boolean) => void) | null = null
  /** 題の画面で、始める区間を選んだ */
  onStart: ((leg: number) => void) | null = null
  onAgain: (() => void) | null = null
  /** 落とさずに回りきって、次の周へ */
  onOnward: (() => void) | null = null
  /** 落としたあと、一軒目からやり直す */
  onFirst: (() => void) | null = null
  /** 名前を書いた。番付に載せる */
  onSign: ((name: string) => void) | null = null
  /** 音を出す・出さない */
  onMute: ((off: boolean) => void) | null = null
  private readonly horn = h('button', 'horn', HORN)

  constructor(parent: HTMLElement) {
    parent.append(this.root)
    // 塔が揺れると、枚数の札は書き文字や手ほどきの上へ動いてくる。数字は、いつも読めるように、いちばん上
    this.root.append(
      this.hud,
      this.words,
      this.tips,
      this.count,
      this.slip,
      this.call,
      this.title,
      this.end,
      this.gate,
      this.horn,
    )
    this.horn.type = 'button'
    this.horn.onclick = (e) => {
      e.stopPropagation()
      const off = !this.horn.classList.contains('muted')
      this.setMute(off)
      this.onMute?.(off)
    }
    this.hud.append(this.way, this.face, this.sum)
    for (const s of [
      this.gate,
      this.title,
      this.hud,
      this.call,
      this.slip,
      this.end,
      this.tips,
      this.count,
      this.horn,
    ])
      s.hidden = true
  }

  /** 走りだしてから絵を待たないよう、先に読んでおく。のれんと町が届いてから呼ぶ */
  async stock(): Promise<void> {
    const get = (l: string[]) => Promise.all(l.map((n) => this.keep(n)))
    // はじめの客と、はじめの危機の字から
    await get(['caller0', 'happy0', ...WORDS.map((n) => `w_${n}`)])
    await get(CLIENTS.flatMap((_, i) => (i ? [`caller${i}`, `happy${i}`] : [])))
  }

  /** 結びの絵。大きいので、最後のほうの町に着いてから読む */
  private stockEnd(): void {
    if (this.endKept) return
    this.endKept = true
    const back = innerWidth / innerHeight < 0.8 ? 'dawn_bg_tall' : 'dawn_bg'
    for (const n of [back, 'dawn_fg', 'dawn_men', 'dawn_tail', 'dawn_head']) this.keep(n)
  }

  private endKept = false
  private readonly kept: HTMLImageElement[] = []
  private keep(n: string): Promise<unknown> {
    const i = new Image()
    i.src = art(n)
    const came = new Promise((ok) => (i.onload = i.onerror = ok))
    void i.decode().catch(() => {})
    this.kept.push(i)
    return came
  }

  /** 絵が届くのを待つ。届かなくても、4 秒で先へ進む */
  private async drawn(names: string[]): Promise<void> {
    const all = names.map((n) => {
      const i = new Image()
      i.src = art(n)
      this.kept.push(i)
      return i.decode().catch(() => {})
    })
    await Promise.race([Promise.all(all), new Promise((ok) => setTimeout(ok, 4000))])
  }

  /** のれんと女将の絵 */
  async gateDrawn(): Promise<void> {
    const w = innerWidth / innerHeight > 0.8 ? 'w' : ''
    await this.drawn([`noren1${w}`, 'noren2', 'noren3', `noren4${w}`, 'okami'])
    this.gate.classList.add('drawn')
  }

  /** 題字と電話。のれんが開いたのに、題の字だけがまだ無い、ということにしない */
  titleDrawn(): Promise<void> {
    return this.drawn(['logo', 'cat_loaf', 'phone_set', 'w_ring', 'cat_worry'])
  }

  setMute(off: boolean): void {
    this.horn.classList.toggle('muted', off)
    this.horn.setAttribute('aria-label', off ? '音を出す' : '音を消す')
  }

  /** 音の札は、立ち止まっている画面にだけ出す。走りながら触ってしまわないように */
  showHorn(on: boolean): void {
    this.horn.hidden = !on
  }

  // ---- 場面替え

  /** 前の画面の、札や棒の写し */
  private old: HTMLElement | null = null

  /** いま見えている札や棒を写し取る。前の絵といっしょに、左へ引き抜く */
  pull(): void {
    this.old?.remove()
    const o = h('div', 'old')
    o.inert = true
    for (const s of [this.hud, this.slip, this.call, this.title, this.end])
      if (!s.hidden) o.append(still(s))
    this.root.append(o)
    this.old = o
  }

  /** f = 引き抜いた割合。gfx/stage.ts の、絵の動きにそろえる */
  slide(f: number): void {
    const { old, hud, end } = this
    if (!old) return
    const on = f > 0 && f < 1
    if (on && CALM) return void (old.style.opacity = `${Math.max(0, 1 - f / 0.7)}`)
    hud.style.clipPath = end.style.clipPath = on
      ? `inset(0 0 0 ${Math.max(0, 100 - 112 * f).toFixed(2)}%)`
      : ''
    if (on) old.style.translate = `${(-112 * f).toFixed(2)}% 0`
    else {
      old.remove()
      this.old = null
    }
  }

  // ---- 門

  showGate(name: string | null, known = false): void {
    const g = this.gate
    g.hidden = false
    g.className = 'gate'
    const wide = innerWidth / innerHeight
    // 横に広い画面では、無地の布を足す。屋号は、女将に隠れないように、右へ寄せる
    const n = wide > 0.8 ? Math.max(8, Math.min(14, Math.round(wide / 0.18))) : 4
    const left = n > 4 ? Math.min(n - 5, Math.round(n * 0.5)) : 0
    const cloth = Array.from({ length: n }, (_, i) => {
      const k = i - left + 1
      if (k < 1 || k > 4) return 'noren0'
      return n > 4 && (k === 1 || k === 4) ? `noren${k}w` : `noren${k}`
    })
    const mid = (n - 1) / 2
    // 無地の布は、1 枚おきに裏返す。同じ布が並んで見えないように
    g.innerHTML = `<div class="noren" style="--n:${n}">${cloth
      .map((c, i) => {
        const back = c === 'noren0' && i % 2 > 0
        return `<i style="--i:${i};--s:${i < mid !== back ? -1 : 1};${back ? 'scale:-1 1;' : ''}background-image:url(${art(c)})"></i>`
      })
      .join('')}</div>${img('okami', 'who')}`
    // 札は、屋号の真下。女将は、その左
    g.style.setProperty('--sign', ((left + 2) / n).toFixed(3))
    g.style.setProperty('--free', (left / n).toFixed(3))
    // 名を書かずに遊んでいる人にも、二度めからは「おかえり」。名前は、題か結びで書ける
    const back = !!name || known
    const card = h(back ? 'button' : 'form', 'card')
    if (back) {
      card.setAttribute('type', 'button')
      card.innerHTML = `<p>おかえり${name ? `、<b>${esc(name)}</b>さん` : ''}!<br>さあ、大晦日だよ</p><span class="go">のれんを、くぐる</span>`
      g.onclick = () => this.open(name ?? '', true)
    } else {
      // 名前の欄に触れたときに、女将が声をかける。音の鍵も、ここで開く。
      // 名前を書かずに、のれんや女将に触れたら、新入りのまま、くぐる。名前は、あとからでも書ける
      g.onclick = (e) => {
        this.onHello?.()
        if (!card.contains(e.target as Node) && !this.typing) this.open('', false)
      }
      card.innerHTML = `<p>ようこそ、ぺろり庵へ!<br>新入りさん、名前は?</p><input name="n" maxlength="${NICKNAME_MAX}" autocomplete="nickname" enterkeyhint="go" aria-label="名前" placeholder="新入り"><em role="alert"></em><button class="go">のれんを、くぐる</button>`
      const f = card as HTMLFormElement
      f.onsubmit = (e) => {
        e.preventDefault()
        const i = f.querySelector('input')!
        const r = validateNickname(i.value)
        // 書かなくても、くぐれる
        if (r.ok || !i.value.trim()) {
          i.blur()
          this.open(r.ok ? r.value : '', false)
        } else f.querySelector('em')!.textContent = r.reason
      }
    }
    g.append(card)
  }

  /** 名前を書きかけている */
  private get typing(): boolean {
    const i = this.gate.querySelector('input')
    return !!i && (document.activeElement === i || !!i.value.trim())
  }

  /** 名を知っている人なら、キーでものれんをくぐれる */
  knock(): void {
    const g = this.gate
    if (!g.hidden && g.querySelector('button.card')) g.click()
  }

  /** 町の支度ができたか。できる前にくぐろうとした人には、少し待ってもらう */
  private ready = false
  private waiting: [string, boolean] | null = null
  /** のれんに触れた瞬間。音の鍵は、ここでしか開かない */
  onTouch: (() => void) | null = null
  /** 新入りが、のれんの前で画面に触れた */
  onHello: (() => void) | null = null

  /** 支度の進み具合 0〜1 */
  progress(f: number): void {
    this.gate.style.setProperty('--f', f.toFixed(3))
  }

  /** 絵が届かなかった。読みこみ直してもらう */
  lost(say = 'すみません、電話が|つながらないようで'): void {
    this.gate.onclick = null
    const c = this.gate.querySelector('.card')
    if (!c) return
    this.gate.hidden = false
    this.gate.classList.remove('open')
    c.outerHTML = `<div class="card"><p>${say.replaceAll('|', '<br>')}</p><button type="button" class="go">読みこみ直す</button></div>`
    this.gate.classList.remove('wait')
    this.gate.querySelector<HTMLButtonElement>('.go')!.onclick = () => location.reload()
  }

  /** 支度ができた。待っている人がいれば、通す */
  setReady(): void {
    this.ready = true
    const w = this.waiting
    this.waiting = null
    if (w) this.open(...w)
  }

  /** のれんを分けて、店の表へ */
  private open(name: string, back: boolean): void {
    if (this.gate.classList.contains('open')) return
    this.onTouch?.()
    if (!this.ready) {
      this.waiting = [name, back]
      this.gate.classList.add('wait')
      this.gate.querySelector('.go')!.innerHTML = '<span>いま、ゆでてます…</span>'
      return
    }
    this.gate.classList.add('open')
    this.onEnter?.(name, back)
    setTimeout(() => {
      this.gate.hidden = true
    }, 1100)
  }

  // ---- 題

  showTitle(best: Best): void {
    const t = this.title
    t.hidden = false
    const cont =
      best.leg > 0
        ? `<button type="button" class="cont">つづき — <b>${LEGS[best.leg].name}</b>から</button>`
        : ''
    const ask = best.unsigned
      ? '<button type="button" class="ask">名前を書いて、番付へ</button>'
      : ''
    // はじめての人には、いつの話か。二度目からは、成績
    const side = best.score
      ? `<div class="tally"><div>
          <h3><small>あなたの</small>評判</h3>${count(best.score)}
          ${best.seals ? `<p class="book">判取帳</p>${stamps(best.seals)}` : ''}
        </div>${
          best.omen
            ? `<div class="day">
          <h3><small>きょうの</small>お題</h3><p>${best.omen.name}<br><small>${best.omen.say}</small></p>
          ${best.eve ? `<div class="eve"><small>前の晩</small>${count(best.eve)}${best.passed ? '<small class="won">越えた!</small>' : ''}</div>` : ''}
        </div>`
            : ''
        }</div>`
      : '<p class="date"><span>昭和三十三年、大晦日。</span><span>そば屋がいちばん忙しい日。</span></p>'
    t.innerHTML = `
      <div class="logo">${img('logo', '', 'いま出ました!')}${img('cat_loaf', 'nap')}${img('cat_worry', 'wake')}</div>
      ${side}
      <div class="foot">
        <div class="tel">${img('w_ring', 'ring')}${img('phone_set', 'set')}</div>
        <p class="go">さわって、電話をとる</p>
        ${cont || ask ? `<div class="chips">${cont}${ask}</div>` : ''}
        <p class="best" hidden></p>
      </div>
      <p class="credit">声 — Built with Fish Audio</p>`
    replay(t, 'in')
    const c = t.querySelector<HTMLButtonElement>('.cont')
    if (c) {
      c.onpointerdown = (e) => {
        e.stopPropagation()
        this.onStart?.(best.leg)
      }
      // キーで押したとき
      c.onclick = () => this.onStart?.(best.leg)
    }
    const a = t.querySelector<HTMLButtonElement>('.ask')
    if (a) a.onclick = () => a.replaceWith(this.signer())
  }

  /** 名前を書く欄 */
  private signer(): HTMLFormElement {
    const f = h('form', 'sign')
    f.innerHTML = `<input name="n" maxlength="${NICKNAME_MAX}" autocomplete="nickname" enterkeyhint="done" aria-label="名前" placeholder="名前"><button>番付に載る</button>`
    f.onsubmit = (e) => {
      e.preventDefault()
      const i = f.querySelector('input')!
      const r = validateNickname(i.value)
      if (!r.ok) return i.focus()
      i.blur()
      this.sent(f, true)
      this.onSign?.(r.value)
    }
    return f
  }

  /** 送っているあいだは、もう一度は押せない */
  private sent(f: Element, on: boolean): void {
    const b = f.querySelector('button')
    if (!b) return
    b.disabled = on
    b.textContent = on ? '書いてます…' : 'もう一度'
  }

  /**
   * 題で名前を書いているときに、欄の外へ触れた。字を打っている途中なら、キーボードをしまうだけで、true。
   * 打ち終えているなら、書いた名前を番付へ送って、そのまま出発する
   */
  unsign(): boolean {
    const f = this.title.querySelector('.sign')
    const i = f?.querySelector('input')
    if (!f || !i) return false
    if (document.activeElement === i) {
      i.blur()
      return true
    }
    const r = validateNickname(i.value)
    if (r.ok && !f.querySelector('button')?.disabled) this.onSign?.(r.value)
    return false
  }

  /** 触れたのに、町がまだ届いていない。電話を取った姿で待つ。電話の場面と、結びでは、押した札で待つ */
  busy(on: Pressed | null): void {
    this.title.classList.toggle('busy', on === 'go')
    if (this.pressed) this.pressed[0].innerHTML = this.pressed[1]
    this.pressed = null
    if (!on) return
    const s = on === 'go' ? this.title : on === 'first' ? this.call : this.end
    const b = s.querySelector(`.${on}`)
    if (!b) return
    this.pressed = [b, b.innerHTML]
    b.textContent = 'へい、ただいま…'
  }
  private pressed: [Element, string] | null = null

  /** 電話が 1 回鳴る。看板の上の猫が、目をさます */
  ring(): void {
    replay(this.title, 'ringing')
  }

  /** きょうの番付の、一番の人 */
  showTop(r: ScoreEntry | null, me: string): void {
    if (!r) return
    const who = r.name === me ? '<em>あなた</em>' : `<em>${esc(r.name)}</em>さん`
    const tally = this.title.querySelector('.tally')
    if (tally) {
      tally.querySelector('.top')?.remove()
      tally.insertAdjacentHTML(
        'beforeend',
        `<div class="top"><h3><small>きょうの</small>一番</h3><p>${who}</p>${count(r.score)}</div>`,
      )
      return
    }
    // まだ 1 枚も届けていない人には、きょうの一番だけを、下に
    const p = this.title.querySelector<HTMLElement>('.best')
    if (!p) return
    p.hidden = false
    p.innerHTML = `きょうの一番 ${who} <b>${r.score}</b>`
  }

  // ---- 走っているあいだ

  /** 着いた。道のりの棒は、もう用がないので、塔と猫の前からどく */
  arrive(): void {
    this.way.classList.add('off')
  }

  /** last = 前に落とした所 (道のりの割合)。なければ -1 */
  setLeg(l: LegSpec, last = -1): void {
    this.order = l.order
    if (l.id >= 3) this.stockEnd()
    this.way.classList.remove('off')
    this.way.classList.toggle('fell', last >= 0)
    this.way.style.setProperty('--last', last.toFixed(4))
    this.face.classList.remove('ok')
    this.count.classList.remove('ok', 'feast')
    this.land()
    this.face.innerHTML = `${img(`caller${l.id}`, 'ng')}${img(`happy${l.id}`, 'ok')}<b>${l.order}<small>枚</small></b>`
    this.lastN = -1
  }

  /** 書き文字で隠したくない札。客の注文と、評判。画面の中の四角 (px)。出ていない物は、入れない */
  get signs(): Box[] {
    const out: Box[] = []
    for (const e of [this.face, this.sum]) {
      const all = [e, ...e.querySelectorAll('b')]
        .map((q) => q.getBoundingClientRect())
        .filter((r) => r.width > 0)
      if (all.length)
        out.push([
          Math.min(...all.map((r) => r.left)),
          Math.min(...all.map((r) => r.top)),
          Math.max(...all.map((r) => r.right)),
          Math.max(...all.map((r) => r.bottom)),
        ])
    }
    return out
  }

  /** 札の、上のふちから下のふちまで (u) */
  get tagTall(): number {
    return this.tagU ? (this.tagH * 2) / this.tagU : 16
  }

  /** 毎コマ。at = 枚数の札を下げる所 (px)。(tx, ty) は、ひもを結ぶ塔の角 */
  frame(
    o: Live | null,
    at: { x: number; y: number; lean: number; tx: number; ty: number; u: number } | null,
  ): void {
    this.count.hidden = !at
    if (!o) return
    const { n, fame, times } = o
    this.way.style.setProperty('--f', Math.min(1, o.f).toFixed(4))
    const sum = `${fame}×${times}${o.back}`
    if (sum !== this.lastSum) {
      this.sum.hidden = fame === 0 && times < 2 && !this.flyer
      this.sum.innerHTML = `評判<b>${fame}</b>${times > 1 ? `<i${o.back ? ' class="back"' : ''}>×${times}</i>` : ''}`
      if (times !== this.lastTimes) replay(this.sum, 'bump')
      this.lastSum = sum
      this.lastTimes = times
    }
    if (!at) return
    // よろけているあいだは、もう一度当たると倍こぼす。危機のあいだは、賭けている評判が、赤く光る
    this.count.classList.toggle('reel', o.state === 'reel')
    this.count.classList.toggle('crit', o.state === 'crit')
    // せいろがずれて、次に危なくなったとき、待ってくれない
    this.count.classList.toggle('loose', o.loose)
    // transform は、跳ねる動きのために空けておく
    this.count.style.translate = `${at.x.toFixed(1)}px ${at.y.toFixed(1)}px`
    this.count.style.rotate = `${(at.lean * 9).toFixed(1)}deg`
    // 札の穴から、塔の角まで、ひもを張る
    const th = (at.lean * 9 * Math.PI) / 180
    const dx = at.tx - at.x - Math.cos(th) * 15.25 * at.u
    const dy = at.ty - at.y - (this.tagH - 7 * at.u) - Math.sin(th) * 15.25 * at.u
    const turn = Math.atan2(dy, dx) - th
    const len = Math.hypot(dx, dy)
    // 札が画面の端に当たって、塔の角が札の右へ回ったら、ひもは札の裏を通る。数字の上を横切らせない
    const over = Math.cos(turn)
    const under =
      over > 0
        ? Math.min(
            len,
            Math.min(this.tagW / over, this.tagH / Math.abs(Math.sin(turn))) *
              Math.min(1, over / 0.25),
          )
        : 0
    const string = this.count.firstElementChild as HTMLElement
    string.style.width = `${(len - under).toFixed(1)}px`
    string.style.transform = `rotate(${turn.toFixed(3)}rad) translateX(${under.toFixed(1)}px)`
    if (n !== this.lastN || at.u !== this.tagU || o.stake !== this.lastStake) {
      const ok = n >= this.order
      const [, b, span, em] = this.count.children
      b.innerHTML = `${n}<small>枚</small>`
      const feast = feastOf(this.order)
      span.textContent =
        n >= feast
          ? '大盛り!'
          : n > this.order
            ? `あと${feast - n}で大盛×${o.feast}`
            : ok
              ? '注文どおり!'
              : `あと${this.order - n}${o.next > 1 ? `で×${o.next}` : ''}`
      // いま届けたら、もらえる評判。落とせば、これが消える
      em.innerHTML = times > 1 ? `×${times}で<b>${o.stake}</b>` : ''
      this.count.classList.toggle('ok', ok)
      this.count.classList.toggle('feast', n >= feast)
      this.face.classList.toggle('ok', ok)
      if (this.lastN >= 0 && n !== this.lastN)
        replay(this.count, n > this.lastN ? 'up' : 'down')
      this.lastN = n
      this.lastStake = o.stake
      this.tagU = at.u
      this.tagW = this.count.offsetWidth - 3.25 * at.u
      this.tagH = this.count.offsetHeight / 2
    }
  }

  /** 伝票のしめの評判が、左上の合計まで飛ぶ。k = 0〜1 */
  fly(gain: number, k: number): void {
    if (!this.flyer) {
      const from = this.slip.querySelector('.fame b')?.getBoundingClientRect()
      this.lastSum = ''
      this.sum.hidden = false
      const to = this.sum.getBoundingClientRect()
      if (!from) return
      this.flyer = h('b', 'flyer', `+${gain}`)
      this.flight = [
        from.x + from.width / 2,
        from.y + from.height / 2,
        to.x + to.width / 2,
        to.y + to.height / 2,
      ]
      this.root.append(this.flyer)
    }
    const [x0, y0, x1, y1] = this.flight
    // その場でふくらんでから、弧をえがいて、吸いこまれる
    const pop = Math.min(1, k / 0.3)
    const go = Math.max(0, (k - 0.3) / 0.7)
    const e = go ** 1.7
    const x = x0 + (x1 - x0) * e - Math.sin(go * Math.PI) * 0.12 * (y0 - y1)
    const y = y0 + (y1 - y0) * e - pop * 14
    this.flyer.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`
    this.flyer.style.scale = (1 + 0.5 * pop * (2 - pop) - 0.7 * e).toFixed(3)
    if (k < 1) return
    this.land()
    replay(this.sum, 'bump')
  }

  private flyer: HTMLElement | null = null
  private flight: readonly number[] = []
  /** 飛んでいる評判を、片づける */
  land(): void {
    this.flyer?.remove()
    this.flyer = null
  }

  /** 書き文字。x, y は画面の割合 */
  word(
    w: Word,
    x: number,
    y: number,
    size: number,
    secs: number,
    tilt = -4,
  ): HTMLElement {
    const e = h('img', `word w-${w}`)
    e.src = art(`w_${w}`)
    e.alt = ''
    e.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%;--w:${size};--t:${tilt}deg;--d:${secs}s`
    this.words.append(e)
    e.onanimationend = (ev) => {
      if (ev.animationName === 'word') e.remove()
    }
    return e
  }

  /** 出ている書き文字を、ずらす */
  wordPut(e: HTMLElement, x: number, y: number): void {
    e.style.left = `${(x * 100).toFixed(1)}%`
    e.style.top = `${(y * 100).toFixed(1)}%`
  }

  /** 腕前をほめる、小さな札。x, y は画面の割合 */
  praise(say: string, n: number, x: number, y: number): void {
    this.words.querySelector('.praise')?.remove()
    const e = h('p', 'praise', `${say}<b>+${n}</b>`)
    e.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%`
    this.words.append(e)
    e.onanimationend = () => e.remove()
  }

  /** 風の書き文字。字も矢印も、吹いていくほう (dir) へ流れる */
  gust(dir: -1 | 1, x: number, y: number, size: number, secs: number): HTMLElement {
    const e = h('div', 'word w-byuu')
    e.innerHTML = `<div>${img('w_byuu')}${STREAM}</div>`
    e.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%;--w:${size};--t:0deg;--d:${secs}s;--dir:${dir}`
    this.words.append(e)
    e.onanimationend = (ev) => {
      if (ev.animationName === 'word') e.remove()
    }
    return e
  }

  /** 二周めからの、走り出しの大札 */
  round(say: string, note: string, x: number, y: number, size: number): HTMLElement {
    const e = h('div', 'word w-round')
    e.innerHTML = `<b style="--len:${ems(say).toFixed(1)}">${say}</b><small style="--len:${ems(note).toFixed(1)}">${note}</small>`
    e.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%;--w:${size};--t:-4deg;--d:2.2s`
    this.words.append(e)
    e.onanimationend = () => e.remove()
    return e
  }

  /** 前の書き文字を片づける。言うことは、いつも 1 つだけ。but = 残しておくもの */
  clearWords(...but: Word[]): void {
    for (const e of [...this.words.children])
      if (!but.some((w) => e.classList.contains(`w-${w}`))) e.remove()
  }

  /** はじめての人への手ほどき。画面の下は親指に隠れるので、上に出す。中身が変わったら true */
  tip(o: Tip | null): boolean {
    const t = this.tips
    if (!o) {
      t.hidden = true
      t.dataset.kind = t.dataset.say = ''
      return false
    }
    const { kind, say, near, hand } = o
    if (t.dataset.kind === kind && t.dataset.say === say && !t.hidden) return false
    t.dataset.kind = kind
    t.dataset.say = say
    t.hidden = false
    t.className = `tips ${kind} ${near ? 'urgent' : 'calm'}`
    if (kind === 'back') {
      t.innerHTML = `<p>${say}</p>`
      return true
    }
    const lines = say.split('|')
    const arrow = kind === 'left' || kind === 'right'
    const text = Math.max(...lines.map(ems)) * 4.9 + 6
    this.tipW = near ? Math.max(arrow ? 26 : 0, text) : text + (arrow ? 15 : 0)
    this.tipH = lines.length * 6.2 + 4
    this.tipSide = 0
    const swipe =
      hand === undefined
        ? ''
        : `<div class="swipe" style="--to:${hand}">${hand > 0 ? '' : ARROW}${img('hand_swipe')}${hand < 0 ? '' : ARROW}</div>`
    t.innerHTML = `${swipe}
      <div class="aside" style="--w:${this.tipW.toFixed(1)}">${arrow ? `<div class="lean">${ARROW}</div>` : ''}<p>${lines.join('<br>')}</p></div>`
    return true
  }

  /** 札の大きさ (u) */
  tipW = 0
  tipH = 0
  /** 札の真ん中を、画面の割合 (x, y) に置く。k = 大きさの倍率、glide = 出ている札を、すべらせて動かす */
  tipPut(x: number, y: number, k: number, glide = false): void {
    const a = this.tips.querySelector<HTMLElement>('.aside')
    if (!a) return
    this.glideTo = [x, y]
    if (!glide) this.glideAt = [x, y]
    a.style.translate = '-50% -50%'
    a.style.scale = k.toFixed(3)
    this.tipSet(a)
  }
  private glideAt = [0, 0]
  private glideTo = [0, 0]
  private tipSet(a: HTMLElement): void {
    a.style.left = `${(this.glideAt[0] * 100).toFixed(1)}%`
    a.style.top = `${(this.glideAt[1] * 100).toFixed(1)}%`
  }
  /** 毎コマ。よけている札を、すべらせる */
  tipGlide(dt: number): void {
    const [x, y] = this.glideAt
    const [tx, ty] = this.glideTo
    if (Math.abs(tx - x) + Math.abs(ty - y) < 1e-3) return
    const e = 1 - Math.exp(-14 * dt)
    this.glideAt = [x + (tx - x) * e, y + (ty - y) * e]
    const a = this.tips.querySelector<HTMLElement>('.aside')
    if (a) this.tipSet(a)
  }
  /** 札を出したときに決めた側。読んでいる途中で、反対へ飛ばさない */
  private tipSide = 0
  /**
   * 乗り手の肩の所 (px)。手ほどきは、その横に付いていく。grip = ハンドルの右の先、w = 画面の幅。
   * 寄せる側に入らなければ、反対の横へ。乗り手は離れていくので、そこなら重ならない
   */
  tipAt(x: number, grip: number, y: number, u: number, w: number): void {
    const a = this.tips.querySelector<HTMLElement>('.aside')
    if (this.tips.hidden || !a || !this.tips.classList.contains('urgent')) return
    const wide = this.tipW * u
    const left = x - 10 * u - wide
    const right = grip + 3.2 * u
    const fits = (p: number) => p > u && p + wide < w - u
    if (!this.tipSide)
      this.tipSide = this.tips.classList.contains('left')
        ? fits(left)
          ? -1
          : 1
        : fits(right)
          ? 1
          : -1
    const side = this.tipSide < 0 ? left : right
    a.style.translate = `${Math.max(2 * u, Math.min(w - wide - 2 * u, side)).toFixed(1)}px ${(y - 2 * u).toFixed(1)}px`
  }

  // ---- 落とした

  /** 転んですぐ。何のせいで、あと何 m だったか */
  showFall(r: FallReport): void {
    const c = this.call
    const m = Math.max(1, Math.ceil(r.toGo))
    const close = r.toGo < 70
    c.hidden = false
    c.innerHTML = `
      <div class="head">
        <p class="why" style="--len:${blame(r).length}">${blame(r)}</p>
        <div class="near ${close ? 'close' : ''}" style="--f:${(1 - r.toGo / LEGS[r.leg].length).toFixed(3)}">
          <i class="line"></i><i class="done"></i><i class="x"></i>${img(`caller${r.leg}`, 'to')}
          <p>${CLIENTS[r.leg].name}まで<br>${close ? 'たったの' : 'あと'}<b>${m}</b>m${close ? ' だったのに' : ''}</p>
        </div>
        <div class="lost"></div>
      </div>
      <div class="foot"></div>`
    c.className = 'call in'
  }

  /** 積み荷が、地面に落ちた。あと何 m だったかを出す */
  landed(): void {
    this.call.classList.add('down')
  }

  /** 触れば、すぐ走り直せる。すぐに押す人にも見えるように、もらいそこねた物を、ボタンに書いておく */
  askAgain(o: Loss): void {
    const go = o.shut
      ? 'さわって、店じまい'
      : o.near
        ? 'さわって、すぐそこから'
        : 'さわって、もう一回'
    const note = stakes(o)
    this.call.querySelector('.foot')!.innerHTML =
      `${lossOf(o)}<p class="retry">${go}${note ? `<small>${note}</small>` : ''}</p>`
  }

  /** 電話が鳴る */
  showCall(r: FallReport, line: number, answer: string, o: Loss): void {
    const c = this.call
    const say = CLIENTS[r.leg].calls[Math.min(line, 2)].split('|')
    if (!c.querySelector('.lost')) this.showFall(r)
    c.querySelector('.lost')!.innerHTML = `
      <p class="n"><b>${r.n}</b>枚、ぜんぶ落とした</p>
      ${lossOf(o)}
      ${o.miss ? `<p class="gone miss">${o.miss}</p>` : ''}`
    c.querySelector('.foot')!.innerHTML = `
      <div class="phone">
        ${img('w_ring', 'ring')}
        ${img('phone', 'tel')}
        <div class="say" style="--len:${Math.max(...say.map(ems)).toFixed(1)}"><p>${say.join('<br>')}</p></div>
      </div>
      <div class="answer" style="--len:${answer.length + 1.2}"><span>「${answer}」</span><small>${o.shut ? 'さわって、年を越す' : stakes(o) || (o.near ? 'さわって、すぐそこから' : 'さわって、走り直す')}</small></div>
      ${r.leg > 0 && !o.shut ? '<button type="button" class="first">一軒目から、もう一度</button>' : ''}`
    c.classList.add('ringing')
    const b = c.querySelector<HTMLButtonElement>('.first')
    if (b)
      b.onclick = (e) => {
        e.stopPropagation()
        this.onFirst?.()
      }
  }

  // ---- 届けた

  showSlip(o: Slip): void {
    const { leg, n, order } = o
    const s = this.slip
    const more = n - order
    const mood = moodOf(n, order)
    const says =
      mood === 'short'
        ? 'これじゃ、足りないよ!'
        : CLIENTS[leg][mood === 'ok' ? 'happy' : mood]
    const plus = [
      o.bonus ? `おまけ <b>+${o.bonus}</b>` : '',
      o.flair ? `腕前 <b>+${o.flair}</b>` : '',
    ].filter(Boolean)
    const note =
      more < 0
        ? mood === 'near'
          ? `あと${-more}枚で、毎度あり`
          : `${-more}枚、足りない`
        : plus.length
          ? plus.join(' ')
          : '注文どおり'
    // 倍の中身。続けた軒数と、取り返した分と、大盛りの 1 つ
    const run =
      more < 0
        ? '倍は、そのまま'
        : [
            o.kept ? '取り返し' : '',
            o.kept && o.chain < 2 ? '' : `続けて${o.chain}軒`,
            o.feast ? '大盛り' : '',
          ]
            .filter(Boolean)
            .join('+')
    const times = `×${o.times}`
    this.face.classList.toggle('ok', more >= 0)
    s.hidden = false
    s.innerHTML = `
      <div class="paper">
        <div class="row"><span>御注文</span><i></i><b>${order}</b></div>
        <div class="row big"><span>お届け</span><i></i><b>${n}</b></div>
        <p class="note ${mood === 'short' ? 'short' : ''}" style="--len:${ems(note.replace(/<[^>]*>/g, '')).toFixed(1)}">${note}</p>
        <div class="stamp ${mood === 'feast' ? 'feast' : mood === 'ok' ? '' : 'pale'}">${mood === 'feast' ? '大盛' : mood === 'ok' ? '毎度<br>あり' : mood === 'near' ? 'まあ<br>よし' : 'また<br>頼む'}</div>
        ${o.whole ? '<div class="whole">無<br>傷</div>' : ''}
        ${o.fresh ? `<div class="book">判取帳 <b>${o.seals}</b>/${SEALS}</div>` : ''}
        ${o.times > 1 ? `<div class="row chain" style="--len:${ems(run + times).toFixed(1)}"><span>${run}</span><i></i><b>${times}</b></div>` : ''}
        <div class="row fame"><span>評判</span><i></i><b>+${o.gain}</b></div>
      </div>
      <p class="say" style="--len:${ems(says).toFixed(1)}">${says}</p>
      <svg class="tail"><path /><path /></svg>`
    this.mouth = ''
    replay(s, 'in')
  }

  /** 吹き出しの先を伸ばした所。変わったときだけ、引きなおす */
  private mouth = ''
  /** しゃべる客の頭 (px)。吹き出しの先を、そこまで伸ばす */
  voiceAt(x: number, y: number, u: number): void {
    const b = this.slip.querySelector<HTMLElement>('.say')
    if (this.slip.hidden || !b) return
    const key = `${x.toFixed(0)},${y.toFixed(0)},${u}`
    if (key === this.mouth) return
    this.mouth = key
    // 吹き出しは真ん中ぞろえ (translate -50%)
    const wide = b.offsetWidth / 2
    const foot = b.offsetTop + b.offsetHeight - 0.8 * u
    const from = Math.max(
      b.offsetLeft - wide + 8 * u,
      Math.min(b.offsetLeft + wide - 8 * u, x + 5 * u),
    )
    const w = 2.6 * u
    // 頭が吹き出しのすぐ下なら、短いとんがり
    const to = Math.max(foot + 4 * u, y - 1 * u)
    const mid = foot + (to - foot) * 0.55
    const n = (v: number) => v.toFixed(1)
    const [side, fill] = this.slip.querySelectorAll('.tail path')
    const line = `M${n(from - w)} ${n(foot)}Q${n(from - w * 0.5)} ${n(mid)} ${n(x)} ${n(to)}Q${n(from + w * 1.1)} ${n(mid)} ${n(from + w)} ${n(foot)}`
    side.setAttribute('d', line)
    fill.setAttribute('d', `${line}V${n(foot - 1.2 * u)}H${n(from - w)}Z`)
  }

  // ---- 結び

  showEnd(o: Ending): void {
    const e = this.end
    e.hidden = false
    this.old?.classList.add('last')
    const full = o.clean && o.got.every((n, i) => (n ?? 0) >= LEGS[i].order)
    const next = nextRank(o.fame)
    // 無傷は、落とさず、当たりもしなかった人だけ
    const whole = o.clean && o.marks.every((m) => m.whole)
    const aim = next ? `あと<b>${next.need}</b>で「${next.name}」` : aimOf(o.seals)
    const aimLen = ems(aim.replace(/<[^>]*>/g, '')) + 1
    // 落とした人には、落とさなければどうなるか
    const tale =
      o.shut !== null
        ? `${nth(o.lap + 1)}周めの、${LEGS[o.shut].name}で店じまい`
        : o.falls > 0
          ? `${o.falls}回落とした。通せば、倍は×${LEGS.length * (o.lap + 1)}まで`
          : o.clean
            ? next
              ? aimOf(o.seals)
              : ''
            : '一軒目から落とさずに回ると「通し」の判'
    e.classList.toggle('full', full)
    e.innerHTML = `
      <div class="bg" style="--wide:url(${art('dawn_bg')});--tall:url(${art('dawn_bg_tall')})"></div>
      <div class="fg"><i class="ground"></i>${img('dawn_fg')}${img('dawn_men', 'men')}${img('dawn_tail', 'tail')}${img('dawn_head', 'head')}</div>
      <div class="top">
        ${full ? img('w_medetai', 'full', '百八枚!') : ''}
        ${full ? '' : '<p class="lead">かくして、年は明けまして</p>'}
        <div class="total ${o.clean ? 'clean' : ''}">
          <p>${o.lap ? `${nth(o.lap + 1)}周めの評判` : '今夜の評判'}<b>${o.fame}</b></p>
          <small>${o.clean || !o.falls || o.lap ? rankOf(o.fame) : spirit(o.falls)}</small>
          ${o.clean ? `<i class="seal">${whole ? '無<br>傷' : '通<br>し'}</i>` : ''}
        </div>
        ${o.best || o.beat ? `<p class="new">${o.best ? 'これまでで、一番の評判!' : '前の晩の自分を、越えた!'}</p>` : ''}
        <ul>${o.got.map((n, i) => `<li class="${n === null ? 'none' : n < LEGS[i].order ? 'short' : ''}">${img(n === null || n < LEGS[i].order ? `caller${i}` : `happy${i}`)}${o.marks[i].feast ? '<i class="m">大</i>' : ''}${o.marks[i].whole ? '<i class="m w">無</i>' : ''}<b>${n === null ? '—' : n}</b></li>`).join('')}</ul>
        <p class="hint">${tale ? `<span>${tale}</span>` : ''}${o.seals ? `<span class="book">判取帳 <b>${countSeals(o.seals)}</b>/${SEALS}</span>` : ''}</p>
      </div>
      <div class="board"></div>
      <div class="foot">
        <p class="aim" style="--len:${aimLen.toFixed(1)}">${aim}</p>
        <div class="go">
          ${o.clean ? `<button type="button" class="onward">${nth(o.lap + 2)}周めへ<b>×${o.times}</b>から</button>` : ''}
          <button type="button" class="again">${o.clean ? '店じまい' : 'もう一度、大晦日'}</button>
        </div>
      </div>
      <p class="credit">声 — Built with Fish Audio</p>`
    replay(e, 'in')
    e.querySelector<HTMLButtonElement>('.again')!.onclick = () => this.onAgain?.()
    const on = e.querySelector<HTMLButtonElement>('.onward')
    if (on) on.onclick = () => this.onOnward?.()
  }

  showBoard(list: ScoreEntry[], me: string, rank: number | null): void {
    const b = this.end.querySelector('.board')
    if (!b || !list.length) return
    b.innerHTML = `<h3>きょうの評判番付</h3><ol>${list
      .slice(0, 3)
      .map(
        (r, i) =>
          `<li class="${r.name === me && rank === i + 1 ? 'me' : ''}" style="--len:${r.name.length}"><span>${esc(r.name)}</span><i>${i + 1}</i><b>${r.score}</b></li>`,
      )
      .join('')}</ol>${rank && rank > 3 ? `<p>あなたは ${rank}番</p>` : ''}`
  }

  /** 名前のない人に。いま書けば、何番に載るか */
  askSign(rank: number): void {
    const b = this.end.querySelector('.board')
    if (!b) return
    b.innerHTML = `<h3>きょうの評判番付</h3><p class="now">${rank <= 20 ? `いま書けば、きょうの<b>${rank}</b>番!` : '名前を書くと、番付に残ります'}</p>`
    b.append(this.signer())
  }

  /** 名前を書いたのに、番付へ届かなかった */
  signFailed(): void {
    const f = this.root.querySelector('.sign')
    if (f) this.sent(f, false)
  }

  hide(...s: HTMLElement[]): void {
    for (const e of s) e.hidden = true
  }
}
