/**
 * 人と同じように触って進めながら、実時間で撮る。
 *   tsx tools/shot/flow.ts 名前 問い合わせ 幅x高さ 操作 ...
 * 操作: 's:札' 撮る / 'w:ミリ秒' 待つ / 't:x,y' 触れる (画面の割合) / 'n:名前' 名を書いて入る / 'j:式' 実行
 */
import { open, out } from './lib'

const [name, query, size, ...ops] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const { browser, page } = await open('debug&' + query, [w, h])
page.setDefaultTimeout(4000)
for (const op of ops) {
  const [k, v] = [op[0], op.slice(2)]
  if (k === 's') await page.screenshot({ path: out(`${name}-${v}.png`) })
  else if (k === 'w') await page.waitForTimeout(Number(v))
  else if (k === 't') {
    const [x, y] = v.split(',').map(Number)
    await page.touchscreen.tap(x * w, y * h)
  } else if (k === 'n') {
    await page.fill('.gate input', v)
    await page.click('.gate button.go', { force: true })
  } else if (k === 'j')
    console.log(
      v,
      '→',
      await page.evaluate((code) => {
        const g = (window as any).__game
        void g
        return String(eval(code)).slice(0, 400)
      }, v),
    )
}
await browser.close()
