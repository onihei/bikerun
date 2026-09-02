import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { SPAWN_HORIZON } from '../game/constants'
import { runtime } from '../game/runtime'
import { instancedArgs } from './instancing'

const MAX_COINS = 160

/** コイン。理想の放物線上に並ぶのでジャンプの目印にもなる */
export function Coins() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const geometry = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12)
    g.rotateX(Math.PI / 2)
    return g
  }, [])
  const color = useMemo(() => new THREE.Color().setRGB(1.6, 1.25, 0.3), [])

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    let n = 0
    for (const c of runtime.coins) {
      if (c.taken || n >= MAX_COINS) continue
      const z = runtime.traveled - c.dist
      if (z > 4 || z < -SPAWN_HORIZON - 20) continue
      dummy.position.set(0, c.y + Math.sin(t * 3 + c.dist) * 0.05, z)
      dummy.rotation.set(0, t * 3 + c.dist * 0.5, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(n++, dummy.matrix)
    }
    mesh.current.count = n
    mesh.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={mesh}
      args={instancedArgs(MAX_COINS)}
      geometry={geometry}
      frustumCulled={false}
    >
      <meshBasicMaterial color={color} toneMapped={false} />
    </instancedMesh>
  )
}
