import {
  LinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RGFormat,
  GLSL3,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'

import { shared } from './look'

/** 仕上げの刷り。版ずれ・紙の目・ふちの落ち込み */
const PRINT_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tScene;
uniform sampler2D tOld;
uniform vec2 uRes;
uniform vec2 uShift;
uniform float uDanger;
uniform vec2 uFocusAt;
uniform float uWash;
uniform vec3 uWashInk;
uniform float uTime;
uniform float uSlide;
uniform float uCalm;
in vec2 vUv;
out vec4 frag;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// 集中線。墨の筆で、外から内へ
float rays(vec2 uv) {
  vec2 q = (uv - uFocusAt) * vec2(uRes.x / uRes.y, 1.0);
  float r = length(q);
  // 画面のふちまでの近さ。焦点がどこにあっても、四方から同じだけ入る
  float e = min(min(uv.x, 1.0 - uv.x) * uRes.x / uRes.y * 1.5, min(uv.y, 1.0 - uv.y) * 0.8);
  float a = (atan(q.y, q.x) / 6.2831853 + 0.5) * 110.0;
  float beat = floor(uTime * 8.0) * (1.0 - uCalm);
  float h = hash(vec2(floor(a), beat));
  float f = abs(fract(a) - 0.5) * 2.0;
  float w = (1.0 - smoothstep(-0.03, 0.06 + 0.13 * h, e)) * step(0.3, h);
  // 塔が画面のふちへ倒れても、てっぺんの猫の顔には、線を掛けない
  w *= smoothstep(0.12, 0.27, r);
  float aa = 110.0 / (6.2831853 * max(r, 0.05) * uRes.y) * 2.0;
  // 太さのない線まで、にじみの幅で刷らない
  return (1.0 - smoothstep(w - aa, w + aa, f + 0.02)) * smoothstep(0.0, aa * 2.0, w);
}
void main() {
  vec2 px = 1.0 / uRes;
  vec2 uv = vUv;
  // 版ずれ。墨の版は動かず、藍の版は左へ、朱の版は右へ、色だけがはみ出す
  vec3 c = texture(tScene, uv).rgb;
  vec2 off = uShift * px;
  vec3 a = texture(tScene, uv + off).rgb, b = texture(tScene, uv - off).rgb;
  vec3 m = vec3(max(a.r, max(a.g, a.b)), max(b.r, max(b.g, b.b)), max(c.r, max(c.g, c.b)));
  vec3 own = c / max(m.z, 1e-3);
  vec3 ink = vec3(mix(own.r, a.r / max(m.x, 1e-3), smoothstep(0.3, 0.45, m.x)), mix(own.gb, b.gb / max(m.y, 1e-3), smoothstep(0.3, 0.45, m.y)));
  c = mix(c, m.z * ink, smoothstep(0.3, 0.45, m.z));
  vec2 q = uv - 0.5;
  q.x *= mix(1.0, uRes.x / uRes.y, 0.35);
  float r = dot(q, q);
  c *= 1.0 - 0.3 * smoothstep(0.16, 0.52, r);
  if (uDanger > 0.003) {
    // 危ないあいだは、色数を減らした刷りになる
    float l = dot(c, vec3(0.3, 0.55, 0.15));
    vec3 duo = mix(vec3(0.17, 0.13, 0.25), mix(vec3(0.86, 0.33, 0.24), vec3(0.98, 0.91, 0.76), smoothstep(0.32, 0.86, l)), smoothstep(0.03, 0.5, l));
    float k = uDanger * smoothstep(0.02, 0.3, dot(uv - uFocusAt, uv - uFocusAt));
    c = mix(c, duo, k * 0.8);
    c = mix(c, vec3(0.11, 0.12, 0.2), rays(uv) * uDanger * mix(0.92, 0.5, uCalm));
  }
  c = mix(c, uWashInk, uWash);
  if (uCalm > 0.5 && uSlide > 0.0) c = mix(texture(tOld, uv).rgb, c, smoothstep(0.0, 0.7, uSlide));
  else if (uSlide > 0.0 && uSlide < 1.0) {
    // 紙芝居。前の絵を、左へ引き抜く
    float x = uv.x + uSlide * 1.12;
    float edge = 1.0;
    if (x < edge) {
      c = texture(tOld, vec2(x, uv.y)).rgb;
      float b = smoothstep(edge - 0.028, edge - 0.026, x);
      c = mix(c, vec3(0.95, 0.9, 0.78), b);
      c = mix(c, vec3(0.2, 0.18, 0.2), smoothstep(edge - 0.004, edge - 0.002, x));
    } else c *= 1.0 - 0.45 * exp(-(x - edge) * 26.0);
  }
  c += (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  frag = vec4(c, 1.0);
}`

const COPY_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tScene;
in vec2 vUv;
out vec4 frag;
void main() { frag = texture(tScene, vUv); }`

/**
 * 濡れた道に伸びる灯り。映りこみから、灯りだけを抜き出す。窓の桟や字の線が残ると、道が煉瓦敷きに見えるので、
 * 横に広く均して、色のかたまりにする
 */
const GLOW_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tFrom;
uniform vec2 uPx;
in vec2 vUv;
out vec4 frag;
void main() {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 8; i++) for (int j = 0; j < 2; j++) {
    vec4 q = texture(tFrom, vUv + vec2(float(i) * 2.0 - 7.0, float(j) * 2.0 - 1.0) * uPx);
    float hi = max(q.r, max(q.g, q.b)), lo = min(q.r, min(q.g, q.b));
    // 乗り手と、せいろは、灯りではない (映りこみの中では、透明度に 0 を書いてある)
    float l = smoothstep(0.5, 0.78, hi) * smoothstep(0.24, 0.5, hi - lo) * step(0.5, q.a);
    sum += vec4(q.rgb * l, l);
  }
  frag = sum / 16.0;
}`

/** 灯りを、映った所から手前へ、長く引く */
const TONGUE_FRAG = /* glsl */ `precision highp float;
uniform sampler2D tFrom;
in vec2 vUv;
out vec4 frag;
void main() {
  vec4 best = vec4(0.0);
  for (int i = 0; i < 36; i++) {
    float k = float(i) / 36.0;
    vec4 q = texture(tFrom, vUv + vec2(0.0, k * 0.26)) * (1.0 - k * k);
    if (q.a > best.a) best = q;
  }
  frag = best;
}`

const QUAD_VERT = /* glsl */ `precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  /** 影だけを描く場面 */
  readonly shade = new Scene()
  readonly camera = new PerspectiveCamera(58, 1, 0.3, 400)
  readonly size = new Vector2(1, 1)
  private rt: WebGLRenderTarget
  readonly shadeRT: WebGLRenderTarget
  /** 濡れた路面に映る、上下さかさまの町 */
  readonly mirrorRT: WebGLRenderTarget
  mirrorOn = false
  /** 映りこみの灯りだけを、縦に引いた物。小さい絵で足りる */
  readonly glowRT: WebGLRenderTarget
  private readonly litRT: WebGLRenderTarget
  private readonly lit: RawShaderMaterial
  private readonly tongue: RawShaderMaterial
  private readonly litScene = new Scene()
  private readonly tongueScene = new Scene()
  /** 映りこみに描かない物 */
  readonly dry: Mesh[] = []
  private readonly mirrorCam = new PerspectiveCamera()
  private readonly oldRT: WebGLRenderTarget
  private readonly copy: RawShaderMaterial
  private readonly copyScene = new Scene()
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly post = new Scene()
  readonly print: RawShaderMaterial
  /** 解像度の倍率。重い端末では下げる */
  quality = 1
  readonly focus = new Vector3()
  fov = 58

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    })
    this.renderer.outputColorSpace = LinearSRGBColorSpace
    this.renderer.toneMapping = NoToneMapping
    this.renderer.autoClear = false
    this.rt = new WebGLRenderTarget(4, 4, {
      samples: 4,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    })
    this.shadeRT = new WebGLRenderTarget(4, 4, {
      samples: 4,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      // 赤 = 伸びる影、緑 = 足もとの影
      format: RGFormat,
      depthBuffer: false,
      generateMipmaps: false,
    })
    this.mirrorRT = new WebGLRenderTarget(4, 4, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
    })
    const small = () =>
      new WebGLRenderTarget(4, 4, {
        minFilter: LinearFilter,
        magFilter: LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
      })
    this.litRT = small()
    this.glowRT = small()
    this.oldRT = new WebGLRenderTarget(4, 4, {
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    })
    this.mirrorCam.matrixAutoUpdate = false
    this.mirrorCam.matrixWorldAutoUpdate = false
    this.print = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: QUAD_VERT,
      fragmentShader: PRINT_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: this.rt.texture },
        uRes: { value: this.size },
        uShift: { value: new Vector2(0, 0) },
        uDanger: { value: 0 },
        uFocusAt: { value: new Vector2(0.5, 0.6) },
        tOld: { value: this.oldRT.texture },
        uSlide: { value: 0 },
        uWash: { value: 0 },
        uWashInk: { value: new Vector3(0.95, 0.9, 0.78) },
        uTime: shared.uTime,
        uCalm: shared.uCalm,
      },
    })
    this.copy = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: QUAD_VERT,
      fragmentShader: COPY_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: { tScene: { value: this.rt.texture } },
    })
    const pass = (fragmentShader: string, from: WebGLRenderTarget) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: QUAD_VERT,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms: { tFrom: { value: from.texture }, uPx: { value: new Vector2() } },
      })
    this.lit = pass(GLOW_FRAG, this.mirrorRT)
    this.tongue = pass(TONGUE_FRAG, this.litRT)
    for (const [scene, mat] of [
      [this.copyScene, this.copy],
      [this.litScene, this.lit],
      [this.tongueScene, this.tongue],
      [this.post, this.print],
    ] as const) {
      const quad = new Mesh(new PlaneGeometry(2, 2), mat)
      quad.frustumCulled = false
      scene.add(quad)
    }
    this.resize()
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality
    this.renderer.setPixelRatio(1)
    const W = Math.max(2, Math.round(w * dpr))
    const H = Math.max(2, Math.round(h * dpr))
    this.renderer.setSize(W, H, false)
    this.size.set(W, H)
    this.rt.setSize(W, H)
    this.shadeRT.setSize(Math.round(W / 2), Math.round(H / 2))
    const mw = Math.round(W / 2)
    const mh = Math.round(H / 2)
    this.mirrorRT.setSize(mw, mh)
    this.lit.uniforms.uPx.value.set(1 / mw, 1 / mh)
    this.litRT.setSize(Math.ceil(mw / 4), Math.ceil(mh / 4))
    this.glowRT.setSize(Math.ceil(mw / 4), Math.ceil(mh / 4))
    this.oldRT.setSize(W, H)
    this.camera.aspect = w / h
    // 横に広い画面では、縦の画角を狭めて、塔が主役のまま左右に町が広がるようにする
    this.fov = w / h < 0.8 ? 58 : Math.max(44, 58 - (w / h - 0.8) * 18)
    this.camera.fov = this.fov
    this.camera.updateProjectionMatrix()
  }

  get portrait(): boolean {
    return this.camera.aspect < 0.8
  }

  /** いまの絵を取っておく。場面替えで、これを引き抜く */
  snap(): void {
    this.renderer.setRenderTarget(this.oldRT)
    this.renderer.render(this.copyScene, this.flat)
    this.renderer.setRenderTarget(null)
  }

  private mirror(): void {
    const c = this.camera
    const m = this.mirrorCam
    const flip = new Matrix4().makeScale(1, -1, 1)
    m.projectionMatrix.copy(c.projectionMatrix)
    m.projectionMatrixInverse.copy(c.projectionMatrixInverse)
    m.matrixWorldInverse.multiplyMatrices(c.matrixWorldInverse, flip)
    m.matrixWorld.multiplyMatrices(flip, c.matrixWorld)
    shared.uMirror.value = 1
    for (const o of this.dry) o.visible = false
    const r = this.renderer
    r.setRenderTarget(this.mirrorRT)
    r.setClearColor(0x33476f, 1)
    r.clear()
    r.render(this.scene, m)
    for (const o of this.dry) o.visible = true
    shared.uMirror.value = 0
    r.setRenderTarget(this.litRT)
    r.render(this.litScene, this.flat)
    r.setRenderTarget(this.glowRT)
    r.render(this.tongueScene, this.flat)
  }

  render(): void {
    const r = this.renderer
    if (this.mirrorOn) this.mirror()
    r.setRenderTarget(this.shadeRT)
    r.setClearColor(0x000000, 0)
    r.clear()
    r.render(this.shade, this.camera)
    r.setRenderTarget(this.rt)
    r.setClearColor(0xe9dcc0, 1)
    r.clear()
    r.render(this.scene, this.camera)
    r.setRenderTarget(null)
    r.render(this.post, this.flat)
  }
}
