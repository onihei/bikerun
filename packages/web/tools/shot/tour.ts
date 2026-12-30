/**
 * 1 つの区間を、出発からお届けの終わりまで、ボットに通しで走らせて撮る。
 *   tsx tools/shot/tour.ts 名前 区間 種 腕前 間隔(秒) [ここから(秒)] [ここまで(秒)] [幅x高さ]
 * 着けるボットの番号を先に探してから、同じ番号で撮りなおす (同じ刻みなら同じ走りになる)
 */
import { open, out } from './lib'

const [name, leg, seed, skill, every, from = '0', to = '99', size = '390x844'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const { browser, page } = await open(`hold&seed=${seed}&leg=${leg}&bot=${skill}`, [w, h])
await page.evaluate('window.__name = (f) => f')
const found = await page.evaluate(
  async ([leg, skill]) => {
    const g = (window as any).__game
    await g.assets.load(Number(leg) + 1)
    for (let bs = 1; bs <= 40; bs++) {
      g.setBot(skill, bs)
      g.scene = 'title'
      g.depart(Number(leg))
      for (let i = 0; i < 60 * 60 && g.sim.phase !== 'fall' && g.sim.phase !== 'deliver'; i++) g.step(1 / 60)
      if (g.sim.phase === 'deliver') return { bs, secs: g.sim.real, n: g.sim.n }
    }
    return null
  },
  [leg, skill],
)
if (!found) {
  console.log(`${name}: 着けるボットがいない`)
  await browser.close()
  process.exit(1)
}
console.log(`${name}: ボット ${found.bs} 番、${found.secs.toFixed(1)} 秒、${found.n} 枚`)
await page.evaluate(
  ([leg, skill, bs]) => {
    const g = (window as any).__game
    g.save.lean = g.save.drag = 9
    g.setBot(skill, Number(bs))
    g.scene = 'title'
    g.depart(Number(leg))
  },
  [leg, skill, String(found.bs)],
)
let i = 0
for (let t = 0; t < Math.min(Number(to), found.secs + 6.5); t += Number(every)) {
  await page.evaluate(
    ([secs]) => {
      const g = (window as any).__game
      for (let k = 0; k < Math.round(Number(secs) * 60); k++) {
        g.step(1 / 60)
        ;(window as any).__sync(1 / 60)
      }
      g.stage.render()
    },
    [every],
  )
  if (t + Number(every) < Number(from)) continue
  await page.screenshot({ path: out(`${name}-${String(i++).padStart(2, '0')}.png`) })
}
await browser.close()
