import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'
import { visuals } from '../game/visuals'

const VERT = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

const FRAG = `
uniform vec3 uTop;
uniform vec3 uHorizon;
varying vec3 vWorld;
void main() {
  float h = normalize(vWorld).y;
  float t = smoothstep(-0.02, 0.55, h);
  gl_FragColor = vec4(mix(uHorizon, uTop, t), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

/** 空のグラデーション。ゾーンごとに色が変わる */
export function SkyDome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: {
          uTop: { value: new THREE.Color('#5fb5ff') },
          uHorizon: { value: new THREE.Color('#cfeeff') },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  )

  useFrame(() => {
    ;(material.uniforms.uTop.value as THREE.Color).copy(visuals.colors.sky)
    ;(material.uniforms.uHorizon.value as THREE.Color).copy(visuals.colors.horizon)
  })

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[420, 24, 12]} />
    </mesh>
  )
}
