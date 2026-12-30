import { dayOf } from '@perorian/shared'
import { Game } from './app/game'
import { Sound } from './audio/sound'
import { Assets } from './gfx/assets'
import { Fineness } from './gfx/fineness'
import { Stage } from './gfx/stage'
import { getNickname } from './lib/nickname'
import { loadProgress, saveProgress } from './lib/progress'
import './style.css'
import { Ui } from './ui/ui'

const q = new URLSearchParams(location.search)
/** 区間を指して開いたときは、のれんを出さない (撮影と確かめ用) */
const jump = q.has('leg')

async function boot(): Promise<void> {
  const seed = Number(q.get('seed') ?? dayOf(Date.now()))
  const leg = Number(q.get('leg') ?? 0)
  const save = loadProgress(seed)

  // まず、のれん。町は、名前を書いてもらっているあいだに支度する
  const sound = new Sound()
  sound.mute(save.mute)
  const ui = new Ui(document.body)
  ui.setMute(save.mute)
  ui.onMute = (off) => {
    sound.mute(off)
    save.mute = off
    saveProgress(save)
  }
  ui.onTouch = () => sound.unlock()
  let hello = false
  ui.onHello = () => {
    sound.unlock()
    // 解錠の直後は、まだ動いていないことがある
    setTimeout(() => {
      if (!hello && !ui.gate.hidden && !ui.gate.classList.contains('open'))
        hello = sound.say('okami.welcome', { rank: 1 }) > 0
    }, 150)
  }
  if (!jump) {
    ui.showGate(getNickname(), save.best > 0)
    ui.showHorn(true)
    // のれんの絵が届くまで、ほかの絵で回線をふさがない
    await ui.gateDrawn()
  }

  const canvas = document.querySelector<HTMLCanvasElement>('#stage')!
  canvas.addEventListener('webglcontextlost', () => redo(ui))
  let stage: Stage
  try {
    stage = new Stage(canvas)
  } catch {
    // 立体の絵 (WebGL) を出せない端末や、切ってある設定
    return ui.lost('すみません。|この端末では、絵が|動かないようで')
  }
  const assets = new Assets(seed, stage.renderer)
  // のれんは、空と乗り手だけで開ける。町は、のれんの奥で届きしだい起き上がる
  void sound.preloadDoor()
  try {
    await Promise.all([
      assets.base(leg, (f) => ui.progress(f)),
      jump ? null : ui.titleDrawn(),
    ])
  } catch {
    ui.lost()
    return
  }
  // 細い回線では、目の前の町が先。そのあとは、要る順に。転ぶ絵、効果音と書き文字、客、曲、声
  const town = assets.load(leg, !jump)
  const stocked = town
    .catch(() => {})
    .then(() => assets.rest())
    .then(() => Promise.all([sound.preloadSe(), ui.stock()]))
    .then(() => assets.rest([`guest${leg}`]))
    .finally(() => sound.preload([`leg${leg}`]))
  if (jump) {
    await town
    await ui.stock()
  }

  const game = new Game(stage, assets, seed, ui, sound, save, leg, !q.has('seed'))
  void stocked.finally(() => (game.stocked = true))
  if (!jump)
    town.then(
      () => game.raise(),
      () => {},
    )
  addEventListener('resize', () => {
    stage.resize()
    game.cut()
  })
  // iPhone は、名前を打つキーボードを閉じても、ずらした画面を戻さないことがある
  addEventListener('focusout', () => scrollTo(0, 0))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.rest()
    else game.back()
  })
  if (q.has('debug') || q.has('hold'))
    (window as unknown as { __game: Game }).__game = game
  if (q.has('bot')) game.setBot(q.get('bot') || 'good', Number(q.get('bs') ?? 3))
  if (jump) game.depart(leg)
  if (q.has('hold')) {
    game.step(1 / 60)
    stage.render()
  } else run(game, stage, ui)
  document.body.dataset.ready = '1'
}

/**
 * 長く裏にいると、端末が絵を捨てることがある。絵は送ったら手放しているので、描き直せない。
 * 見えているときに、ページごと読み直す。どの町まで行ったかは、覚えてある
 */
function redo(ui: Ui): void {
  const again = () => {
    if (document.hidden) return
    // 読み直しても、すぐまた失われるなら、くり返さない。それを覚えておけない端末でも
    try {
      const last = Number(sessionStorage.getItem('perorian:redo') ?? 0)
      if (Date.now() - last < 15000) return ui.lost()
      sessionStorage.setItem('perorian:redo', String(Date.now()))
    } catch {
      return ui.lost()
    }
    location.reload()
  }
  document.addEventListener('visibilitychange', again)
  again()
}

function run(game: Game, stage: Stage, ui: Ui): void {
  let last = performance.now()
  const fineness = new Fineness()
  let bad = 0
  const loop = (now: number) => {
    // 次のコマを先に頼んでおく。1 コマの誤りで、遊びを止めない
    requestAnimationFrame(loop)
    const gap = now - last
    const dt = Math.min(0.05, gap / 1000)
    last = now
    // 上げるのは、走っていないときに
    if (fineness.step(gap, game.scene !== 'ride')) {
      stage.quality = fineness.value
      stage.resize()
      game.cut()
    }
    try {
      game.step(dt)
      stage.render()
      bad = 0
    } catch (e) {
      if (bad++ === 0) console.error(e)
      // 誤りが 1 秒つづくなら、もう自分では立ち直れない。読み直す
      if (bad === 60) redo(ui)
    }
  }
  requestAnimationFrame(loop)
}

void boot()
