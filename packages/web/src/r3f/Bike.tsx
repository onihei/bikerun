import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { PLAYER_Z, RAMP_HEIGHT, RAMP_LENGTH } from '../game/constants'
import { rampSurface } from '../game/physics'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'

const WHEEL_R = 0.34
const REAR_Z = 0.53
const FRONT_Z = -0.53
const BB = new THREE.Vector3(0, 0.36, 0.12)
const SEAT = new THREE.Vector3(0, 0.98, 0.34)
const HEAD = new THREE.Vector3(0, 0.95, -0.36)
const REAR_AXLE = new THREE.Vector3(0, WHEEL_R, REAR_Z)
const FRONT_AXLE = new THREE.Vector3(0, WHEEL_R, FRONT_Z)
const BAR = new THREE.Vector3(0, 1.0, -0.42)
const HIP = new THREE.Vector3(0, 1.02, 0.28)
const SHOULDER = new THREE.Vector3(0, 1.43, 0.0)
const RAMP_ANGLE = Math.atan2(RAMP_HEIGHT, RAMP_LENGTH)
const UP = new THREE.Vector3(0, 1, 0)
const THIGH = 0.44
const SHIN = 0.44
const CRANK_R = 0.17

const FRAME_COLOR = '#ff4d3d'
const JERSEY = '#2f7dff'
const SKIN = '#f2c9a0'
const SHORTS = '#243046'
const METAL = '#d8dde6'

interface TubeProps {
  from: THREE.Vector3
  to: THREE.Vector3
  radius: number
  color: string
}

/** 2点間に円柱を渡す（静的パーツ用） */
function Tube({ from, to, radius, color }: TubeProps) {
  const { position, quaternion, length } = useMemo(() => {
    const dir = new THREE.Vector3().subVectors(to, from)
    const length = dir.length()
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      UP,
      dir.clone().normalize(),
    )
    const position = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5)
    return { position, quaternion, length }
  }, [from, to])
  return (
    <mesh position={position} quaternion={quaternion}>
      <cylinderGeometry args={[radius, radius, length, 6]} />
      <meshStandardMaterial color={color} flatShading metalness={0.25} roughness={0.5} />
    </mesh>
  )
}

/** 動的パーツ（脚）用: 単位円柱を2点間に合わせる */
function setTube(
  mesh: THREE.Mesh,
  from: THREE.Vector3,
  to: THREE.Vector3,
  tmp: THREE.Vector3,
) {
  tmp.subVectors(to, from)
  const len = tmp.length()
  mesh.position.addVectors(from, to).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(UP, tmp.normalize())
  mesh.scale.set(1, len, 1)
}

const offsetX = (v: THREE.Vector3, x: number) => new THREE.Vector3(v.x + x, v.y, v.z)

function Wheel({ z, wheelRef }: { z: number; wheelRef: React.RefObject<THREE.Group> }) {
  return (
    <group ref={wheelRef} position={[0, WHEEL_R, z]}>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[WHEEL_R - 0.05, 0.055, 6, 14]} />
        <meshStandardMaterial color="#23232b" flatShading roughness={0.9} />
      </mesh>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 0.1, 6]} />
        <meshStandardMaterial color={METAL} flatShading metalness={0.6} roughness={0.3} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} rotation={[(i * Math.PI) / 3, 0, 0]}>
          <boxGeometry args={[0.02, (WHEEL_R - 0.06) * 2, 0.02]} />
          <meshStandardMaterial color={METAL} />
        </mesh>
      ))}
    </group>
  )
}

const ARM_L_FROM = offsetX(SHOULDER, -0.17)
const ARM_L_TO = offsetX(BAR, -0.22)
const ARM_R_FROM = offsetX(SHOULDER, 0.17)
const ARM_R_TO = offsetX(BAR, 0.22)

