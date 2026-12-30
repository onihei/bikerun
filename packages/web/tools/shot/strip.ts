/**
 * 決まった時刻の絵を撮る。
 *   tsx tools/shot/strip.ts 名前 区間 種 腕前 時刻,時刻,... [幅x高さ]
 */
import { open, out } from './lib'

const [name, leg, seed, bot, times, size] = process.argv.slice(2)
const [w, h] = (size ?? '390x844').split('x').map(Number)
const { browser, page } = await open(`hold&leg=${leg}&seed=${seed}&bot=${bot}`, [w, h])
let now = 0
const T = times.split(',').map(Number)
for (const [i, t] of T.entries()) {
  const info = await page.evaluate(
    ([dt]) => {
      const g = (window as any).__game
      let left = dt
      while (left > 0.001) {
        g.step(1 / 60)
        left -= 1 / 60
      }
      g.stage.render()
      const s = g.sim
      return `${g.scene} ${s.phase} n=${s.n} s=${s.sway.s.toFixed(2)} dist=${s.dist.toFixed(0)} crit=${s.crit}`
    },
    [t - now],
  )
  now = t
  await page.screenshot({ path: out(`${name}-${i}.png`) })
  console.log(t, info)
}
await browser.close()
