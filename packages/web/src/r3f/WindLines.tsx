import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { instancedArgs, loopZ } from './instancing'

const LINE_COUNT = 36
const LOOP = 44

/** 高速時・ブースト時に自転車の周りを流れる風の線 */
export function WindLines() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: LINE_COUNT }, () => ({
        angle: Math.random() * Math.PI * 2,
        radius: 1.2 + Math.random() * 1.6,
        offset: Math.random() * LOOP,
      })),
    [],
  )

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    const s01 = runtime.phase === 'running' ? runtime.speed01 : 0
    const strength = Math.max(0, s01 - 0.35) * 0.5 + visuals.boostGlow * 0.6
    for (let i = 0; i < LINE_COUNT; i++) {
      const seed = seeds[i]
      dummy.position.set(
        Math.cos(seed.angle) * seed.radius,
        0.9 + Math.sin(seed.angle) * seed.radius,
        loopZ(seed.offset, visuals.flow * 1.8, LOOP, 6),
      )
      dummy.scale.set(1, 1, 0.6 + strength * 4)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mat.current.opacity = Math.min(0.75, strength)
    mat.current.visible = strength > 0.01
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(LINE_COUNT)} frustumCulled={false}>
      <boxGeometry args={[0.025, 0.025, 2.2]} />
      <meshBasicMaterial ref={mat} color="#ffffff" transparent depthWrite={false} />
    </instancedMesh>
  )
}
