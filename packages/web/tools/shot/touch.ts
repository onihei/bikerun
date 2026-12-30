/** 本物のタッチで舵が取れるかを確かめる。 tsx tools/shot/touch.ts */
import { open } from './lib'

const { browser, page } = await open('debug&leg=0&seed=101', [390, 844])
const cdp = await page.context().newCDPSession(page)
type P = { x: number; y: number; id?: number }
const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: P[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
const x = () => page.evaluate(() => { const g = (window as any).__game; return [g.input.target, g.sim.x].map((v: number) => v.toFixed(2)).join(' / ') })
await page.evaluate(() => { const s = (window as any).__game.sim; s.course.obstacles.length = 0; s.course.zones.length = 0 })
await page.waitForTimeout(700)
const drag = async (from: number, to: number, ms: number, id = 0) => {
  const n = Math.round(ms / 16)
  for (let i = 1; i <= n; i++) {
    await send('touchMove', [{ x: from + ((to - from) * i) / n, y: 640, id }])
    await page.waitForTimeout(16)
  }
}
await send('touchStart', [{ x: 200, y: 640, id: 0 }])
await drag(200, 300, 160)
await page.waitForTimeout(350)
console.log('右へ 100px なぞる (行き先 / 自転車):', await x())
await drag(300, 200, 160)
await page.waitForTimeout(350)
console.log('左へ 100px 戻す:', await x())
await send('touchEnd', [])
await send('touchStart', [{ x: 60, y: 700, id: 0 }])
await page.waitForTimeout(200)
console.log('離して、画面の左端に触れなおす (跳ばないこと):', await x())
await drag(60, 160, 160)
await page.waitForTimeout(350)
console.log('そこから右へ 100px:', await x())
await drag(160, 380, 160)
await page.waitForTimeout(300)
console.log('右端まで振りきる (道の端 2.3 で止まる):', await x())
await drag(380, 340, 64)
await page.waitForTimeout(350)
console.log('40px 戻す (すぐ付いてくること):', await x())
// 2 本目の指が触れても、跳ばない。あとの指が舵を取る
await send('touchStart', [{ x: 340, y: 640, id: 0 }, { x: 100, y: 700, id: 1 }])
await page.waitForTimeout(150)
console.log('2 本目の指を置く:', await x())
for (let i = 1; i <= 10; i++) { await send('touchMove', [{ x: 340, y: 640, id: 0 }, { x: 100 - i * 6, y: 700, id: 1 }]); await page.waitForTimeout(16) }
await page.waitForTimeout(350)
console.log('2 本目で左へ 60px:', await x())
await send('touchEnd', [])
await browser.close()