/** 自転車とライダー。ワールドが流れるので自転車は z 固定で、高さ・ピッチ・回転だけ動く */
export function Bike() {
  const root = useRef<THREE.Group>(null!)
  const pivot = useRef<THREE.Group>(null!)
  const squash = useRef<THREE.Group>(null!)
  const rear = useRef<THREE.Group>(null!)
  const front = useRef<THREE.Group>(null!)
  const crank = useRef<THREE.Group>(null!)
  const thighL = useRef<THREE.Mesh>(null!)
  const thighR = useRef<THREE.Mesh>(null!)
  const shinL = useRef<THREE.Mesh>(null!)
  const shinR = useRef<THREE.Mesh>(null!)
  const shadow = useRef<THREE.Mesh>(null!)
  const shadowMat = useRef<THREE.MeshBasicMaterial>(null!)

  const wheelAngle = useRef(0)
  const pitch = useRef(0)
  const squashAmt = useRef(0)
  const lastLand = useRef(0)
  const lastDouble = useRef(0)
  const crashing = useRef(false)
  const crashVy = useRef(0)
  const crashVz = useRef(0)

  const tmp = useMemo(() => new THREE.Vector3(), [])
  const hip = useMemo(() => new THREE.Vector3(), [])
  const pedal = useMemo(() => new THREE.Vector3(), [])
  const knee = useMemo(() => new THREE.Vector3(), [])

  const solveLeg = (
    side: number,
    crankAngle: number,
    thigh: THREE.Mesh,
    shin: THREE.Mesh,
  ) => {
    hip.set(side * 0.1, HIP.y, HIP.z)
    pedal.set(
      BB.x + side * 0.14,
      BB.y + side * CRANK_R * Math.cos(crankAngle),
      BB.z + side * CRANK_R * Math.sin(crankAngle),
    )
    // 股関節→ペダルの平面内で膝を前方に出す2ボーンIK
    let dy = pedal.y - hip.y
    let dz = pedal.z - hip.z
    let d = Math.hypot(dy, dz)
    const maxD = THIGH + SHIN - 0.02
    if (d > maxD) {
      dy *= maxD / d
      dz *= maxD / d
      d = maxD
      pedal.set(hip.x, hip.y + dy, hip.z + dz)
    }
    const h = Math.sqrt(Math.max(0, THIGH * THIGH - (d / 2) * (d / 2)))
    const py = -dz / d
    const pz = dy / d
    knee.set(hip.x, hip.y + dy / 2 + py * h, hip.z + dz / 2 + pz * h)
    setTube(thigh, hip, knee, tmp)
    setTube(shin, knee, pedal, tmp)
  }

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    const dts = dt * visuals.timeScale
    const t = state.clock.elapsedTime
    const phase = runtime.phase

    // クラッシュ: 吹き飛んで回転しながら落ちる
    if (phase === 'crashed') {
      if (!crashing.current) {
        crashing.current = true
        crashVy.current = 5.5
        crashVz.current = -4
        shadow.current.visible = false
      }
      root.current.position.y += crashVy.current * dts
      root.current.position.z += crashVz.current * dts
      crashVy.current -= 22 * dts
      pivot.current.rotation.x -= 9 * dts
      pivot.current.rotation.z += 3.5 * dts
      if (root.current.position.y < -3) root.current.visible = false
      return
    }
    crashing.current = false
    root.current.visible = true
    shadow.current.visible = true

    // 車輪とクランクの回転（タイトル画面でも回る）
    wheelAngle.current -= (visuals.flowSpeed / WHEEL_R) * dt
    rear.current.rotation.x = wheelAngle.current
    front.current.rotation.x = wheelAngle.current
    const crankAngle = wheelAngle.current * 0.42
    crank.current.rotation.x = crankAngle
    solveLeg(1, crankAngle, thighR.current, shinR.current)
    solveLeg(-1, crankAngle, thighL.current, shinL.current)

    // 位置
    const airborne = runtime.airborne
    const y = phase === 'idle' ? 0 : runtime.y
    root.current.position.set(0, y + (airborne ? 0 : Math.sin(t * 11) * 0.006), PLAYER_Z)

    // ピッチ: 上昇中は前上がり、下降中は前下がり。ジャンプ台の上では斜面に沿う
    let target = 0
    if (airborne) target = THREE.MathUtils.clamp(runtime.vy * 0.05, -0.55, 0.45)
    else if (runtime.onRamp) target = RAMP_ANGLE
    pitch.current = THREE.MathUtils.damp(pitch.current, target, 10, dt)
    pivot.current.rotation.x = pitch.current + runtime.flipAngle
    pivot.current.rotation.z = airborne ? 0 : Math.sin(t * 2.1) * 0.02

    // 着地のスクワッシュ
    if (visuals.landSeq !== lastLand.current) {
      lastLand.current = visuals.landSeq
      squashAmt.current = 0.12 + 0.12 * visuals.landPower
    }
    if (visuals.doubleSeq !== lastDouble.current) {
      lastDouble.current = visuals.doubleSeq
      squashAmt.current = -0.2
    }
    squashAmt.current = THREE.MathUtils.damp(squashAmt.current, 0, 9, dt)
    squash.current.scale.set(1, 1 - squashAmt.current, 1 + squashAmt.current * 0.4)

    // 影: 高さの目安になる
    let groundY = 0
    for (const o of runtime.obstacles) {
      if (
        o.kind === 'ramp' &&
        runtime.traveled >= o.dist &&
        runtime.traveled <= o.dist + o.length
      ) {
        groundY = rampSurface(o, runtime.traveled)
        break
      }
    }
    const h = Math.max(0, y - groundY)
    shadow.current.position.y = groundY + 0.02
    const k = Math.max(0.35, 1 - h * 0.09)
    shadow.current.scale.set(0.55 * k, 1.15 * k, 1)
    shadowMat.current.opacity = 0.32 * Math.max(0, 1 - h / 4.5)
  })

  return (
    <>
      <group ref={root} position={[0, 0, PLAYER_Z]}>
        <group ref={pivot} position={[0, 0.5, 0]}>
          <group position={[0, -0.5, 0]}>
            <group ref={squash}>
              <Wheel z={REAR_Z} wheelRef={rear} />
              <Wheel z={FRONT_Z} wheelRef={front} />
              {/* フレーム */}
              <Tube from={BB} to={SEAT} radius={0.035} color={FRAME_COLOR} />
              <Tube from={BB} to={HEAD} radius={0.035} color={FRAME_COLOR} />
              <Tube from={SEAT} to={HEAD} radius={0.03} color={FRAME_COLOR} />
              <Tube from={BB} to={REAR_AXLE} radius={0.025} color={FRAME_COLOR} />
              <Tube from={SEAT} to={REAR_AXLE} radius={0.025} color={FRAME_COLOR} />
              <Tube from={HEAD} to={FRONT_AXLE} radius={0.03} color={METAL} />
              <mesh position={BAR}>
                <boxGeometry args={[0.52, 0.04, 0.04]} />
                <meshStandardMaterial color="#23232b" flatShading />
              </mesh>
              <mesh position={[SEAT.x, SEAT.y + 0.04, SEAT.z]}>
                <boxGeometry args={[0.14, 0.05, 0.26]} />
                <meshStandardMaterial color="#23232b" flatShading />
              </mesh>
              {/* クランクとペダル */}
              <group ref={crank} position={BB}>
                <mesh>
                  <boxGeometry args={[0.05, CRANK_R * 2, 0.04]} />
                  <meshStandardMaterial color={METAL} flatShading />
                </mesh>
                <mesh position={[0.14, CRANK_R, 0]}>
                  <boxGeometry args={[0.12, 0.025, 0.07]} />
                  <meshStandardMaterial color="#23232b" flatShading />
                </mesh>
                <mesh position={[-0.14, -CRANK_R, 0]}>
                  <boxGeometry args={[0.12, 0.025, 0.07]} />
                  <meshStandardMaterial color="#23232b" flatShading />
                </mesh>
              </group>
              {/* ライダー */}
              <mesh position={[0, 1.226, 0.139]} rotation={[-0.6, 0, 0]}>
                <boxGeometry args={[0.32, 0.5, 0.2]} />
                <meshStandardMaterial color={JERSEY} flatShading />
              </mesh>
              <mesh position={HIP}>
                <boxGeometry args={[0.3, 0.16, 0.26]} />
                <meshStandardMaterial color={SHORTS} flatShading />
              </mesh>
              <mesh position={[0, 1.58, -0.05]}>
                <sphereGeometry args={[0.13, 8, 6]} />
                <meshStandardMaterial color={SKIN} flatShading />
              </mesh>
              <mesh position={[0, 1.62, -0.06]} scale={[1, 0.8, 1.15]}>
                <sphereGeometry args={[0.155, 8, 6]} />
                <meshStandardMaterial color="#ffffff" flatShading />
              </mesh>
              <mesh position={[0, 1.6, -0.2]}>
                <boxGeometry args={[0.2, 0.03, 0.1]} />
                <meshStandardMaterial color={FRAME_COLOR} flatShading />
              </mesh>
              <Tube from={ARM_L_FROM} to={ARM_L_TO} radius={0.04} color={SKIN} />
              <Tube from={ARM_R_FROM} to={ARM_R_TO} radius={0.04} color={SKIN} />
              {/* 脚（毎フレーム IK で更新） */}
              <mesh ref={thighL}>
                <cylinderGeometry args={[0.055, 0.05, 1, 6]} />
                <meshStandardMaterial color={SHORTS} flatShading />
              </mesh>
              <mesh ref={thighR}>
                <cylinderGeometry args={[0.055, 0.05, 1, 6]} />
                <meshStandardMaterial color={SHORTS} flatShading />
              </mesh>
              <mesh ref={shinL}>
                <cylinderGeometry args={[0.045, 0.04, 1, 6]} />
                <meshStandardMaterial color={SKIN} flatShading />
              </mesh>
              <mesh ref={shinR}>
                <cylinderGeometry args={[0.045, 0.04, 1, 6]} />
                <meshStandardMaterial color={SKIN} flatShading />
              </mesh>
            </group>
          </group>
        </group>
      </group>
      {/* 落ち影 */}
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, PLAYER_Z]}>
        <circleGeometry args={[1, 14]} />
        <meshBasicMaterial
          ref={shadowMat}
          color="#06111f"
          transparent
          opacity={0.32}
          depthWrite={false}
        />
      </mesh>
    </>
  )
}
