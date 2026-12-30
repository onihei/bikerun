import { describe, expect, it } from 'vitest'
import { Bot, SKILLS } from '../bot/bot'
import { feastOf, LEGS, TOSS, type Kind } from './course'
import { Sim, type SimEvent } from './sim'
import { BELL, DELIVER, handOf, MESS, SLOW, START, STEP, WIND } from './tuning'

function run(sim: Sim, secs: number, drive?: (s: Sim) => void): SimEvent[] {
  const out: SimEvent[] = []
  for (let t = 0; t < secs; t += STEP) {
    drive?.(sim)
    sim.tick()
    out.push(...sim.drain())
    if (sim.phase === 'fall' || sim.phase === 'clear') break
  }
  return out
}

/** 物も風もない道 */
function empty(leg = 0, lap = 0): Sim {
  const s = new Sim(5, leg, { lap })
  s.course.obstacles.length = 0
  s.course.zones.length = 0
  s.course.bumps.length = 0
  s.course.tolls.length = 0
  s.course.pickups.splice(0, 99, ...s.course.pickups.filter((p) => p.auto))
  return s
}

describe('走り', () => {
  it('同じ種と同じ指なら、同じ結果', () => {
    const go = () => {
      const s = new Sim(9, 2)
      const b = new Bot(SKILLS.normal, 4)
      s.start()
      run(s, 12, () => b.drive(s, STEP))
      return [s.dist, s.x, s.n, s.sway.s]
    }
    expect(go()).toEqual(go())
  })
  it('なぞってみるまで待つ人は、1 つめの物よりずっと手前で止まり、風も吹かない。放せば 1.2 秒で走り出す', () => {
    const s = new Sim(5, 0)
    s.leash = true
    s.start()
    const seen = run(s, 30)
    expect(s.phase).toBe('ride')
    expect(s.dist).toBeLessThanOrEqual(START.wait)
    expect(s.speed).toBeLessThan(0.05)
    expect(seen.filter((e) => e.type === 'crit' || e.type === 'warn')).toEqual([])
    const first = Math.min(...s.course.obstacles.map((o) => o.z))
    expect(first - s.dist).toBeGreaterThan(10)
    s.leash = false
    run(s, 1.2)
    expect(s.speed).toBeGreaterThan(s.spec.speed * 0.98)
  })
  it('まっすぐ走るだけでは、注文に足りない', () => {
    LEGS.forEach((l, i) => {
      const s = empty(i)
      s.auto = false
      s.start()
      // 塔をなだめながら、真ん中を走る
      const ev = run(
        s,
        70,
        () => (s.target = Math.max(-1.5, Math.min(1.5, s.sway.s * 1.4))),
      )
      const d = ev.find((e) => e.type === 'delivered')
      const n = d && 'n' in d ? d.n : -1
      expect(n).toBe(l.base + TOSS[i].reduce((a, [, k]) => a + k, 0))
      expect(n).toBeLessThan(l.order)
    })
  })
  it('投げた分は、飛んでから載る', () => {
    const s = empty()
    s.start()
    const ev = run(s, 12)
    const tosses = ev.filter((e) => e.type === 'toss').length
    const adds = ev.filter((e) => e.type === 'add').length
    expect(tosses).toBeGreaterThan(0)
    expect(tosses - adds).toBeLessThanOrEqual(5)
    expect(s.n).toBe(LEGS[0].base + adds)
  })
  it('電車に当たると、それで終わる', () => {
    const s = new Sim(3, 3)
    const tram = s.course.obstacles.find((o) => o.kind === 'tram')!
    s.course.obstacles.splice(0, 99, tram)
    s.course.zones.length = 0
    s.start()
    s.dist = tram.z - 20
    // 来た側と、反対へ
    s.target = -Math.sign(tram.move!.from) * 2.2
    const ev = run(s, 6)
    const f = ev.find((e) => e.type === 'fall')
    expect(f && 'report' in f ? f.report.kind : null).toBe('tram')
  })
  it('電車の尾のうしろなら、通れる', () => {
    const s = new Sim(3, 3)
    const tram = s.course.obstacles.find((o) => o.kind === 'tram')!
    s.course.obstacles.splice(0, 99, tram)
    s.course.zones.length = 0
    s.start()
    s.dist = tram.z - 20
    s.target = Math.sign(tram.move!.from) * 1.2
    s.sway.s = s.sway.v = 0
    let lean = 0
    const ev = run(s, 4, () => {
      if (s.dist > tram.z + 1 && !lean) lean = s.sway.s
    })
    expect(s.dist).toBeGreaterThan(tram.z + 2)
    expect(s.hits).toBe(0)
    // 抜けたとたん、塔は、電車の行ったほうへ引かれる
    const w = ev.find((e) => e.type === 'wake')
    expect(w?.type === 'wake' && w.dir).toBe(-Math.sign(tram.move!.from))
  })
  it('当たると「おっとっと!」。寄せれば助かる。よろけているうちの 2 度目は、2 倍落ちて、待ってもくれない', () => {
    const go = (gap: number, steer: boolean) => {
      const s = empty(1)
      s.course.pickups.length = 0
      s.n = 14
      s.start()
      const at = (z: number, id: number) => ({ id, kind: 'taru' as const, x: 0, z })
      s.course.obstacles.push(at(40, 901), at(40 + gap, 902))
      const ev = run(
        s,
        20,
        () => (s.target = steer && s.crit ? s.plight.x + s.plight.dir * 1.6 : 0),
      )
      return {
        hits: s.hits,
        fell: ev.some((e) => e.type === 'fall'),
        lost: ev.map((e) => (e.type === 'hit' ? e.lost : 0)).filter(Boolean),
      }
    }
    expect(go(30, false).fell).toBe(true)
    const near = go(30, true)
    expect(near.fell).toBe(false)
    expect(near.lost).toEqual([3, 4])
    // 間があけば、2 度目も 1 度目と同じ
    const far = go(90, true)
    expect(far.fell).toBe(false)
    expect(far.lost).toEqual([3, 2])
  })
  it('お届けでは、客の左に寄って止まる', () => {
    const s = empty()
    s.auto = false
    s.start()
    run(s, 60, () =>
      s.phase === 'ride' ? (s.target = Math.max(-1, Math.min(1, s.sway.s))) : 0,
    )
    expect(s.leg).toBe(1)
    expect(s.phase).toBe('ready')
    expect(DELIVER.stand).toBeLessThan(0)
  })
  it('とめておけば、次の区間へ進まない', () => {
    const s = empty()
    s.hold = true
    s.start()
    run(s, 50, () =>
      s.phase === 'ride' ? (s.target = Math.max(-1, Math.min(1, s.sway.s))) : 0,
    )
    expect(s.phase).toBe('deliver')
    expect(s.leg).toBe(0)
  })
})

