import { describe, expect, it } from 'vitest'

const raw = import.meta.glob<string>(
  ['../app/foley.ts', '../app/game.ts', '../ui/ui.ts'],
  { query: '?raw', import: 'default', eager: true },
)
const tables = import.meta.glob<{ default: Record<string, unknown> }>('./*.json', {
  eager: true,
})
const songs = Object.keys(import.meta.glob('/media/audio/bgm/*.m4a', { query: '?url' }))
const json = (n: string): Record<string, unknown> => tables[`./${n}.json`]?.default ?? {}
const src = Object.values(raw).join('\n')

/** 呼び出しの引数から、id を拾う。[名前] か [名前, 個数] */
const calls = (re: RegExp): string[] =>
  [...src.matchAll(re)].flatMap((m) =>
    m[2]
      ? Array.from(
          { length: Number(m[2]) },
          (_, i) => `${m[1]}${re.source.includes('sayAny') ? '.' : ''}${i + 1}`,
        )
      : [m[1]],
  )
const range = (n: number, f: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => f(i))

/** 鳴らすつもりの音が、すべて素材にあるか。無い音は黙って鳴らないので、ここで気づく */
describe('音の名前', () => {
  it('効果音', () => {
    const se = { ...json('se0'), ...json('se') }
    expect(Object.keys(json('se0')).filter((id) => id in json('se'))).toEqual([])
    const want = [
      ...calls(/\bse\('([^']+)'/g),
      ...calls(/\bany\('([^']+)', (\d+)/g),
      ...calls(/\bloop\('([^']+)'/g),
      ...[...src.matchAll(/'(hit_\w+)'/g)].map((m) => m[1]),
      ...range(10, (i) => `serve${i + 1}`),
      ...range(12, (i) => `stack${i + 1}`),
      ...[
        'roll',
        'wet',
        'snow',
        'crowd_loop',
        'river',
        'rain',
        'crash_s',
        'crash_m',
        'crash_l',
        'st.deliver',
        'st.short',
      ],
    ]
    expect([...new Set(want)].filter((id) => !(id in se))).toEqual([])
  })
  it('声', () => {
    const voice = { ...json('door'), ...json('voice') }
    // 同じ声を 2 本に入れない
    expect(Object.keys(json('door')).filter((id) => id in json('voice'))).toEqual([])
    const want = [
      ...calls(/\bsay\('([^']+)'/g),
      ...calls(/\bsayAny\('([^']+)', (\d+)/g).filter(
        (id) => !/^(okami|kozo|taisho)\.pick/.test(id),
      ),
      ...range(8, (i) => `hero.go.${i + 1}`),
      ...range(5, (i) => `kami.leg.${i}`),
      ...range(5, (i) => `happy.${i}`),
      ...range(5, (i) => `near.${i}`),
      ...range(5, (i) => `call.${i}`).flatMap((c) =>
        ['a', 'b', 'c'].map((x) => `${c}.${x}`),
      ),
      ...['kozo', 'taisho'].flatMap((w) => range(3, (i) => `${w}.pick.${i + 1}`)),
      ...range(4, (i) => `okami.pick.${i + 1}`),
    ]
    expect([...new Set(want)].filter((id) => !(id in voice))).toEqual([])
  })
  it('曲', () => {
    const bgm = json('bgm') as Record<string, { stems: string[] }>
    for (const id of ['title', ...range(5, (i) => `leg${i}`), 'dawn']) {
      expect(bgm, id).toHaveProperty(id)
      for (const s of bgm[id].stems)
        expect(songs, `${id}_${s}`).toContain(`/media/audio/bgm/${id}_${s}.m4a`)
    }
  })
})
