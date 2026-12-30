/** 端末の設定で「動きを減らす」を選んでいる人か。揺れ・横すべり・ちらつきを、静かにする */
export const CALM =
  typeof matchMedia === 'function' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches
