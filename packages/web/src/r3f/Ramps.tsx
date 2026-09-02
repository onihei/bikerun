import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RAMP_HEIGHT, RAMP_LENGTH, ROAD_WIDTH, SPAWN_HORIZON } from '../game/constants'
import { runtime } from '../game/runtime'
import { instancedArgs } from './instancing'

const MAX_RAMPS = 8

/** 手前（z=0）から奥（z=-length）へ向かって高くなるくさび形 */
function wedgeGeometry(
  width: number,
  length: number,
  height: number,
): THREE.BufferGeometry {
  const hw = width / 2
  const L = -length
  // A/B: 手前の底辺, C/D: 奥の底辺, E/F: 奥の上辺
  const A = [-hw, 0, 0]
  const B = [hw, 0, 0]
  const C = [-hw, 0, L]
  const D = [hw, 0, L]
  const E = [-hw, height, L]
  const F = [hw, height, L]
  const tris = [
    // 斜面
    A,
    B,
    F,
    A,
    F,
    E,
    // 背面
    D,
    C,
    E,
    D,
    E,
    F,
    // 側面
    A,
    E,
    C,
    B,
    D,
    F,
    // 底面
    A,
    C,
    D,
    A,
    D,
    B,
  ]
  const pos = new Float32Array(tris.flat())
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return geo
}

export function Ramps() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const stripes = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const geometry = useMemo(
    () => wedgeGeometry(ROAD_WIDTH - 0.3, RAMP_LENGTH, RAMP_HEIGHT),
    [],
  )
  const slope = Math.atan2(RAMP_HEIGHT, RAMP_LENGTH)

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    stripes.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    let n = 0
    let s = 0
    for (const o of runtime.obstacles) {
      if (o.kind !== 'ramp' || n >= MAX_RAMPS) continue
      const z = runtime.traveled - o.dist
      if (z > 10 || z < -SPAWN_HORIZON - 20) continue
      dummy.position.set(0, 0, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(n++, dummy.matrix)
      // 斜面上の縞（リップ側ほど密）
      for (let k = 0; k < 3; k++) {
        const t = 0.55 + k * 0.18
        dummy.position.set(0, RAMP_HEIGHT * t + 0.015, z - RAMP_LENGTH * t)
        dummy.rotation.set(slope, 0, 0)
        dummy.updateMatrix()
        stripes.current.setMatrixAt(s++, dummy.matrix)
      }
    }
    mesh.current.count = n
    mesh.current.instanceMatrix.needsUpdate = true
    stripes.current.count = s
    stripes.current.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <instancedMesh
        ref={mesh}
        args={instancedArgs(MAX_RAMPS)}
        geometry={geometry}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#ffb703" flatShading side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh
        ref={stripes}
        args={instancedArgs(MAX_RAMPS * 3)}
        frustumCulled={false}
      >
        <boxGeometry args={[ROAD_WIDTH - 0.6, 0.02, 0.22]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.8} />
      </instancedMesh>
    </>
  )
}
