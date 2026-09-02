import type * as THREE from 'three'

/**
 * <instancedMesh args> はgeometry/materialをJSX子要素で与える場合も
 * タプル型を要求するため、キャスト用ヘルパーを通す。
 */
export const instancedArgs = (
  count: number,
): [THREE.BufferGeometry, THREE.Material, number] =>
  [undefined, undefined, count] as unknown as [
    THREE.BufferGeometry,
    THREE.Material,
    number,
  ]

/** ループする景色の z 座標。flow が増えると手前（+z）へ流れ、zNear を越えたら奥へ戻る */
export const loopZ = (
  offset: number,
  flow: number,
  loop: number,
  zNear: number,
): number => zNear - loop + ((((offset + flow) % loop) + loop) % loop)
