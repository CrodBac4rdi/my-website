import * as THREE from 'three';
import { GLSL_DUST, GLSL_LIGHT, GLSL_ROOM, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

/**
 * Eingesaugter Staub hinter Glas: gepresster Filz in Schichten, wie im Beutel
 * eines Staubsaugers. Einheitszylinder (Radius 1, Höhe 0..1), Größe über `scale`;
 * die Textur rechnet in Zentimetern und streckt sich beim Füllen nicht mit.
 */
export class JarFill {
  readonly mesh: THREE.Mesh;

  constructor(shared: Shared, seed: number) {
    const N = 48, rows = 10, rings = 7;
    const pos: number[] = [], idx: number[] = [];
    const lump = (a: number, r: number) => 0.035 * Math.sin(a * 2 + seed) * r + 0.022 * Math.sin(a * 5 - seed * 2) * r + 0.03 * Math.sin(a * 3 + r * 7 + seed) + 0.02 * Math.sin(a * 9 + r * 4);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, y = j / rows;
        pos.push(Math.cos(a), y + (y > 0 ? lump(a, 1) * y * y : 0), Math.sin(a));
      }
    const top = pos.length / 3;
    for (let j = 0; j <= rings; j++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, r = 1 - j / rings;
        pos.push(Math.cos(a) * r, 1 + lump(a, r), Math.sin(a) * r);
      }
    const strip = (base: number, count: number) => {
      for (let j = 0; j < count; j++)
        for (let i = 0; i < N; i++) {
          const a = base + j * (N + 1) + i, b = a + N + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    };
    strip(0, rows);
    strip(top, rings);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), uSeed: { value: seed } },
      vertexShader: /* glsl */ `
        varying vec3 vP; varying vec3 vW; varying vec3 vR; varying float vTop;
        void main(){
          vec3 s = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
          vP = position * s;
          vTop = step(0.999, position.y) * step(length(position.xz), 0.999);
          vR = mat3(modelMatrix) * (vec3(position.x, 0.0, position.z) / s);
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vP; varying vec3 vW; varying vec3 vR; varying float vTop; uniform float uSeed;
        ${GLSL_UTIL}${GLSL_DUST}${GLSL_LIGHT}${GLSL_ROOM}
        void main(){
          vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
          float up = smoothstep(0.55, 0.9, abs(N.y));
          vec2 q = mix(vec2(atan(vP.z, vP.x) * length(vP.xz), vP.y), vP.xz, step(0.5, up)) + uSeed;
          vec4 f = texture2D(uFelt, q * vec2(0.62, 0.95)), g = texture2D(uFelt, q.yx * 1.45 + 0.4);
          float lay = vP.y * 5.2 + (texture2D(uFelt, q * vec2(0.16, 0.5)).a - 0.5) * 2.6;
          float band = fract(sin(floor(lay) * 12.9898 + uSeed) * 43758.5453);
          float seam = smoothstep(0.16, 0.0, abs(fract(lay) - 0.5) - 0.36);
          float h = max(f.r, g.r * 0.9);
          vec3 alb = dustAlbedo(q * 2.3, mix(f.g, g.g, 0.4)) * mix(0.72, 1.12, band) * (0.55 + 0.75 * h);
          alb = mix(alb, vec3(0.05, 0.043, 0.04), smoothstep(0.16, 0.09, f.g) * 0.8);
          alb = mix(alb, max(f.b, g.b) > 0.55 ? vec3(0.45, 0.10, 0.08) : vec3(0.10, 0.13, 0.22), smoothstep(0.2, 0.36, max(f.b, g.b)) * 0.7);
          vec2 t = (texture2D(uFeltN, q * vec2(0.62, 0.95)).rg - 0.5) * 1.5;
          vec3 R = normalize(vR), S = normalize(vec3(-R.z, 0.0, R.x));
          vec3 n = normalize(mix(R + S * t.x + vec3(0.0, t.y, 0.0), vec3(t.x, 1.0, t.y), up));
          float sh = keyShadow(vW, 4.0, skIgn(gl_FragCoord.xy) * 6.2831853);
          // lockerer Staub streut Licht durch: auch die abgewandte Seite bleibt lesbar
          float nl = clamp((dot(n, uKeyDir) + 0.3) / 1.3, 0.0, 1.0) * sh + 0.16 * (1.0 - 0.4 * abs(dot(n, uKeyDir)));
          vec4 room = roomAt(vW + n * 0.4);
          vec3 c = alb * (uKeyCol * nl + envDiffuse(n) * 1.25 * room.a + glowLight(vW, n, 0.5) + room.rgb) * mix(1.0, 0.62, seam * (1.0 - up));
          gl_FragColor = vec4(min(c, vec3(16.0)), 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'Staub im Glas';
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
