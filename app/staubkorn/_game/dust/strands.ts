import * as THREE from 'three';
import type { Quality } from '../config/quality';
import { makeRng, smoothstep } from '../core/math';
import { GLSL_AO, GLSL_DUST, GLSL_LIGHT, GLSL_PEEK, GLSL_ROOM, GLSL_SINK, GLSL_SPACE, GLSL_THIN, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { Levels } from '../world/levels';
import { TILE, type DustField } from './dustField';

export const STRAND_FLY = 0.42;
/** Statt zu einer Düse fliegen Fasern mit der Druckluft davon */
export const BLOWN = 7;

/** Beleuchtung für dünne Fasern: Licht streift quer zur Faser und scheint von hinten durch. */
export const GLSL_FIBER_LIGHT = /* glsl */ `
vec3 fiberLight(vec3 w, vec3 T, vec3 V, float sh, float ao){
  float tl = dot(T, uKeyDir);
  float s = sqrt(max(0.0, 1.0 - tl * tl));
  float back = pow(clamp(dot(-V, uKeyDir), 0.0, 1.0), 4.0);
  vec3 H = normalize(uKeyDir + V);
  float th = dot(T, H);
  float spec = pow(max(0.0, 1.0 - th * th), 24.0) * 0.35;
  vec4 room = roomAt(w + vec3(0.0, 0.6, 0.0));
  return uKeyCol * sh * (s * 0.62 + back * 2.2 + spec) + envDiffuse(vec3(0.0, 1.0, 0.0)) * ao * room.a + glowLight(w, vec3(0.0, 1.0, 0.0), 0.9) + room.rgb * 1.2;
}
`;

interface Tile {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  look: THREE.InstancedBufferAttribute;
  count: number;
  alive: number;
  /** bis dahin fliegt hier noch etwas */
  busy: number;
  at: THREE.Vector3;
}

/**
 * Einzelne Haare und Textilfasern, die sich über Staub und Bauteile legen.
 * Trifft der Sog eine Faser, wird sie der Länge nach in die Düse gezogen.
 */
export class Strands {
  readonly group = new THREE.Group();
  private readonly tiles: Tile[] = [];
  private readonly material: THREE.ShaderMaterial;
  private readonly strip = new THREE.BufferGeometry();
  private readonly probes: Float32Array;
  private readonly gone: Uint8Array;
  private readonly home: Uint16Array;
  private readonly slot: Uint16Array;
  private readonly grid = new Map<number, number[]>();
  private readonly count: number;

  constructor(shared: Shared, dust: DustField, levels: Levels, q: Quality, seed: number) {
    const rng = makeRng(seed), SEGS = q.strandSegments;
    const f = dust.field, r = f.rect;
    const p: number[] = [], ix: number[] = [];
    for (let i = 0; i <= SEGS; i++) p.push(i / SEGS, -1, 0, i / SEGS, 1, 0);
    for (let i = 0; i < SEGS; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.strip.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.strip.setIndex(ix);
    this.material = strandMaterial(shared);
    const probes: number[] = [], home: number[] = [], slot: number[] = [];
    const dusty = (x: number, z: number) => f.inside(x, z, 0.05) && f.dusty[f.index(x, z)] > 0;
    // je Kachel gleich dicht, in zufälliger Reihenfolge: Für die Ferne genügen die ersten
    for (let tz = 0; tz < dust.tilesZ; tz++)
      for (let tx = 0; tx < dust.tilesX; tx++) {
        const root: number[] = [], shape: number[] = [], look: number[] = [];
        const x0 = r.x0 + tx * TILE, z0 = r.z0 + tz * TILE;
        for (let n = 0; n < Math.round((q.strands * TILE * TILE) / 100); n++) {
          const x = rng.range(x0, x0 + TILE), z = rng.range(z0, z0 + TILE);
          if (!dusty(x, z) || rng() > smoothstep(0.08, 0.6, dust.massAt(x, z))) continue;
          const long = rng.chance(0.03);
          let len = long ? rng.range(1.4, 3.0) : rng.range(0.16, 0.85) * (rng.chance(0.3) ? 1.5 : 1);
          const phi = rng() * Math.PI * 2;
          const curv = rng.range(-1, 1) * (long ? 1.1 : 3.4) / Math.max(0.35, len);
          const h0 = f.at(x, z);
          const pt = (t: number): [number, number] => {
            const s = t * len;
            return Math.abs(curv) > 0.02
              ? [x + (Math.sin(phi + curv * s) - Math.sin(phi)) / curv, z + (Math.cos(phi) - Math.cos(phi + curv * s)) / curv]
              : [x + Math.cos(phi) * s, z + Math.sin(phi) * s];
          };
          // nicht frei über hohe Kanten spannen
          let ok = true;
          for (let i = 1; i <= 6; i++) {
            const [px, pz] = pt(i / 6);
            if (!dusty(px, pz) || Math.abs(f.at(px, pz) - h0) > 0.35) {
              if (i > 2) len *= (i - 1) / 6;
              else ok = false;
              break;
            }
          }
          if (!ok) continue;
          const id = home.length;
          home.push(this.tiles.length);
          slot.push(root.length / 4);
          root.push(x, z, phi, len);
          shape.push(curv, rng.range(0.01, 0.05) + (rng.chance(0.25) ? rng.range(0.03, 0.14) : 0), rng.range(0, 6.28), rng.range(0.0011, 0.0025) * (long ? 1.4 : 1));
          // Farbe: 0..1 = grau/beige, 2 = dunkles Haar, 3 = blau, 4 = rot, 5 = weiß
          const c = rng();
          look.push(long ? (rng.chance(0.65) ? 2 : 5) : c < 0.8 ? rng() * 0.99 : c < 0.9 ? 2 : c < 0.94 ? 3 : c < 0.965 ? 4 : 5, rng(), 0, 0);
          for (const t of [0.12, 0.5, 0.88]) {
            const [px, pz] = pt(t);
            probes.push(px, pz);
            this.cellOf(px, pz).push(id);
          }
        }
        if (root.length) this.addTile(root, shape, look, levels.toWorld(new THREE.Vector3(x0 + TILE / 2, 0.6, z0 + TILE / 2)));
      }
    this.count = home.length;
    this.probes = new Float32Array(probes);
    this.gone = new Uint8Array(this.count);
    this.home = Uint16Array.from(home);
    this.slot = Uint16Array.from(slot);
    this.group.name = 'Fasern';
  }

  private addTile(root: number[], shape: number[], looks: number[], at: THREE.Vector3) {
    const g = new THREE.InstancedBufferGeometry(), count = root.length / 4;
    g.setAttribute('position', this.strip.getAttribute('position'));
    g.setIndex(this.strip.index);
    g.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(root), 4));
    g.setAttribute('aShape', new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
    const look = new THREE.InstancedBufferAttribute(new Float32Array(looks), 4);
    look.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLook', look);
    g.instanceCount = count;
    g.boundingSphere = new THREE.Sphere(at, TILE * 0.72 + 2.5);
    const mesh = new THREE.Mesh(g, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);
    this.tiles.push({ mesh, geo: g, look, count, alive: count, busy: 0, at });
  }

  /** `all`: auch abgesaugte Fasern zeichnen (Vorher-Bild) */
  update(eye: THREE.Vector3, time: number, all: boolean) {
    for (const t of this.tiles) {
      t.mesh.visible = all || t.alive > 0 || t.busy > time;
      if (!t.mesh.visible) continue;
      const d = t.at.distanceTo(eye);
      t.geo.instanceCount = Math.ceil(t.count * (d < 11 ? 1 : d < 17 ? 0.6 : d < 28 ? 0.28 : 0.12));
      if (t.look.updateRanges.length > 64) t.look.clearUpdateRanges();
    }
  }

  private key(x: number, z: number) {
    return Math.floor(x * 2 + 400) * 1000 + Math.floor(z * 2 + 400);
  }

  private cellOf(x: number, z: number) {
    const k = this.key(x, z);
    let c = this.grid.get(k);
    if (!c) this.grid.set(k, (c = []));
    return c;
  }

  private drop(i: number, time: number, end: number, one: boolean) {
    this.gone[i] = 1;
    const t = this.tiles[this.home[i]], s = this.slot[i];
    t.alive--;
    t.busy = time + STRAND_FLY;
    t.look.setZ(s, Math.max(0.001, time));
    t.look.setW(s, end);
    if (one) t.look.addUpdateRange(s * 4, 4);
    else t.look.clearUpdateRanges();
    t.look.needsUpdate = true;
  }

  /** Löst Fasern im Sog; sie fliegen zur Düse Nummer `sink`. Gibt die Anzahl zurück. */
  suck(x: number, z: number, radius: number, time: number, sink = 0): number {
    let n = 0;
    const R = radius * 1.05;
    for (let gx = -1; gx <= 1; gx++)
      for (let gz = -1; gz <= 1; gz++) {
        const c = this.grid.get(this.key(x + gx * 0.5, z + gz * 0.5));
        if (!c) continue;
        for (const i of c) {
          if (this.gone[i]) continue;
          for (let p = 0; p < 3; p++) {
            const dx = this.probes[i * 6 + p * 2] - x, dz = this.probes[i * 6 + p * 2 + 1] - z;
            if (dx * dx + dz * dz > R * R) continue;
            this.drop(i, time, sink * 2 + (p === 2 ? 1 : 0), true);
            n++;
            break;
          }
        }
      }
    return n;
  }

  /** Alle Fasern entfernen, deren Mitte `hit` meldet. `fly`: mit der Druckluft davonwehen, sonst sind sie sofort weg. */
  clear(hit: (x: number, z: number) => boolean, time: number, fly = false) {
    for (let i = 0; i < this.count; i++) {
      if (this.gone[i] || !hit(this.probes[i * 6 + 2], this.probes[i * 6 + 3])) continue;
      this.drop(i, fly ? time : time - 10, BLOWN * 2, false);
    }
  }

  dispose() {
    for (const t of this.tiles) t.geo.dispose();
    this.strip.dispose();
    this.material.dispose();
  }
}

function strandMaterial(shared: Shared) {
  return new THREE.ShaderMaterial({
    uniforms: shared as unknown as Record<string, THREE.IUniform>,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      attribute vec4 aRoot; attribute vec4 aShape; attribute vec4 aLook;
      uniform float uTime; uniform float uPx;
      varying vec3 vCol; varying float vCov;
      ${GLSL_UTIL}${GLSL_SPACE}${GLSL_DUST}${GLSL_AO}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_FIBER_LIGHT}${GLSL_PEEK}${GLSL_SINK}
      vec3 curve(float t){
        float s = t * aRoot.w, k = aShape.x, a = aRoot.z;
        vec2 p = abs(k) > 0.02 ? aRoot.xy + vec2(sin(a + k * s) - sin(a), cos(a) - cos(a + k * s)) / k : aRoot.xy + vec2(cos(a), sin(a)) * s;
        float an = a + k * s;
        p += vec2(-sin(an), cos(an)) * sin(t * 8.0 + aShape.z) * 0.022 * min(1.0, aRoot.w);
        vec3 st = dustState(p);
        float y = st.z + dustDepth(st, p) * 0.86 + 0.006 + aShape.y * sin(3.14159 * t) + 0.008 * sin(t * 13.0 + aShape.z * 2.0);
        // Sog biegt lose Fasern
        vec2 d = uNoz.xz - p; float dl = length(d) + 1e-3;
        float pull = uNoz.w * smoothstep(uNozR * 3.4, uNozR * 0.6, dl);
        float fl = sin(uTime * 41.0 + aShape.z * 9.0 + t * 7.0);
        p += d / dl * pull * t * (0.10 + 0.05 * fl);
        y += pull * t * (0.05 + 0.03 * fl);
        // im Luftstrom hebt sich das lose Ende und flattert
        float w = windAt(p) * t;
        p.x -= w * (0.10 + 0.03 * fl) * min(1.0, aRoot.w * 1.6);
        y += w * (0.05 + 0.045 * fl) * step(0.45, fract(aLook.y * 7.0));
        return vec3(p.x, y, p.y);
      }
      void main(){
        float k = aLook.z > 0.0 && aRoot.x > uWipe ? (uTime - aLook.z) / ${STRAND_FLY.toFixed(2)} : -1.0;
        vCol = vec3(0.0); vCov = 0.0;
        if (k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        float t = position.x;
        vec3 a = curve(t), b = curve(t + (t < 0.9 ? 0.06 : -0.06));
        vec3 T = normalize(b - a) * (t < 0.9 ? 1.0 : -1.0);
        float w0 = aShape.w * (0.55 + 0.45 * sin(3.14159 * clamp(t, 0.06, 0.94)));
        if (k >= 0.0) {
          int id = int(aLook.w * 0.5 + 0.1);
          float near = mod(aLook.w, 2.0) > 0.5 ? 1.0 - t : t;
          float e = smoothstep(0.0, 1.0, k * 1.7 - near * 0.7);
          float an = uTime * 38.0 + t * 7.0 + aLook.y * 6.28;
          if (id >= ${BLOWN}) {
            a += vec3(uBlow.x, 0.5 + aLook.y, uBlow.y) * k * (2.0 + 3.0 * aLook.y) + vec3(cos(an), 0.3, sin(an)) * 0.12 * k;
            w0 *= 1.0 - k;
          } else {
            vec3 n = uSink[id].xyz;
            a = mix(a, n, e) + vec3(cos(an), 0.35, sin(an)) * 0.05 * sin(3.14159 * e);
            T = normalize(mix(T, normalize(n - a + 1e-3), e * 0.9));
          }
        }
        vec4 w = modelMatrix * vec4(toWorld(a), 1.0);
        vec3 V = normalize(cameraPosition - w.xyz);
        vec3 S = normalize(cross(T, V));
        float px = distance(cameraPosition, w.xyz) * uPx;
        float hw = max(w0, px * 0.62);
        vCov = clamp(w0 / hw, 0.0, 1.0);
        if (uPeekA.w > 0.0 && a.y > 0.3) { vec2 hole = peek(w.xyz); vCov *= max(hole.x, hole.y); }
        w.xyz += S * position.y * hw;
        float h = aLook.x;
        vec3 alb = h < 1.0 ? mix(vec3(0.17, 0.16, 0.15), vec3(0.40, 0.365, 0.325), h)
                 : h < 2.5 ? vec3(0.030, 0.022, 0.016)
                 : h < 3.5 ? vec3(0.05, 0.10, 0.26)
                 : h < 4.5 ? vec3(0.26, 0.045, 0.04) : vec3(0.52, 0.50, 0.47);
        float sh = keyShadow1(w.xyz);
        vCol = alb * fiberLight(w.xyz, T, V, sh, skyAt(a));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vCov;
      ${GLSL_THIN}
      void main(){ float a = smoothstep(0.0, 0.9, vCov); thin(a); gl_FragColor = vec4(min(vCol, vec3(16.0)), a); }`,
  });
}
