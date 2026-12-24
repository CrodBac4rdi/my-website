import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { clamp, lerp, smoothstep } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_PEEK, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { Collider, Heightfield } from '../world/heightfield';

/**
 * Der dicke Staubfilz: viele dünne Schichten übereinander, jede zeigt nur die
 * Fasern, die bis in ihre Höhe reichen. Die Schichten folgen der Staubkarte,
 * darum entsteht die Saugspur als echte Vertiefung.
 */
export function makeDustShells(shared: Shared, field: Heightfield, colliders: readonly Collider[], q: Quality, outer: number): THREE.Mesh {
  const pos: number[] = [];
  const info: number[] = [];
  const idx: number[] = [];
  const vert = (x: number, z: number, base: number, edge: number) => {
    pos.push(x, 0, z);
    info.push(base, edge);
    return pos.length / 3 - 1;
  };
  // Boden
  const { rect } = field;
  const c = q.shellCell;
  const nx = Math.round((rect.x1 - rect.x0) / c), nz = Math.round((rect.z1 - rect.z0) / c);
  const base = pos.length / 3;
  // Kleinteile heben die Decke auch neben sich an, sonst stechen ihre Ecken durch
  const lifted = (x: number, z: number) => {
    let h = Math.min(field.h[field.index(x, z)], 0.16);
    for (const dx of [-0.05, 0, 0.05])
      for (const dz of [-0.05, 0, 0.05]) {
        const n = field.h[field.index(x + dx, z + dz)];
        if (n < 0.17) h = Math.max(h, n);
      }
    return h;
  };
  // Zur Platinenkante hin wird der Staub dünner. Der hohe Wall im Umland braucht dafür einen langen Hang
  const rim = (x: number, z: number) => {
    const gap = Math.min(rect.x1 - x, rect.z1 - z), short = smoothstep(0, 0.12, gap);
    return lerp(short, smoothstep(0, 1.5, gap), smoothstep(0, 0.9, Math.max(rect.x0 - x, rect.z0 - z)));
  };
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = rect.x0 + (i / nx) * (rect.x1 - rect.x0), z = rect.z0 + (j / nz) * (rect.z1 - rect.z0);
      vert(x, z, -1 - lifted(x, z), rim(x, z));
    }
  const tall = (x: number, z: number) => field.at(clamp(x, rect.x0, rect.x1), clamp(z, rect.z0, rect.z1)) > 0.22;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = rect.x0 + (i / nx) * (rect.x1 - rect.x0), z = rect.z0 + (j / nz) * (rect.z1 - rect.z0);
      if (tall(x, z) && tall(x + c, z) && tall(x, z + c) && tall(x + c, z + c)) continue;
      const a = base + j * (nx + 1) + i;
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  // Umland außerhalb der Karte: am Spielfeldrand fein, dahinter unscharf und grob
  if (outer > 0) {
    const patch = (x0: number, z0: number, x1: number, z1: number, step: number) => {
      const n = Math.max(1, Math.round((x1 - x0) / step)), m = Math.max(1, Math.round((z1 - z0) / step));
      const b = pos.length / 3;
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const x = x0 + (i / n) * (x1 - x0), z = z0 + (j / m) * (z1 - z0);
          vert(x, z, -1, rim(x, z));
        }
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = b + j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
    };
    const near = 3, fine = c * 1.4;
    patch(rect.x0 - outer, rect.z0 - outer, rect.x1, rect.z0 - near, 0.5);
    patch(rect.x0 - outer, rect.z0 - near, rect.x0 - near, rect.z1, 0.5);
    patch(rect.x0 - near, rect.z0 - near, rect.x1, rect.z0, fine);
    patch(rect.x0 - near, rect.z0, rect.x0, rect.z1, fine);
  }
  // Oberseiten der Bauteile
  for (const k of colliders) {
    if (!k.cap) continue;
    const cos = Math.cos(k.rot), sin = Math.sin(k.rot);
    const world = (lx: number, lz: number) => [k.x + lx * cos + lz * sin, k.z - lx * sin + lz * cos] as const;
    if (k.kind === 'cyl') {
      const r = k.w / 2;
      const rings = Math.max(2, Math.ceil(r / (c * 0.9))), seg = Math.max(12, Math.round((r * 6.28) / (c * 1.4)));
      const b = vert(k.x, k.z, k.y1, 1);
      for (let j = 1; j <= rings; j++)
        for (let s = 0; s < seg; s++) {
          const rr = (r * j) / rings, a = (s / seg) * Math.PI * 2;
          const [x, z] = world(Math.cos(a) * rr, Math.sin(a) * rr);
          vert(x, z, k.y1, smoothstep(0, 0.09, r - rr));
        }
      for (let s = 0; s < seg; s++) idx.push(b, b + 1 + ((s + 1) % seg), b + 1 + s);
      for (let j = 1; j < rings; j++)
        for (let s = 0; s < seg; s++) {
          const a = b + 1 + (j - 1) * seg + s, d = b + 1 + (j - 1) * seg + ((s + 1) % seg);
          idx.push(a, d, a + seg, d, d + seg, a + seg);
        }
    } else {
      const n = Math.max(2, Math.ceil(k.w / (c * 1.1))), m = Math.max(2, Math.ceil(k.d / (c * 1.1)));
      const b = pos.length / 3;
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const lx = (i / n - 0.5) * k.w, lz = (j / m - 0.5) * k.d;
          const [x, z] = world(lx, lz);
          const y = k.kind === 'ramp' ? k.y0 + (k.y1 - k.y0) * (0.5 - lz / k.d) : k.y1;
          // Abstand zum (runden) Rand
          const qx = Math.abs(lx) - (k.w / 2 - k.round), qz = Math.abs(lz) - (k.d / 2 - k.round);
          const sd = k.round - Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - Math.min(Math.max(qx, qz), 0);
          vert(x, z, y, smoothstep(0, 0.09, sd));
        }
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = b + j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2));
  g.setIndex(idx);
  // oberste Schicht zuerst: verdeckte Fragmente darunter fallen früh weg
  g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: q.shells }, (_, i) => 1 - (i + 0.5) / q.shells)), 1));
  g.instanceCount = q.shells;

  const mat = new THREE.ShaderMaterial({
    uniforms: shared as unknown as Record<string, THREE.IUniform>,
    vertexShader: /* glsl */ `
      attribute vec2 aInfo; attribute float aLayer;
      varying vec3 vZ; varying vec3 vW; varying float vL; varying float vBase; varying float vEdge; varying float vD; varying vec2 vSl;
      ${GLSL_UTIL}${GLSL_DUST}
      float topAt(vec2 p, float base){ vec3 s = dustState(p); return (base < 0.0 ? min(s.z, 0.16) : 0.0) + dustDepth(s, p); }
      void main(){
        vec2 p = position.xz;
        vec3 st = dustState(p);
        float base = aInfo.x < 0.0 ? -1.0 - aInfo.x : aInfo.x;
        float D = dustDepth(st, p) * aInfo.y;
        const float E = 0.07;
        vSl = vec2(topAt(p + vec2(E, 0.0), aInfo.x) - topAt(p - vec2(E, 0.0), aInfo.x), topAt(p + vec2(0.0, E), aInfo.x) - topAt(p - vec2(0.0, E), aInfo.x)) / (2.0 * E);
        vec2 toN = uNoz.xz - p;
        float dn = length(toN) + 1e-3;
        float pull = uNoz.w * smoothstep(uNozR * 2.4, uNozR * 0.5, dn);
        vec3 z = vec3(p.x, base + 0.002 + D * aLayer * (1.0 + pull * 0.5), p.y);
        z.xz += toN / dn * pull * aLayer * 0.06;
        vZ = z; vL = aLayer; vBase = aInfo.x; vEdge = aInfo.y; vD = D;
        vec4 w = modelMatrix * vec4(z, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vZ; varying vec3 vW; varying float vL; varying float vBase; varying float vEdge; varying float vD; varying vec2 vSl;
      uniform float uTime;
      ${GLSL_UTIL}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_PEEK}
      const float FS = 0.56;
      void main(){
        vec3 st = dustState(vZ.xz);
        float m = st.x;
        if (m < 0.05 || vD < 0.006 || (vBase < 0.0 ? st.z > 0.24 : abs(st.z - vBase) > 0.09)) discard;
        // Staub auf ausgeschnittenen Bauteilen verschwindet mit; der Boden bleibt
        if (uPeekA.w > 0.0 && vBase > 0.0) { vec2 hole = peek(vW); if (max(hole.x, hole.y) < skIgn(gl_FragCoord.xy)) discard; }
        // Sog: Faserspitzen lehnen sich flatternd zur Düse
        vec2 toN = uNoz.xz - vZ.xz;
        float dn = length(toN) + 1e-3;
        float pull = uNoz.w * smoothstep(uNozR * 3.0, uNozR * 0.5, dn);
        float flut = 0.5 + 0.5 * sin(uTime * 53.0 + vZ.x * 37.0 + vZ.z * 29.0);
        vec2 lean = toN / dn * pull * (0.05 + 0.05 * flut) + vec2(0.012, -0.008);
        vec2 q = vZ.xz - lean * vL;
        vec4 f = texture2D(uFelt, q * FS);
        vec4 g = texture2D(uFelt, q.yx * FS * 1.63 + 0.37);
        bool second = g.r * 0.93 > f.r;
        float fh = second ? g.r * 0.93 : f.r;
        // nach oben hin immer weniger Fasern: flauschig statt glatt gebügelt
        fh = fh * fh * 0.72 + fh * 0.30;
        // Rand der Saugspur reißt in Büscheln ab
        float tear = smoothstep(0.04, 0.46, m + (f.a - 0.5) * 0.34);
        float keep = fh * tear;
        float l = vL;
        if (keep < l * 0.92 + 0.035) discard;
        vec4 n1 = texture2D(uFeltN, q * FS), n2 = texture2D(uFeltN, q.yx * FS * 1.63 + 0.37), nt = second ? n2 : n1;
        vec2 nxz = (nt.rg - 0.5) * 2.0;
        if (second) nxz = nxz.yx;
        // Fasern + Hügel der Staubdecke
        vec2 hill = clamp(vSl, vec2(-1.6), vec2(1.6));
        vec3 n = normalize(vec3(nxz.x * 0.8 - hill.x * 0.9, 0.8, nxz.y * 0.8 - hill.y * 0.9));
        // Selbstschatten im Filz
        vec3 L = uKeyDir;
        float occ = texture2D(uFelt, (q + L.xz * 0.025) * FS).r; occ = (occ * occ * 0.72 + occ * 0.30) * tear;
        float self = 1.0 - 0.62 * smoothstep(0.02, 0.4, occ - l);
        float deep = mix(0.30, 1.0, pow(clamp(l / max(tear * 0.92, 0.2), 0.0, 1.0), 0.8)) * mix(0.70, 1.0, nt.b);
        float shade = second ? g.g : f.g;
        vec3 alb = dustAlbedo(vZ.xz, shade);
        // einzelne dunkle Haare, helle und farbige Textilfasern
        alb = mix(alb, vec3(0.035, 0.030, 0.028), smoothstep(0.16, 0.09, shade) * 0.85);
        alb = mix(alb, vec3(0.62, 0.60, 0.56), smoothstep(0.84, 0.92, shade));
        float speck = max(f.b, g.b);
        alb = mix(alb, speck > 0.55 ? vec3(0.66, 0.60, 0.50) : vec3(0.10, 0.075, 0.055), smoothstep(0.18, 0.34, speck) * 0.75);
        float phi = skIgn(gl_FragCoord.xy) * 6.2831853;
        float sh = keyShadow(vW, 3.0, phi);
        vec3 V = normalize(cameraPosition - vW);
        float nl = clamp((dot(n, L) + 0.35) / 1.35, 0.0, 1.0);
        float back = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0) * l;
        // Filz ist lichtdurchlässig: in Ecken grau statt schwarz
        float ao = 0.22 + 0.78 * skyAt(vZ + vec3(0.0, 0.03, 0.0));
        vec3 col = alb * (uKeyCol * sh * self * (nl * mix(0.45, 1.0, deep) + back * 1.1)
                 + envDiffuse(n) * ao * deep * 1.15
                 + glowLight(vW, n, 0.5) * deep);
        gl_FragColor = vec4(min(col, vec3(20.0)), 1.0);
      }`,
  });
  mat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.name = 'Staubfilz';
  return mesh;
}
