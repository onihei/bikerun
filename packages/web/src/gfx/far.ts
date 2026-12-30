import {
  CustomBlending,
  DoubleSide,
  GLSL3,
  Mesh,
  RepeatWrapping,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RawShaderMaterial,
  SrcAlphaFactor,
  Vector4,
} from 'three'
import { sprite, texture, type Sprite } from './atlas'
import { PAPER_FRAG } from './cards'
import { rgb, shared } from './look'
import type { Stage } from './stage'

/** 地平線に立つ、遠くの町。道が曲がると、いっしょに横へ流れる */
export interface FarSpec {
  tex: string
  /** 高さ (度) と、地平線から下げる量 (度) */
  deg: number
  drop: number
  /** 横へ流れる割合。1 = 無限の遠く */
  slide: number
  /** 霞む割合 0〜1 */
  haze: number
  shift: number
  /** 絵の下に続く地の色。坂の上から見おろしても、紙の下の切れ目が出ない */
  foot?: number
}

/** 絵の下へ、地の色を塗り足す高さ (画面の高さの半分を 1 として) */
const FOOT = 0.5

const VERT = /* glsl */ `precision highp float;
in vec3 position;
uniform float uHorizon;
uniform vec2 uSpan; // 上端, 下端 (画面の高さの半分を 1 として)
uniform float uMirror;
out vec2 vP;
void main() {
  float y = mix(-uSpan.y - ${FOOT.toFixed(2)}, uSpan.x, position.y + 0.5);
  vP = vec2(position.x * 2.0, (y + uSpan.y) / (uSpan.x + uSpan.y));
  gl_Position = vec4(position.x * 2.0, uHorizon + y * (1.0 - 2.0 * uMirror), 0.9998, 1.0);
}`

const FRAG = /* glsl */ `precision highp float;
uniform sampler2D tMap;
uniform float uAspect;
uniform float uTurnX;
uniform float uWide; // 絵 1 枚の幅 (画面の高さの半分を 1 として)
uniform float uFade;
uniform vec3 uFoot;
in vec2 vP;
out vec4 frag;
${PAPER_FRAG}
void main() {
  // 下の縁の、紙の白は見せない
  if (vP.y < 0.024) {
    vec3 g = mix(uFoot * uInk, uHaze, min(1.0, uFade + 0.2 - vP.y * 0.5));
    frag = vec4(g, 1.0);
    return;
  }
  // 上の端が、折り返した下の端と混ざると、空に細い線が出る
  if (vP.y > 0.99) discard;
  vec4 c = texture(tMap, vec2((vP.x * uAspect + uTurnX) / uWide, vP.y));
  float a = cut(c.a);
  if (a < 0.01) discard;
  vec3 col = c.rgb * uInk;
  float lamp = lampOf(c.rgb) * uLamp;
  col = mix(col, uHaze, uFade * (1.0 - lamp * 0.9));
  col = mix(col, c.rgb * vec3(1.1, 1.0, 0.8), lamp * 0.85);
  frag = vec4(col, a);
}`

export class FarLayers {
  readonly meshes: Mesh[] = []
  private readonly specs: FarSpec[]

  constructor(specs: FarSpec[]) {
    this.specs = specs
    specs.forEach((s, i) => {
      const t = texture(s.tex)
      t.wrapS = RepeatWrapping
      const m = new Mesh(
        new PlaneGeometry(1, 1),
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: VERT,
          fragmentShader: FRAG,
          depthWrite: false,
          depthTest: false,
          blending: CustomBlending,
          blendSrc: SrcAlphaFactor,
          blendDst: OneMinusSrcAlphaFactor,
          uniforms: {
            ...shared,
            tMap: { value: t },
            uHorizon: { value: 0 },
            uSpan: { value: { x: 0.2, y: 0.02 } },
            uAspect: { value: 1 },
            uTurnX: { value: 0 },
            uWide: { value: 1 },
            uFade: { value: s.haze },
            uFoot: { value: rgb(s.foot ?? 0x5b7468) },
          },
        }),
      )
      m.frustumCulled = false
      m.renderOrder = -9 + i * 0.1
      this.meshes.push(m)
    })
  }

  update(stage: Stage, horizon: number, yaw: number, camX: number): void {
    const half = Math.tan((stage.camera.fov * Math.PI) / 360)
    const deg = (d: number) => Math.tan((d * Math.PI) / 180) / half
    this.meshes.forEach((m, i) => {
      const s = this.specs[i]
      const u = (m.material as RawShaderMaterial).uniforms
      const img = u.tMap.value.image as { width: number; height: number }
      const top = deg(s.deg - s.drop)
      const bot = deg(s.drop)
      u.uHorizon.value = horizon
      u.uSpan.value = { x: top, y: bot }
      u.uAspect.value = stage.camera.aspect
      u.uWide.value = ((top + bot) * img.width) / img.height
      u.uTurnX.value =
        (Math.tan(Math.max(-1.2, Math.min(1.2, yaw))) / half) * s.slide +
        s.shift +
        camX * 0.004
    })
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose()
      ;(m.material as RawShaderMaterial).dispose()
    }
  }
}

