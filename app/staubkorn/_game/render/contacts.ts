import * as THREE from 'three';

/** Weicher Schatten unter etwas, das aufliegt: Rechteck w × d mit Eckradius r (cm), läuft über `soft` cm aus */
export interface Contact {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  r: number;
  soft: number;
  /** Deckung in der Mitte 0..1 */
  k: number;
  yaw?: number;
}

/** Kontaktschatten der Werkbank. Die Schattenkarte ist in der Totale dafür zu grob. */
export function makeContacts(list: readonly Contact[]): THREE.Mesh {
  const pos: number[] = [], at: number[] = [], shape: number[] = [], gain: number[] = [], idx: number[] = [];
  for (const c of list) {
    const n = gain.length, w = c.w / 2 + c.soft, d = c.d / 2 + c.soft, co = Math.cos(c.yaw ?? 0), si = Math.sin(c.yaw ?? 0);
    for (const [sx, sz] of [[-1, -1], [-1, 1], [1, 1], [1, -1]] as const) {
      const lx = sx * w, lz = sz * d;
      pos.push(c.x + lx * co + lz * si, c.y, c.z - lx * si + lz * co);
      at.push(lx, lz);
      shape.push(c.w / 2, c.d / 2, c.r, c.soft);
      gain.push(c.k);
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
  g.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 4));
  g.setAttribute('aGain', new THREE.Float32BufferAttribute(gain, 1));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute vec2 aAt; attribute vec4 aShape; attribute float aGain;
      varying vec2 vAt; varying vec4 vShape; varying float vGain;
      void main(){ vAt = aAt; vShape = aShape; vGain = aGain; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vAt; varying vec4 vShape; varying float vGain;
      void main(){
        vec2 q = abs(vAt) - vShape.xy + vShape.z;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vShape.z;
        float a = 1.0 - clamp(d / vShape.w, 0.0, 1.0);
        gl_FragColor = vec4(0.0, 0.0, 0.0, vGain * a * a * (3.0 - 2.0 * a));
      }`,
    transparent: true, depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'Kontaktschatten';
  mesh.matrixAutoUpdate = false;
  return mesh;
}
