import type { SkyCard } from './far'
import { LOOKS, type Look } from './look'
import type { Scene } from './scenes'
import { TIDES } from './weather'

/**
 * 二周めの町の顔。道も家も同じ町を、別の刻限と天気で刷りなおす。
 * 夜の商店街に雪が落ち、川に月が出て、坂は雪になり、電車通りの雨の向こうが白みはじめ、参道に初日がのぼる
 */
type Face = Partial<Pick<Scene, 'sky' | 'weather' | 'tide'>> & { look: Look }

const cloud = (
  s: string,
  az: number,
  el: number,
  size: number,
  haze: number,
  flip = false,
): SkyCard => ({ s, az, el, size, drift: 0.05 + size * 0.008, haze, flip, tone: 0.8 })

const FACES: Partial<Record<number, Face>> = {
  // 雪の夜の商店街。窓と提灯が灯る
  0: {
    look: {
      ...LOOKS[4],
      sky: [
        [0, 0xa98fa6],
        [0.12, 0x7480ae],
        [0.4, 0x355289],
        [1, 0x152649],
      ],
      haze: 0x7583b0,
      hazeNear: 24,
      hazeFar: 112,
      hazeMax: 0.78,
      ink: 0x9daad8,
      ground: 0x8090c6,
      shadow: 0x0e1836,
      shadowA: 0.3,
      sun: [0.25, 0.7],
      actor: 1.4,
      white: 0xb8c6ec,
      whiteA: 0.55,
    },
    sky: [
      cloud('cloud_yuki1', -12, 15, 3.6, 0.12),
      cloud('cloud_yuki2', 10, 10.5, 2.8, 0.2),
      cloud('cloud_yuki2', -28, 23, 4, 0.1, true),
      cloud('cloud_yuki1', 27, 21, 4.2, 0.1, true),
      cloud('cloud_yuki2', 2, 26, 4, 0.05),
    ],
    weather: 'snow',
  },
  // 月夜の川
  1: {
    look: {
      ...LOOKS[2],
      sky: [
        [0, 0x9aa0c8],
        [0.14, 0x5f78b0],
        [0.46, 0x27467f],
        [1, 0x101f42],
      ],
      haze: 0x6f82b2,
      hazeNear: 26,
      hazeFar: 120,
      sun: [-0.3, 1.5],
      shadowA: 0.42,
    },
    tide: TIDES.moon,
    sky: [
      { s: 'moon', az: -10, el: 7.4, size: 8.4, slide: 1, tone: 0 },
      cloud('cloud_yu1', 9.5, 6.4, 1.5, 0.2),
      cloud('cloud_yu2', 1.5, 11, 1.7, 0.16),
      cloud('cloud_yu1', -15, 15, 2.1, 0.14, true),
      cloud('cloud_yu2', 24, 15, 2.2, 0.14),
    ],
    weather: null,
  },
  // 雪の坂
  2: {
    look: {
      ...LOOKS[4],
      sky: [
        [0, 0x93a4c6],
        [0.2, 0x6980ad],
        [0.55, 0x2f4b7c],
        [1, 0x142347],
      ],
      ink: 0x9dadd6,
      ground: 0x9fafd6,
      whiteA: 0.7,
      actor: 1.34,
    },
    sky: [
      cloud('cloud_yuki1', -9, 13, 3.4, 0.16),
      cloud('cloud_yuki2', 13, 11, 3, 0.24),
      cloud('cloud_yuki1', 27, 20, 3.6, 0.12, true),
      cloud('cloud_yuki2', -28, 22, 3.8, 0.12),
      cloud('cloud_yuki1', 5, 25, 3.8, 0.08, true),
    ],
    weather: 'snow',
  },
  // 夜明け前の雨。地平だけが薄紅に明るみ、ぬれた道に映る
  3: {
    look: {
      ...LOOKS[3],
      sky: [
        [0, 0xf6b48c],
        [0.09, 0xe0929a],
        [0.26, 0x8f7fb0],
        [0.58, 0x43568f],
        [1, 0x1d2d5a],
      ],
      haze: 0xa98cab,
      hazeNear: 18,
      hazeFar: 100,
      hazeMax: 0.8,
      ink: 0xa7a0cc,
      ground: 0x837fae,
      shadow: 0x1b1d48,
      actor: 1.36,
      white: 0xd2c6ec,
      whiteA: 0.5,
    },
  },
  // 初日の出。雪の参道が、金色に染まる
  4: {
    look: {
      ...LOOKS[1],
      sky: [
        [0, 0xffe0a4],
        [0.13, 0xffbb80],
        [0.34, 0xf0948c],
        [0.62, 0x9d92c2],
        [1, 0x4c74ae],
      ],
      haze: 0xffd0a2,
      hazeNear: 20,
      hazeFar: 104,
      hazeMax: 0.82,
      ink: 0xffeedb,
      ground: 0xffe7d2,
      shadow: 0x5d5596,
      shadowA: 0.42,
      sun: [0.1, 1.6],
      lamp: 0.5,
      actor: 1.05,
      white: 0xfff3e2,
      whiteA: 0.2,
    },
    sky: [
      { s: 'sun', az: 2, el: 8.2, size: 9, slide: 1, tone: 0.1 },
      cloud('cloud_yu1', 8, 11.4, 1.8, 0.1),
      cloud('cloud_yu2', -8, 13.4, 1.9, 0.08),
      cloud('cloud_yu1', -24, 19, 2.6, 0.06, true),
      cloud('cloud_yu2', 25, 20, 2.6, 0.06),
    ],
    weather: null,
  },
}

/** 夜の刷りでも、灯らない物。黄色いインクの葉や木目を、窓の灯りと取りちがえない */
const UNLIT =
  /^(willow|rail|pine|cherry|plate|nobori|d_|bridge_|bank_|boat_barge|boat_tug|banner)/

/** 奇数の周 (二周め、四周め…) は、別の顔にする */
export function repaint(s: Scene, id: number, lap: number): void {
  const face = lap % 2 ? FACES[id] : undefined
  if (!face) return
  Object.assign(s, face)
  if (id > 1) return
  for (const c of s.cards)
    if (UNLIT.test(c.s)) c.glow = 0
    // 柱は、笠の下だけが灯る
    else if (c.s === 'pole') c.glow = 0.3
}
