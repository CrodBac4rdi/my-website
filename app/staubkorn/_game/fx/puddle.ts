import * as THREE from 'three';
import { clamp, clamp01, Noise2 } from '../core/math';
import { GLSL_LIGHT, GLSL_RING, GLSL_ROOM, GLSL_UTIL, GLSL_WATER } from '../render/glsl';
import type { Shared } from '../render/shared';
import type { Heightfield } from '../world/heightfield';

/** Zellen je Kante. Grob gerechnet, glatt gezeichnet: So breit ist der runde Rand einer echten Pfütze */
const N = 44;
/** Kantenlänge des Beckens in cm */
export const BASIN = 6.6;
const CELL = BASIN / N;
/** So viel der weich auslaufenden Höhe wird abgeschnitten: ergibt eine klare Kante */
const LIP = 0.045;
/** Darunter zieht sich ein Film zu Tropfen zusammen */
const FILM = 0.055;
const RINGS = 6;

const GLSL_PUDDLE = /* glsl */ `
uniform sampler2D uPud;
uniform vec4 uRipple[${RINGS}]; // Ort (Welt x, z), Beginn, Stärke
uniform float uTime;
const float N = ${N.toFixed(1)}, CELL = ${CELL.toFixed(5)}, LIP = ${LIP};
// Kubisch geglättet: xy = Gefälle, z = Höhe, w = Krümmung
vec4 water(vec2 uv){
  vec2 p = uv * N - 0.5, b = floor(p), f = p - b, g = 1.0 - f;
  vec4 wx = vec4(g.x * g.x * g.x, 4.0 - 6.0 * f.x * f.x + 3.0 * f.x * f.x * f.x, 4.0 - 6.0 * g.x * g.x + 3.0 * g.x * g.x * g.x, f.x * f.x * f.x) / 6.0;
  vec4 wy = vec4(g.y * g.y * g.y, 4.0 - 6.0 * f.y * f.y + 3.0 * f.y * f.y * f.y, 4.0 - 6.0 * g.y * g.y + 3.0 * g.y * g.y * g.y, f.y * f.y * f.y) / 6.0;
  vec4 dx = vec4(-g.x * g.x, 3.0 * f.x * f.x - 4.0 * f.x, 4.0 * g.x - 3.0 * g.x * g.x, f.x * f.x) * 0.5;
  vec4 dy = vec4(-g.y * g.y, 3.0 * f.y * f.y - 4.0 * f.y, 4.0 * g.y - 3.0 * g.y * g.y, f.y * f.y) * 0.5;
  vec4 cx = vec4(g.x, 3.0 * f.x - 2.0, 3.0 * g.x - 2.0, f.x), cy = vec4(g.y, 3.0 * f.y - 2.0, 3.0 * g.y - 2.0, f.y), o = vec4(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    float h = texelFetch(uPud, clamp(ivec2(b) + ivec2(i - 1, j - 1), ivec2(0), ivec2(${N - 1})), 0).r;
    o += h * vec4(dx[i] * wy[j], wx[i] * dy[j], wx[i] * wy[j], cx[i] * wy[j] + wx[i] * cy[j]);
  }
  o /= vec4(CELL, CELL, 1.0, CELL * CELL);
  // Die Oberflächenspannung macht aus dem weichen Anstieg einen runden, steilen Rand
  float z = o.z - LIP, t = clamp(z / 0.13, 0.0, 1.0), k = 0.14 * 2.0 * (1.0 - t) / 0.13 + 0.42;
  return vec4(o.xy * k, 0.14 * (1.0 - (1.0 - t) * (1.0 - t)) + 0.42 * z, o.w * k - step(t, 0.999) * 0.28 / 0.0169 * dot(o.xy, o.xy));
}
// Kreiswellen von Tropfen und Rädern: xy = Gefälle, z = Krümmung
vec3 ripples(vec2 xz){
  vec3 o = vec3(0.0);
  for (int i = 0; i < ${RINGS}; i++) {
    float age = uTime - uRipple[i].z;
    if (age <= 0.0 || age > 1.6) continue;
    vec2 d = xz - uRipple[i].xy;
    float r = length(d) + 1e-3, q = r - 3.4 * age, e = uRipple[i].w * exp(-q * q * 16.0 - age * 2.4);
    o += e * vec3(d / r * cos(q * 19.0), -19.0 * sin(q * 19.0) * 0.12);
  }
  return o;
}`;

/**
 * Eine Pfütze Kühlwasser. Das Wasser läuft auf einem kleinen Raster: Es breitet sich aus, bis die Kante hält,
 * fließt um Bauteile herum, strömt zur Düse und lässt Tropfen zurück. Gezeichnet in zwei Durchgängen:
 * Der erste färbt und bündelt das Licht auf dem Boden darunter, der zweite legt Glanz und Trübung darüber.
 */
