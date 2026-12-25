import * as THREE from 'three';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_ROOM, GLSL_SPACE, GLSL_UTIL } from './glsl';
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
      ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_ROOM}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
        float nv = clamp(dot(n, V), 0.0, 1.0);
        float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
        vec3 R = reflect(-V, n);
        float sh = keyShadow1(vW + n * 0.02);
        vec3 refl = textureLod(uEnv, R, 0.6).rgb * uEnvGain * mix(0.35, 1.0, skyAt(toMap(vW)));
        vec4 room = roomAt(vW);
        vec3 H = normalize(V + uKeyDir);
        float nh = clamp(dot(n, H), 0.0, 1.0);
        vec3 spec = uKeyCol * sh * pow(nh, 900.0) * 26.0;
        // Kante wirkt dichter: Weg durchs Material ist länger
        float edge = pow(1.0 - nv, 2.2);
        float body = uDensity * (0.35 + 1.9 * edge);
        vec3 inner = uTint * (uKeyCol * sh * 0.22 + envDiffuse(n) * 0.9 * room.a + glowLight(vW, n, 1.0) * 0.5 + room.rgb * 0.6);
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

/** Große Seitenscheibe, nur von außen zu sehen: Fensterspiegelung, leichte Tönung, Staub in den Ecken. */
export function makePaneMaterial(shared: Shared, fade: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), uFade: fade },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec2 vO; varying float vC; uniform mat4 uHome;
      void main(){ vUv = uv; vO = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = (uHome * w).x; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec2 vO; varying float vC;
      uniform float uFade; uniform float uVeil[8];
      ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_LIGHT}
      void main(){
        vec3 V = normalize(cameraPosition - vW), n = normalize(vN);
        float nv = abs(dot(n, V));
        float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
        vec3 refl = textureLod(uEnv, reflect(-V, n), 0.3).rgb * uEnvGain;
        vec2 e = min(vUv, 1.0 - vUv);
        float dirt = vC < uWipe ? 1.0 : uVeil[7];
        vec4 f = texture2D(uFelt, vO * 0.05), g = texture2D(uFelt, vO * 0.31);
        // Staub sammelt sich unten und am Rand, dazwischen Wischspuren. Auf einer liegenden Platte liegt er überall.
        float lying = smoothstep(0.6, 0.95, abs(n.y));
        float film = dirt * (0.05 + mix(0.16 * smoothstep(0.35, 0.0, vUv.y), 0.3 * smoothstep(0.25, 0.75, f.r), lying) + 0.12 * smoothstep(0.07, 0.0, min(e.x, e.y))) * (0.5 + f.a) * (0.6 + 0.8 * g.r);
        vec3 col = refl * F + vec3(0.32, 0.30, 0.28) * film * (uKeyCol * 0.5 + envDiffuse(n) * 1.4);
        gl_FragColor = vec4(min(col, vec3(12.0)), clamp(0.06 + F * 0.6 + film, 0.0, 1.0)) * uFade;
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
}
