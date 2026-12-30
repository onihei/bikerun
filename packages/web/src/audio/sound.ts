/** 音。のれんのタップで解錠し、声・効果音・曲を別々の道で鳴らす */
import { media, stubborn } from '../lib/media'

type Row = [start: number, len: number, loop?: number]
type Table = Record<string, Row>
interface Tune {
  bpm: number
  len: number
  pre: number
  stems: string[]
  gain?: number
  /** くり返さず、1 度で終わる */
  once?: boolean
}

const json = import.meta.glob<{ default: unknown }>('./*.json', { eager: true })
const table = <T>(n: string): Record<string, T> =>
  (json[`./${n}.json`]?.default ?? {}) as Record<string, T>
const VOICE = table<Row>('voice') as Table
/** 入口で要る声だけを、先に届ける小さな 1 本 */
const DOOR = table<Row>('door') as Table
const SE = table<Row>('se') as Table
/** 入口と題で要る効果音。これも、先に届ける */
const SE0 = table<Row>('se0') as Table
const BGM = table<Tune>('bgm')
const url = (p: string) => media(`audio/${p}`)

export interface PlayOpt {
  v?: number
  pan?: number
  rate?: number
  delay?: number
}

interface Loop {
  src: AudioBufferSourceNode
  gain: GainNode
  to: number
}
interface Talk {
  src: AudioBufferSourceNode
  gain: GainNode
  rank: number
  end: number
}
interface Deck {
  id: string
  out: GainNode
  srcs: AudioBufferSourceNode[]
  gains: GainNode[]
  /** 1 本だけの曲で、厚みのかわりをする高い音の量 */
  tone: BiquadFilterNode | null
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

export class Sound {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private bgmBus!: GainNode
  private bgmTone!: BiquadFilterNode
  private seBus!: GainNode
  private voiceBus!: GainNode
  /** 道ばたの声。大事な声のあいだは、引っこむ */
  private sideBus!: GainNode
  private phoneBus!: AudioNode
  private readonly bufs = new Map<string, AudioBuffer>()
  private readonly wait = new Map<string, Promise<void>>()
  private readonly loops = new Map<string, Loop>()
  private deck: Deck | null = null
  private wantTune: string | null = null
  private level = 0
  private rate = 1
  /** いま話している人。主役の側と、道ばたに、1 人ずつ */
  private readonly lanes: Record<'main' | 'side', Talk | null> = {
    main: null,
    side: null,
  }
  /** これから鳴る音と、その刻 */
  private readonly later = new Map<AudioBufferSourceNode, number>()
  private readonly lastAt = new Map<string, number>()
  private muted = false
  /** 走っている途中で裏に回った。戻って触れるまで、音も止めておく */
  held = false

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return
      if (document.hidden) void this.ctx.suspend()
      else if (!this.held) void this.ctx.resume()
    })
  }

  /** のれんをくぐるときに要る分。題の曲と、入口の声 */
  preloadDoor(): Promise<unknown> {
    return Promise.all([
      this.fetch('door.m4a'),
      this.fetch('se0.m4a'),
      this.fetchTune('title'),
    ])
  }

  /** 効果音。町が届いたら、まずこれ */
  preloadSe(): Promise<void> {
    return this.fetch('se.m4a')
  }

  /** 残りの音。曲・声の順に読む */
  async preload(tunes: string[]): Promise<void> {
    await this.preloadSe()
    await Promise.all(tunes.map((t) => this.fetchTune(t)))
    await this.fetch('voice.m4a')
  }

  /** 途切れて届かなかった分を、もう一度頼む。届いている物は、素通り */
  async refill(): Promise<void> {
    await this.fetch('se0.m4a')
    await this.preload([])
  }

  private fetch(p: string): Promise<void> {
    const old = this.wait.get(p)
    if (old) return old
    const job = (async () => {
      const raw = await stubborn(async () => {
        const res = await fetch(url(p))
        if (!res.ok) throw new Error(`${p}: ${res.status}`)
        const kind = res.headers.get('content-type') ?? 'audio'
        return /audio|octet|mp4/.test(kind) ? res.arrayBuffer() : null
      })
      if (!raw) return
      const dec = this.ctx ?? new OfflineAudioContext(1, 1, 44100)
      this.bufs.set(p, await dec.decodeAudioData(raw))
    })().catch(() => {
      this.wait.delete(p)
    })
    this.wait.set(p, job)
    return job
  }

  fetchTune(id: string): Promise<unknown> {
    const t = BGM[id]
    if (!t) return Promise.resolve()
    return Promise.all(t.stems.map((s) => this.fetch(`bgm/${id}_${s}.m4a`)))
  }

  /** いまの区間と次の区間のほかは、手放す */
  keepTunes(ids: string[]): void {
    for (const k of [...this.bufs.keys()]) {
      const m = /^bgm\/(.+)_[a-z]+\.m4a$/.exec(k)
      if (m && !ids.includes(m[1]) && this.deck?.id !== m[1]) {
        this.bufs.delete(k)
        this.wait.delete(k)
      }
    }
  }

  /** 指が触れたときに呼ぶ */
  unlock(): void {
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      if (!Ctx) return
      const c = new Ctx({ latencyHint: 'interactive' })
      this.ctx = c
      this.master = c.createGain()
      this.master.gain.value = this.muted ? 0 : 1
      // 山を抑える。この部品は、抑えたぶんの 6 割を勝手に持ち上げるので、後ろで戻して上限を守る
      const lim = c.createDynamicsCompressor()
      lim.threshold.value = -8
      lim.knee.value = 3
      lim.ratio.value = 20
      lim.attack.value = 0.001
      lim.release.value = 0.12
      const out = c.createGain()
      out.gain.value = 0.66
      this.master.connect(lim).connect(out).connect(c.destination)
      this.bgmBus = c.createGain()
      this.bgmTone = c.createBiquadFilter()
      this.bgmTone.type = 'lowpass'
      this.bgmTone.frequency.value = 20000
      this.bgmBus.connect(this.bgmTone).connect(this.master)
      this.seBus = c.createGain()
      this.seBus.connect(this.master)
      this.voiceBus = c.createGain()
      this.voiceBus.connect(this.master)
      this.sideBus = c.createGain()
      this.sideBus.connect(this.voiceBus)
      // 電話の向こうの声。細い帯だけを通して、少し歪ませる
      const hp = c.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 480
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 2700
      const pk = c.createBiquadFilter()
      pk.type = 'peaking'
      pk.frequency.value = 1500
      pk.gain.value = 7
      const ws = c.createWaveShaper()
      ws.curve = Float32Array.from(
        { length: 513 },
        (_, i) => Math.tanh((i / 256 - 1) * 2.6) * 0.8,
      )
      hp.connect(lp).connect(pk).connect(ws).connect(this.voiceBus)
      this.phoneBus = hp
    }
    void this.ctx.resume()
    if (this.wantTune && !this.deck) this.tune(this.wantTune)
  }

  get on(): boolean {
    return !!this.ctx && this.ctx.state === 'running'
  }

  get quiet(): boolean {
    return this.muted || !this.on
  }

  mute(m: boolean): void {
    this.muted = m
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02)
  }

  // ---- 効果音

  se(id: string, o: PlayOpt = {}): void {
    const c = this.ctx
    const r = SE0[id] ?? SE[id]
    const b = this.bufs.get(id in SE0 ? 'se0.m4a' : 'se.m4a')
    if (!c || !r || !b || c.state !== 'running') return
    const t = c.currentTime + (o.delay ?? 0)
    // 同じ音が一度に重なって、割れないように
    if (t - (this.lastAt.get(id) ?? -1) < 0.018) return
    this.lastAt.set(id, t)
    const s = c.createBufferSource()
    s.buffer = b
    s.playbackRate.value = o.rate ?? 1
    const g = c.createGain()
    g.gain.value = o.v ?? 1
    let out: AudioNode = g
    if (o.pan) {
      const p = c.createStereoPanner()
      p.pan.value = clamp(o.pan, -1, 1)
      g.connect(p)
      out = p
    }
    s.connect(g)
    out.connect(this.seBus)
    s.start(t, r[0], r[1])
    if (o.delay) this.book(s, t)
  }

  private book(s: AudioBufferSourceNode, t: number): void {
    const now = this.ctx!.currentTime
    for (const [old, at] of this.later) if (at < now) this.later.delete(old)
    this.later.set(s, t)
  }

  /** これから鳴るはずの音を取りやめ、話している声も切る。場面を、途中で出るとき */
  cancel(): void {
    const c = this.ctx
    if (!c) return
    const now = c.currentTime
    for (const [s, t] of this.later) if (t > now) s.stop()
    this.later.clear()
    const { lanes } = this
    if (lanes.main && now < lanes.main.end) {
      lanes.main.gain.gain.setTargetAtTime(0, now, 0.05)
      for (const bus of [this.bgmBus, this.seBus, this.sideBus]) {
        bus.gain.cancelScheduledValues(now)
        bus.gain.setTargetAtTime(1, now, 0.1)
      }
    }
    lanes.main = lanes.side = null
  }

  /** 番号つきの音 (paper1〜3 など) から、続けて同じにならないように選ぶ */
  any(base: string, n: number, o?: PlayOpt): void {
    const k = `${base}#`
    let i = 1 + Math.floor(Math.random() * n)
    if (i === this.lastAt.get(k) && n > 1) i = (i % n) + 1
    this.lastAt.set(k, i)
    this.se(`${base}${i}`, o)
  }

  /** 鳴りつづける音の大きさ。0 で止まる */
  loop(id: string, v: number, rate = 1): void {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    let l = this.loops.get(id)
    if (!l) {
      const r = SE[id]
      const b = this.bufs.get('se.m4a')
      if (v <= 0.001 || !r || !b) return
      const src = c.createBufferSource()
      src.buffer = b
      src.loop = true
      src.loopStart = r[0]
      src.loopEnd = r[0] + r[1]
      const gain = c.createGain()
      gain.gain.value = 0
      src.connect(gain).connect(this.seBus)
      src.start(c.currentTime, r[0] + Math.random() * r[1] * 0.8)
      l = { src, gain, to: 0 }
      this.loops.set(id, l)
    }
    if (Math.abs(l.to - v) > 0.004) {
      l.to = v
      l.gain.gain.setTargetAtTime(v, c.currentTime, v > 0 ? 0.08 : 0.12)
    }
    if (Math.abs(l.src.playbackRate.value - rate) > 0.01)
      l.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.06)
    if (v <= 0.001) {
      l.src.stop(c.currentTime + 0.7)
      this.loops.delete(id)
    }
  }

  hush(...ids: string[]): void {
    for (const id of ids.length ? ids : [...this.loops.keys()]) this.loop(id, 0)
  }

  // ---- 声

  /**
   * 声を出す。長さ (秒) を返す。話せなければ 0。
   * 主役の声と、道ばたの声 (side) は重なってよいが、それぞれの中では一度に 1 人。rank が高いほど大事で、低い声には割り込む
   */
  say(
    id: string,
    o: PlayOpt & { phone?: boolean; rank?: number; side?: boolean } = {},
  ): number {
    const c = this.ctx
    const r = DOOR[id] ?? VOICE[id]
    const b = this.bufs.get(id in DOOR ? 'door.m4a' : 'voice.m4a')
    if (!c || !r || !b || c.state !== 'running') return 0
    const t = c.currentTime + (o.delay ?? 0)
    const rank = o.rank ?? 1
    const lane = o.side ? 'side' : 'main'
    const old = this.lanes[lane]
    if (old && t < old.end) {
      // 主役は、同じ大事さなら言い直す。道ばたの人は、先に話している人に譲る
      if (o.side ? rank <= old.rank : rank < old.rank) return 0
      old.gain.gain.setTargetAtTime(0, t, o.side ? 0.05 : 0.018)
      old.src.stop(t + (o.side ? 0.3 : 0.12))
    }
    const s = c.createBufferSource()
    s.buffer = b
    s.playbackRate.value = o.rate ?? 1
    const g = c.createGain()
    g.gain.value = o.v ?? 1
    this.lanes[lane] = { src: s, gain: g, rank, end: t + r[1] }
    if (!o.side) {
      this.duck(this.bgmBus, 0.5, t, r[1])
      // 筋に効く声のあいだは、効果音にも、道ばたの声にも、下がってもらう
      if (rank >= 3) {
        this.duck(this.seBus, 0.62, t, r[1])
        this.duck(this.sideBus, 0.35, t, r[1])
      }
    }
    let out: AudioNode = g
    if (o.pan) {
      const p = c.createStereoPanner()
      p.pan.value = clamp(o.pan, -1, 1)
      g.connect(p)
      out = p
    }
    s.connect(g)
    out.connect(o.phone ? this.phoneBus : o.side ? this.sideBus : this.voiceBus)
    s.start(t, r[0], r[1])
    if (o.delay) this.book(s, t)
    return r[1]
  }

  private duck(bus: GainNode, to: number, t: number, secs: number): void {
    const d = bus.gain
    d.cancelScheduledValues(t)
    d.setTargetAtTime(to, t, 0.04)
    d.setTargetAtTime(1, t + secs + 0.05, 0.2)
  }

  sayAny(base: string, n: number, o?: Parameters<Sound['say']>[1]): number {
    const k = `${base}.#`
    let i = 1 + Math.floor(Math.random() * n)
    if (i === this.lastAt.get(k) && n > 1) i = (i % n) + 1
    this.lastAt.set(k, i)
    return this.say(`${base}.${i}`, o)
  }

  /** いまの声が終わるまでの秒 */
  get talking(): number {
    return Math.max(0, (this.lanes.main?.end ?? 0) - (this.ctx?.currentTime ?? 0))
  }

  // ---- 曲

  /** 曲をかけ替える。null で止める */
  tune(id: string | null, fade = 0.35): void {
    this.wantTune = id
    const c = this.ctx
    if (!c) return
    if (this.deck?.id === id) return
    const old = this.deck
    this.deck = null
    if (old) {
      old.out.gain.setTargetAtTime(0, c.currentTime, fade / 3)
      for (const s of old.srcs) s.stop(c.currentTime + fade * 2)
    }
    if (!id) return
    const t = BGM[id]
    if (!t) return
    const bufs = t.stems.map((s) => this.bufs.get(`bgm/${id}_${s}.m4a`))
    if (bufs.some((b) => !b)) {
      void this.fetchTune(id).then(() => {
        if (
          this.wantTune === id &&
          !this.deck &&
          t.stems.every((s) => this.bufs.has(`bgm/${id}_${s}.m4a`))
        )
          this.tune(id, fade)
      })
      return
    }
    const out = c.createGain()
    out.gain.value = t.gain ?? 1
    // 楽器ごとに分かれていない曲は、足す楽器がない。高い音の量と、大きさで、厚みを出す
    const tone =
      t.stems.length === 1 && id.startsWith('leg') ? c.createBiquadFilter() : null
    if (tone) {
      tone.type = 'highshelf'
      tone.frequency.value = 1600
      out.connect(tone).connect(this.bgmBus)
    } else out.connect(this.bgmBus)
    const at = c.currentTime + 0.05
    const srcs: AudioBufferSourceNode[] = []
    const gains: GainNode[] = []
    for (const b of bufs) {
      const s = c.createBufferSource()
      s.buffer = b!
      s.loop = !t.once
      s.loopStart = t.pre
      s.loopEnd = t.pre + t.len
      const g = c.createGain()
      s.connect(g).connect(out)
      s.start(at, t.pre)
      srcs.push(s)
      gains.push(g)
    }
    this.deck = { id, out, srcs, gains, tone }
    this.rate = 1
    this.bgmTone.frequency.setTargetAtTime(20000, c.currentTime, 0.05)
    this.intensity(this.level, true)
  }

  /** 曲の厚み。0 = 土台だけ、0.5 = 節が乗る、1 = 全部 */
  intensity(x: number, now = false): void {
    this.level = x
    const c = this.ctx
    if (!c || !this.deck) return
    const { tone } = this.deck
    const v = [
      tone ? 0.72 + 0.28 * clamp(x * 1.2, 0, 1) : 1,
      clamp(x * 2.2, 0, 1),
      clamp((x - 0.5) * 2.4, 0, 1),
    ]
    if (tone) {
      const to = -11 * (1 - clamp(x * 1.2, 0, 1))
      if (now) tone.gain.value = to
      else tone.gain.setTargetAtTime(to, c.currentTime, 0.28)
    }
    this.deck.gains.forEach((g, i) => {
      const to = v[i] ?? 1
      if (now) g.gain.value = to
      else g.gain.setTargetAtTime(to, c.currentTime, 0.28)
    })
  }

  /** 時間がゆっくりになると、曲も回転が落ちて、こもる */
  speed(k: number): void {
    const c = this.ctx
    if (!c || !this.deck || Math.abs(this.rate - k) < 0.012) return
    this.rate = k
    for (const s of this.deck.srcs) s.playbackRate.setTargetAtTime(k, c.currentTime, 0.05)
    this.bgmTone.frequency.setTargetAtTime(
      k > 0.95 ? 20000 : 420 + 2600 * k * k,
      c.currentTime,
      0.06,
    )
  }

  /** 針が飛んで、曲が止まる */
  scratch(): void {
    const c = this.ctx
    const d = this.deck
    if (!c || !d) return
    this.deck = null
    this.wantTune = null
    for (const s of d.srcs) {
      s.playbackRate.cancelScheduledValues(c.currentTime)
      s.playbackRate.setTargetAtTime(0.02, c.currentTime, 0.16)
      s.stop(c.currentTime + 0.7)
    }
    d.out.gain.setTargetAtTime(0, c.currentTime + 0.25, 0.12)
  }

  has(id: string): boolean {
    return id in SE || id in SE0 || id in VOICE || id in DOOR
  }
}
