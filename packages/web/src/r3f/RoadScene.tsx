import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { runtime } from '../game/runtime'
import { visuals } from '../game/visuals'
import { useGameStore } from '../stores/game-store'
import { Bike } from './Bike'
import { Coins } from './Coins'
import { CrashParticles } from './CrashParticles'
import { Dust } from './Dust'
import { Hurdles } from './Hurdles'
import { Ramps } from './Ramps'
import { Roofs } from './Roofs'
import { Posts, Road, RoadDashes } from './Road'
import { Clouds, Ground, Mountains, Sun } from './Scenery'
import { SkyDome } from './SkyDome'
import { TargetStrips } from './TargetStrips'
import { Rocks, Trees } from './Trees'
import { WindLines } from './WindLines'

/**
 * カメラは自転車の右後方上。縦画面は水平画角が狭いので横オフセットを小さくし、
 * 消失点が画面中央付近に来るようにする
 */
const CAM_LANDSCAPE = { x: 2.3, y: 2.5, z: 6.0, lookX: -0.35, fov: 58 }
const CAM_PORTRAIT = { x: 1.15, y: 2.4, z: 6.2, lookX: 0.35, fov: 64 }
const LOOK_Y = 0.9
const LOOK_Z = -6
const FOV_SPREAD = 10
/** タイトル画面の巡航速度 */
const CRUISE_SPEED = 9

export function RoadScene() {
  const flowBase = useRef(0)
  const lastTraveled = useRef(0)
  const lastFlow = useRef(0)
  const camY = useRef(0)
  const look = useMemo(() => new THREE.Vector3(), [])

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 1 / 30)
    visuals.tick(dt)

    const storePhase = useGameStore.getState().phase
    const running = runtime.phase === 'running' && storePhase === 'playing'

    // シミュレーション進行（スローモーション倍率込み）
    if (running) runtime.tick(dt * visuals.timeScale)
    visuals.boostGlow = running ? runtime.boost : 0

    // 景色のスクロール量。プレイ中は走行距離と同期し（穴と路面の破線がずれない）、
    // タイトル中は巡航速度で進む。リセット時も途切れない
    const prevFlow = visuals.flow
    if (runtime.phase === 'idle') {
      visuals.flow += CRUISE_SPEED * dt
      flowBase.current = visuals.flow
    } else {
      if (runtime.traveled < lastTraveled.current) flowBase.current = visuals.flow
      visuals.flow = flowBase.current + runtime.traveled
    }
    lastTraveled.current = runtime.traveled
    visuals.flowSpeed = dt > 0 ? (visuals.flow - prevFlow) / dt : 0
    lastFlow.current = visuals.flow

    // カメラ: 自転車の高さに少し追従し、速度でFOVが開き、イベントでシェイクする
    const cam = state.camera as THREE.PerspectiveCamera
    const rig = state.size.width < state.size.height ? CAM_PORTRAIT : CAM_LANDSCAPE
    const bikeY = runtime.phase === 'crashed' ? camY.current : runtime.y
    camY.current = THREE.MathUtils.damp(camY.current, bikeY, 6, dt)
    const speedBoost = running ? runtime.speed01 : 0
    const targetFov = rig.fov + speedBoost * FOV_SPREAD + visuals.boostGlow * 6
    cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 4, dt)
    const shake = visuals.shake * visuals.shake * 0.35
    cam.position.set(
      rig.x + (Math.random() - 0.5) * shake,
      rig.y + camY.current * 0.45 + (Math.random() - 0.5) * shake,
      rig.z,
    )
    look.set(rig.lookX, LOOK_Y + camY.current * 0.7, LOOK_Z)
    cam.lookAt(look)
    cam.updateProjectionMatrix()

    // ゾーンカラーを背景・フォグへ反映
    const scene = state.scene
    if (scene.background instanceof THREE.Color) scene.background.copy(visuals.colors.sky)
    if (scene.fog) scene.fog.color.copy(visuals.colors.fog)
  })

  return (
    <>
      <color attach="background" args={['#5fb5ff']} />
      <fog attach="fog" args={['#c4e6ff', 40, 240]} />
      <hemisphereLight args={['#ffffff', '#7a9a68', 0.55]} />
      <directionalLight position={[6, 10, 4]} intensity={1.15} />
      <ambientLight intensity={0.25} />
      <SkyDome />
      <Sun />
      <Clouds />
      <Mountains />
      <Ground />
      <Road />
      <RoadDashes />
      <Posts />
      <Trees />
      <Rocks />
      <TargetStrips />
      <Hurdles />
      <Ramps />
      <Roofs />
      <Coins />
      <Bike />
      <Dust />
      <CrashParticles />
      <WindLines />
    </>
  )
}
