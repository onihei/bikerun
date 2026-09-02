import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PLAYER_Z } from '../game/constants'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { instancedArgs } from './instancing'

const COUNT = 48
const LIFE = 0.5
const WHITE = new THREE.Color('#ffffff')

interface Particle {
  pos: THREE.Vector3
  vel: THREE.Vector3
  life: number
  size: number
}

/** 後輪の砂煙と着地のパフ */
export function Dust() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const acc = useRef(0)
  const lastLand = useRef(0)
  const lastDouble = useRef(0)
  const cursor = useRef(0)
  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: COUNT }, () => ({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        size: 1,
      })),
    [],
  )

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  const spawn = (power: number) => {
    const p = particles[cursor.current]
    cursor.current = (cursor.current + 1) % COUNT
    p.pos.set((Math.random() - 0.5) * 0.3, runtime.y + 0.05, PLAYER_Z + 0.6)
    p.vel.set(
      (Math.random() - 0.5) * 1.8 * power,
      0.5 + Math.random() * 1.2 * power,
      0.6 + Math.random() * 1.6,
    )
    p.life = 1
    p.size = 0.7 + Math.random() * 0.6 * power
  }

  useFrame((_state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    const grounded = !runtime.airborne && runtime.phase !== 'crashed'
    if (grounded && visuals.flowSpeed > 1) {
      acc.current += dt * (5 + visuals.flowSpeed * 0.8)
      while (acc.current >= 1) {
        acc.current -= 1
        spawn(0.5)
      }
    }
    if (visuals.landSeq !== lastLand.current) {
      lastLand.current = visuals.landSeq
      for (let i = 0; i < 14; i++) spawn(1 + visuals.landPower)
    }
    if (visuals.doubleSeq !== lastDouble.current) {
      lastDouble.current = visuals.doubleSeq
      for (let i = 0; i < 12; i++) spawn(1.2)
    }

    for (let i = 0; i < COUNT; i++) {
      const p = particles[i]
      if (p.life > 0) {
        p.life -= dt / LIFE
        p.pos.addScaledVector(p.vel, dt)
        p.pos.z += visuals.flowSpeed * dt
        p.vel.y -= 2.5 * dt
      }
      const l = Math.max(0, p.life)
      const s = 4 * l * (1 - l) * p.size
      dummy.position.copy(p.pos)
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mat.current.color.copy(visuals.colors.ground).lerp(WHITE, 0.55)
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(COUNT)} frustumCulled={false}>
      <dodecahedronGeometry args={[0.11, 0]} />
      <meshBasicMaterial ref={mat} transparent opacity={0.6} depthWrite={false} />
    </instancedMesh>
  )
}