export class Puddle {
  readonly group = new THREE.Group();
  /** Wasser auf dem Boden, cm³ */
  volume = 0;
  /** Mitte auf der Karte */
  x = 0;
  z = 0;
  private h = new Float32Array(N * N);
  private next = new Float32Array(N * N);
  private readonly show = new Float32Array(N * N);
  private readonly wet = new Float32Array(N * N);
  private readonly wall = new Uint8Array(N * N);
  private readonly pin = new Float32Array(N * N);
  private readonly pull = new Float32Array(N * N);
  private readonly data = new Uint16Array(N * N * 2);
  private readonly texture: THREE.DataTexture;
  private readonly noise = new Noise2(8118);
  private readonly uni: { uPud: { value: THREE.Texture }; uAt: { value: THREE.Vector4 }; uRipple: { value: THREE.Vector4[] } };
  private ring = 0;
  private rest = 0;
  private live = false;

  constructor(shared: Shared) {
    this.texture = new THREE.DataTexture(this.data, N, N, THREE.RGFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    this.uni = {
      uPud: { value: this.texture }, uAt: { value: new THREE.Vector4() },
      uRipple: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -100, 0)) },
    };
    const geo = new THREE.PlaneGeometry(BASIN, BASIN, 88, 88).rotateX(-Math.PI / 2), uniforms = { ...(shared as unknown as Record<string, THREE.IUniform>), ...this.uni };
    const pass = (tint: boolean, order: number) => {
      const m = new THREE.ShaderMaterial({
        uniforms, defines: tint ? { TINT: 1 } : {},
        vertexShader: /* glsl */ `
          uniform vec4 uAt; varying vec3 vW; varying vec2 vQ;
          ${GLSL_PUDDLE}
          void main(){
            // Zeile 0 des Rasters liegt hinten
            vQ = vec2(position.x, position.z) / ${BASIN.toFixed(1)} + 0.5;
            vW = uAt.xyz + vec3(position.x, max(water(vQ).z, 0.0) + 0.008, position.z);
            gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vW; varying vec2 vQ; uniform sampler2D uFelt;
          ${GLSL_PUDDLE}${GLSL_UTIL}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_RING}${GLSL_WATER}
          // Dieselben Perlmuttschlieren wie in den Rohren
          float milk(vec2 xz, float H){
            vec2 warp = vec2(textureLod(uFelt, xz * 0.07 + 0.3, 1.0).a, textureLod(uFelt, xz.yx * 0.07 + 0.8, 1.0).a) * 1.6;
            float n = textureLod(uFelt, (xz + warp) * vec2(0.09, 0.16) + uTime * 0.004, 0.0).a * 0.6 + textureLod(uFelt, (xz.yx + warp) * 0.31 - uTime * 0.005, 0.0).a * 0.42;
            return 1.0 - exp(-H * (0.35 + 4.2 * smoothstep(0.42, 0.76, n)));
          }
          void main(){
            vec4 s = water(vQ);
            float H = s.z, px = max(fwidth(s.z), 1e-4), cover = smoothstep(-0.6, 0.6, H / px), damp_ = smoothstep(0.05, 0.75, texture2D(uPud, vQ).g);
            if (cover < 0.004 && damp_ < 0.004) discard;
            H = max(H, 0.0);
            vec3 rip = ripples(vW.xz) * smoothstep(0.0, 0.1, H);
            vec3 V = normalize(vW - cameraPosition), N_ = normalize(vec3(-s.x - rip.x, 1.0, -s.y - rip.y));
            float nv = clamp(-dot(N_, V), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0), sh = keyShadow1(vW + vec3(0.0, 0.03, 0.0));
            vec4 room = roomAt(vW + vec3(0.0, 0.3, 0.0));
            vec3 amb = envDiffuse(vec3(0.0, 1.0, 0.0)) * room.a + room.rgb + glowLight(vW, vec3(0.0, 1.0, 0.0), 0.8);
            #ifdef TINT
              vec3 R = refract(V, N_, 0.75), L = refract(-uKeyDir, vec3(0.0, 1.0, 0.0), 0.75);
              vec3 T = exp(-WATER_SIG * vec3(2.2, 2.6, 2.4) * H * (1.0 / max(-R.y, 0.4) + 1.3)) * (1.0 - F) * (1.0 - milk(vW.xz, H));
              // Der gewölbte Rand ist eine Linse: Wo stand das Licht, bevor es hier unten ankam?
              vec2 from = R.xz / max(-R.y, 0.4) * H - L.xz / -L.y * H;
              vec4 up = water(vQ + from / ${BASIN.toFixed(1)});
              float focus = clamp(1.0 / max(1.0 + 0.9 * max(H, 0.03) * (up.w + ripples(vW.xz + from).z), 0.26), 0.3, 3.4);
              float key = sh * dot(uKeyCol, vec3(0.3, 0.5, 0.2)) * uKeyDir.y, share = key / (key + dot(amb, vec3(0.3, 0.5, 0.2)) + 1e-4);
              T *= mix(1.0, mix(1.0, focus, step(0.0, up.z)), share);
              gl_FragColor = vec4(mix(vec3(1.0 - 0.3 * damp_), T, cover), 1.0);
            #else
              vec3 M = reflect(V, N_), sky = textureLod(uEnv, M, 0.6).rgb * uEnvGain * mix(0.3, 1.0, room.a);
              vec3 half_ = normalize(uKeyDir - V);
              vec3 col = sky * F + ringGloss(vW, M, 0.03) * (F + 0.03) + uKeyCol * sh * 24.0 * pow(clamp(dot(N_, half_), 0.0, 1.0), 900.0);
              col += WATER_FLAKE * exp(-WATER_SIG * H * 1.2) * (uKeyCol * sh * (0.25 + 0.75 * clamp(dot(N_, uKeyDir), 0.0, 1.0)) + amb) * milk(vW.xz, H);
              vec3 film = (textureLod(uEnv, reflect(V, vec3(0.0, 1.0, 0.0)), 3.0).rgb * uEnvGain * room.a + uKeyCol * sh * pow(clamp(half_.y, 0.0, 1.0), 60.0)) * (0.02 + 0.6 * pow(1.0 + V.y, 5.0));
              gl_FragColor = vec4(min(mix(film * damp_, col, cover), vec3(22.0)), 0.0);
            #endif
          }`,
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        ...(tint ? { blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor } : { blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }),
      });
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      o.renderOrder = order;
      o.name = tint ? 'Pfütze' : 'Pfützenglanz';
      this.group.add(o);
    };
    pass(true, 3.2);
    pass(false, 3.3);
    this.group.visible = false;
  }

  /** Trockenes Becken an einer neuen Stelle. `lift` = Lage der Ebene in der Welt */
  open(field: Heightfield, x: number, z: number, lift: { y: number; z: number }) {
    const ground = field.at(x, z), { noise } = this;
    this.x = x;
    this.z = z;
    this.h.fill(0);
    this.wet.fill(0);
    this.pull.fill(0);
    this.volume = this.rest = 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i, px = x + (i + 0.5) * CELL - BASIN / 2, pz = z + (j + 0.5) * CELL - BASIN / 2;
        // Bauteile und Kanten halten das Wasser auf, der Rand des Beckens auch
        const edge = i < 2 || j < 2 || i > N - 3 || j > N - 3 || !field.inside(px, pz);
        this.wall[k] = edge || Math.abs(field.at(px, pz) - ground) > 0.07 ? 1 : 0;
        this.pin[k] = 0.23 + 0.11 * noise.get(px * 0.55, pz * 0.55) + 0.03 * noise.get(px * 1.7 + 7, pz * 1.7);
      }
    this.uni.uAt.value.set(x, ground + lift.y, z + lift.z, 0);
    this.live = this.group.visible = true;
  }

  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x + BASIN / 2) / CELL), j = Math.floor((z - this.z + BASIN / 2) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }

  /** Wasserhöhe in cm an einer Stelle der Karte */
  at(x: number, z: number) {
    const k = this.live ? this.cell(x, z) : -1;
    return k < 0 ? 0 : this.h[k];
  }

  private each(x: number, z: number, r: number, fn: (k: number, d: number) => void) {
    const cx = (x - this.x + BASIN / 2) / CELL - 0.5, cz = (z - this.z + BASIN / 2) / CELL - 0.5, n = r / CELL;
    for (let j = Math.max(0, Math.ceil(cz - n)); j <= Math.min(N - 1, cz + n); j++)
      for (let i = Math.max(0, Math.ceil(cx - n)); i <= Math.min(N - 1, cx + n); i++) {
        const d = Math.hypot(i - cx, j - cz) / n;
        if (d < 1) fn(j * N + i, d);
      }
  }

  /** Ein Tropfen (cm³) trifft auf */
  drop(x: number, z: number, amount: number, time: number) {
    let sum = 0;
    this.each(x, z, 0.42, (k, d) => {
      if (!this.wall[k]) sum += 1 - d * d;
    });
    if (sum > 0) this.each(x, z, 0.42, (k, d) => {
      if (!this.wall[k]) this.h[k] += (amount * (1 - d * d)) / (sum * CELL * CELL);
    });
    this.stir(x, z, 0.5, time);
  }

  /** Welle ohne neues Wasser: Tropfen, Räder, Düse */
  stir(x: number, z: number, strength: number, time: number) {
    const { x: ox, z: oz } = this.uni.uAt.value;
    this.uni.uRipple.value[(this.ring = (this.ring + 1) % RINGS)].set(ox + x - this.x, oz + z - this.z, time, strength);
  }

  /** Die Düse zieht das Wasser heran und schlürft es weg. `amount` = Anteil, der gerade verschwindet. Gibt cm³ zurück */
  suck(x: number, z: number, r: number, amount: number) {
    if (!this.live) return 0;
    let sum = 0;
    this.each(x, z, r * 1.9, (k, d) => {
      this.pull[k] = -0.34 * (1 - d * d);
      const take = this.h[k] * amount * clamp01(1.9 * (1 - d * 1.5));
      this.h[k] -= take;
      sum += take;
    });
    return sum * CELL * CELL;
  }

  /** Nächste Stelle mit Wasser, lieber tief als weit */
  wettest(x: number, z: number) {
    let best = -Infinity, at: { x: number; z: number } | null = null;
    for (let k = 0; k < N * N; k++) {
      if (this.h[k] < 0.02) continue;
      const px = this.x + ((k % N) + 0.5) * CELL - BASIN / 2, pz = this.z + (Math.floor(k / N) + 0.5) * CELL - BASIN / 2, s = this.h[k] * 3 - Math.hypot(px - x, pz - z);
      if (s > best) {
        best = s;
        at = { x: px, z: pz };
      }
    }
    return at;
  }

  /** Ein Bild weiter. `dry` = der Rest darf verdunsten */
  update(dt: number, dry: boolean) {
    if (!this.live) return;
    this.rest = Math.min(this.rest + dt, 1 / 20);
    for (; this.rest > 0; this.rest -= 1 / 240) this.flow();
    const { h, wet, pin, data } = this, gone = dry ? Math.exp(-dt * 1.6) : 1;
    let sum = 0, damp = 0;
    for (let k = 0; k < N * N; k++) {
      if (dry) h[k] = h[k] < 0.02 ? 0 : h[k] * gone;
      sum += h[k];
      wet[k] = h[k] > 0.012 ? 1 : Math.max(0, wet[k] - dt * (0.12 + 0.6 * pin[k]));
      damp = Math.max(damp, wet[k]);
    }
    this.smooth();
    for (let k = 0; k < N * N; k++) {
      data[k * 2] = THREE.DataUtils.toHalfFloat(this.show[k]);
      data[k * 2 + 1] = THREE.DataUtils.toHalfFloat(wet[k]);
    }
    this.pull.fill(0);
    this.volume = sum * CELL * CELL;
    this.texture.needsUpdate = true;
    if (dry && sum === 0 && damp === 0) this.live = this.group.visible = false;
  }

  /** Fürs Bild: Am Bauteil steht das Wasser an, statt vor ihm abzufallen; die Uferlinie wird rund */
  private smooth() {
    const { h, show, next: tmp, wall } = this;
    for (let k = 0; k < N * N; k++) {
      const i = k % N;
      show[k] = wall[k] ? Math.max(i ? h[k - 1] : 0, i < N - 1 ? h[k + 1] : 0, k >= N ? h[k - N] : 0, k < N * N - N ? h[k + N] : 0) : h[k];
    }
    for (const step of [1, N]) {
      for (let k = 0; k < N * N; k++) tmp[k] = (show[Math.max(0, k - step)] + 2 * show[k] + show[Math.min(N * N - 1, k + step)]) / 4;
      show.set(tmp);
    }
  }

  /** Druck im Wasser: Dicke Stellen drücken, ein dünner Film zieht sich zurück */
  private flow() {
    const { h, next, wall, pin, pull } = this;
    next.set(h);
    const trade = (a: number, b: number) => {
      const ha = h[a], hb = h[b];
      if ((ha === 0 && hb === 0) || wall[a] || wall[b]) return;
      const pa = (ha === 0 ? 0 : ha < FILM ? FILM * 1.7 - ha * 0.7 : ha) + pull[a], pb = (hb === 0 ? 0 : hb < FILM ? FILM * 1.7 - hb * 0.7 : hb) + pull[b];
      const out = pa > pb, s = out ? ha : hb, d = out ? b : a;
      // Die Kante hält, bis genug Wasser dahinter steht oder die Düse zieht
      if (s === 0 || (h[d] === 0 && s - pull[d] * 0.6 < pin[d])) return;
      const f = clamp(Math.abs(pa - pb) * 0.21, 0, s * 0.23);
      next[out ? a : b] -= f;
      next[d] += f;
    };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        if (i < N - 1) trade(k, k + 1);
        if (j < N - 1) trade(k, k + N);
      }
    for (let k = 0; k < N * N; k++) if (next[k] < 0.0015) next[k] = 0;
    this.h = next;
    this.next = h;
  }

  dispose() {
    this.texture.dispose();
    for (const m of this.group.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
