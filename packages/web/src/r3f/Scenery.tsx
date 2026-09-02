import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ROAD_WIDTH } from '../game/constants'
import { visuals } from '../game/visuals'
import { instancedArgs, loopZ } from './instancing'

/** 路面の両脇の地面と、穴の底になる暗い床 */
export function Ground() {
  const floorMat = useRef<THREE.MeshStandardMaterial>(null!)
  const leftMat = useRef<THREE.MeshStandardMaterial>(null!)
  const rightMat = useRef<THREE.MeshStandardMaterial>(null!)

  useFrame(() => {
    floorMat.current.color.copy(visuals.colors.ground).multiplyScalar(0.3)
    leftMat.current.color.copy(visuals.colors.ground)
    rightMat.current.color.copy(visuals.colors.ground)
  })

  const sideX = ROAD_WIDTH / 2 + 60
  return (
    <>
      <mesh position={[0, -1.05, -200]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[600, 900]} />
        <meshStandardMaterial ref={floorMat} color="#2f4a2a" />
      </mesh>
      <mesh position={[-sideX, -0.53, -200]}>
        <boxGeometry args={[120, 0.95, 900]} />
        <meshStandardMaterial ref={leftMat} color="#7fd36b" flatShading />
      </mesh>
      <mesh position={[sideX, -0.53, -200]}>
        <boxGeometry args={[120, 0.95, 900]} />
        <meshStandardMaterial ref={rightMat} color="#7fd36b" flatShading />
      </mesh>
    </>
  )
}

const MOUNTAIN_COUNT = 9

/** 遠景の山。フォグに溶けるシルエット */
export function Mountains() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshStandardMaterial>(null!)

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D()
    for (let i = 0; i < MOUNTAIN_COUNT; i++) {
      const u = i / (MOUNTAIN_COUNT - 1)
      const r = 30 + ((i * 37) % 23)
      const h = 26 + ((i * 53) % 31)
      dummy.position.set(
        (u - 0.5) * 420 + ((i * 19) % 30) - 15,
        -1 + h / 2,
        -175 - ((i * 29) % 45),
      )
      dummy.scale.set(r, h, r)
      dummy.rotation.set(0, i * 0.7, 0)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  }, [])

  useFrame(() => {
    mat.current.color.copy(visuals.colors.mountain)
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(MOUNTAIN_COUNT)} frustumCulled={false}>
      <coneGeometry args={[1, 1, 5]} />
      <meshStandardMaterial ref={mat} color="#86a6d6" flatShading />
    </instancedMesh>
  )
}

export function Sun() {
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  useFrame(() => {
    mat.current.color.copy(visuals.colors.sun).multiplyScalar(1.6)
  })
  return (
    <mesh position={[-95, 58, -235]}>
      <sphereGeometry args={[14, 12, 8]} />
      <meshBasicMaterial ref={mat} color="#fff5c2" fog={false} toneMapped={false} />
    </mesh>
  )
}

const CLOUD_COUNT = 14
const CLOUD_LOOP = 260

/** ゆっくり流れる雲 */
export function Clouds() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const mat = useRef<THREE.MeshBasicMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const seeds = useMemo(
    () =>
      Array.from({ length: CLOUD_COUNT }, (_, i) => ({
        x: (i % 2 ? 1 : -1) * (8 + Math.random() * 80),
        y: 20 + Math.random() * 22,
        s: 3 + Math.random() * 4,
        off: Math.random() * CLOUD_LOOP,
      })),
    [],
  )

  useLayoutEffect(() => {
    mesh.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame(() => {
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const c = seeds[i]
      dummy.position.set(c.x, c.y, loopZ(c.off, visuals.flow * 0.3, CLOUD_LOOP, 40))
      dummy.scale.set(2.4 * c.s, 0.75 * c.s, 1.3 * c.s)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mat.current.color.copy(visuals.colors.cloud)
  })

  return (
    <instancedMesh ref={mesh} args={instancedArgs(CLOUD_COUNT)} frustumCulled={false}>
      <sphereGeometry args={[1, 7, 5]} />
      <meshBasicMaterial ref={mat} color="#ffffff" fog={false} />
    </instancedMesh>
  )
}
