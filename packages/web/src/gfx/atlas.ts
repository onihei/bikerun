import {
  ClampToEdgeWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  Texture,
  type WebGLRenderer,
} from 'three'
import { media, stubborn } from '../lib/media'
import db from './atlas.json'
import feet from './feet.json'

/** [ページ, x, y, 幅, 高さ (px), 幅, 高さ (m)] */
type Row = [string, number, number, number, number, number, number]

export interface Sprite {
  name: string
  page: string
  /** 左, 下, 右, 上 */
  uv: [number, number, number, number]
  w: number
  h: number
}

const pages = db.pages as unknown as Record<string, [number, number]>
const rows = db.sprites as unknown as Record<string, Row>
const cache = new Map<string, Sprite>()

export function sprite(name: string): Sprite {
  let s = cache.get(name)
  if (s) return s
  let r = rows[name]
  if (!r) {
    if (import.meta.env.DEV) throw new Error(`絵がない: ${name}`)
    // 遊んでいる人の画面は、絵が 1 枚足りないくらいで止めない。歩く絵がなければ、もとの絵
    console.error(`絵がない: ${name}`)
    r = rows[name.replace(/_[a-z]*\d*$/, '')] ?? ['people', 0, 0, 1, 1, 0.001, 0.001]
  }
  const [W, H] = pages[r[0]]
  s = {
    name,
    page: r[0],
    uv: [r[1] / W, 1 - (r[2] + r[4]) / H, (r[1] + r[3]) / W, 1 - r[2] / H],
    w: r[5],
    h: r[6],
  }
  cache.set(name, s)
  return s
}

/** 立て絵が地面に着いている所。絵のまん中からのずれと、幅の半分 (m)。tools/art/feet.py が測る */
export function footOf(name: string): { x: number; half: number } {
  const { w } = sprite(name)
  const [a, b] = (feet as unknown as Record<string, [number, number]>)[name] ?? [0.2, 0.8]
  return { x: ((a + b) / 2 - 0.5) * w, half: ((b - a) / 2) * w }
}

export const hasSprite = (name: string): boolean => name in rows

const textures = new Map<string, Texture>()
const loading = new Map<string, Promise<Texture>>()

/** 絵の荷物の、届いた量と全体 (バイト)。支度の進み具合を見せるため */
export const traffic = { got: 0, want: 0 }

async function body(res: Response): Promise<Blob> {
  const reader = res.body?.getReader()
  if (!reader) return res.blob()
  traffic.want += Number(res.headers.get('content-length')) || 0
  const parts: Uint8Array<ArrayBuffer>[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    traffic.got += value.length
    parts.push(value)
  }
  return new Blob(parts, { type: res.headers.get('content-type') ?? 'image/webp' })
}

async function bitmap(url: string): Promise<ImageBitmap | HTMLImageElement> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const blob = await body(res)
  try {
    return await createImageBitmap(blob, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    })
  } catch {
    const img = new Image()
    img.src = URL.createObjectURL(blob)
    await img.decode()
    return img
  }
}

export function loadTexture(name: string, wrap = false): Promise<Texture> {
  const old = loading.get(name)
  if (old) return old
  const p = stubborn(() => bitmap(media(`art/${name}.webp`))).then((img) => {
    const t = new Texture(img as unknown as HTMLImageElement)
    t.colorSpace = NoColorSpace
    // ImageBitmap は、作るときに上下を返してある
    t.flipY = !(typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap)
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = 4
    if (!wrap) t.wrapS = t.wrapT = ClampToEdgeWrapping
    else t.wrapS = t.wrapT = 1000
    t.needsUpdate = true
    textures.set(name, t)
    return t
  })
  loading.set(name, p)
  // だめだったら忘れて、次に頼まれたときに、また読む
  p.catch(() => loading.delete(name))
  return p
}

/** 使い終えたページを、GPU からも手元からも降ろす */
export function release(name: string): void {
  const t = textures.get(name)
  if (!t) return
  t.dispose()
  const img = t.image as { close?: () => void } | undefined
  img?.close?.()
  textures.delete(name)
  loading.delete(name)
}

export const isLoaded = (name: string): boolean => textures.has(name)

export function texture(name: string): Texture {
  const t = textures.get(name)
  if (!t) throw new Error(`絵がまだ届いていない: ${name}`)
  return t
}

/** 先に GPU へ送っておく。走っている最中に引っかからない */
export function warm(renderer: WebGLRenderer, name: string): void {
  renderer.initTexture(texture(name))
}