const SKY_VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec2 uv;
uniform vec4 uRect; // 中心 x, 中心 y (地平線から), 半幅, 半高
uniform vec4 uUv;
uniform float uHorizon;
uniform float uAspect;
uniform float uRoll;
uniform float uMirror;
out vec2 vUv;
void main() {
  vUv = mix(uUv.xy, uUv.zw, uv);
  vec2 q = position.xy * 2.0 * uRect.zw;
  q = vec2(q.x * cos(uRoll) + q.y * sin(uRoll), -q.x * sin(uRoll) + q.y * cos(uRoll));
  gl_Position = vec4((uRect.x + q.x) / uAspect, uHorizon + (uRect.y + q.y) * (1.0 - 2.0 * uMirror), 0.9999, 1.0);
}`

const SKY_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tMap;
uniform float uFade;
uniform float uTone;
in vec2 vUv;
out vec4 frag;
${PAPER_FRAG}
void main() {
  vec4 c = texture(tMap, vUv);
  float a = cut(c.a);
  if (a < 0.01) discard;
  frag = vec4(mix(c.rgb * mix(vec3(1.0), uInk, uTone), uHaze, uFade), a);
}`

/** 凧の糸。凧の根元から、家並みの向こうへ、ゆるくたるむ */
const LINE_VERT = /* glsl */ `precision highp float;
in vec3 position;
uniform vec4 uEnds; // 凧の x, y, 地面の側の x, y (画面の高さの半分を 1 として、y は地平線から)
uniform float uThick;
uniform float uHorizon;
uniform float uAspect;
uniform float uMirror;
vec2 at(float t) {
  vec2 d = uEnds.zw - uEnds.xy;
  return uEnds.xy + d * t - vec2(0.0, sin(t * 3.14159) * 0.13 * length(d));
}
void main() {
  float t = position.x + 0.5;
  vec2 dir = normalize(at(t + 0.02) - at(t - 0.02));
  vec2 p = at(t) + vec2(-dir.y, dir.x) * position.y * uThick;
  gl_Position = vec4(p.x / uAspect, uHorizon + p.y * (1.0 - 2.0 * uMirror), 0.9999, 1.0);
}`

const LINE_FRAG = /* glsl */ `precision highp float;
uniform vec3 uInk;
out vec4 frag;
void main() {
  frag = vec4(vec3(0.2, 0.19, 0.22) * uInk, 0.72);
}`

/** 空に浮く紙 (雲・凧・月・日) */
export interface SkyCard {
  s: string
  /** 方位と高さ (度)。大きさは高さ (度) */
  az: number
  el: number
  size: number
  drift?: number
  haze?: number
  bob?: number
  slide?: number
  flip?: boolean
  /** 刻限の色を重ねる割合。月や日は 0 */
  tone?: number
  /** 横長の画面での、方位と高さ */
  wide?: [number, number]
}

/** 画面の向きに合わせた、方位と高さ (度) */
export function skyAt(c: SkyCard, portrait: boolean): [number, number] {
  return portrait || !c.wide ? [c.az, c.el] : c.wide
}

export class SkyCards {
  readonly meshes: Mesh[] = []
  /** 凧の糸。凧と同じ番号に入れる */
  private readonly lines: (Mesh | null)[]
  private readonly list: { c: SkyCard; sp: Sprite }[]

