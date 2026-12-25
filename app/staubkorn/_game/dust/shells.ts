import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { smoothstep } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_PEEK, GLSL_ROOM, GLSL_SPACE, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { Collider } from '../world/heightfield';
import type { Levels } from '../world/levels';
import { TILE, type DustField } from './dustField';

interface Tile {
  mesh: THREE.Mesh;
  /** dieselben Punkte mit vielen, einigen und wenigen Schichten */
  lods: THREE.InstancedBufferGeometry[];
  at: THREE.Vector3;
  index: number;
}

/**
 * Der dicke Staubfilz: viele dünne Schichten übereinander, jede zeigt nur die
 * Fasern, die bis in ihre Höhe reichen. Die Schichten folgen der Staubkarte,
 * darum entsteht die Saugspur als echte Vertiefung. In Kacheln zerlegt: Was
 * nicht im Bild oder schon blank ist, wird gar nicht erst gezeichnet.
 */
export class Felt {
  readonly group = new THREE.Group();
  private readonly tiles: Tile[] = [];
  private readonly material: THREE.ShaderMaterial;
  private readonly layers: THREE.InstancedBufferAttribute[];
  /** 1 = volle Schichtzahl, kleiner auf schwachen Geräten */
  thin = 1;

  constructor(shared: Shared, private readonly dust: DustField, levels: Levels, colliders: readonly Collider[], q: Quality) {
    const { pos, info, idx } = grid(dust, colliders, q.shellCell);
    this.material = feltMaterial(shared);
    this.layers = [q.shells, Math.max(5, Math.round(q.shells * 0.6)), Math.max(4, Math.round(q.shells * 0.36))].map(
      // oberste Schicht zuerst: verdeckte Fragmente darunter fallen früh weg
      (n) => new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => 1 - (i + 0.5) / n)), 1),
    );
    const { rect } = dust.field, parts = new Map<number, number[]>();
    for (let i = 0; i < idx.length; i += 3) {
      let x = 0, z = 0;
      for (let c = 0; c < 3; c++) {
        x += pos[idx[i + c] * 2] / 3;
        z += pos[idx[i + c] * 2 + 1] / 3;
      }
      const t = Math.floor((z - rect.z0) / TILE) * dust.tilesX + Math.floor((x - rect.x0) / TILE);
      let list = parts.get(t);
      if (!list) parts.set(t, (list = []));
      list.push(idx[i], idx[i + 1], idx[i + 2]);
    }
    for (const [index, list] of parts) {
      const map = new Map<number, number>(), p: number[] = [], a: number[] = [];
      const ix = list.map((v) => {
        let n = map.get(v);
        if (n === undefined) {
          map.set(v, (n = map.size));
          p.push(pos[v * 2], 0, pos[v * 2 + 1]);
          a.push(info[v * 2], info[v * 2 + 1]);
        }
        return n;
      });
      const position = new THREE.Float32BufferAttribute(p, 3), aInfo = new THREE.Float32BufferAttribute(a, 2), order = new THREE.BufferAttribute(new Uint16Array(ix), 1);
      const at = levels.toWorld(new THREE.Vector3(rect.x0 + ((index % dust.tilesX) + 0.5) * TILE, 0.6, rect.z0 + (Math.floor(index / dust.tilesX) + 0.5) * TILE));
      const lods = this.layers.map((layer) => {
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', position);
        g.setAttribute('aInfo', aInfo);
        g.setAttribute('aLayer', layer);
        g.setIndex(order);
        g.instanceCount = layer.count;
        g.boundingSphere = new THREE.Sphere(at, TILE * 0.72 + 1);
        return g;
      });
      const mesh = new THREE.Mesh(lods[0], this.material);
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 2;
      mesh.name = 'Staubfilz';
      this.group.add(mesh);
      this.tiles.push({ mesh, lods, at, index });
    }
  }

  /** `all`: auch blanke Kacheln zeichnen (Vorher-Bild) */
  update(eye: THREE.Vector3, all: boolean) {
    for (const t of this.tiles) {
      t.mesh.visible = all || this.dust.tileMass[t.index] > 0.5;
      if (!t.mesh.visible) continue;
      const d = t.at.distanceTo(eye) / this.thin;
      t.mesh.geometry = t.lods[d < 12 ? 0 : d < 22 ? 1 : 2];
    }
  }

  dispose() {
    for (const t of this.tiles) for (const g of t.lods) g.dispose();
    this.material.dispose();
  }
}

