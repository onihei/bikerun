/** 本物の Chrome で開いて、決まった刻みで進めながら撮る */
import { existsSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Browser, Page } from 'playwright-core'

const req = createRequire(process.env.PW_DIR ?? import.meta.url)
export const URL_BASE = process.env.URL_BASE ?? 'http://localhost:5191/'
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

export async function open(
  query: string,
  size: [number, number] = [390, 844],
  scale = 2,
  /** ページが動きだす前に入れておく関数 */
  init?: () => void,
): Promise<{ browser: Browser; page: Page }> {
  const pw = req('playwright-core') as typeof import('playwright-core')
  // ENGINE=webkit で Safari と同じ系統、ENGINE=firefox で Firefox に替える
  const engine = process.env.ENGINE
  const browser =
    engine === 'webkit' || engine === 'firefox'
      ? await pw[engine].launch()
      : await pw.chromium.launch({
          executablePath: existsSync(CHROME) ? CHROME : undefined,
          args: [
            '--use-angle=metal',
            '--enable-gpu',
            '--ignore-gpu-blocklist',
            '--mute-audio',
            '--autoplay-policy=no-user-gesture-required',
          ],
        })
  const ctx = await browser.newContext({
    viewport: { width: size[0], height: size[1] },
    deviceScaleFactor: scale,
    hasTouch: true,
  })
  const page = await ctx.newPage()
  // 刻みで進めて撮るとき、画面の部品 (CSS) の動きも、同じ刻みで進める
  await page.addInitScript(() => {
    const seen = new WeakMap<Animation, number>()
    ;(window as any).__sync = (dt: number) => {
      for (const a of document.getAnimations()) {
        const t = seen.get(a) ?? 0
        if (a.playState === 'running') a.pause()
        seen.set(a, t + dt * 1000)
        a.currentTime = t + dt * 1000
      }
    }
  })
  // tsx が関数に付ける名札 (__name) は、ページの中には無い
  await page.addInitScript('globalThis.__name = (f) => f')
  if (init) await page.addInitScript(init)
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log('[console]', m.text().slice(0, 600))
  })
  const broken = new Promise<never>((_, no) =>
    page.on('pageerror', (e) => {
      console.log('[pageerror]', e.message)
      no(e)
    }),
  )
  broken.catch(() => {})
  await page.goto(URL_BASE + '?' + query)
  await Promise.race([page.waitForSelector('body[data-ready]', { timeout: Number(process.env.WAIT ?? 9000) }), broken]).catch(async (e) => {
    await browser.close()
    throw e
  })
  return { browser, page }
}

export function out(name: string): string {
  mkdirSync('shots', { recursive: true })
  return `shots/${name}`
}
