import { Canvas } from '@react-three/fiber'
import { Effects } from './Effects'
import { RoadScene } from './RoadScene'

export function GameCanvas() {
  return (
    <Canvas
      className="game-canvas"
      gl={{
        antialias: false,
        powerPreference: 'high-performance',
        stencil: false,
      }}
      dpr={[1, 1.75]}
      camera={{
        position: [2.3, 2.5, 6],
        fov: 60,
        near: 0.1,
        far: 900,
      }}
    >
      <RoadScene />
      <Effects />
    </Canvas>
  )
}
