/**
 * 共有したときの絵 (public/og.jpg、1200×630) を、題の画面から撮る。題字を大きくし、電話やボタンは外す。
 *   tsx tools/shot/og.ts [書き出す先]
 */
import { open } from './lib'

const to = process.argv[2] ?? 'public/og.jpg'
const { browser, page } = await open('debug', [1200, 630], 1)
await page.click('.gate button.go', { force: true })
await page.waitForFunction(() => (window as any).__game.scene === 'title')
await page.addStyleTag({
  content: `.title .foot, .credit, .horn { display: none !important; }
    .title .logo { animation: none !important; scale: 1.17; margin-left: -48px; }`,
})
// 町が起き上がりきるまで
await page.waitForTimeout(6000)
await page.screenshot({ path: to, type: 'jpeg', quality: 88 })
await browser.close()
