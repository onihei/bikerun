import { useCallback, useEffect } from 'react'
import { audio } from '../audio/audio-engine'
import { runtime } from '../game/runtime'
import { useTap } from '../hooks/useTap'
import { useGameStore } from '../stores/game-store'
import { GameOverOverlay } from './GameOverOverlay'
import { HUD } from './HUD'

interface Props {
  onRetry: () => void
  onTitle: () => void
}

const COUNTDOWN_STEP_MS = 700

export function GamePage({ onRetry, onTitle }: Props) {
  const phase = useGameStore((s) => s.phase)
  const runSeq = useGameStore((s) => s.runSeq)

  // カウントダウン → スタート
  useEffect(() => {
    const { setCountdown, setPhase } = useGameStore.getState()
    const timers: ReturnType<typeof setTimeout>[] = []
    for (let i = 0; i < 3; i++) {
      timers.push(
        setTimeout(() => {
          setCountdown(3 - i)
          audio.playSe('count')
        }, i * COUNTDOWN_STEP_MS),
      )
    }
    timers.push(
      setTimeout(() => {
        setCountdown(0) // "GO!"
        audio.playSe('go')
        runtime.start()
        setPhase('playing')
        audio.startBgm('game')
        audio.setIntensity(0.3)
      }, 3 * COUNTDOWN_STEP_MS),
    )
    timers.push(setTimeout(() => setCountdown(null), 3 * COUNTDOWN_STEP_MS + 650))
    return () => timers.forEach(clearTimeout)
  }, [runSeq])

  const handleTap = useCallback(() => {
    if (useGameStore.getState().phase !== 'playing') return
    const result = runtime.tap()
    if (result === 'jump' || result === 'lip' || result === 'flip') {
      useGameStore.getState().bumpTap()
    }
  }, [])

  const tapHandlers = useTap(handleTap)

  // PCキーボード
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'w') {
        e.preventDefault()
        handleTap()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleTap])

  // バックグラウンド移行で一時停止
  useEffect(() => {
    const onVisibility = () => {
      const s = useGameStore.getState()
      if (document.hidden && s.phase === 'playing') {
        s.setPhase('paused')
        audio.stopBgm(0.2)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const resume = useCallback(() => {
    useGameStore.getState().setPhase('playing')
    audio.startBgm('game')
  }, [])

  return (
    <div className="page game-page">
      {/* 画面全域タップ領域（HUDより下のレイヤー） */}
      <div className="tap-layer" {...tapHandlers} />
      <HUD />
      {phase === 'paused' && (
        <div className="page overlay" onPointerUp={resume}>
          <div className="paused-card">
            <div className="paused-title">一時停止</div>
            <div className="paused-hint">タップで再開</div>
          </div>
        </div>
      )}
      {phase === 'gameover' && <GameOverOverlay onRetry={onRetry} onTitle={onTitle} />}
    </div>
  )
}
