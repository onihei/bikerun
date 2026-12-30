/** 重さを測る。 tsx tools/shot/perf.ts 区間 CPUを何倍遅くするか 秒 [周]。周 = 1 なら、二周めの町 */
import { open } from './lib'

const [leg = '0', slow = '4', secs = '6', lap = '0'] = process.argv.slice(2)
const { browser, page } = await open(`debug&leg=${leg}&seed=101&bot=good`, [390, 844], 3)
if (lap !== '0')
  await page.evaluate(`window.__game.lap = ${Number(lap)}; window.__game.depart(${Number(leg)})`)
const cdp = await page.context().newCDPSession(page)
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) })
await page.waitForTimeout(800)
// tsx が名前付き関数に足す補助を、ページの側にも置く
await page.evaluate('window.__name = (f) => f')
const r = await page.evaluate(
  (secs) =>
    new Promise<Record<string, number>>((done) => {
      const g = (window as any).__game
      const step = g.step.bind(g)
      const render = g.stage.render.bind(g.stage)
      const S: number[] = []
      const R: number[] = []
      const F: number[] = []
      g.step = (dt: number) => {
        const t = performance.now()
        step(dt)
        S.push(performance.now() - t)
      }
      g.stage.render = () => {
        const t = performance.now()
        g.stage.renderer.info.autoReset = false
        g.stage.renderer.info.reset()
        render()
        R.push(performance.now() - t)
      }
      let last = 0
      const t0 = performance.now()
      const tick = (now: number) => {
        if (last) F.push(now - last)
        last = now
        if (now - t0 < secs * 1000) requestAnimationFrame(tick)
        else {
          const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)]
          const i = g.stage.renderer.info
          done({ frames: F.length, 間隔中央: q(F, 0.5), 間隔99: q(F, 0.99), 間隔最大: Math.max(...F), step中央: q(S, 0.5), step99: q(S, 0.99), render中央: q(R, 0.5), render99: q(R, 0.99), 呼出: i.render.calls, 三角: i.render.triangles, 絵: i.memory.textures, 形: i.memory.geometries })
        }
      }
      requestAnimationFrame(tick)
    }),
  Number(secs),
)
console.log(`区間${Number(leg) + 1}`, Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(v < 100 ? 2 : 0)}`).join('  '))
await browser.close()
