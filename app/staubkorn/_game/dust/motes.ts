import * as THREE from 'three';
import { makeRng } from '../core/math';
import { GLSL_DUST, GLSL_LIGHT, GLSL_ROOM, GLSL_SPACE, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

/** Unschärfekreis in Pixeln (Radius); dieselbe Formel nutzt die Tiefenschärfe. */
export const GLSL_COC = /* glsl */ `
uniform vec4 uLens; // Fokusabstand, maximale Unschärfe (px), scharfer Bereich, Vordergrund-Faktor
float cocPx(float d){
  float c = 1.0 - uLens.x / max(d, 0.05);
  float a = max(0.0, abs(c) - uLens.z);
  return c > 0.0 ? min(a * uLens.y, uLens.y) : -min(a * uLens.y * uLens.w, uLens.y);
}
`;

/**
 * Schwebeteilchen. Werden nach der Tiefenschärfe gezeichnet und bringen ihren
 * eigenen Unschärfekreis mit: scharfe Punkte im Fokus, große weiche Scheiben davor.
 */
export class Motes {
  readonly scene = new THREE.Scene();
  private readonly mesh: THREE.Points;
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(shared: Shared, count: number, lens: { value: THREE.Vector4 }, depth: { value: THREE.Texture | null }) {
    const rng = makeRng(31);
    const p = new Float32Array(count * 3), s = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      p[i * 3] = rng();
      p[i * 3 + 1] = rng();
      p[i * 3 + 2] = rng();
      s[i * 4] = rng();
      // viele winzige, wenige größere Flöckchen
      s[i * 4 + 1] = 0.0035 + 0.011 * Math.pow(rng(), 3.2);
      s[i * 4 + 2] = rng() * 6.28;
      s[i * 4 + 3] = rng();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 4));
    this.uniforms = {
      ...(shared as unknown as Record<string, THREE.IUniform>),
      uLens: lens,
      tDepth: depth,
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(15, 5.5, 14) },
      uRes: { value: new THREE.Vector2(1, 1) },
      uClip: { value: new THREE.Vector2(0.1, 100) },
      uGain: { value: 1 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime; uniform float uPx; uniform vec3 uCenter; uniform vec3 uBox; uniform float uGain;
        varying vec4 vCol; varying float vDist; varying float vSoft;
        ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_COC}
        void main(){
          float t = uTime;
          vec3 drift = vec3(0.10, -0.035, -0.06) * t * (0.5 + aSeed.x);
          drift += vec3(sin(t * 0.31 + aSeed.z), 0.6 * sin(t * 0.43 + aSeed.z * 2.0), cos(t * 0.27 + aSeed.z * 3.0)) * 0.35;
          // Luftstrom der Lüfter reißt sie mit
          drift.x -= uWind.w * (0.45 + 0.8 * aSeed.x);
          vec3 o = position * uBox + drift;
          vec3 z = uCenter + mod(o - uCenter, uBox) - uBox * vec3(0.5, 0.12, 0.62);
          // Sog zieht Schwebstaub mit
          vec3 d = toWorld(uNoz.xyz) - z; float dl = length(d) + 1e-3;
          z += d / dl * uNoz.w * smoothstep(1.7, 0.2, dl) * min(dl, 0.8) * (0.5 + 0.5 * sin(t * 6.0 + aSeed.z * 9.0));
          vec4 w = modelMatrix * vec4(z, 1.0);
          vec4 v = viewMatrix * w;
          vDist = -v.z;
          vec3 V = normalize(cameraPosition - w.xyz);
          float mu = clamp(dot(-V, uKeyDir), 0.0, 1.0);
          float phase = 0.10 + 0.55 * pow(mu, 2.0) + 2.4 * pow(mu, 10.0);
          float sh = keyShadow1(w.xyz);
          float tw = 0.65 + 0.35 * sin(t * (0.8 + 2.0 * aSeed.w) + aSeed.z * 4.0);
          vec4 room = roomAt(w.xyz);
          vec3 c = uKeyCol * sh * phase * tw + glowLight(w.xyz, V, 0.9) * 0.6 + envDiffuse(vec3(0.0, 1.0, 0.0)) * 0.10 * room.a + room.rgb * 0.45 * tw;
          float px = vDist * uPx;
          float core = max(aSeed.y / px, 0.55);
          float coc = abs(cocPx(vDist));
          float r = core + coc;
          float cover = min(1.0, aSeed.y / px / 0.55);
          // Energie verteilt sich auf den Unschärfekreis
          float a = cover * cover * (core * core) / (r * r);
          vSoft = coc / r;
          float edge = smoothstep(0.35, 0.9, vDist) * step(0.0, z.y);
          vCol = vec4(c * uGain * 1.9, min(1.0, a * 2.6) * edge);
          gl_Position = projectionMatrix * v;
          gl_PointSize = min(r * 2.0 + 1.0, 220.0);
          if (vCol.a < 0.0016) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDepth; uniform vec2 uRes; uniform vec2 uClip;
        varying vec4 vCol; varying float vDist; varying float vSoft;
        void main(){
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r = length(p);
          float disc = 1.0 - smoothstep(0.82, 1.0, r);
          float dotp = exp(-r * r * 3.0) * 1.4;
          // Unschärfekreis mit leicht hellerem Rand wie bei echten Objektiven
          float bok = disc * (0.78 + 0.35 * r * r);
          float m = mix(dotp * disc, bok, smoothstep(0.35, 0.75, vSoft));
          float dz = texture2D(tDepth, gl_FragCoord.xy / uRes).r;
          float lin = uClip.x * uClip.y / (uClip.y - dz * (uClip.y - uClip.x));
          m *= smoothstep(-0.02, 0.10, lin - vDist);
          gl_FragColor = vec4(min(vCol.rgb, vec3(24.0)) * vCol.a * m, 0.0);
        }`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    });
    this.mesh = new THREE.Points(g, mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