describe('塔のずれ', () => {
  /** 12 枚を積んで走り、塔を傾けて危機を起こし、言われたほうへ寄せて切り抜ける */
  const saved = (s: Sim) => {
    s.sway.s = 0.8
    s.sway.v = 2.4
    const ev = run(s, 4, () => {
      if (s.crit) s.target = s.plight.x + s.plight.dir * 1.4
    })
    expect(ev.some((e) => e.type === 'save')).toBe(true)
    s.x = s.target = 0
    s.sway.reset()
  }
  const riding = () => {
    const s = empty(1)
    s.course.pickups.length = 0
    s.n = 12
    s.start()
    run(s, 1)
    return s
  }
  it('「おっとっと!」を切り抜けるたびに、せいろがずれる。静かに走れば、そろう', () => {
    const s = riding()
    expect(s.mess).toBe(0)
    s.course.spec = { ...s.course.spec, length: 9999 }
    s.sway.s = 0.8
    s.sway.v = 2.4
    let top = 0
    run(s, 4, () => {
      // 息をのんでから、寄せる。すぐに寄せる早わざなら、ずれない
      if (s.crit && s.critT > 0.6) s.target = s.plight.x + s.plight.dir * 1.4
      top = Math.max(top, s.mess)
    })
    expect(top).toBeGreaterThan(MESS.crit * 0.8)
    // 静かに走る
    const calm = (secs: number) => run(s, secs, () => s.sway.reset())
    const ev = calm(4)
    expect(s.mess).toBeLessThan(top * 0.3)
    // 見て分かるほどずれていなければ、「そろった」とは言わない
    expect(ev.some((e) => e.type === 'tidy')).toBe(false)
    s.mess = MESS.seen + 0.05
    expect(calm(8).some((e) => e.type === 'tidy')).toBe(true)
  })
  it('ずれた塔は、次の「おっとっと!」で待ってくれない。けれど、もとの半分より短くはならない', () => {
    const s = riding()
    const whole = s.window
    s.mess = MESS.from
    expect(s.window).toBeCloseTo(whole, 6)
    s.mess = 0.8
    expect(s.window).toBeLessThan(whole * 0.8)
    s.mess = 1
    s.n = 60
    expect(s.window).toBeCloseTo(SLOW.window[1] * MESS.least, 6)
  })
  it('周が進んで縮んだ分に、ずれと欲が重なっても、もとの半分は待つ', () => {
    for (const lap of [1, 2])
      for (let leg = 1; leg < LEGS.length; leg++) {
        const s = empty(leg, lap)
        s.mess = 1
        s.n = 60
        expect(s.window).toBeCloseTo(handOf(leg, lap).window * MESS.least, 6)
      }
    // もっと先の周は、縮んだ秒そのものが半分より短い。それより先は、もう縮まない
    const far = empty(2, 9)
    const clean = far.window
    far.mess = 1
    expect(far.window).toBeCloseTo(clean, 6)
  })
  it('同じ塔でも、ずれていれば、ずれのせいで落としたと言う', () => {
    const s = riding()
    s.mess = 1
    s.sway.s = 0.8
    s.sway.v = 2.4
    const ev = run(s, 4)
    const fall = ev.find((e) => e.type === 'fall')
    expect(fall && 'report' in fall ? fall.report.cause : '').toBe('mess')
  })
  it('切り抜けたあとも、続けて走れる', () => {
    const s = riding()
    saved(s)
    expect(s.phase).toBe('ride')
  })
})

