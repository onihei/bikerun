/**
 * 状態を作ってから撮る。
 *   tsx tools/shot/act.ts 名前 問い合わせ 幅x高さ  '=式' 秒 '!秒,秒,...' ...
 * '=式'   g (Game) と s (Sim) に対して式を実行
 * '秒'    その秒だけ進める
 * '!..'   その間隔ごとに進めて 1 枚ずつ撮る
 */
import { open, out } from './lib'

const [name, query, size, ...ops] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const { browser, page } = await open('hold&' + query, [w, h])
let n = 0
const run = (secs: number) =>
  page.evaluate(
    ([secs]) => {
      const g = (window as any).__game
      for (let t = 0; t < secs - 1e-4; t += 1 / 60) {
        g.step(1 / 60)
        ;(window as any).__sync(1 / 60)
      }
      g.stage.render()
    },
    [secs],
  )
for (const op of ops) {
  if (op[0] === '=') {
    const r = await page.evaluate((code) => {
      const g = (window as any).__game
      const s = g.sim
      const W = g.world
      void s
      void W
      return String(eval(code))
    }, op.slice(1))
    console.log(op, '→', r.slice(0, 200))
  } else if (op[0] === '!') {
    for (const t of op.slice(1).split(',').map(Number)) {
      await run(t)
      await page.screenshot({ path: out(`${name}-${String(n++).padStart(2, '0')}.png`) })
    }
  } else await run(Number(op))
}
await browser.close()
