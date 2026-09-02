import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RAMP_HEIGHT, RAMP_LENGTH, ROAD_WIDTH } from '../game/constants'
import { idealTakeoff, lipWindow, perfectTolerance } from '../game/physics'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { instancedArgs } from './instancing'

const MAX_STRIPS = 3
const WHITE = new THREE.Color('#ffffff')
const DOUBLE_COLOR = new THREE.Color('#ff5c8a')
const RAMP_SLOPE = Math.atan2(RAMP_HEIGHT, RAMP_LENGTH)

/**
 * PERFECT になる踏切位置を路面に光る帯で示す。
 * 1回ジャンプは金色の1本線、ダブルジャンプはピンクの2本線
 */
export function TargetStrips() {
  const single = useRef<THREE.InstancedMesh>(null!)
  const double = useRef<THREE.InstancedMesh>(null!)
  const singleMat = useRef<THREE.MeshBasicMaterial>(null!)
  const doubleMat = useRef<THREE.MeshBasicMaterial>(null!)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useLayoutEffect(() => {
    single.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    double.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  }, [])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    let n = 0
    let d = 0
    let nearSingle = 0
    let nearDouble = 0
    if (runtime.phase === 'running' || runtime.phase === 'countdown') {
      const x = runtime.traveled
      const speed = runtime.speed
      for (const o of runtime.obstacles) {
        if (n + d / 2 >= MAX_STRIPS) break
        if (o.kind === 'roof' || o.judged || o.passed) continue
        if (o.dist + o.length < x) continue
        let center: number
        let width: number
        let y = 0.03
        let tilt = 0
        if (o.kind === 'ramp') {
          const w = lipWindow(o, speed)
          center = (w[0] + w[1]) / 2
          width = w[1] - w[0]
          y = RAMP_HEIGHT * ((center - o.dist) / o.length) + 0.03
          tilt = RAMP_SLOPE
        } else {
          center = idealTakeoff(o, speed)
          width = perfectTolerance(speed) * 2
        }
        if (center + width / 2 < x) continue
        const near = Math.abs(x - center) <= width / 2 ? 1 : 0
        if (o.jump === 'double') {
          nearDouble = Math.max(nearDouble, near)
          for (const k of [-0.3, 0.3]) {
            dummy.position.set(0, y, x - (center + k * width))
            dummy.rotation.set(tilt, 0, 0)
            dummy.scale.set(1, 1, width * 0.34)
            dummy.updateMatrix()
            double.current.setMatrixAt(d++, dummy.matrix)
          }
        } else {
          nearSingle = Math.max(nearSingle, near)
          dummy.position.set(0, y, x - center)
          dummy.rotation.set(tilt, 0, 0)
          dummy.scale.set(1, 1, width)
          dummy.updateMatrix()
          single.current.setMatrixAt(n++, dummy.matrix)
        }
      }
    }
    single.current.count = n
    single.current.instanceMatrix.needsUpdate = true
    double.current.count = d
    double.current.instanceMatrix.needsUpdate = true
    const pulse = Math.sin(t * 7) * 0.12
    singleMat.current.color.copy(visuals.colors.accent).lerp(WHITE, nearSingle * 0.6)
    singleMat.current.opacity = 0.45 + pulse + nearSingle * 0.35
    doubleMat.current.color.copy(DOUBLE_COLOR).lerp(WHITE, nearDouble * 0.6)
    doubleMat.current.opacity = 0.55 + pulse + nearDouble * 0.35
  })

  return (
    <>
      <instancedMesh ref={single} args={instancedArgs(MAX_STRIPS)} frustumCulled={false}>
        <boxGeometry args={[ROAD_WIDTH - 0.3, 0.05, 1]} />
        <meshBasicMaterial
          ref={singleMat}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={double}
        args={instancedArgs(MAX_STRIPS * 2)}
        frustumCulled={false}
      >
        <boxGeometry args={[ROAD_WIDTH - 0.3, 0.05, 1]} />
        <meshBasicMaterial
          ref={doubleMat}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
    </>
  )
}
