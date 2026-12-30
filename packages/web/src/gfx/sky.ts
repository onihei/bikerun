import { GLSL3, Mesh, PlaneGeometry, RawShaderMaterial, Vector3, Vector4 } from 'three'
import type { Look } from './look'
import { rgb } from './look'
import type { Stage } from './stage'

const VERT = /* glsl */ `precision highp float;
in vec3 position;
out vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`

const FRAG = /* glsl */ `precision highp float;
uniform vec4 uA[6];
uniform vec4 uB[6];
uniform float uMix;
uniform float uHorizon;
uniform float uSpan;
uniform float uAspect;
uniform float uTurn;
in vec2 vP;
out vec4 frag;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 ramp(vec4 s[6], float y) {
  vec3 c = s[0].rgb;
  for (int i = 1; i < 6; i++) c = mix(c, s[i].rgb, smoothstep(s[i - 1].a, s[i].a, y));
  return c;
}
void main() {
  float y = clamp(abs(vP.y - uHorizon) / uSpan, 0.0, 1.0);
  vec2 q = vec2(vP.x * uAspect + uTurn, vP.y);
  // 版木の目と、ぼかしのむら
  float grain = noise(vec2(q.x * 3.0, q.y * 90.0)) * 0.6 + noise(vec2(q.x * 9.0 + 7.0, q.y * 240.0)) * 0.4;
  y += (noise(q * vec2(1.4, 5.0)) - 0.5) * 0.05;
  vec3 c = mix(ramp(uA, y), ramp(uB, y), uMix);
  c *= 0.975 + 0.05 * grain;
  frag = vec4(c, 1.0);
}`

/** 版画の空。水平線から上へ、ぼかしで色が移る */
export class Sky {
  readonly mesh: Mesh
  readonly mat: RawShaderMaterial

  constructor() {
    const blank = () => Array.from({ length: 6 }, () => new Vector4(1, 1, 1, 1))
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uA: { value: blank() },
        uB: { value: blank() },
        uMix: { value: 0 },
        uHorizon: { value: 0 },
        uSpan: { value: 1 },
        uAspect: { value: 1 },
        uTurn: { value: 0 },
      },
    })
    this.mesh = new Mesh(new PlaneGeometry(2, 2), this.mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -10
  }

  set(a: Look, b: Look = a, t = 0): void {
    const put = (l: Look, u: Vector4[]) => {
      const v = new Vector3()
      for (let i = 0; i < 6; i++) {
        const [h, c] = l.sky[Math.min(i, l.sky.length - 1)]
        rgb(c, v)
        u[i].set(v.x, v.y, v.z, i < l.sky.length ? h : 1.01 + i * 0.01)
      }
    }
    put(a, this.mat.uniforms.uA.value)
    put(b, this.mat.uniforms.uB.value)
    this.mat.uniforms.uMix.value = t
  }

  /** 画面の中の、水平線の高さ (-1〜1) */
  horizon = 0

  /** 水平線の高さに合わせる */
  update(stage: Stage, turn: number): void {
    const cam = stage.camera
    const dir = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const pitch = Math.asin(dir.y)
    const half = (cam.fov * Math.PI) / 360
    const y = -Math.tan(pitch) / Math.tan(half)
    this.horizon = y
    this.mat.uniforms.uHorizon.value = y
    this.mat.uniforms.uSpan.value = Math.max(0.9, 1 - y) * 1.05
    this.mat.uniforms.uAspect.value = cam.aspect
    this.mat.uniforms.uTurn.value = turn
  }
}
