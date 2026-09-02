import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ROAD_WIDTH, SPAWN_HORIZON } from '../game/constants'
import { runtime } from '../game/runtime'
import { instancedArgs } from './instancing'

const MAX_ROOFS = 6
const PILLAR_SPACING = 4
const MAX_PILLARS = MAX_ROOFS * 2 * 14
const SLAB_W = ROAD_WIDTH + 1.4
const SLAB_T = 0.3
const PILLAR_X = ROAD_WIDTH / 2 + 0.5

/** 低い天井。柱付きの屋根で、ダブルジャンプすると頭をぶつける */
export function Roofs() {
  const slab = useRef<THREE.InstancedMesh>(null!)
  const edge = useRef<THREE.InstancedMesh>(null!)
  const pillars = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    slab.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    edge.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    pillars.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    let n = 0
    let e = 0
    let p = 0
    for (const o of runtime.obstacles) {
      if (o.kind !== 'roof' || n >= MAX_ROOFS) continue
      const zNear = runtime.traveled - o.dist
      if (zNear - o.length > 12 || zNear < -SPAWN_HORIZON - 20) continue
      const zMid = zNear - o.length / 2
      dummy.position.set(0, o.height + SLAB_T / 2, zMid)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(SLAB_W, SLAB_T, o.length)
      dummy.updateMatrix()
      slab.current.setMatrixAt(n++, dummy.matrix)
      // 手前と奥の縁に黄色い注意帯
      for (const z of [zNear, zNear - o.length]) {
        dummy.position.set(0, o.height + SLAB_T / 2, z)
        dummy.scale.set(SLAB_W + 0.02, SLAB_T + 0.04, 0.16)
        dummy.updateMatrix()
        edge.current.setMatrixAt(e++, dummy.matrix)
      }
      const count = Math.min(14, Math.floor(o.length / PILLAR_SPACING) + 1)
      for (let i = 0; i < count && p < MAX_PILLARS - 1; i++) {
        const z = zNear - Math.min(o.length - 0.2, 0.2 + i * PILLAR_SPACING)
        for (const x of [-PILLAR_X, PILLAR_X]) {
          dummy.position.set(x, o.height / 2, z)
          dummy.scale.set(0.26, o.height, 0.26)
          dummy.updateMatrix()
          pillars.current.setMatrixAt(p++, dummy.matrix)
        }
      }
    }
    slab.current.count = n
    slab.current.instanceMatrix.needsUpdate = true
    edge.current.count = e
    edge.current.instanceMatrix.needsUpdate = true
    pillars.current.count = p
    pillars.current.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <instancedMesh ref={slab} args={instancedArgs(MAX_ROOFS)} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#3a3f52" flatShading />
      </instancedMesh>
      <instancedMesh ref={edge} args={instancedArgs(MAX_ROOFS * 2)} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#ffb703" flatShading />
      </instancedMesh>
      <instancedMesh
        ref={pillars}
        args={instancedArgs(MAX_PILLARS)}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#4a5068" flatShading />
      </instancedMesh>
    </>
  )
}
