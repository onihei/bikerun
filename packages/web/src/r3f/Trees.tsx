import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { visuals } from '../game/visuals'
import { instancedArgs, loopZ } from './instancing'

const TREE_COUNT = 110
const TREE_LOOP = 320
const GROUND_Y = -0.05

/** ローポリの木（円錐＋幹）。ゾーンで色が変わる */
export function Trees() {
  const canopy = useRef<THREE.InstancedMesh>(null!)
  const trunk = useRef<THREE.InstancedMesh>(null!)
  const canopyMat = useRef<THREE.MeshStandardMaterial>(null!)
  const trunkMat = useRef<THREE.MeshStandardMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: TREE_COUNT }, (_, i) => ({
        x: (i % 2 ? 1 : -1) * (4.6 + Math.random() * 36),
        s: 0.7 + Math.random() * 0.9,
        off: Math.random() * TREE_LOOP,
        rot: Math.random() * Math.PI,
      })),
    [],
  )

  useLayoutEffect(() => {
    canopy.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    trunk.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    for (let i = 0; i < TREE_COUNT; i++) {
      const t = seeds[i]
      const z = loopZ(t.off, visuals.flow, TREE_LOOP, 24)
      dummy.position.set(t.x, GROUND_Y + 2.3 * t.s, z)
      dummy.scale.setScalar(t.s)
      dummy.rotation.set(0, t.rot, 0)
      dummy.updateMatrix()
      canopy.current.setMatrixAt(i, dummy.matrix)
      dummy.position.set(t.x, GROUND_Y + 0.5 * t.s, z)
      dummy.updateMatrix()
      trunk.current.setMatrixAt(i, dummy.matrix)
    }
    canopy.current.instanceMatrix.needsUpdate = true
    trunk.current.instanceMatrix.needsUpdate = true
    canopyMat.current.color.copy(visuals.colors.tree)
    trunkMat.current.color.copy(visuals.colors.trunk)
  })

  return (
    <>
      <instancedMesh ref={canopy} args={instancedArgs(TREE_COUNT)} frustumCulled={false}>
        <coneGeometry args={[1.1, 2.6, 6]} />
        <meshStandardMaterial ref={canopyMat} color="#3fae5a" flatShading />
      </instancedMesh>
      <instancedMesh ref={trunk} args={instancedArgs(TREE_COUNT)} frustumCulled={false}>
        <cylinderGeometry args={[0.16, 0.22, 1, 5]} />
        <meshStandardMaterial ref={trunkMat} color="#7a4b2a" flatShading />
      </instancedMesh>
    </>
  )
}

const ROCK_COUNT = 46
const ROCK_LOOP = 320

export function Rocks() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshStandardMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: ROCK_COUNT }, (_, i) => ({
        x: (i % 2 ? 1 : -1) * (3.3 + Math.random() * 30),
        s: 0.4 + Math.random() * 1.0,
        off: Math.random() * ROCK_LOOP,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
      })),
    [],
  )

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    for (let i = 0; i < ROCK_COUNT; i++) {
      const r = seeds[i]
      dummy.position.set(
        r.x,
        GROUND_Y + 0.25 * r.s,
        loopZ(r.off, visuals.flow, ROCK_LOOP, 24),
      )
      dummy.scale.setScalar(r.s)
      dummy.rotation.set(r.rx, r.ry, 0)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mat.current.color.copy(visuals.colors.rock)
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(ROCK_COUNT)} frustumCulled={false}>
      <dodecahedronGeometry args={[0.5, 0]} />
      <meshStandardMaterial ref={mat} color="#9aa3b0" flatShading />
    </instancedMesh>
  )
}
