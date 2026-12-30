/**
 * 実時間で動かして、鳴った音をそのまま録る。曲・効果音・声・全部の 4 本と、何がいつ鳴ったかの記録を残す。
 *   tsx tools/shot/listen.ts 名前 問い合わせ 幅x高さ 操作 ...
 * 操作は flow.ts と同じ。録り終えたら tools/audio/hear.py で絵と数字にする
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { open } from './lib'

const [name, query, size, ...ops] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const dir = `shots/sound/${name}`
mkdirSync(dir, { recursive: true })

/** ページの中で、音の道に耳をつける。のれんのタップより前に入れておく */
const EAR = () => {
  const W = window as any
  const log: unknown[] = []
  const recs: { n: string; r: MediaRecorder; parts: Blob[] }[] = []
  let t0 = 0
  const wire = AudioNode.prototype.connect as (this: AudioNode, ...a: any[]) => any
  const tap = (n: string, node: AudioNode) => {
    const d = (node.context as AudioContext).createMediaStreamDestination()
    wire.call(node, d)
    // 全部の音は、山の高さまで見たいので、縮めずに録る
    const r = new MediaRecorder(d.stream, { mimeType: `audio/webm;codecs=${n === 'all' ? 'pcm' : 'opus'}`, audioBitsPerSecond: 192000 })
    const parts: Blob[] = []
    r.ondataavailable = (e) => parts.push(e.data)
    r.start()
    recs.push({ n, r, parts })
    if (!t0) t0 = performance.now()
  }
  AudioNode.prototype.connect = function (this: AudioNode, to: any, ...r: any[]) {
    if (to instanceof AudioDestinationNode) {
      tap('all', this)
      // 3 つの道は、このすぐあとで組み上がる
      queueMicrotask(() => {
        const s = W.__game.sound
        tap('bgm', s.bgmTone)
        tap('se', s.seBus)
        tap('voice', s.voiceBus)
      })
    }
    return wire.call(this, to, ...r)
  } as any
  W.__ear = {
    hook() {
      const s = W.__game.sound
      for (const k of ['se', 'say', 'tune', 'scratch', 'speed']) {
        const f = s[k].bind(s)
        let last = 1
        s[k] = (...a: any[]) => {
          const r = f(...a)
          const o = a[1] ?? {}
          if (k === 'speed') {
            if (a[0] !== last) log.push([(performance.now() - t0) / 1000, k, a[0]])
            last = a[0]
          } else log.push([(performance.now() - t0) / 1000 + (o.delay ?? 0), k, a[0] ?? null, o.v ?? 1, k === 'say' ? r : (o.side ?? null)])
          return r
        }
      }
    },
    mark: (s: string) => log.push([(performance.now() - t0) / 1000, 'mark', s]),
    async stop() {
      const wait = recs.map(
        ({ n, r, parts }) =>
          new Promise<[string, string]>((ok) => {
            r.onstop = async () => {
              const b = new Uint8Array(await new Blob(parts).arrayBuffer())
              let s = ''
              for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
              ok([n, btoa(s)])
            }
            r.stop()
          }),
      )
      return { log, files: await Promise.all(wait) }
    },
  }
}

const { browser, page } = await open('debug&' + query, [w, h], 1, EAR)
page.setDefaultTimeout(6000)
await page.evaluate(() => (window as any).__ear.hook())
for (const op of ops) {
  const [k, v] = [op[0], op.slice(2)]
  if (k === 's') await page.screenshot({ path: `${dir}/${v}.png` })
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
const got = await page.evaluate(() => (window as any).__ear.stop())
await browser.close()
for (const [n, b] of got.files) writeFileSync(`${dir}/${n}.webm`, Buffer.from(b, 'base64'))
writeFileSync(`${dir}/log.json`, JSON.stringify(got.log))
console.log(`${dir}: ${got.files.map((f: [string, string]) => `${f[0]} ${(f[1].length * 0.75) >> 10}KB`).join('  ')}  できごと ${got.log.length}`)