describe('押しのけ', () => {
  /** 塔が右へ傾いた危機のさなか、side の側に物を置いて、言われたほうへ寄せる */
  const go = (kind: Kind, side: 1 | -1) => {
    const s = empty(1)
    s.course.pickups.length = 0
    s.n = 12
    s.start()
    run(s, 1)
    s.sway.s = 0.8
    s.sway.v = 2.4
    run(s, 0.02)
    expect(s.crit).toBe(true)
    const { x, dir } = s.plight
    s.course.obstacles.push({ id: 901, kind, x: x + dir * side * 1.1, z: s.dist + 1.6 })
    const ev = run(s, 2, () => (s.target = x + dir * side * 1.3))
    return ev.map((e) => e.type)
  }
  it('傾いたほうへ寄せているあいだ、その先の小さい物は、はね飛ばして進める', () => {
    const ev = go('taru', 1)
    expect(ev).toContain('shove')
    expect(ev).not.toContain('hit')
  })
  it('落ちた雪は、大きくても、つっきれる', () => {
    const ev = go('yuki', 1)
    expect(ev).toContain('shove')
    expect(ev).not.toContain('hit')
  })
  it('塔が返ってきた直後も、言われて寄せた側の物は、はね飛ばす', () => {
    const s = empty(4)
    s.course.pickups.length = 0
    s.n = 12
    s.start()
    run(s, 1)
    s.sway.s = 0.8
    s.sway.v = 2.4
    run(s, 0.02)
    const { x, dir } = s.plight
    const back = run(s, 2, () => {
      s.target = x + dir * 1.3
      if (s.plight.flips && !s.course.obstacles.length)
        s.course.obstacles.push({
          id: 901,
          kind: 'taru',
          x: x + dir * 1.1,
          z: s.dist + 0.7,
        })
    }).map((e) => e.type)
    expect(back).toContain('back')
    expect(back).toContain('shove')
    expect(back).not.toContain('hit')
  })
  it('逆へ逃げたときと、屋台のような大きな物は、ぶつかる', () => {
    expect(go('taru', -1)).toContain('hit')
    expect(go('stall', 1)).toContain('hit')
  })
})