  constructor(cards: SkyCard[]) {
    this.list = cards.map((c) => ({ c, sp: sprite(c.s) }))
    this.list.forEach(({ c, sp }, i) => {
      const m = new Mesh(
        new PlaneGeometry(1, 1),
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: SKY_VERT,
          fragmentShader: SKY_FRAG,
          depthWrite: false,
          depthTest: false,
          blending: CustomBlending,
          blendSrc: SrcAlphaFactor,
          blendDst: OneMinusSrcAlphaFactor,
          uniforms: {
            ...shared,
            tMap: { value: texture(sp.page) },
            uRect: { value: new Vector4() },
            uUv: {
              value: c.flip
                ? new Vector4(sp.uv[2], sp.uv[1], sp.uv[0], sp.uv[3])
                : new Vector4(...sp.uv),
            },
            uTone: { value: c.tone ?? 0.75 },
            uHorizon: { value: 0 },
            uAspect: { value: 1 },
            uRoll: { value: 0 },
            uFade: { value: c.haze ?? 0 },
          },
        }),
      )
      m.frustumCulled = false
      m.renderOrder = -9.8 + i * 0.01
      this.meshes.push(m)
    })
    this.lines = this.list.map(({ c }) => {
      if (!c.bob) return null
      const m = new Mesh(
        new PlaneGeometry(1, 1, 20, 1),
        new RawShaderMaterial({
          glslVersion: GLSL3,
          vertexShader: LINE_VERT,
          fragmentShader: LINE_FRAG,
          depthWrite: false,
          depthTest: false,
          side: DoubleSide,
          blending: CustomBlending,
          blendSrc: SrcAlphaFactor,
          blendDst: OneMinusSrcAlphaFactor,
          uniforms: {
            ...shared,
            uEnds: { value: new Vector4() },
            uThick: { value: 0.002 },
            uHorizon: { value: 0 },
            uAspect: { value: 1 },
          },
        }),
      )
      m.frustumCulled = false
      m.renderOrder = -9.81
      this.meshes.push(m)
      return m
    })
  }

  update(stage: Stage, horizon: number, yaw: number, time: number): void {
    const half = Math.tan((stage.camera.fov * Math.PI) / 360)
    // 雲が、画面の中で急に現れないだけの幅
    const span = Math.max(
      70,
      (Math.atan(half * stage.camera.aspect) * 360) / Math.PI + 26,
    )
    this.list.forEach(({ c, sp }, i) => {
      const m = this.meshes[i]
      const line = this.lines[i]
      const u = (m.material as RawShaderMaterial).uniforms
      const [az0, el0] = skyAt(c, stage.portrait)
      let az = az0 + (c.drift ?? 0) * time - ((yaw * 180) / Math.PI) * (c.slide ?? 1)
      az = ((((az + span / 2) % span) + span) % span) - span / 2
      const bob = c.bob ?? 0
      const hh = Math.tan((c.size * Math.PI) / 360) / half
      // 凧は、上のふちで切れると、糸だけが残って見える。浮き沈みごと、画面に入る高さまで下げる
      const lid = (Math.atan((0.95 - horizon - hh) * half) * 180) / Math.PI - bob
      const el = (bob ? Math.min(el0, lid) : el0) + Math.sin(time * 0.9 + i * 2.1) * bob
      const hw = (hh * sp.w) / sp.h
      let x =
        Math.tan((az * Math.PI) / 180) / half + Math.sin(time * 0.6 + i) * bob * 0.02
      let y = Math.tan((el * Math.PI) / 180) / half
      if (bob && stage.portrait) {
        // 縦の画面では、凧が端で切れてごみに見える。中へ入れるか、入らない物は出さない
        m.visible = Math.abs(c.az) < 12
        const edge = stage.camera.aspect - hw - 0.03
        x = Math.max(-edge, Math.min(edge, x))
        y = Math.min(y, 0.74 - hh - horizon)
      } else m.visible = true
      u.uRect.value.set(x, y, hw, hh)
      u.uHorizon.value = horizon
      u.uAspect.value = stage.camera.aspect
      u.uRoll.value = bob ? Math.sin(time * 1.3 + i * 1.7) * 0.12 : 0
      if (!line) return
      line.visible = m.visible
      const l = (line.material as RawShaderMaterial).uniforms
      // 塔に掛からないように、外の側の家並みへ。縦の画面では、端が山の頂に刺さって見えるので、画面の外まで
      const { aspect } = stage.camera
      const end = stage.portrait ? aspect + 0.05 : Math.abs(x) + (x < 0 ? 0.22 : 0.42)
      l.uEnds.value.set(x, y - hh * 0.35, x < 0 ? -end : end, -0.02)
      l.uThick.value = 3.4 / stage.size.y
      l.uHorizon.value = horizon
      l.uAspect.value = stage.camera.aspect
    })
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose()
      ;(m.material as RawShaderMaterial).dispose()
    }
  }
}