/** Punktnetz über Boden und Bauteil-Oberseiten. `info`: Höhe der Unterlage (Boden negativ), Randabfall */
function grid(dust: DustField, colliders: readonly Collider[], c: number) {
  const { field } = dust, { rect } = field;
  const pos: number[] = [], info: number[] = [], idx: number[] = [];
  const vert = (x: number, z: number, base: number, edge: number) => {
    pos.push(x, z);
    info.push(base, edge);
    return pos.length / 2 - 1;
  };
  const nx = Math.round((rect.x1 - rect.x0) / c), nz = Math.round((rect.z1 - rect.z0) / c);
  const X = (i: number) => rect.x0 + (i / nx) * (rect.x1 - rect.x0), Z = (j: number) => rect.z0 + (j / nz) * (rect.z1 - rect.z0);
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
  // Boden: nur dort, wo Staub liegen kann und nichts Hohes steht
  const open = (i: number, j: number) => {
    const k = field.index(X(i), Z(j));
    return field.dusty[k] > 0 && field.h[k] <= 0.22;
  };
  const row = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const corner = (i: number, j: number) => {
    const k = j * (nx + 1) + i;
    if (row[k] < 0) row[k] = vert(X(i), Z(j), -1 - lifted(X(i), Z(j)), 1);
    return row[k];
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      if (!open(i, j) && !open(i + 1, j) && !open(i, j + 1) && !open(i + 1, j + 1)) continue;
      const a = corner(i, j), b = corner(i + 1, j), d = corner(i, j + 1), e = corner(i + 1, j + 1);
      idx.push(a, d, b, b, d, e);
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
      const b = pos.length / 2;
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
  return { pos, info, idx };
}

function feltMaterial(shared: Shared) {
  return new THREE.ShaderMaterial({
    uniforms: shared as unknown as Record<string, THREE.IUniform>,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 aInfo; attribute float aLayer;
      varying vec3 vZ; varying vec3 vW; varying float vL; varying float vBase; varying float vEdge; varying float vD; varying vec2 vSl; varying vec4 vRoom; varying float vWind;
      ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_ROOM}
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
        vWind = windAt(p);
        vZ = z; vL = aLayer; vBase = aInfo.x; vEdge = aInfo.y; vD = D;
        vW = (modelMatrix * vec4(toWorld(z), 1.0)).xyz;
        vRoom = roomAt(vW + vec3(0.0, 0.6, 0.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vZ; varying vec3 vW; varying float vL; varying float vBase; varying float vEdge; varying float vD; varying vec2 vSl; varying vec4 vRoom; varying float vWind;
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
        // Böe: Der Filz legt sich um wie Gras
        lean.x -= vWind * (0.075 + 0.02 * sin(uTime * 31.0 + vZ.z * 23.0 + vZ.x * 9.0));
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
        vec3 n = normalize(vec3(nxz.x * 0.8 - hill.x * 0.9 + vWind * 0.55, 0.8, nxz.y * 0.8 - hill.y * 0.9));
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
        vec3 col = alb * (uKeyCol * waterLight1(vW) * sh * self * (nl * mix(0.45, 1.0, deep) + back * 1.1)
                 + envDiffuse(n) * vRoom.a * ao * deep * 1.15
                 + (glowLight(vW, n, 0.5) + vRoom.rgb * mix(0.55, 1.0, ao)) * deep);
        gl_FragColor = vec4(min(col, vec3(20.0)), 1.0);
      }`,
  });
}
