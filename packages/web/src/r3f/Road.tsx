import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ROAD_WIDTH, SPAWN_HORIZON } from '../game/constants'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { instancedArgs, loopZ } from './instancing'

const MAX_PIECES = 24
const ROAD_THICK = 1.0
const EDGE_X = ROAD_WIDTH / 2 - 0.1

/** 穴で途切れる路面。穴の区間を除いた連続区間ごとに1インスタンス */
export function Road() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const edges = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshStandardMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    edges.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    const traveled = runtime.traveled
    const from = traveled - 40
    const to = traveled + SPAWN_HORIZON + 80
    let cursor = from
    let n = 0
    let e = 0
    const piece = (a: number, b: number) => {
      if (b - a < 0.05 || n >= MAX_PIECES) return
      const z = traveled - (a + b) / 2
      dummy.position.set(0, -ROAD_THICK / 2, z)
      dummy.scale.set(ROAD_WIDTH, ROAD_THICK, b - a)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(n++, dummy.matrix)
      for (const x of [-EDGE_X, EDGE_X]) {
        dummy.position.set(x, 0.012, z)
        dummy.scale.set(0.12, 0.02, b - a)
        dummy.updateMatrix()
        edges.current.setMatrixAt(e++, dummy.matrix)
      }
    }
    for (const o of runtime.obstacles) {
      if (o.kind !== 'pit') continue
      if (o.dist + o.length < from) continue
      if (o.dist > to) break
      piece(cursor, o.dist)
      cursor = o.dist + o.length
    }
    piece(cursor, to)
    mesh.current.count = n
    mesh.current.instanceMatrix.needsUpdate = true
    edges.current.count = e
    edges.current.instanceMatrix.needsUpdate = true
    mat.current.color.copy(visuals.colors.road)
  })

  return (
    <>
      <instancedMesh ref={mesh} args={instancedArgs(MAX_PIECES)} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial ref={mat} color="#4d5068" flatShading roughness={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={edges}
        args={instancedArgs(MAX_PIECES * 2)}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.55} />
      </instancedMesh>
    </>
  )
}

const DASH_COUNT = 40
const DASH_SPACING = 7
const DASH_LOOP = DASH_COUNT * DASH_SPACING

/** センターラインの破線。穴の上では消す */
export function RoadDashes() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    for (let i = 0; i < DASH_COUNT; i++) {
      const z = loopZ(i * DASH_SPACING, visuals.flow, DASH_LOOP, 14)
      const dist = runtime.traveled - z
      let hidden = false
      for (const o of runtime.obstacles) {
        if (o.kind === 'pit' && dist > o.dist - 1.2 && dist < o.dist + o.length + 1.2) {
          hidden = true
          break
        }
      }
      dummy.position.set(0, 0.012, z)
      dummy.scale.setScalar(hidden ? 0 : 1)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(DASH_COUNT)} frustumCulled={false}>
      <boxGeometry args={[0.16, 0.02, 2.4]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
    </instancedMesh>
  )
}

const POST_PER_SIDE = 20
const POST_SPACING = 14
const POST_LOOP = POST_PER_SIDE * POST_SPACING
const POST_X = ROAD_WIDTH / 2 + 0.5

/** 路肩のポール。速度感の目印 */
export function Posts() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    let n = 0
    for (let i = 0; i < POST_PER_SIDE; i++) {
      const z = loopZ(i * POST_SPACING, visuals.flow, POST_LOOP, 16)
      for (const x of [-POST_X, POST_X]) {
        dummy.position.set(x, 0.4, z)
        dummy.updateMatrix()
        mesh.current.setMatrixAt(n++, dummy.matrix)
      }
    }
    mesh.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh
      ref={mesh}
      args={instancedArgs(POST_PER_SIDE * 2)}
      frustumCulled={false}
    >
      <boxGeometry args={[0.12, 0.9, 0.12]} />
      <meshStandardMaterial color="#f4f4f4" flatShading />
    </instancedMesh>
  )
}
