import { zoneName } from '../game/visuals'
import { useGameStore } from '../stores/game-store'

/** プレイ中のHUD。重要情報は上部に集約し、下部（親指ゾーン）は空けておく */
export function HUD() {
  const score = useGameStore((s) => s.score)
  const combo = useGameStore((s) => s.combo)
  const zone = useGameStore((s) => s.zone)
  const coins = useGameStore((s) => s.coins)
  const best = useGameStore((s) => s.best)
  const countdown = useGameStore((s) => s.countdown)
  const flashSeq = useGameStore((s) => s.flashSeq)
  const tapCount = useGameStore((s) => s.tapCount)
  const bonus = useGameStore((s) => s.bonus)
  const phase = useGameStore((s) => s.phase)

  return (
    <div className="hud">
      <div className="hud-top safe-top">
        <div className="hud-side">
          <div className="hud-zone">ZONE {zone + 1}</div>
          <div className="hud-zone-name">{zoneName(zone)}</div>
          <div className="hud-coins">
            <span className="hud-coin-icon" />
            {coins}
          </div>
        </div>
        <div className="hud-score-block">
          <div className="hud-score">{score.toLocaleString()}</div>
          {combo > 1 && (
            <div className="hud-combo" key={combo}>
              ×{combo} PERFECT
            </div>
          )}
        </div>
        <div className="hud-side hud-right">
          <div className="hud-best">BEST {best.toLocaleString()}</div>
        </div>
      </div>

      {bonus && (
        <div className={`hud-bonus hud-bonus-${bonus.kind}`} key={bonus.seq}>
          <div className="hud-bonus-text">{bonus.text}</div>
          <div className="hud-bonus-value">+{bonus.value}</div>
        </div>
      )}

      {countdown !== null && (
        <div className="hud-countdown" key={countdown}>
          {countdown > 0 ? countdown : 'GO!'}
        </div>
      )}

      {phase === 'playing' && tapCount < 2 && countdown === null && (
        <div className="hud-hint safe-bottom">タップでジャンプ</div>
      )}

      {flashSeq > 0 && <div className="hud-flash" key={flashSeq} />}
    </div>
  )
}
