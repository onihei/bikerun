import { describe, expect, it } from 'vitest'
import { buildLeg, LEGS } from '../core/course'
import { OMENS } from '../core/omen'
import { KEEP, needs } from './assets'
import { hasSprite, sprite } from './atlas'
import { ALIVE, ART, castOf } from './props'
import { buildScene } from './scenes'

const SEEDS = [1, 7, 101, 20452, 20453, 20454]

describe('使う絵', () => {
  it.each([0, 1])(
    '置いた紙・人・物の絵は、すべて用意され、読み込みの一覧にも載っている (%i 周)',
    (lap) => {
      for (const seed of SEEDS)
        for (let l = 0; l < LEGS.length; l++) {
          const leg = buildLeg(l, seed, { brisk: lap > 0, lap })
          const s = buildScene(leg, seed, lap)
          const names = [
            ...s.cards.map((c) => c.s),
            ...s.sky.map((c) => c.s),
            ...s.people.map((p) => p.s),
            ...s.cast.values(),
            ...leg.pickups.filter((p) => !p.auto).map((p) => `tag${p.count}`),
            `client${l}`,
            `client${l}_ok`,
          ]
          for (const n of new Set(names)) {
            expect(hasSprite(n), n).toBe(true)
            expect(s.pages, `${n} (区間${l + 1})`).toContain(sprite(n).page)
          }
        }
    },
  )
  it('二周めの町は、同じ道と家のまま、空と灯りが変わる。三周めは、もとの顔', () => {
    LEGS.forEach((_, l) => {
      const leg = buildLeg(l, 101)
      const [a, b, c] = [0, 1, 2].map((lap) => buildScene(leg, 101, lap))
      expect(b.cards.map((k) => [k.s, k.x, k.z])).toEqual(
        a.cards.map((k) => [k.s, k.x, k.z]),
      )
      expect(b.look.sky).not.toEqual(a.look.sky)
      expect(c.look).toEqual(a.look)
    })
  })
  it('人出の日は、道ばたの人が増える。店も、道の物も、同じまま', () => {
    const crowd = OMENS.find((o) => o.crowd)!
    LEGS.forEach((_, l) => {
      const leg = buildLeg(l, 101, { omen: crowd })
      expect(leg.obstacles).toEqual(buildLeg(l, 101).obstacles)
      const [a, b] = [buildScene(leg, 101), buildScene(leg, 101, 0, crowd)]
      // 坂の町は、ふだんから人が少ない
      expect(b.people.length, `区間${l + 1}`).toBeGreaterThan(a.people.length * 1.3)
      for (const p of new Set(b.people.map((p) => p.s))) expect(hasSprite(p)).toBe(true)
    })
  })
  it('同じ人が、続けて道に出てこない', () => {
    for (const seed of SEEDS)
      for (let l = 0; l < LEGS.length; l++) {
        const leg = buildLeg(l, seed)
        const cast = castOf(leg.obstacles)
        const men = leg.obstacles
          .filter((o) => ALIVE.has(o.kind) && ART[o.kind].length > 1)
          .sort((a, b) => a.z - b.z)
        men.forEach((o, i) => {
          if (i && !o.move)
            expect(cast.get(o.id), `種${seed} 区間${l + 1} ${o.z.toFixed(0)}m`).not.toBe(
              cast.get(men[i - 1].id),
            )
        })
      }
  })
  it('慣れた人の商店街でも、次の周でも、先に読んでおく絵は同じ', () => {
    for (const seed of SEEDS)
      LEGS.forEach((_, l) => {
        const first = needs(l, seed)
        for (const fit of [
          { brisk: true, lap: 0 },
          { brisk: true, lap: 1 },
          { brisk: true, lap: 3 },
        ]) {
          const s = buildScene(buildLeg(l, seed, fit), seed, fit.lap ?? 0)
          for (const p of [...s.pages, ...s.tiles])
            expect(
              [...first.pages, ...first.tiles, ...KEEP],
              `種${seed} 区間${l + 1}`,
            ).toContain(p)
        }
      })
  })
  it('隣の区間の絵まで、よけいに抱えない', () => {
    LEGS.forEach((_, l) => {
      const own = [`guest${l}`, `leg${l + 1}`]
      // 電車通りの背の高い建物と、参道の除夜の鐘は、別のページ
      if (l === 3) own.unshift('city')
      if (l === 4) own.unshift('bell')
      expect(needs(l, 101).pages.sort()).toEqual(own)
    })
  })
})
