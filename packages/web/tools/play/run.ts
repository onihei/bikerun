/**
 * 画面なしで遊ばせて、むずかしさと緊張の波を測る。
 *   tsx tools/play/run.ts [回数] [腕前...]
 *   LEG=2 を付けると、その区間 (0 始まり) だけ
 */
import { Bot, SKILLS } from '../../src/bot/bot'
import { feastOf, LEGS } from '../../src/core/course'
import { Sim } from '../../src/core/sim'
import * as tuning from '../../src/core/tuning'

const { STEP } = tuning
// 数値を差し替えて試す: TUNE='TOWER.a1=0.016,HIT.min=1'
for (const kv of (process.env.TUNE ?? '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('=')
  const [o, f] = k.split('.')
  ;(tuning as unknown as Record<string, Record<string, number>>)[o][f] = Number(v)
}
// おまけに目もくれない遊び手: GREED=0
if (process.env.GREED === '0') for (const k of Object.values(SKILLS)) k.brave = -99

interface Try {
  leg: number
  ok: boolean
  secs: number
  n: number
  toGo: number
  cause: string
  crits: number
  saves: number
  hits: number
  tense: number
  graze: number
  /** 注文の枚数・その 1.4 倍 (大盛り) まで届けたか */
  met: boolean
  feast: boolean
}

/** 1 区間だけ遊ぶ */
export function playLeg(skill: string, leg: number, seed: number, course: number): Try {
  const sim = new Sim(course, leg)
  const bot = skill === 'idle' ? null : new Bot(SKILLS[skill], seed)
  sim.start()
  let crits = 0
  let graze = 0
  let tense = 0
  let t = 0
  while (sim.phase === 'ride' && t < 90) {
    bot?.drive(sim, STEP)
    sim.tick()
    t += STEP
    if (sim.sway.danger > 0.55) tense += STEP
    for (const e of sim.drain()) {
      if (e.type === 'crit') crits++
      if (e.type === 'graze') graze++
    }
  }
  const r = sim.report
  return {
    leg,
    ok: !r,
    secs: t,
    n: r ? r.n : sim.n,
    toGo: r ? r.toGo : 0,
    cause: r ? r.cause + (r.kind ? ':' + r.kind : '') : '-',
    crits,
    saves: sim.saves,
    hits: sim.hits,
    tense: tense / t,
    graze,
    met: !r && sim.n >= sim.spec.order,
    feast: !r && sim.n >= feastOf(sim.spec.order),
  }
}

const med = (a: number[]) => (a.length ? [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)] : 0)
const avg = (a: number[]) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0)

if (process.argv[1]?.includes('run.ts')) {
  const N = Number(process.argv[2] ?? 40)
  const skills = process.argv.slice(3).length ? process.argv.slice(3) : ['good', 'normal', 'poor', 'idle']
  for (const skill of skills) {
    const only = process.env.LEG === undefined ? -1 : Number(process.env.LEG)
    if (only <= 0) console.log(`\n== ${skill}`)
    if (only <= 0) console.log('区間  届いた%  注文%  大盛り%  無傷%  枚数  落ちた秒  落ちた枚  あと<45m%  危機/分  立直し%  当たり  すれすれ  緊張%  負け方')
    for (let leg = 0; leg < LEGS.length; leg++) {
      if (only >= 0 && leg !== only) continue
      const R: Try[] = []
      for (let i = 0; i < N; i++) R.push(playLeg(skill, leg, i + 1, 100 + (i % 12)))
      const ok = R.filter((r) => r.ok)
      const ng = R.filter((r) => !r.ok)
      const mins = R.reduce((a, r) => a + r.secs, 0) / 60
      const crits = R.reduce((a, r) => a + r.crits, 0)
      const saves = R.reduce((a, r) => a + r.saves, 0)
      const cause: Record<string, number> = {}
      for (const r of ng) cause[r.cause] = (cause[r.cause] ?? 0) + 1
      console.log(
        [
          leg + 1,
          ((ok.length / N) * 100).toFixed(0).padStart(6),
          ((R.filter((r) => r.met).length / N) * 100).toFixed(0).padStart(6),
          ((R.filter((r) => r.feast).length / N) * 100).toFixed(0).padStart(6),
          ((R.filter((r) => r.met && !r.hits).length / N) * 100).toFixed(0).padStart(6),
          med(ok.map((r) => r.n)).toFixed(0).padStart(6),
          med(ng.map((r) => r.secs)).toFixed(1).padStart(8),
          med(ng.map((r) => r.n)).toFixed(0).padStart(7),
          (ng.length ? (ng.filter((r) => r.toGo < 45).length / ng.length) * 100 : 0).toFixed(0).padStart(8),
          (crits / mins).toFixed(1).padStart(8),
          (crits ? (saves / crits) * 100 : 0).toFixed(0).padStart(8),
          avg(R.map((r) => r.hits)).toFixed(1).padStart(7),
          avg(R.map((r) => r.graze)).toFixed(1).padStart(7),
          (avg(R.map((r) => r.tense)) * 100).toFixed(0).padStart(7),
          '  ' +
            Object.entries(cause)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([k, v]) => `${k}×${v}`)
              .join(' '),
        ].join(' '),
      )
    }
  }
}
