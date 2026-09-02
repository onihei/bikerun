import { useEffect, useRef, useState } from 'react'
import { audio } from '../audio/audio-engine'
import { runtime, type CrashReason } from '../game/runtime'
import { submitScore } from '../lib/api'
import { useGameStore } from '../stores/game-store'

interface Props {
  onRetry: () => void
  onTitle: () => void
}

const REASON_TEXT: Record<CrashReason, string> = {
  hurdle: '障害物に激突！',
  pit: '穴に落ちた！',
  flip: '着地に失敗！',
  roof: '天井に頭をぶつけた！',
}

export function GameOverOverlay({ onRetry, onTitle }: Props) {
  const name = useGameStore((s) => s.name)
  const score = useGameStore((s) => s.score)
  const best = useGameStore((s) => s.best)
  const isNewRecord = useGameStore((s) => s.isNewRecord)
  const crashReason = useGameStore((s) => s.crashReason)
  const lastRank = useGameStore((s) => s.lastRank)
  const setRank = useGameStore((s) => s.setRank)
  const setTopScores = useGameStore((s) => s.setTopScores)
  const [submitState, setSubmitState] = useState<'idle' | 'done' | 'failed'>('idle')
  const submitted = useRef(false)

  useEffect(() => {
    if (isNewRecord) audio.playSe('record')
  }, [isNewRecord])

  useEffect(() => {
    if (submitted.current || !name || score <= 0) return
    submitted.current = true
    submitScore(name, score, runtime.zone)
      .then((res) => {
        setRank(res.rank)
        setTopScores(res.top)
        setSubmitState('done')
      })
      .catch(() => setSubmitState('failed'))
  }, [name, score, setRank, setTopScores])

  return (
    <div className="page overlay gameover">
      <div className="gameover-card">
        <div className="gameover-title">GAME OVER</div>
        {crashReason && <div className="gameover-reason">{REASON_TEXT[crashReason]}</div>}
        {isNewRecord && <div className="gameover-record">NEW RECORD!</div>}
        <div className="gameover-score">{score.toLocaleString()}</div>
        <div className="gameover-sub">BEST {best.toLocaleString()}</div>
        <div className="gameover-stats">
          <span>PERFECT ×{runtime.perfectCount}</span>
          <span>最大コンボ ×{runtime.bestCombo}</span>
          <span>ダブル {runtime.doubleCount}</span>
          <span>フリップ {runtime.flipCount}</span>
          <span>コイン {runtime.coinCount}</span>
        </div>
        {submitState === 'done' && lastRank !== null && (
          <div className="gameover-rank">
            全国 <strong>{lastRank}</strong> 位
          </div>
        )}
        {submitState === 'failed' && (
          <div className="gameover-rank gameover-rank-failed">
            ランキング送信に失敗しました
          </div>
        )}
        <button
          type="button"
          className="btn btn-primary gameover-retry"
          onClick={onRetry}
        >
          もう一度
        </button>
        <button type="button" className="btn btn-ghost" onClick={onTitle}>
          タイトルへ
        </button>
      </div>
    </div>
  )
}
