import * as THREE from 'three';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_UTIL } from './glsl';
import type { Shared } from './shared';

/**
 * Klares Glas/Acryl ohne eigenen Render-Durchgang: Spiegelung nach Fresnel,
 * Glanz des Hauptlichts, leichte Tönung und Staubfilm. Deckkraft folgt der Helligkeit.
 */
export function makeGlassMaterial(shared: Shared, o: { tint: THREE.Color; density?: number; grime?: { value: number }; side?: THREE.Side }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...(shared as unknown as Record<string, THREE.IUniform>),
      uTint: { value: o.tint },
      uDensity: { value: o.density ?? 0.1 },
      uGrime: o.grime ?? { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vO;
      void main(){
        vO = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vO;
      uniform vec3 uTint; uniform float uDensity; uniform float uGrime;
      ${GLSL_UTIL}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float nv = clamp(dot(n, V), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
        vec3 R = reflect(-V, n);
        float sh = keyShadow1(vW + n * 0.02);
        vec3 refl = textureLod(uEnv, R, 0.6).rgb * uEnvGain * mix(0.35, 1.0, skyAt(vW));
        vec3 H = normalize(V + uKeyDir);
        float nh = clamp(dot(n, H), 0.0, 1.0);
        vec3 spec = uKeyCol * sh * pow(nh, 900.0) * 26.0;
        // Kante wirkt dichter: Weg durchs Material ist länger
        float edge = pow(1.0 - nv, 2.2);
        float body = uDensity * (0.35 + 1.9 * edge);
        vec3 inner = uTint * (uKeyCol * sh * 0.22 + envDiffuse(n) * 0.9 + glowLight(vW, n, 1.0) * 0.5);
        vec4 f = texture2D(uFelt, vO.xz * 0.8 + vO.y * vec2(0.7, 0.4));
        float film = smoothstep(0.2, 0.9, uGrime + f.r * 0.25) * 0.5;
        vec3 col = refl * F + spec + inner * body;
        float a = clamp(F * 0.65 + body + dot(spec, vec3(0.2)), 0.0, 1.0);
        col = mix(col, vec3(0.30, 0.28, 0.26) * (uKeyCol * sh * 0.5 + envDiffuse(n)), film);
        a = mix(a, 1.0, film * 0.7);
        gl_FragColor = vec4(min(col, vec3(20.0)), a);
      }`,
    transparent: true,
    depthWrite: false,
    side: o.side ?? THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation,
  });
}
