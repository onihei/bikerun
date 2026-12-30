import { Vector2, Vector3, Vector4 } from 'three'
import { CALM } from '../lib/calm'

/** 刻限ごとの刷り色。空は下から上へ */
export interface Look {
  /** 空のぼかし。[高さ 0〜1, 色] */
  sky: [number, number][]
  /** 遠くの物が溶ける色 */
  haze: number
  hazeNear: number
  hazeFar: number
  hazeMax: number
  /** 物に重ねて刷る色 (乗算) */
  ink: number
  /** 地面に重ねて刷る色 */
  ground: number
  shadow: number
  shadowA: number
  /** 影の伸び。高さ 1 m あたり (右, 手前) */
  sun: [number, number]
  /** 窓の灯り 0〜1 */
  lamp: number
  /** 路面の濡れ */
  wet: number
  snow: number
  /** 役者の明るさ。夜でも、主役は沈まない */
  actor: number
  /** 夜の白。紙のクリーム色に青を重ねると灰色に沈むので、白い所だけは、この色へ whiteA だけ寄せる */
  white: number
  whiteA: number
}

export const LOOKS: Look[] = [
  {
    sky: [
      [0, 0xf3d9b8],
      [0.16, 0xf6e8c9],
      [0.42, 0xbcd9c6],
      [1, 0x3f9a96],
    ],
    haze: 0xf0e0c0,
    hazeNear: 34,
    hazeFar: 130,
    hazeMax: 0.72,
    ink: 0xffffff,
    ground: 0xffffff,
    shadow: 0x4a5a70,
    shadowA: 0.42,
    sun: [0.7, 1.0],
    lamp: 0,
    wet: 0,
    snow: 0,
    actor: 1,
    white: 0xffffff,
    whiteA: 0,
  },
  {
    sky: [
      [0, 0xffc46a],
      [0.14, 0xf79b63],
      [0.36, 0xe77f78],
      [0.62, 0x8f7fa6],
      [1, 0x33548c],
    ],
    haze: 0xf6b27a,
    hazeNear: 26,
    hazeFar: 120,
    hazeMax: 0.8,
    ink: 0xffdcb8,
    ground: 0xf7cfa8,
    shadow: 0x3d3a6b,
    shadowA: 0.5,
    sun: [-0.3, 1.5],
    lamp: 0.35,
    wet: 0,
    snow: 0,
    actor: 1.04,
    white: 0xffe6c8,
    whiteA: 0,
  },
  {
    sky: [
      [0, 0xf0a878],
      [0.1, 0xc98a92],
      [0.3, 0x6b78a8],
      [0.65, 0x2e4d86],
      [1, 0x17294f],
    ],
    haze: 0x7f86ac,
    hazeNear: 24,
    hazeFar: 110,
    hazeMax: 0.78,
    ink: 0x93a2cc,
    ground: 0x8d9ac4,
    shadow: 0x101a38,
    shadowA: 0.4,
    sun: [0.12, 0.6],
    lamp: 1,
    wet: 0,
    snow: 0,
    actor: 1.42,
    white: 0xb4c3ea,
    whiteA: 0.55,
  },
  {
    sky: [
      [0, 0x5b6d92],
      [0.2, 0x33476f],
      [0.6, 0x1a2a4c],
      [1, 0x0f1a33],
    ],
    haze: 0x46587f,
    hazeNear: 18,
    hazeFar: 95,
    hazeMax: 0.82,
    ink: 0x7f92bd,
    ground: 0x5f7097,
    shadow: 0x0a1228,
    shadowA: 0.13,
    sun: [0, 0.05],
    lamp: 1,
    wet: 1,
    snow: 0,
    actor: 1.62,
    white: 0xb0c2ea,
    whiteA: 0.5,
  },
  {
    sky: [
      [0, 0x9fb0cc],
      [0.18, 0x7389b2],
      [0.55, 0x33507f],
      [1, 0x16264a],
    ],
    haze: 0x8fa3c6,
    hazeNear: 16,
    hazeFar: 90,
    hazeMax: 0.86,
    ink: 0xa9b8dc,
    ground: 0xc3d0ea,
    shadow: 0x2c4474,
    shadowA: 0.16,
    sun: [-0.12, 0.5],
    lamp: 1,
    wet: 0,
    snow: 1,
    actor: 1.26,
    white: 0xd0def6,
    whiteA: 0.85,
  },
]

export const rgb = (hex: number, out = new Vector3()): Vector3 =>
  out.set(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255)

/** すべてのシェーダが共有する値 */
export const shared = {
  uPath: { value: null as unknown },
  uDist: { value: 0 },
  uTime: { value: 0 },
  /** 端末で「動きを減らす」を選んでいる人には 1。画面の揺れ・横すべり・ちらつきを、静かにする */
  uCalm: { value: Number(CALM) },
  uInk: { value: new Vector3(1, 1, 1) },
  uGround: { value: new Vector3(1, 1, 1) },
  uHaze: { value: new Vector3(1, 1, 1) },
  uHazeR: { value: new Vector3(30, 120, 0.7) },
  uLamp: { value: 0 },
  uSun: { value: new Vector2(0.6, 0.3) },
  uShadow: { value: new Vector3(0.3, 0.35, 0.45) },
  uShadowA: { value: 0.4 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uWind: { value: 0 },
  /** 風のないときの、そよぎの大きさ */
  uBreeze: { value: 1 },
  uFlat: { value: 1 },
  uActor: { value: 1 },
  uWhite: { value: new Vector4(1, 1, 1, 0) },
  /** 立ち絵が起き上がりきる所と、起き始める所 (m)。家や大きな木は、uFar だけ遠くで起きる */
  uRise: { value: new Vector2(52, 74) },
  uFar: { value: 48 },
  /** 1 = 映りこみを描いている */
  uMirror: { value: 0 },
  /** 主役の背骨 (画素)。足もとの x, y と、塔のてっぺんの x, y。uHeroR は、背骨からの幅 */
  /** カメラの、道の上での横の位置と、紙がよける幅 (m) */
  uEye: { value: new Vector2(0, 0) },
  uHero: { value: new Vector4(0, 0, 0, 1) },
  uHeroR: { value: 0 },
}

const A = new Vector3()
const B = new Vector3()

/** 刻限を混ぜて、共有の値に入れる */
export function applyLook(a: Look, b: Look = a, t = 0): void {
  const mixC = (k: keyof Look, v: Vector3) =>
    v.copy(rgb(a[k] as number, A)).lerp(rgb(b[k] as number, B), t)
  const mixN = (k: keyof Look) =>
    (a[k] as number) + ((b[k] as number) - (a[k] as number)) * t
  mixC('ink', shared.uInk.value)
  mixC('ground', shared.uGround.value)
  mixC('haze', shared.uHaze.value)
  mixC('shadow', shared.uShadow.value)
  shared.uHazeR.value.set(mixN('hazeNear'), mixN('hazeFar'), mixN('hazeMax'))
  shared.uLamp.value = mixN('lamp')
  shared.uShadowA.value = mixN('shadowA')
  shared.uWet.value = mixN('wet')
  shared.uSnow.value = mixN('snow')
  shared.uActor.value = mixN('actor')
  const w = mixC('white', new Vector3())
  shared.uWhite.value.set(w.x, w.y, w.z, mixN('whiteA'))
  shared.uSun.value.set(
    a.sun[0] + (b.sun[0] - a.sun[0]) * t,
    a.sun[1] + (b.sun[1] - a.sun[1]) * t,
  )
}
