/**
 * 割り込みの確かめ。
 *   tsx tools/shot/away.ts
 * 1. 走っている途中で裏に回し、戻って、触れるまで止まっているか
 * 2. 手に返す振動が、できごとどおりに呼ばれるか
 * 3. 端末が絵を捨てたら、読み直して、入口に戻るか
 */
import { open, out } from './lib'

declare const window: any
declare const document: any
declare const navigator: any

const { browser, page } = await open('debug&seed=101', [390, 844], 2, () => {
  ;(window as any).__buzz = []
  Object.defineProperty(Navigator.prototype, 'vibrate', {
    configurable: true,
    value: (p: number[]) => {
      ;(window as any).__buzz.push(p.join(' ').slice(0, 24))
      return true
    },
  })
})
const state = () =>
  page.evaluate(() => {
    const g = window.__game
    return { scene: g.scene, dist: +g.sim.dist.toFixed(2), tip: g.ui.tips.hidden ? '' : g.ui.tips.dataset.kind, sound: g.sound.ctx?.state }
  })
const hide = (v: boolean) =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v })
    document.dispatchEvent(new Event('visibilitychange'))
  }, v)

await page.fill('input[name=n]', 'みそら')
await page.press('input[name=n]', 'Enter')
await page.waitForTimeout(2600)
await page.mouse.click(195, 760)
await page.waitForTimeout(3200)
console.log('走っている  ', await state())
await hide(true)
await page.waitForTimeout(300)
await hide(false)
const a = await state()
await page.waitForTimeout(900)
const b = await state()
console.log('戻ってきた  ', b, a.dist === b.dist && b.tip === 'back' && b.sound === 'suspended' ? '○ 止まっている' : '× 動いている')
await page.screenshot({ path: out('away-back.png') })
await page.mouse.click(195, 600)
await page.waitForTimeout(500)
const c = await state()
await page.waitForTimeout(1000)
const d = await state()
console.log('触れた      ', c, d, d.dist > c.dist && d.sound === 'running' && d.tip !== 'back' ? '○ 走りだした' : '× 走らない')

await page.evaluate(() => {
  window.__buzz.length = 0
  window.__log = []
  const g = window.__game
  const on = g.foley.on.bind(g.foley)
  g.foley.on = (e: any, s: any) => {
    const n = window.__buzz.length
    on(e, s)
    if (window.__buzz.length > n) window.__log.push(e.type + ' [' + window.__buzz.slice(n).join(',') + ']')
  }
  const cr = g.foley.crash.bind(g.foley)
  g.foley.crash = () => {
    const n = window.__buzz.length
    cr()
    window.__log.push('crash [' + window.__buzz.slice(n).join(',') + ']')
  }
  g.setBot('novice', 5)
  // はじめての人は、なぞるまで店の前で待つ。その待ちを飛ばす
  g.sim.leash = false
  // 少し走らせてから手を放すと、次の突風で必ず落とす
  setTimeout(() => g.setBot(null), 12000)
})
await page.waitForFunction(() => window.__game.scene === 'call', null, { timeout: 60000 })
console.log('振動        ', (await page.evaluate(() => window.__log)).join(' / '))

await Promise.all([
  page.waitForEvent('load', { timeout: 8000 }),
  page.evaluate(() => window.__game.stage.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()),
])
await page.waitForSelector('body[data-ready]', { timeout: 9000 })
console.log('絵を失った  ', await page.evaluate(() => ({ gate: !document.querySelector('.gate').hidden, card: document.querySelector('.gate .card').textContent.slice(0, 24) })))
await page.screenshot({ path: out('away-redo.png') })
await browser.close()
