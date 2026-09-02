/**
 * 全SE/BGMをWeb Audioでリアルタイム合成するエンジン。音声ファイル不要。
 * unlock() はユーザージェスチャー内で呼ぶこと（ようこそ画面の「入室」）。
 */

export type SeKey =
  | 'ui-click'
  | 'jump'
  | 'double'
  | 'land'
  | 'perfect'
  | 'good'
  | 'close'
  | 'coin'
  | 'launch'
  | 'bigair'
  | 'flip-start'
  | 'flip'
  | 'crash'
  | 'count'
  | 'go'
  | 'zone'
  | 'record'

export type BgmKey = 'title' | 'game'

// Cメジャーペンタトニック（半音オフセット）
const PENTA = [0, 2, 4, 7, 9]
const C2 = 65.41
const C3 = 130.81
const C4 = 261.63
const C5 = 523.25
const C6 = 1046.5

const semi = (base: number, n: number): number => base * Math.pow(2, n / 12)
const penta = (base: number, step: number): number =>
  semi(base, PENTA[step % 5] + 12 * Math.floor(step / 5))

class AudioEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private seBus: GainNode | null = null
  private bgmBus: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private unlocked = false
  private unlocking: Promise<void> | null = null

  private bgmTimer: ReturnType<typeof setInterval> | null = null
  private bgmStep = 0
  private nextNoteTime = 0
  private currentBgm: BgmKey | null = null
  private intensity = 0.3

  unlock(): Promise<void> {
    if (this.unlocked) return Promise.resolve()
    if (this.unlocking) return this.unlocking
    this.unlocking = this.doUnlock().finally(() => {
      this.unlocking = null
    })
    return this.unlocking
  }

  private async doUnlock(): Promise<void> {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!Ctor) {
      this.unlocked = true
      return
    }
    const ctx = new Ctor()
    this.ctx = ctx
    if (ctx.state === 'suspended') await ctx.resume()

    this.master = ctx.createGain()
    this.master.gain.value = 0.9
    this.master.connect(ctx.destination)
    this.seBus = ctx.createGain()
    this.seBus.gain.value = 0.8
    this.seBus.connect(this.master)
    this.bgmBus = ctx.createGain()
    this.bgmBus.gain.value = 0.4
    this.bgmBus.connect(this.master)

    // ホワイトノイズ1秒分（ハイハット/砂煙/クラッシュ等で使い回す）
    const len = ctx.sampleRate
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    this.noiseBuffer = buf

    // iOS unlock: 無音バッファを即時再生
    const silent = ctx.createBuffer(1, 1, 22050)
    const src = ctx.createBufferSource()
    src.buffer = silent
    src.connect(ctx.destination)
    src.start()

    this.unlocked = true
  }

  get isUnlocked(): boolean {
    return this.unlocked
  }

  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v))
  }

  // ---- 合成プリミティブ ----

  private tone(opts: {
    time: number
    dur: number
    freq: number
    freqEnd?: number
    type?: OscillatorType
    gain?: number
    attack?: number
    dest?: AudioNode
    filterFreq?: number
    filterQ?: number
  }): void {
    const ctx = this.ctx
    if (!ctx) return
    const {
      time,
      dur,
      freq,
      freqEnd,
      type = 'sine',
      gain = 0.3,
      attack = 0.004,
      dest = this.seBus!,
      filterFreq,
      filterQ = 1,
    } = opts
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, time)
    if (freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), time + dur)
    }
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, time)
    g.gain.linearRampToValueAtTime(gain, time + attack)
    g.gain.exponentialRampToValueAtTime(0.001, time + dur)
    let head: AudioNode = osc
    if (filterFreq !== undefined) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(filterFreq, time)
      f.Q.value = filterQ
      head.connect(f)
      head = f
    }
    head.connect(g)
    g.connect(dest)
    osc.start(time)
    osc.stop(time + dur + 0.05)
  }

  private noise(opts: {
    time: number
    dur: number
    gain?: number
    filterType?: BiquadFilterType
    freq?: number
    freqEnd?: number
    q?: number
    dest?: AudioNode
  }): void {
    const ctx = this.ctx
    if (!ctx || !this.noiseBuffer) return
    const {
      time,
      dur,
      gain = 0.3,
      filterType = 'bandpass',
      freq = 2000,
      freqEnd,
      q = 1,
      dest = this.seBus!,
    } = opts
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuffer
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = filterType
    f.frequency.setValueAtTime(freq, time)
    if (freqEnd !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), time + dur)
    }
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, time)
    g.gain.linearRampToValueAtTime(gain, time + 0.005)
    g.gain.exponentialRampToValueAtTime(0.001, time + dur)
    src.connect(f)
    f.connect(g)
    g.connect(dest)
    src.start(time)
    src.stop(time + dur + 0.05)
  }

  // ---- SE ----

  playSe(key: SeKey, param = 0): void {
    const ctx = this.ctx
    if (!ctx) return
    // iOSのバックグラウンド復帰等で suspended になっていたら復帰させる
    if (ctx.state !== 'running') void ctx.resume()
    const t = ctx.currentTime
    switch (key) {
      case 'ui-click':
        this.tone({
          time: t,
          dur: 0.07,
          freq: 880,
          freqEnd: 660,
          type: 'square',
          gain: 0.12,
        })
        break
      case 'jump':
        this.tone({
          time: t,
          dur: 0.14,
          freq: 240,
          freqEnd: 560,
          type: 'triangle',
          gain: 0.18,
        })
        this.noise({ time: t, dur: 0.08, gain: 0.07, freq: 900, freqEnd: 3200, q: 2 })
        break
      case 'double':
        this.tone({
          time: t,
          dur: 0.16,
          freq: 420,
          freqEnd: 1100,
          type: 'triangle',
          gain: 0.2,
        })
        this.tone({
          time: t + 0.03,
          dur: 0.12,
          freq: 840,
          freqEnd: 1680,
          type: 'sine',
          gain: 0.08,
        })
        this.noise({
          time: t,
          dur: 0.12,
          gain: 0.12,
          filterType: 'highpass',
          freq: 1500,
          freqEnd: 6000,
        })
        break
      case 'land':
        this.noise({
          time: t,
          dur: 0.09,
          gain: 0.2,
          filterType: 'lowpass',
          freq: 1400,
          freqEnd: 200,
        })
        this.tone({ time: t, dur: 0.1, freq: 110, freqEnd: 45, type: 'sine', gain: 0.22 })
        break
      case 'perfect': {
        // コンボでペンタトニックを駆け上がる3連アルペジオ
        const step = Math.min(Math.floor(param), 9)
        const base = penta(C6, step)
        ;[0, 4, 7].forEach((n, i) => {
          this.tone({
            time: t + i * 0.055,
            dur: 0.2,
            freq: semi(base, n),
            type: 'triangle',
            gain: 0.2,
          })
          this.tone({
            time: t + i * 0.055,
            dur: 0.16,
            freq: semi(base, n) * 2,
            type: 'sine',
            gain: 0.06,
          })
        })
        this.noise({ time: t, dur: 0.06, gain: 0.06, filterType: 'highpass', freq: 7000 })
        break
      }
      case 'good':
        this.tone({ time: t, dur: 0.09, freq: 660, type: 'triangle', gain: 0.12 })
        break
      case 'close':
        this.noise({ time: t, dur: 0.14, gain: 0.18, freq: 1200, freqEnd: 5200, q: 2 })
        this.tone({
          time: t,
          dur: 0.1,
          freq: 300,
          freqEnd: 900,
          type: 'sawtooth',
          gain: 0.06,
          filterFreq: 2200,
        })
        break
      case 'coin': {
        const step = Math.min(Math.floor(param), 9)
        const f = penta(C6 * 1.25, step)
        this.tone({ time: t, dur: 0.1, freq: f, type: 'triangle', gain: 0.16 })
        this.tone({ time: t, dur: 0.08, freq: f * 2, type: 'sine', gain: 0.06 })
        break
      }
      case 'launch':
        this.noise({
          time: t,
          dur: 0.35,
          gain: 0.2,
          filterType: 'highpass',
          freq: 400,
          freqEnd: 6000,
        })
        this.tone({
          time: t,
          dur: 0.3,
          freq: 200,
          freqEnd: 800,
          type: 'sawtooth',
          gain: 0.07,
          filterFreq: 1500,
        })
        break
      case 'bigair': {
        this.noise({
          time: t,
          dur: 0.4,
          gain: 0.22,
          filterType: 'highpass',
          freq: 500,
          freqEnd: 8000,
        })
        ;[C5, semi(C5, 4), semi(C5, 7), C6].forEach((f, i) => {
          this.tone({
            time: t + i * 0.06,
            dur: 0.22,
            freq: f,
            type: 'triangle',
            gain: 0.16,
          })
        })
        break
      }
      case 'flip-start':
        this.noise({ time: t, dur: 0.12, gain: 0.12, freq: 800, freqEnd: 4000, q: 1.5 })
        this.tone({
          time: t,
          dur: 0.1,
          freq: 500,
          freqEnd: 1000,
          type: 'triangle',
          gain: 0.08,
        })
        break
      case 'flip': {
        ;[784, 988, 1175, 1568].forEach((f, i) => {
          this.tone({
            time: t + i * 0.05,
            dur: 0.28,
            freq: f,
            type: 'triangle',
            gain: 0.16,
          })
        })
        this.noise({ time: t, dur: 0.08, gain: 0.08, filterType: 'highpass', freq: 6000 })
        break
      }
      case 'crash':
        this.noise({
          time: t,
          dur: 0.5,
          gain: 0.5,
          filterType: 'lowpass',
          freq: 3500,
          freqEnd: 180,
          q: 0.8,
        })
        this.tone({ time: t, dur: 0.55, freq: 130, freqEnd: 28, type: 'sine', gain: 0.6 })
        this.tone({
          time: t + 0.02,
          dur: 0.3,
          freq: 90,
          freqEnd: 40,
          type: 'square',
          gain: 0.18,
          filterFreq: 400,
        })
        break
      case 'count':
        this.tone({ time: t, dur: 0.1, freq: 660, type: 'square', gain: 0.14 })
        break
      case 'go':
        this.tone({ time: t, dur: 0.3, freq: 880, type: 'square', gain: 0.16 })
        this.tone({ time: t, dur: 0.3, freq: 1320, type: 'square', gain: 0.1 })
        break
      case 'zone':
        this.tone({ time: t, dur: 0.16, freq: C6, type: 'triangle', gain: 0.2 })
        this.tone({
          time: t + 0.1,
          dur: 0.3,
          freq: semi(C6, 7),
          type: 'triangle',
          gain: 0.2,
        })
        break
      case 'record': {
        const notes = [C5, semi(C5, 4), semi(C5, 7), C6]
        notes.forEach((f, i) => {
          this.tone({
            time: t + i * 0.09,
            dur: 0.22,
            freq: f,
            type: 'triangle',
            gain: 0.2,
          })
        })
        break
      }
    }
  }

  // ---- BGM（先読みステップシーケンサー）----

  startBgm(key: BgmKey): void {
    const ctx = this.ctx
    if (!ctx) return
    if (ctx.state !== 'running') void ctx.resume()
    if (this.currentBgm === key && this.bgmTimer) return
    this.stopBgm(0.15)
    this.currentBgm = key
    this.bgmStep = 0
    this.nextNoteTime = ctx.currentTime + 0.06
    if (this.bgmBus) {
      this.bgmBus.gain.cancelScheduledValues(ctx.currentTime)
      this.bgmBus.gain.setValueAtTime(0, ctx.currentTime)
      this.bgmBus.gain.linearRampToValueAtTime(0.4, ctx.currentTime + 0.8)
    }
    this.bgmTimer = setInterval(() => this.scheduleAhead(), 25)
  }

  stopBgm(fadeSec = 0.5): void {
    const ctx = this.ctx
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer)
      this.bgmTimer = null
    }
    this.currentBgm = null
    if (ctx && this.bgmBus) {
      const g = this.bgmBus.gain
      g.cancelScheduledValues(ctx.currentTime)
      g.setValueAtTime(g.value, ctx.currentTime)
      g.linearRampToValueAtTime(0.0001, ctx.currentTime + fadeSec)
    }
  }

  private stepDuration(key: BgmKey): number {
    // game: 140BPM 16分 / title: 100BPM 8分
    return key === 'game' ? 60 / 140 / 4 : 60 / 100 / 2
  }

  private scheduleAhead(): void {
    const ctx = this.ctx
    const key = this.currentBgm
    if (!ctx || !key) return
    // タブ凍結などで遅れたぶんを過去時刻に一斉スケジュールしない
    if (this.nextNoteTime < ctx.currentTime - 0.1) {
      this.nextNoteTime = ctx.currentTime
    }
    while (this.nextNoteTime < ctx.currentTime + 0.12) {
      if (key === 'title') this.scheduleTitleStep(this.bgmStep, this.nextNoteTime)
      else this.scheduleGameStep(this.bgmStep, this.nextNoteTime)
      this.bgmStep++
      this.nextNoteTime += this.stepDuration(key)
    }
  }

  /** C - Am - F - G のルート（半音） */
  private static readonly ROOTS = [0, 9, 5, 7]
  private static readonly CHORDS = [
    [0, 4, 7],
    [9, 12, 16],
    [5, 9, 12],
    [7, 11, 14],
  ]

  private scheduleTitleStep(step: number, t: number): void {
    const bus = this.bgmBus!
    const s32 = step % 32 // 4小節ループ（8分×32）
    const bar = Math.floor(s32 / 8)
    const chord = AudioEngine.CHORDS[bar]
    // パッド: 小節頭でコード
    if (s32 % 8 === 0) {
      for (const n of chord) {
        const f = semi(C3, n)
        this.tone({
          time: t,
          dur: 2.3,
          freq: f,
          type: 'sawtooth',
          gain: 0.045,
          attack: 0.4,
          dest: bus,
          filterFreq: 800,
        })
        this.tone({
          time: t,
          dur: 2.3,
          freq: f * 1.004,
          type: 'sawtooth',
          gain: 0.035,
          attack: 0.4,
          dest: bus,
          filterFreq: 700,
        })
      }
      // やわらかいキック
      this.tone({
        time: t,
        dur: 0.12,
        freq: 100,
        freqEnd: 40,
        type: 'sine',
        gain: 0.25,
        dest: bus,
      })
    }
    // プラック（コードトーンのアルペジオ）
    const arp = [0, 1, 2, 1, 0, 2, 1, 2]
    const idx = arp[step % 8]
    const octave = step % 16 >= 8 ? 12 : 0
    this.tone({
      time: t,
      dur: 0.2,
      freq: semi(C4, chord[idx] + octave),
      type: 'triangle',
      gain: 0.07,
      dest: bus,
    })
    // 静かなハット
    if (step % 2 === 1) {
      this.noise({
        time: t,
        dur: 0.03,
        gain: 0.03,
        filterType: 'highpass',
        freq: 9000,
        dest: bus,
      })
    }
  }

  private scheduleGameStep(step: number, t: number): void {
    const bus = this.bgmBus!
    const s = step % 16
    const bar = Math.floor(step / 16)
    const root = AudioEngine.ROOTS[bar % 4]
    const hot = this.intensity

    // キック（4つ打ち）
    if (s % 4 === 0) {
      this.tone({
        time: t,
        dur: 0.13,
        freq: 120,
        freqEnd: 42,
        type: 'sine',
        gain: 0.5,
        dest: bus,
      })
    }
    // ハット（裏拍、高intensityで16分）
    if (s % 4 === 2 || (hot > 0.6 && s % 2 === 1)) {
      this.noise({
        time: t,
        dur: 0.035,
        gain: 0.07 + hot * 0.05,
        filterType: 'highpass',
        freq: 8000,
        dest: bus,
      })
    }
    // クラップ
    if (hot > 0.3 && (s === 4 || s === 12)) {
      this.noise({ time: t, dur: 0.09, gain: 0.1, freq: 1900, q: 1.5, dest: bus })
    }
    // ベース（16分、コードルートに追従）
    const bassPattern = [0, -1, 0, 7, -1, 0, -1, 12, 0, -1, 0, 7, -1, 0, 10, -1]
    const note = bassPattern[s]
    if (note >= 0) {
      this.tone({
        time: t,
        dur: 0.12,
        freq: semi(C2, root + note),
        type: 'sawtooth',
        gain: 0.28,
        dest: bus,
        filterFreq: 350 + hot * 2400,
        filterQ: 6,
      })
    }
    // リード（intensityで追加、メジャーペンタトニック）
    if (hot > 0.45 && s % 2 === 0) {
      const lead = [0, 4, 7, 9, 12, 9, 7, 4]
      this.tone({
        time: t,
        dur: 0.1,
        freq: semi(C5, lead[(s / 2 + bar) % 8]),
        type: 'square',
        gain: 0.04 + hot * 0.03,
        dest: bus,
        filterFreq: 3000,
      })
    }
  }
}

export const audio = new AudioEngine()
