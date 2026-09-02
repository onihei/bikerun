import { useCallback, useEffect, useState } from 'react'
import { audio } from './audio/audio-engine'
import { runtime } from './game/runtime'
import { visuals } from './game/visuals'
import { setBestScore, setNickname } from './lib/nickname'
import { GamePage } from './pages/GamePage'
import { TitlePage } from './pages/TitlePage'
import { WelcomePage } from './pages/WelcomePage'
import { GameCanvas } from './r3f/GameCanvas'
import { useGameStore } from './stores/game-store'

const GAMEOVER_DELAY_MS = 1000

export default function App() {
  const view = useGameStore((s) => s.view)
  const name = useGameStore((s) => s.name)
  const [submitting, setSubmitting] = useState(false)
  const [editingName, setEditingName] = useState(false)

  // runtime イベント → ストア/オーディオ/演出
  useEffect(() => {
    const store = () => useGameStore.getState()
    // スコアは毎フレーム変わるのでHUD更新を間引く（確定値はcrashで反映）
    let lastScoreUpdate = 0
    runtime.listeners = {
      score: (s) => {
        const now = performance.now()
        if (now - lastScoreUpdate > 80) {
          lastScoreUpdate = now
          store().setScore(s)
        }
      },
      jump: () => audio.playSe('jump'),
      doubleJump: () => {
        audio.playSe('double')
        visuals.double()
      },
      launch: () => {
        audio.playSe('launch')
        visuals.kick(0.12)
      },
      land: (hard) => {
        audio.playSe('land')
        visuals.land(hard ? 1 : 0.5)
        visuals.kick(hard ? 0.3 : 0.1)
      },
      judge: (judge, combo, value) => {
        const s = store()
        if (judge === 'perfect') {
          s.setCombo(combo)
          s.pushBonus('perfect', combo > 1 ? `PERFECT ×${combo}` : 'PERFECT!', value)
          audio.playSe('perfect', combo - 1)
          visuals.perfect()
        } else {
          s.pushBonus('good', 'GOOD', value)
          audio.playSe('good')
        }
      },
      close: (value) => {
        store().pushBonus('close', 'CLOSE!', value)
        audio.playSe('close')
        visuals.kick(0.15)
      },
      coin: (streak) => {
        store().setCoins(runtime.coinCount)
        audio.playSe('coin', streak - 1)
      },
      bigAir: (value) => {
        store().pushBonus('air', 'BIG AIR!', value)
        audio.playSe('bigair')
      },
      flipStart: () => audio.playSe('flip-start'),
      flip: (count, value) => {
        store().pushBonus('flip', count > 1 ? `${count}× BACKFLIP!` : 'BACKFLIP!', value)
        audio.playSe('flip')
        visuals.kick(0.2)
      },
      comboBreak: () => store().setCombo(0),
      zone: (zone) => {
        store().setZone(zone)
        store().flash()
        visuals.setZone(zone)
        audio.playSe('zone')
        audio.setIntensity(Math.min(1, 0.3 + zone * 0.18))
      },
      crash: (score, reason) => {
        const s = store()
        s.setScore(score)
        s.setCombo(0)
        s.setCrashReason(reason)
        audio.playSe('crash')
        audio.stopBgm(0.3)
        visuals.kick(1)
        visuals.burst()
        visuals.slowMo(0.15)
        if (score > s.best) {
          setBestScore(score)
          s.setBest(score, true)
        } else {
          s.setBest(s.best, false)
        }
        setTimeout(() => {
          visuals.resumeTime()
          useGameStore.getState().setPhase('gameover')
        }, GAMEOVER_DELAY_MS)
      },
    }
    return () => {
      runtime.listeners = {}
    }
  }, [])

  // ビューに応じたBGM
  useEffect(() => {
    if (view === 'title') {
      audio.startBgm('title')
    } else if (view === 'welcome') {
      audio.stopBgm(0.4)
    }
    // game のBGMはカウントダウン完了時に GamePage が開始する
  }, [view])

  const handleEnter = useCallback(async (enteredName: string) => {
    setSubmitting(true)
    try {
      // iOSで resume() が pending のまま固まる事例があるためタイムアウトを切る
      await Promise.race([
        audio.unlock(),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ])
    } catch {
      // オーディオ不可の環境でも入室は通す
    }
    audio.playSe('ui-click')
    setNickname(enteredName)
    const s = useGameStore.getState()
    s.setName(enteredName)
    s.setView('title')
    setSubmitting(false)
    setEditingName(false)
  }, [])

  const startGame = useCallback(() => {
    audio.playSe('ui-click')
    audio.stopBgm(0.3)
    runtime.reset()
    visuals.reset()
    const s = useGameStore.getState()
    s.startRun()
    s.setView('game')
  }, [])

  const retry = useCallback(() => {
    audio.playSe('ui-click')
    runtime.reset()
    visuals.reset()
    useGameStore.getState().startRun()
  }, [])

  const backToTitle = useCallback(() => {
    runtime.phase = 'idle'
    visuals.reset()
    useGameStore.getState().setView('title')
  }, [])

  const goWelcome = useCallback(() => {
    setEditingName(true)
    useGameStore.getState().setView('welcome')
  }, [])

  if (view === 'welcome') {
    return (
      <div className="app">
        <WelcomePage
          existingName={name}
          editMode={editingName}
          submitting={submitting}
          onEnter={handleEnter}
        />
      </div>
    )
  }

  return (
    <div className="app">
      <GameCanvas />
      {view === 'title' && <TitlePage onStart={startGame} onChangeName={goWelcome} />}
      {view === 'game' && <GamePage onRetry={retry} onTitle={backToTitle} />}
    </div>
  )
}
