import * as THREE from 'three'

export interface ZonePalette {
  sky: string
  horizon: string
  fog: string
  ground: string
  road: string
  accent: string
  tree: string
  trunk: string
  rock: string
  mountain: string
  sun: string
  cloud: string
}

export const ZONE_PALETTES: ZonePalette[] = [
  // 0 朝の草原
  {
    sky: '#5fb5ff',
    horizon: '#cfeeff',
    fog: '#c4e6ff',
    ground: '#7fd36b',
    road: '#4d5068',
    accent: '#ffd23f',
    tree: '#3fae5a',
    trunk: '#7a4b2a',
    rock: '#9aa3b0',
    mountain: '#86a6d6',
    sun: '#fff5c2',
    cloud: '#ffffff',
  },
  // 1 夕焼けの砂漠
  {
    sky: '#ff8a4c',
    horizon: '#ffd9a8',
    fog: '#ffcda3',
    ground: '#e3b46a',
    road: '#5c4850',
    accent: '#ffe066',
    tree: '#c98f3f',
    trunk: '#6e4a2a',
    rock: '#c48c6a',
    mountain: '#b56d7c',
    sun: '#ffd27a',
    cloud: '#ffd8c4',
  },
  // 2 夜のネオンシティ
  {
    sky: '#0e0c2e',
    horizon: '#3a2a80',
    fog: '#2a1f5e',
    ground: '#20244a',
    road: '#2c2e4a',
    accent: '#39e5ff',
    tree: '#3b2f95',
    trunk: '#241a52',
    rock: '#3c3f6a',
    mountain: '#2c2664',
    sun: '#fff0b0',
    cloud: '#443f86',
  },
  // 3 雪原
  {
    sky: '#9ccbff',
    horizon: '#eef6ff',
    fog: '#e6f0ff',
    ground: '#e4ecf5',
    road: '#6f7688',
    accent: '#ff7a9e',
    tree: '#d9e6f2',
    trunk: '#5a4636',
    rock: '#b8c4d6',
    mountain: '#b9cbe6',
    sun: '#fff8e0',
    cloud: '#ffffff',
  },
  // 4 桜並木
  {
    sky: '#ff9fcf',
    horizon: '#ffe6f2',
    fog: '#ffe4f0',
    ground: '#9fd68a',
    road: '#565266',
    accent: '#ff5c8a',
    tree: '#ffa3c7',
    trunk: '#7a4b2a',
    rock: '#a8a0b4',
    mountain: '#c9a6d8',
    sun: '#fff3c4',
    cloud: '#fff0f6',
  },
]

export const ZONE_NAMES = ['草原', '砂漠', 'ナイトシティ', '雪原', '桜並木']

export function zoneName(zone: number): string {
  return ZONE_NAMES[zone % ZONE_NAMES.length]
}

type PaletteKey = keyof ZonePalette
const KEYS = Object.keys(ZONE_PALETTES[0]) as PaletteKey[]

function makeColors(p: ZonePalette): Record<PaletteKey, THREE.Color> {
  const out = {} as Record<PaletteKey, THREE.Color>
  for (const k of KEYS) out[k] = new THREE.Color(p[k])
  return out
}

class Visuals {
  /** シミュレーション時間倍率（クラッシュスローモーション用） */
  timeScale = 1
  private timeScaleTarget = 1
  /** カメラシェイク強度 0..1 */
  shake = 0
  /** 景色のスクロール量。タイトル画面でも進む（RoadScene が毎フレーム更新） */
  flow = 0
  /** 景色の流れる速度（m/s） */
  flowSpeed = 9
  /** クラッシュパーティクルのトリガー（インクリメントで発火） */
  burstSeq = 0
  /** 着地の砂煙トリガー */
  landSeq = 0
  landPower = 0
  /** PERFECT のリング演出トリガー */
  perfectSeq = 0
  /** ダブルジャンプの空気パフ・伸び演出トリガー */
  doubleSeq = 0
  /** ブースト演出強度 0..1 */
  boostGlow = 0

  readonly colors = makeColors(ZONE_PALETTES[0])
  private readonly targets = makeColors(ZONE_PALETTES[0])

  setZone(zone: number): void {
    const p = ZONE_PALETTES[zone % ZONE_PALETTES.length]
    for (const k of KEYS) this.targets[k].set(p[k])
  }

  kick(shake: number): void {
    this.shake = Math.min(1, this.shake + shake)
  }

  slowMo(scale: number): void {
    this.timeScale = scale
    this.timeScaleTarget = scale
  }

  resumeTime(): void {
    this.timeScaleTarget = 1
  }

  burst(): void {
    this.burstSeq++
  }

  land(power: number): void {
    this.landSeq++
    this.landPower = power
  }

  perfect(): void {
    this.perfectSeq++
  }

  double(): void {
    this.doubleSeq++
  }

  reset(zone = 0): void {
    this.timeScale = 1
    this.timeScaleTarget = 1
    this.shake = 0
    this.boostGlow = 0
    this.setZone(zone)
  }

  tick(dt: number): void {
    const lerp = Math.min(1, dt * 1.8)
    for (const k of KEYS) this.colors[k].lerp(this.targets[k], lerp)
    this.shake = Math.max(0, this.shake - dt * 2.6)
    this.timeScale += (this.timeScaleTarget - this.timeScale) * Math.min(1, dt * 3)
  }
}

export const visuals = new Visuals()