describe('除夜の鐘', () => {
  /** 鐘と、その雪だけの参道。鐘の少し手前から */
  const yard = () => {
    const s = empty(4)
    const { tolls, obstacles } = new Sim(5, 4).course
    s.course.tolls.push(...tolls)
    s.course.obstacles.push(...obstacles.filter((o) => o.kind === 'yuki'))
    s.course.pickups.length = 0
    s.n = 14
    s.start()
    s.dist = tolls[0].z - 30
    return s
  }
  /** いま落ちてくる雪の側。はじめの雪より前は、1 つめ */
  const next = (s: Sim) =>
    (s.course.tolls.find((t) => t.z > s.dist - 1) ?? s.course.tolls[2]).side

  it('鳴って、0.9 秒で雪が着き、その 0.5 秒後に、そこを通る', () => {
    const s = yard()
    const at = { toll: 0, dosa: 0 }
    for (let t = 0; t < 6 && !at.dosa; t += STEP) {
      s.target = -next(s) * 1.2
      s.tick()
      for (const e of s.drain())
        if ((e.type === 'toll' || e.type === 'dosa') && !at[e.type]) at[e.type] = t
    }
    expect(at.dosa - at.toll).toBeCloseTo(BELL.lead - BELL.land, 1)
    expect((s.course.tolls[0].z - s.dist) / s.spec.speed).toBeCloseTo(BELL.land, 1)
  })
  it('真ん中にいても、当たる。雪の反対へ寄れば、かわせる', () => {
    const hits = (x: number) => {
      const s = yard()
      const z = s.course.tolls[0].z
      run(s, 6, () => {
        s.target = s.dist < z + 1 ? -next(s) * x : s.x
      })
      return s.course.tolls[0].z < s.dist ? s.hits : -1
    }
    expect(hits(0)).toBeGreaterThan(0)
    expect(hits(-1)).toBeGreaterThan(0)
  })
  it('3 つともかわせば「読んだ!」で 2 枚。1 つでも当たれば、もらえない', () => {
    const go = (dodge: boolean) => {
      const s = yard()
      const bot = new Bot(SKILLS.good, 3)
      const ev = run(s, 9, () => {
        bot.drive(s, STEP)
        if (!dodge && s.dist < s.course.tolls[0].z + 1) s.target = 0
      })
      return { hits: s.hits, read: ev.some((e) => e.type === 'read' && e.bell), n: s.n }
    }
    expect(go(true)).toEqual({ hits: 0, read: true, n: 14 + BELL.prize })
    const bad = go(false)
    expect(bad.hits).toBeGreaterThan(0)
    expect(bad.read).toBe(false)
  })
  it('雪が落ちると、塔は雪と反対へあおられる。寄ってすぐなら、強い', () => {
    const push = (x: number) => {
      const s = yard()
      const { side } = s.course.tolls[0]
      let before = 0
      let after = 0
      run(s, 4, () => {
        s.target = -side * x
        const left = (s.course.tolls[0].z - s.dist) / s.spec.speed
        if (left > BELL.land) before = s.sway.v
        else if (!after) after = s.sway.v
      })
      return (after - before) * -side
    }
    expect(push(0.7)).toBeGreaterThan(0.2)
    expect(push(0.7)).toBeGreaterThan(push(2))
  })
})

describe('周ごとの手', () => {
  it('二周めは、どの町も、一周めとちがう手。三周めは、もとの町の顔に戻る', () => {
    for (let leg = 0; leg < LEGS.length; leg++) {
      expect(handOf(leg, 1), `区間${leg}`).not.toEqual(handOf(leg, 0))
      expect(handOf(leg, 2)).toBe(handOf(leg, 0))
      expect(handOf(leg, 3)).toBe(handOf(leg, 1))
    }
  })

  /** 塔をはじいて「おっとっと!」にし、傾いたほうへ by m 寄せつづける */
  const save = (leg: number, lap: number, by: number) => {
    const s = empty(leg, lap)
    s.course.pickups.length = 0
    s.n = LEGS[leg].order
    s.crits = 2
    s.start()
    run(s, 1.5)
    s.sway.s = 0.4
    s.sway.v = 4
    const ev = run(s, 6, () => {
      s.target = s.crit ? s.plight.x + s.plight.dir * by : s.x
    })
    return {
      back: ev.filter((e) => e.type === 'back').map((e) => e.type === 'back' && e.slip),
      saved: ev.some((e) => e.type === 'save'),
      fell: ev.some((e) => e.type === 'fall'),
    }
  }

  it('塔が返ってくる回数。一周めは参道の 1 度だけ。二周めは川・坂・雨で 1 度、初日の出の参道で 2 度', () => {
    const count = (lap: number) =>
      LEGS.map((_, leg) => {
        const { back, saved } = save(leg, lap, handOf(leg, lap).need)
        expect(saved, `周${lap} 区間${leg}`).toBe(true)
        expect(back).not.toContain(true)
        return back.length
      })
    expect(count(0)).toEqual([0, 0, 0, 0, 1])
    expect(count(1)).toEqual([0, 1, 1, 1, 2])
  })

  it('寄せすぎてすべるのは、雨の電車通り。二周めは、雪の夜の商店街でも', () => {
    const slips = (lap: number) =>
      LEGS.map((_, leg) => save(leg, lap, 2.3).back.includes(true))
    expect(slips(0)).toEqual([false, false, false, true, false])
    expect(slips(1)).toEqual([true, false, false, true, false])
  })

  it('放っておけば、どの周の、どの町でも、落ちる', () => {
    for (const lap of [0, 1])
      for (let leg = 0; leg < LEGS.length; leg++)
        expect(save(leg, lap, 0).fell, `周${lap} 区間${leg}`).toBe(true)
  })
})

