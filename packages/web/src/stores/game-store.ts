import type { ScoreEntry } from '@bikerun/shared'
import { create } from 'zustand'
import type { CrashReason } from '../game/runtime'
import { getBestScore, getNickname } from '../lib/nickname'

export type View = 'welcome' | 'title' | 'game'
export type Phase = 'countdown' | 'playing' | 'paused' | 'gameover'
export type BonusKind = 'perfect' | 'good' | 'close' | 'flip' | 'air'

export interface BonusPopup {
  seq: number
  kind: BonusKind
  text: string
  value: number
}

interface GameStore {
  view: View
  phase: Phase
  /** リスタートごとに増える。GamePage のカウントダウン effect の依存キー */
  runSeq: number
  name: string | null
  score: number
  combo: number
  zone: number
  coins: number
  best: number
  isNewRecord: boolean
  countdown: number | null
  flashSeq: number
  tapCount: number
  bonus: BonusPopup | null
  crashReason: CrashReason | null
  lastRank: number | null
  topScores: ScoreEntry[]

  setView: (view: View) => void
  setName: (name: string) => void
  setPhase: (phase: Phase) => void
  setScore: (score: number) => void
  setCombo: (combo: number) => void
  setZone: (zone: number) => void
  setCoins: (coins: number) => void
  setCountdown: (n: number | null) => void
  setBest: (best: number, isNew: boolean) => void
  setCrashReason: (reason: CrashReason | null) => void
  setRank: (rank: number | null) => void
  setTopScores: (top: ScoreEntry[]) => void
  flash: () => void
  bumpTap: () => void
  pushBonus: (kind: BonusKind, text: string, value: number) => void
  startRun: () => void
}

export const useGameStore = create<GameStore>()((set) => ({
  view: 'welcome',
  phase: 'countdown',
  runSeq: 0,
  name: getNickname(),
  score: 0,
  combo: 0,
  zone: 0,
  coins: 0,
  best: getBestScore(),
  isNewRecord: false,
  countdown: null,
  flashSeq: 0,
  tapCount: 0,
  bonus: null,
  crashReason: null,
  lastRank: null,
  topScores: [],

  setView: (view) => set({ view }),
  setName: (name) => set({ name }),
  setPhase: (phase) => set({ phase }),
  setScore: (score) => set({ score }),
  setCombo: (combo) => set({ combo }),
  setZone: (zone) => set({ zone }),
  setCoins: (coins) => set({ coins }),
  setCountdown: (countdown) => set({ countdown }),
  setBest: (best, isNewRecord) => set({ best, isNewRecord }),
  setCrashReason: (crashReason) => set({ crashReason }),
  setRank: (lastRank) => set({ lastRank }),
  setTopScores: (topScores) => set({ topScores }),
  flash: () => set((s) => ({ flashSeq: s.flashSeq + 1 })),
  bumpTap: () => set((s) => ({ tapCount: s.tapCount + 1 })),
  pushBonus: (kind, text, value) =>
    set((s) => ({ bonus: { seq: (s.bonus?.seq ?? 0) + 1, kind, text, value } })),
  startRun: () =>
    set((s) => ({
      runSeq: s.runSeq + 1,
      phase: 'countdown',
      score: 0,
      combo: 0,
      zone: 0,
      coins: 0,
      isNewRecord: false,
      crashReason: null,
      lastRank: null,
      countdown: null,
      bonus: null,
      flashSeq: 0,
    })),
}))
