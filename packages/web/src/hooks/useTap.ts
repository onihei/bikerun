import { useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

export interface TapHandlers {
  onPointerDown: (e: ReactPointerEvent) => void
  onPointerUp: (e: ReactPointerEvent) => void
  onPointerCancel: (e: ReactPointerEvent) => void
}

/**
 * 画面のどこでも使えるタップ。遅延を最小にするため pointerdown で発火する。
 * 同時タッチは最初の1本だけを採用する。
 */
export function useTap(onTap: () => void): TapHandlers {
  const active = useRef<number | null>(null)
  const onTapRef = useRef(onTap)
  onTapRef.current = onTap

  return useMemo<TapHandlers>(() => {
    const end = (e: ReactPointerEvent) => {
      if (active.current === e.pointerId) active.current = null
    }
    return {
      onPointerDown: (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        if (active.current !== null) return
        active.current = e.pointerId
        onTapRef.current()
      },
      onPointerUp: end,
      onPointerCancel: end,
    }
  }, [])
}
