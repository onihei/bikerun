/**
 * できごとの前後を、細かく撮る。
 *   tsx tools/shot/moment.ts 名前 区間 種 腕前 腕前の種 できごと 前からの秒,秒,... [幅x高さ] [少なくとも何枚]
 * できごと: fall / hit / crit / save / arrive / leg
 */
import { open, out } from './lib'

const [name, leg, seed, bot, bs, event, offs, size, least] = process.argv.slice(2)
const [w, h] = (size ?? '390x844').split('x').map(Number)
const T = offs.split(',').map(Number)
const { browser, page } = await open(`hold&leg=${leg}&seed=${seed}&bot=${bot}&bs=${bs}`, [w, h])
const run = (until: string | null, secs: number, min: number) =>
  page.evaluate(
    ([until, secs, min]) => {
      const g = (window as any).__game
      const w = g.world
      if (!w.__spy) {
        const old = w.handle.bind(w)
        w.__log = []
        w.handle = (e: any, s: any) => {
          w.__log.push([e.type, s.n])
          old(e, s)
        }
        w.__spy = true
      }
      let t = 0
      while (t < (secs as number) - 1e-4) {
        g.step(1 / 60)
        ;(window as any).__sync(1 / 60)
        t += 1 / 60
        const hit = until && w.__log.some((e: any) => e[0] === until && (e[1] >= (min as number) || until === 'fall'))
        w.__log.length = 0
        if (hit) return t
      }
      return until ? -1 : t
    },
    [until, secs, min] as const,
  )
// 1 度めは、起こる時刻を調べるだけ
const at = await run(event, 60, Number(least ?? 0))
console.log(event, 'at', at)
if (at < 0) {
  await browser.close()
  process.exit(1)
}
await page.reload()
await page.waitForSelector('body[data-ready]')
await run(null, at + Math.min(0, T[0]), 0)
let now = Math.min(0, T[0])
for (const [i, t] of T.entries()) {
  await run(null, t - now, 0)
  now = t
  await page.evaluate(() => (window as any).__game.stage.render())
  await page.screenshot({ path: out(`${name}-${String(i).padStart(2, '0')}.png`) })
}
await browser.close()
