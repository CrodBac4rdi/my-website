import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { GLSL_COC } from '../dust/motes';
import { FullscreenPass } from './fullscreen';
import { GLSL_LIGHT, GLSL_UTIL } from './glsl';
import type { Shared } from './shared';

const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uClip;
float linZ(vec2 uv){ float z = textureLod(tDepth, uv, 0.0).r; return uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); }
`;

export interface Grade {
  exposure: number;
  /** Farbstich in Schatten und Lichtern (linear, um 1) */
  shadows: THREE.Color;
  highlights: THREE.Color;
  contrast: number;
  saturation: number;
  vignette: number;
  bloom: number;
  shafts: number;
}

/** Bildkette: Szene (HDR, MSAA) → Tiefenschärfe → Schwebeteilchen → Glanz → Tonwerte. */
export class Pipeline {
  readonly scene: THREE.WebGLRenderTarget;
  /** Fokusabstand, max. Unschärfe (px), scharfer Bereich, Vordergrund-Faktor */
  readonly lens = { value: new THREE.Vector4(7, 40, 0.05, 1) };
  readonly depth: { value: THREE.Texture | null };
  readonly clip = { value: new THREE.Vector2(0.1, 100) };
  readonly res = { value: new THREE.Vector2(1, 1) };
  private readonly half = { value: new THREE.Vector2(1, 1) };
  private readonly rt: Record<'pre' | 'gather' | 'fill' | 'hdr' | 'shaft' | 'shaft2', THREE.WebGLRenderTarget>;
  private readonly mips: THREE.WebGLRenderTarget[] = [];
  private readonly ups: THREE.WebGLRenderTarget[] = [];
  private readonly pass: Record<'pre' | 'gather' | 'fill' | 'comp' | 'down' | 'up' | 'final' | 'shaft' | 'shaftBlur', FullscreenPass>;
  private readonly src = { value: null as THREE.Texture | null };
  private readonly src2 = { value: null as THREE.Texture | null };
  private readonly texel = { value: new THREE.Vector2() };
  private readonly first = { value: 1 };
  private readonly invVP = { value: new THREE.Matrix4() };
  private readonly cam = { value: new THREE.Vector3() };
  /** Staubige Luft: Abnahme mit der Höhe, Helligkeit außerhalb der Schattenkarte, Boden der Ebene */
  readonly air = { value: new THREE.Vector3(0.12, 0.5, 0) };
  private readonly time: { value: number };
  private width = 1;
  private height = 1;

  constructor(private readonly renderer: THREE.WebGLRenderer, shared: Shared, private readonly q: Quality, readonly grade: Grade, air: THREE.Box3) {
    const hdr = (o: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    const dt = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.scene = hdr({ depthBuffer: true, samples: q.msaa, depthTexture: dt });
    this.depth = { value: dt };
    this.rt = { pre: hdr(), gather: hdr(), fill: hdr(), hdr: hdr(), shaft: hdr(), shaft2: hdr() };
    for (let i = 0; i < 5; i++) {
      this.mips.push(hdr());
      if (i < 4) this.ups.push(hdr());
    }
    this.time = shared.uTime;
    const depthU = { tDepth: this.depth, uClip: this.clip, uLens: this.lens };
    this.pass = {
      pre: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uRes; varying vec2 vUv;
        ${DEPTH}${GLSL_COC}
        void main(){
          vec2 o = 0.5 / uRes;
          vec4 acc = vec4(0.0); float cmin = 1e5, cmax = -1e5;
          for (int i = 0; i < 4; i++) {
            vec2 p = vUv + vec2(i & 1 ? o.x : -o.x, i & 2 ? o.y : -o.y);
            vec3 c = max(textureLod(tSrc, p, 0.0).rgb, 0.0);
            float k = cocPx(linZ(p));
            float w = 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.22) * (0.15 + smoothstep(0.0, 2.0, abs(k)));
            acc += vec4(c, 1.0) * w; cmin = min(cmin, k); cmax = max(cmax, k);
          }
          float coc = -cmin > cmax * 1.5 ? cmin : cmax;
          gl_FragColor = vec4(acc.rgb / acc.a, coc * 0.5);
        }`.replace('i & 1 ?', '(i & 1) == 1 ?').replace('i & 2 ?', '(i & 2) == 2 ?'),
        { tSrc: this.src, uRes: this.res, ...depthU },
      ),
      gather: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uHalf; uniform vec4 uLens; varying vec2 vUv;
        ${GLSL_UTIL}
        void main(){
          vec4 s0 = textureLod(tSrc, vUv, 0.0);
          float R = uLens.y * 0.5;
          float phi = skIgn(gl_FragCoord.xy) * 6.2831853;
          vec4 bg = vec4(s0.rgb, 1.0) * 0.6, fg = vec4(0.0);
          for (int i = 0; i < TAPS; i++) {
            vec2 o = skVogel(i, TAPS, phi) * R;
            float d = length(o);
            vec4 s = textureLod(tSrc, vUv + o / uHalf, 0.0);
            float bc = max(min(s0.a, s.a), 0.0);
            float bw = clamp(bc - d + 1.5, 0.0, 1.0);
            // je größer der Unschärfekreis, desto dünner verteilt er sein Licht
            bw *= 1.0 / (1.0 + bc * bc * 0.012);
            float fw = clamp(-s.a - d + 1.5, 0.0, 1.0) * step(0.5, -s.a);
            bg += vec4(s.rgb, 1.0) * bw;
            fg += vec4(s.rgb, 1.0) * fw;
          }
          bg.rgb /= bg.a;
          fg.rgb /= max(fg.a, 1e-4);
          // Deckung des Vordergrunds: Anteil der Proben, die über diesen Punkt streuen
          float a = clamp(fg.a * 2.4 / float(TAPS), 0.0, 1.0);
          a = a * a * (3.0 - 2.0 * a);
          gl_FragColor = vec4(mix(bg.rgb, fg.rgb, a), a);
        }`,
        { tSrc: this.src, uHalf: this.half, uLens: this.lens }, { TAPS: q.dofTaps },
      ),
      fill: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform sampler2D tCoc; uniform vec2 uHalf; uniform vec4 uLens; varying vec2 vUv;
        ${GLSL_UTIL}
        void main(){
          vec4 c = textureLod(tSrc, vUv, 0.0);
          float k = max(textureLod(tCoc, vUv, 0.0).a, 0.0);
          float r = 0.8 + max(k, c.a * uLens.y * 0.5) * 0.24;
          float phi = skIgn(gl_FragCoord.xy + 17.0) * 6.2831853;
          vec4 s = c;
          for (int i = 0; i < 9; i++) s += textureLod(tSrc, vUv + skVogel(i, 9, phi) * r / uHalf, 0.0);
          gl_FragColor = s * 0.1;
        }`,
        { tSrc: this.src, tCoc: this.src2, uHalf: this.half, uLens: this.lens },
      ),
      comp: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform sampler2D tDof; uniform sampler2D tShaft; uniform vec2 uHalf; varying vec2 vUv;
        ${DEPTH}${GLSL_COC}
        void main(){
          vec3 c = max(textureLod(tSrc, vUv, 0.0).rgb, 0.0);
          vec2 o = 0.5 / uHalf;
          vec4 d = (textureLod(tDof, vUv + o * vec2(1.0, 1.0), 0.0) + textureLod(tDof, vUv + o * vec2(-1.0, 1.0), 0.0)
                  + textureLod(tDof, vUv + o * vec2(1.0, -1.0), 0.0) + textureLod(tDof, vUv + o * vec2(-1.0, -1.0), 0.0)) * 0.25;
          float k = cocPx(linZ(vUv));
          float far = smoothstep(0.8, 2.8, k);
          c = mix(c, d.rgb, far + d.a - far * d.a);
          #ifdef SHAFTS
            c += textureLod(tShaft, vUv, 0.0).rgb;
          #endif
          gl_FragColor = vec4(c, 1.0);
        }`,
        { tSrc: this.src, tDof: { value: this.rt.fill.texture }, tShaft: { value: this.rt.shaft2.texture }, uHalf: this.half, ...depthU },
        q.shaftSteps > 0 ? { SHAFTS: 1 } : {},
      ),
      down: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
        vec3 S(float x, float y){ return textureLod(tSrc, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
        float K(vec3 c){ return uFirst > 0.5 ? 1.0 / (1.0 + max(c.r, max(c.g, c.b))) : 1.0; }
        void main(){
          vec3 a = (S(-1.0,-1.0) + S(1.0,-1.0) + S(-1.0,1.0) + S(1.0,1.0)) * 0.25;
          vec3 b = (S(-2.0,-2.0) + S(0.0,-2.0) + S(-2.0,0.0) + S(0.0,0.0)) * 0.25;
          vec3 c = (S(2.0,-2.0) + S(0.0,-2.0) + S(2.0,0.0) + S(0.0,0.0)) * 0.25;
          vec3 d = (S(-2.0,2.0) + S(0.0,2.0) + S(-2.0,0.0) + S(0.0,0.0)) * 0.25;
          vec3 e = (S(2.0,2.0) + S(0.0,2.0) + S(2.0,0.0) + S(0.0,0.0)) * 0.25;
          float wa = 0.5 * K(a), wb = 0.125 * K(b), wc = 0.125 * K(c), wd = 0.125 * K(d), we = 0.125 * K(e);
          vec3 r = (a * wa + b * wb + c * wc + d * wd + e * we) / (wa + wb + wc + wd + we);
          if (uFirst > 0.5) {
            float l = max(r.r, max(r.g, r.b));
            r *= smoothstep(0.55, 2.6, l);
          }
          gl_FragColor = vec4(r, 1.0);
        }`,
        { tSrc: this.src, uTexel: this.texel, uFirst: this.first },
      ),
      up: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform sampler2D tCoc; uniform vec2 uTexel; varying vec2 vUv;
        vec3 S(float x, float y){ return textureLod(tSrc, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
        void main(){
          vec3 s = S(0.0,0.0) * 4.0 + (S(-1.0,0.0) + S(1.0,0.0) + S(0.0,-1.0) + S(0.0,1.0)) * 2.0 + S(-1.0,-1.0) + S(1.0,-1.0) + S(-1.0,1.0) + S(1.0,1.0);
          gl_FragColor = vec4(mix(textureLod(tCoc, vUv, 0.0).rgb, s / 16.0, 0.62), 1.0);
        }`,
        { tSrc: this.src, tCoc: this.src2, uTexel: this.texel },
      ),
      final: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform sampler2D tBloom; uniform vec2 uRes; uniform float uTime;
        uniform float uExposure, uContrast, uSat, uVig, uBloom, uFade; uniform vec3 uShadow, uHigh;
        varying vec2 vUv;
        ${GLSL_UTIL}
        // AgX (Troy Sobotka), Näherung wie in three.js/Filament
        const mat3 TO2020 = mat3(vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
        const mat3 FROM2020 = mat3(vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
        vec3 curve(vec3 x){ vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
        vec3 agx(vec3 c){
          const mat3 IN = mat3(vec3(0.856627153315983, 0.137318972929847, 0.11189821299995), vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903), vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
          const mat3 OUT = mat3(vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826), vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294), vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
          c = IN * (TO2020 * c);
          c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
          c = curve(c);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = pow(max(c, 0.0), vec3(uContrast));
          c = l + (c - l) * uSat;
          c = pow(max(OUT * c, 0.0), vec3(2.2));
          return clamp(FROM2020 * c, 0.0, 1.0);
        }
        void main(){
          vec2 q = vUv - 0.5;
          float r2 = dot(q, q);
          #ifdef FRINGE
            // Objektivfehler: am Rand laufen die Farben minimal auseinander
            vec2 o = q * r2 * 0.0065;
            vec3 c = vec3(textureLod(tSrc, vUv - o, 0.0).r, textureLod(tSrc, vUv, 0.0).g, textureLod(tSrc, vUv + o, 0.0).b);
          #else
            vec3 c = textureLod(tSrc, vUv, 0.0).rgb;
          #endif
          c = mix(c, textureLod(tBloom, vUv, 0.0).rgb, uBloom);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c *= mix(uShadow, uHigh, smoothstep(0.02, 0.9, l));
          float asp = uRes.x / uRes.y;
          vec2 vq = q * vec2(min(1.0, asp), min(1.0, 1.0 / asp)) * 1.0 + q * 0.35;
          c *= mix(1.0, smoothstep(1.05, 0.18, length(vq) * 1.15), uVig);
          c = agx(c * uExposure);
          vec3 s = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          float t = fract(uTime * 7.13) * 91.7;
          float g = skHash(gl_FragCoord.xy + t) + skHash(gl_FragCoord.xy * 1.31 + t + 7.0) - 1.0;
          float lum = dot(s, vec3(0.333));
          s += g * mix(0.026, 0.010, lum);
          gl_FragColor = vec4(s * uFade, 1.0);
        }`,
        {
          tSrc: { value: this.rt.hdr.texture }, tBloom: { value: this.ups[0].texture }, uRes: this.res, uTime: this.time,
          uExposure: { value: grade.exposure }, uContrast: { value: grade.contrast }, uSat: { value: grade.saturation },
          uVig: { value: grade.vignette }, uBloom: { value: grade.bloom }, uShadow: { value: grade.shadows }, uHigh: { value: grade.highlights },
          uFade: { value: 1 },
        },
        q.name === 'low' ? {} : { FRINGE: 1 },
      ),
      shaft: new FullscreenPass(
        /* glsl */ `
        uniform mat4 uInvVP; uniform vec3 uCam; uniform float uTime; uniform float uShaft; uniform vec3 uAirMin, uAirMax, uAir; varying vec2 vUv;
        ${GLSL_UTIL}${GLSL_LIGHT}${DEPTH}
        void main(){
          vec4 b = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
          vec3 ro = uCam, far = b.xyz / b.w;
          vec3 rd = normalize(far - ro);
          vec3 fw = normalize((uInvVP * vec4(0.0, 0.0, 1.0, 1.0)).xyz / (uInvVP * vec4(0.0, 0.0, 1.0, 1.0)).w - ro);
          // nur die staubige Luft im Gehäuse
          vec3 a = (uAirMin - ro) / rd, z = (uAirMax - ro) / rd, lo = min(a, z), hi = max(a, z);
          float t0 = max(0.0, max(lo.x, max(lo.y, lo.z)));
          float len = min(linZ(vUv) / max(dot(rd, fw), 0.2), min(hi.x, min(hi.y, hi.z))) - t0;
          float s = 0.0;
          if (len > 0.0) {
            float st = len / float(STEPS), j = skIgn(gl_FragCoord.xy);
            for (int i = 0; i < STEPS; i++) {
              vec3 p = ro + rd * (t0 + (float(i) + j) * st);
              vec3 c = (uKeyMat * vec4(p, 1.0)).xyz;
              if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) { s += st * 0.3 * uAir.y; continue; }
              float d = 0.75 + 0.25 * sin(p.x * 1.3 + uTime * 0.21) * sin(p.z * 1.1 - uTime * 0.17 + p.y);
              s += step(c.z - uKeyPar.y, textureLod(uKeyMap, c.xy, 0.0).r) * st * d * exp(-max(p.y - uAir.z, 0.0) * uAir.x);
            }
          }
          float mu = clamp(dot(rd, uKeyDir), 0.0, 1.0);
          float phase = 0.35 + 0.9 * mu * mu + 1.6 * pow(mu, 8.0);
          gl_FragColor = vec4(uKeyCol * s * phase * uShaft, 1.0);
        }`,
        { ...(shared as unknown as Record<string, THREE.IUniform>), uInvVP: this.invVP, uCam: this.cam, uShaft: { value: grade.shafts }, uAirMin: { value: air.min }, uAirMax: { value: air.max }, uAir: this.air, tDepth: this.depth, uClip: this.clip },
        { STEPS: Math.max(1, q.shaftSteps) },
      ),
      shaftBlur: new FullscreenPass(
        /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
        void main(){
          vec3 s = vec3(0.0);
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += textureLod(tSrc, vUv + (vec2(float(x), float(y)) - 1.5) * uTexel, 0.0).rgb;
          gl_FragColor = vec4(s / 16.0, 1.0);
        }`,
        { tSrc: { value: this.rt.shaft.texture }, uTexel: { value: new THREE.Vector2() } },
      ),
    };
  }

  setSize(w: number, h: number) {
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.res.value.set(w, h);
    this.scene.setSize(w, h);
    this.rt.hdr.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.half.value.set(hw, hh);
    this.rt.pre.setSize(hw, hh);
    this.rt.gather.setSize(hw, hh);
    this.rt.fill.setSize(hw, hh);
    const sw = Math.ceil(w / 4), sh = Math.ceil(h / 4);
    this.rt.shaft.setSize(sw, sh);
    this.rt.shaft2.setSize(sw, sh);
    (this.pass.shaftBlur.material.uniforms.uTexel.value as THREE.Vector2).set(1 / sw, 1 / sh);
    let a = hw, b = hh;
    this.mips.forEach((m, i) => {
      m.setSize(Math.max(2, a), Math.max(2, b));
      if (i < 4) this.ups[i].setSize(Math.max(2, a), Math.max(2, b));
      a = Math.ceil(a / 2);
      b = Math.ceil(b / 2);
    });
  }

  get size() {
    return this.res.value;
  }

  set fade(v: number) {
    this.pass.final.material.uniforms.uFade.value = v;
  }

  set exposure(v: number) {
    this.pass.final.material.uniforms.uExposure.value = v;
  }

  /** Übersetzt alle Shader der Bildkette im Hintergrund. */
  compile(): Promise<unknown>[] {
    const { final, shaft, shaftBlur, ...rest } = this.pass;
    const inner = this.q.shaftSteps > 0 ? [shaft, shaftBlur, ...Object.values(rest)] : Object.values(rest);
    return [...inner.map((p) => p.compile(this.renderer, this.rt.hdr)), final.compile(this.renderer, null)];
  }

  /**
   * Manche Grafiktreiber liefern zusammen mit Kantenglättung keine brauchbare Tiefe, dann wäre das
   * ganze Bild unscharf. Vergleicht einen Bildpunkt mit bekanntem Abstand (cm).
   */
  depthWorks(u: number, v: number, distance: number) {
    const probe = new FullscreenPass(
      /* glsl */ `${DEPTH} uniform vec3 uAt; void main(){ gl_FragColor = vec4(step(abs(linZ(uAt.xy) - uAt.z), 2.0)); }`,
      { tDepth: this.depth, uClip: this.clip, uAt: { value: new THREE.Vector3(u, v, distance) } },
    );
    const rt = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }), px = new Uint8Array(4);
    probe.render(this.renderer, rt);
    this.renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
    this.renderer.setRenderTarget(null);
    probe.dispose();
    rt.dispose();
    return px[0] > 127;
  }

  /** Ohne Kantenglättung schreibt die Grafikkarte die Tiefe direkt in die Textur. */
  dropMsaa() {
    this.scene.samples = 0;
    this.scene.dispose();
  }

  /** Alles nach dem eigentlichen Szenenbild. `overlay` wird ins scharfe HDR-Bild gezeichnet. */
  finish(camera: THREE.PerspectiveCamera, overlay: THREE.Scene | null, target: THREE.WebGLRenderTarget | null = null) {
    const { renderer: r, rt, pass } = this;
    this.clip.value.set(camera.near, camera.far);
    this.src.value = this.scene.texture;
    pass.pre.render(r, rt.pre);
    this.src.value = rt.pre.texture;
    pass.gather.render(r, rt.gather);
    this.src.value = rt.gather.texture;
    this.src2.value = rt.pre.texture;
    pass.fill.render(r, rt.fill);
    if (this.q.shaftSteps > 0) {
      this.invVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      (pass.shaft.material.uniforms.uShaft as THREE.IUniform<number>).value = this.grade.shafts;
      this.cam.value.setFromMatrixPosition(camera.matrixWorld);
      pass.shaft.render(r, rt.shaft);
      pass.shaftBlur.render(r, rt.shaft2);
    }
    this.src.value = this.scene.texture;
    pass.comp.render(r, rt.hdr);
    if (overlay) {
      const keep = r.autoClear;
      r.autoClear = false;
      r.setRenderTarget(rt.hdr);
      r.render(overlay, camera);
      r.autoClear = keep;
    }
    // Glanz
    let from: THREE.WebGLRenderTarget = rt.hdr;
    this.mips.forEach((m, i) => {
      this.src.value = from.texture;
      this.texel.value.set(1 / from.width, 1 / from.height);
      this.first.value = i === 0 ? 1 : 0;
      pass.down.render(r, m);
      from = m;
    });
    for (let i = 3; i >= 0; i--) {
      this.src.value = from.texture;
      this.src2.value = this.mips[i].texture;
      this.texel.value.set(1 / from.width, 1 / from.height);
      pass.up.render(r, this.ups[i]);
      from = this.ups[i];
    }
    pass.final.render(r, target);
  }

  dispose() {
    this.scene.depthTexture?.dispose();
    this.scene.dispose();
    for (const t of Object.values(this.rt)) t.dispose();
    for (const t of [...this.mips, ...this.ups]) t.dispose();
    for (const p of Object.values(this.pass)) p.dispose();
  }
}