describe('お届けの判', () => {
  const deliver = (n: number, dents: number) => {
    const s = empty(0)
    s.course.pickups.length = 0
    s.n = n
    s.start()
    s.dents = dents
    s.dist = s.course.spec.length - 0.05
    const ev: SimEvent[] = []
    let secs = 0
    while (s.leg === 0 && secs < 30) {
      s.tick()
      ev.push(...s.drain())
      secs += STEP
    }
    const d = ev.find((e) => e.type === 'delivered')
    if (d?.type !== 'delivered') throw new Error('届かなかった')
    return { whole: d.whole, n: d.n, secs }
  }
  it('一度も当たらなければ「無傷」。当たれば、つかない', () => {
    expect(deliver(12, 0).whole).toBe(true)
    expect(deliver(12, 1).whole).toBe(false)
  })
  it('大盛りか無傷なら、伝票を見る間が、長くなる', () => {
    const feast = feastOf(LEGS[0].order)
    expect(deliver(12, 0).secs - deliver(12, 1).secs).toBeCloseTo(DELIVER.treat, 1)
    expect(deliver(feast, 1).secs - deliver(feast - 1, 1).secs).toBeGreaterThan(
      DELIVER.treat * 0.9,
    )
  })
})

describe('むずかしさ (人のまねをする遊び手で測る)', () => {
  const rate = (skill: string, leg: number, N = 16): number => {
    let ok = 0
    for (let i = 0; i < N; i++) {
      const s = new Sim(300 + i, leg)
      const b = skill === 'idle' ? null : new Bot(SKILLS[skill], i + 1)
      s.start()
      for (let t = 0; t < 70 && s.phase === 'ride'; t += STEP) {
        b?.drive(s, STEP)
        s.tick()
      }
      if (s.phase === 'deliver') ok++
    }
    return ok / N
  }
  it('何もしなければ、どの区間も越えられない', () => {
    for (let l = 0; l < LEGS.length; l++) expect(rate('idle', l)).toBe(0)
  })
  it('はじめての人も、最初の区間は 6 割より多く越える。後の区間ほど、落とす', () => {
    const first = rate('novice', 0, 24)
    expect(first).toBeGreaterThan(0.6)
    const last = (rate('novice', 3, 24) + rate('novice', 4, 24)) / 2
    expect(last).toBeLessThan(first - 0.1)
    expect(last).toBeGreaterThan(0.12)
  })
  it('慣れた人は、どの区間も 5 割より多く越える', () => {
    for (let l = 0; l < LEGS.length; l++) expect(rate('normal', l)).toBeGreaterThan(0.5)
  })
}, 60000)

