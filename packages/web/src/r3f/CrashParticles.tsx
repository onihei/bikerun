import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PLAYER_Z } from '../game/constants'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { instancedArgs } from './instancing'

const COUNT = 42
const WHITE = new THREE.Color('#ffffff')

interface Particle {
  pos: THREE.Vector3
  vel: THREE.Vector3
  spin: THREE.Vector3
  rot: THREE.Euler
  life: number
}

/** クラッシュ時の破片バースト */
export function CrashParticles() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const lastSeq = useRef(0)
  const particles = useMemo<Particle[]>(
    () =>
      Array.from({ length: COUNT }, () => ({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        rot: new THREE.Euler(),
        life: 0,
      })),
    [],
  )

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame((_state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    if (visuals.burstSeq !== lastSeq.current) {
      lastSeq.current = visuals.burstSeq
      for (const p of particles) {
        p.pos.set(0, runtime.y + 0.6, PLAYER_Z)
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(Math.random() * 2 - 1)
        const speed = 3 + Math.random() * 6
        p.vel.set(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.abs(Math.sin(phi) * Math.sin(theta)) * speed + 2,
          Math.cos(phi) * speed + 3,
        )
        p.spin.set(Math.random() * 8, Math.random() * 8, Math.random() * 8)
        p.life = 1
      }
    }

    for (let i = 0; i < COUNT; i++) {
      const p = particles[i]
      if (p.life > 0) {
        p.life -= dt / 1.4
        p.pos.addScaledVector(p.vel, dt)
        p.vel.y -= 12 * dt
        p.vel.multiplyScalar(1 - dt * 0.6)
        p.rot.x += p.spin.x * dt
        p.rot.y += p.spin.y * dt
        p.rot.z += p.spin.z * dt
      }
      const s = Math.max(0, p.life) * 0.22
      dummy.position.copy(p.pos)
      dummy.rotation.copy(p.rot)
      dummy.scale.setScalar(s)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mat.current.color.copy(visuals.colors.accent).lerp(WHITE, 0.25)
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(COUNT)} frustumCulled={false}>
      <tetrahedronGeometry args={[1, 0]} />
      <meshBasicMaterial ref={mat} toneMapped={false} />
    </instancedMesh>
  )
}
