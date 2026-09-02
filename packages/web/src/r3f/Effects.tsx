import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'

export function Effects() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom
        mipmapBlur
        intensity={0.7}
        luminanceThreshold={0.92}
        luminanceSmoothing={0.2}
        radius={0.7}
      />
      <Vignette eskil={false} offset={0.25} darkness={0.5} />
    </EffectComposer>
  )
}
