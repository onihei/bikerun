/**
 * 電波の悪い所のまね。絵の読み込みを、決めた割合で落とす。
 *   tsx tools/shot/flaky.ts 落とす割合 [全部だめ=1]
 */
import { createRequire } from 'node:module'
import { existsSync, mkdirSync } from 'node:fs'

const req = createRequire(process.env.PW_DIR ?? import.meta.url)
const { chromium } = req('playwright-core') as typeof import('playwright-core')
const [part = '0.3', dead = ''] = process.argv.slice(2)
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({ executablePath: existsSync(CHROME) ? CHROME : undefined, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] })
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
let cut = 0
let all = 0
let a = 7
await page.route(/\.webp$/, (r) => {
  if (r.request().resourceType() !== 'fetch') return r.continue()
  all++
  a = (a * 16807) % 2147483647
  if (dead ? /\/rider[.-]/.test(r.request().url()) : a / 2147483647 < Number(part)) {
    cut++
    return r.abort('connectionreset')
  }
  return r.continue()
})
page.on('pageerror', (e) => console.log('誤り', e.message))
const t0 = Date.now()
await page.goto((process.env.URL_BASE ?? 'http://localhost:5191/') + '?seed=101&debug')
const ok = await page.waitForSelector('body[data-ready]', { timeout: 20000 }).then(() => true, () => false)
console.log(ok ? `支度 ${((Date.now() - t0) / 1000).toFixed(1)} 秒` : 'のれんは開かなかった', `落とした ${cut}/${all}`)
if (ok) {
  await page.waitForFunction(() => !(window as any).__game.bare, undefined, { timeout: 20000 }).then(() => console.log(`町も ${((Date.now() - t0) / 1000).toFixed(1)} 秒`), () => console.log('町は届かず'))
}
mkdirSync('shots', { recursive: true })
await page.screenshot({ path: 'shots/flaky.png' })
await browser.close()