describe('風', () => {
  it('いつも、自転車のいる側から、空いている側へ吹く', () => {
    for (const x of [-1.6, 1.6]) {
      const s = new Sim(12, 0)
      s.course.obstacles.length = 0
      s.course.pickups.length = 0
      s.start()
      s.target = x
      const ev = run(s, 9, () => (s.target = x))
      const w = ev.find((e) => e.type === 'warn')
      expect(w && 'dir' in w ? w.dir : 0).toBe(x > 0 ? -1 : 1)
      // 2 秒より前に、知らせる
      expect(w && 'secs' in w ? w.secs : 0).toBeGreaterThan(1.9)
    }
  })
  it('川の吹き返しは、どこにいても、必ず逆から', () => {
    for (const x of [-1.8, 0, 1.8])
      for (const seed of [3, 12, 77]) {
        const s = new Sim(seed, 1)
        s.course.obstacles.length = 0
        s.course.pickups.length = 0
        const pairs = s.course.zones.filter((z) => z.type === 'wind' && z.after)
        s.hold = true
        s.start()
        // 塔のことは忘れて、風の向きだけを見る
        run(s, 40, () => {
          s.x = s.target = x
          s.sway.reset()
        })
        expect(pairs.length).toBeGreaterThanOrEqual(2)
        for (const z of pairs) {
          if (z.type !== 'wind' || z.after?.type !== 'wind') throw new Error('風ではない')
          expect(z.dir).not.toBe(0)
          expect(z.dir).toBe(-z.after.dir)
        }
      }
  })
  it('風上へ寄って待ち、風といっしょに動けば、危なげなく抜ける', () => {
    let read = 0
    for (let i = 0; i < 12; i++) {
      const s = new Sim(40 + i, 0, { brisk: true })
      const g = s.course.zones.find((z) => z.type === 'wind')!
      s.course.obstacles.length = 0
      s.course.pickups.length = 0
      s.start()
      const ev = run(s, 13, () => {
        const near = s.dist > g.z0 - 26
        const dir = g.type === 'wind' ? g.dir : 0
        s.target =
          !near || !dir
            ? 1.5
            : s.dist < g.z0 - 3
              ? -dir * 2.2
              : Math.max(
                  -2.3,
                  Math.min(2.3, -dir * 2.2 + dir * (s.dist - g.z0 + 3) * 0.32),
                )
      })
      if (ev.some((e) => e.type === 'read')) read++
    }
    expect(read).toBeGreaterThan(8)
  })
  it('札のとおり、風のくるほうへ寄って待つだけで、9 割がた抜けられる。無視すれば、まず「おっとっと!」', () => {
    /** 突風 1 つだけの道。知らされて 0.5〜1 秒で寄りはじめる */
    const gust = (leg: number, n: number, push: number, i: number, follow: boolean) => {
      const s = new Sim(100 + i, leg, { brisk: true })
      const { course: c } = s
      c.obstacles.length = c.pickups.length = c.tolls.length = c.bumps.length = 0
      c.zones.length = 0
      c.zones.push({ type: 'wind', z0: 90, z1: 99, push, dir: 0, gust: true })
      s.n = n
      // 道の端にいる人は、そこがもう風上なので、まん中寄りから
      const from = ((i * 0.37) % 1) * 1.4 - 0.7
      s.x = s.target = from
      s.start()
      let told = -1
      let dir = 0
      while (s.phase === 'ride' && s.dist < 118) {
        if (s.crit) return false
        const go = follow && told >= 0 && s.real - told > 0.5 + ((i * 0.61) % 1) * 0.5
        const want = go ? -dir * 1.4 : from
        s.target += Math.max(-4 * STEP, Math.min(4 * STEP, want - s.target))
        s.tick()
        for (const e of s.drain())
          if (e.type === 'warn') {
            told = s.real
            dir = e.dir
          }
      }
      return true
    }
    const rate = (...a: [number, number, number, boolean]) => {
      let ok = 0
      for (let i = 0; i < 40; i++) if (gust(a[0], a[1], a[2], i, a[3])) ok++
      return ok / 40
    }
    for (const [leg, n, push] of [
      [0, 9, WIND.first],
      [0, 13, WIND.goal],
      [1, 20, WIND.crest],
      [4, 24, WIND.twin],
    ] as const) {
      expect(rate(leg, n, push, true), `区間${leg} 従う`).toBeGreaterThan(0.8)
      expect(rate(leg, n, push, false), `区間${leg} 無視`).toBeLessThan(0.25)
    }
  })
  it('はじめての人の、はじめの突風だけは、風上にいても「おっとっと!」になる', () => {
    for (let i = 0; i < 12; i++) {
      const s = new Sim(40 + i, 0)
      s.course.obstacles.length = s.course.pickups.length = 0
      s.start()
      let dir = 0
      const ev = run(s, 9, () => {
        s.target = dir ? -dir * 1.6 : 0
        for (const z of s.course.zones) if (z.type === 'wind' && z.dir) dir ||= z.dir
      })
      expect(
        ev.some((e) => e.type === 'crit'),
        `種 ${40 + i}`,
      ).toBe(true)
    }
  })
})
