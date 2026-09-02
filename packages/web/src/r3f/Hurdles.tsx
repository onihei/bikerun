import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ROAD_WIDTH, SPAWN_HORIZON } from '../game/constants'
import { WALL_VARIANT } from '../game/patterns'
import { runtime } from '../game/runtime'
import { instancedArgs } from './instancing'

const MAX_PER_VARIANT = 48

interface Variant {
  color: string
  offsets: number[]
  /** 円柱を横倒しにする（丸太・干し草） */
  sideways: boolean
  scale: (h: number) => [number, number, number]
}

/** patterns.ts の HURDLE_LENGTHS と同じ順: cone / log / crate / bale / wall */
const VARIANTS: Variant[] = [
  {
    color: '#ff7a1a',
    offsets: [-1.5, -0.5, 0.5, 1.5],
    sideways: false,
    scale: (h) => [h, h, h],
  },
  {
    color: '#8b5a2b',
    offsets: [0],
    sideways: true,
    scale: (h) => [h, ROAD_WIDTH - 0.2, h],
  },
  {
    color: '#d9a55b',
    offsets: [-1.35, 0, 1.35],
    sideways: false,
    scale: (h) => [h, h, h],
  },
  {
    color: '#e8c547',
    offsets: [-1.4, 0, 1.4],
    sideways: true,
    scale: (h) => [h, 1.2, h],
  },
  // 高い壁（ダブルジャンプ）。路面いっぱいの赤い板
  {
    color: '#e63946',
    offsets: [0],
    sideways: false,
    scale: (h) => [ROAD_WIDTH - 0.2, h, 0.5],
  },
]

/** ハードル。種類ごとに InstancedMesh を分け、路面いっぱいに並べる */
export function Hurdles() {
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([])
  const band = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    for (const m of meshes.current) m?.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    band.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    const counts = VARIANTS.map(() => 0)
    let bands = 0
    for (const o of runtime.obstacles) {
      if (o.kind !== 'hurdle') continue
      const z = runtime.traveled - (o.dist + o.length / 2)
      if (z > 8 || z < -SPAWN_HORIZON - 20) continue
      const vi = o.variant % VARIANTS.length
      const v = VARIANTS[vi]
      const mesh = meshes.current[vi]
      if (!mesh) continue
      const yaw = vi === 2 ? ((o.dist * 7.3) % 0.5) - 0.25 : 0
      const s = v.scale(o.height)
      for (const x of v.offsets) {
        if (counts[vi] >= MAX_PER_VARIANT) break
        dummy.position.set(x, o.height / 2, z)
        dummy.rotation.set(0, yaw, v.sideways ? Math.PI / 2 : 0)
        dummy.scale.set(s[0], s[1], s[2])
        dummy.updateMatrix()
        mesh.setMatrixAt(counts[vi]++, dummy.matrix)
      }
      // 壁の白い帯（上端と中段）で「高い」ことを読ませる
      if (vi === WALL_VARIANT && bands < MAX_PER_VARIANT - 1) {
        for (const y of [o.height - 0.08, o.height * 0.5]) {
          dummy.position.set(0, y, z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(ROAD_WIDTH - 0.2, 0.12, 0.52)
          dummy.updateMatrix()
          band.current.setMatrixAt(bands++, dummy.matrix)
        }
      }
    }
    meshes.current.forEach((m, i) => {
      if (!m) return
      m.count = counts[i]
      m.instanceMatrix.needsUpdate = true
    })
    band.current.count = bands
    band.current.instanceMatrix.needsUpdate = true
  })

  const setRef = (i: number) => (m: THREE.InstancedMesh | null) => {
    meshes.current[i] = m
  }

  return (
    <>
      <instancedMesh
        ref={setRef(0)}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <coneGeometry args={[0.5, 1, 6]} />
        <meshStandardMaterial color={VARIANTS[0].color} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={setRef(1)}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.5, 0.5, 1, 7]} />
        <meshStandardMaterial color={VARIANTS[1].color} flatShading roughness={0.9} />
      </instancedMesh>
      <instancedMesh
        ref={setRef(2)}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={VARIANTS[2].color} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={setRef(3)}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.5, 0.5, 1, 8]} />
        <meshStandardMaterial color={VARIANTS[3].color} flatShading roughness={0.95} />
      </instancedMesh>
      <instancedMesh
        ref={setRef(4)}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={VARIANTS[4].color} flatShading />
      </instancedMesh>
      <instancedMesh
        ref={band}
        args={instancedArgs(MAX_PER_VARIANT)}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#ffffff" flatShading />
      </instancedMesh>
    </>
  )
}
