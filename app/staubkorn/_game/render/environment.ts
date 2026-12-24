import * as THREE from 'three';

/** Lichtstimmung eines Cases. Farben linear, Richtungen zeigen zum Licht. */
export interface LightRig {
  /** Fenster/Softbox: Hauptlicht */
  keyDir: THREE.Vector3;
  keyColor: THREE.Color;
  keyIntensity: number;
  /** Halber Öffnungswinkel des Fensters: bestimmt, wie weich Schatten werden */
  keySoftness: number;
  windowColor: THREE.Color;
  windowPower: number;
  lampColor: THREE.Color;
  lampPower: number;
  ambientTop: THREE.Color;
  ambientSide: THREE.Color;
  ambientFloor: THREE.Color;
  envIntensity: number;
}

/**
 * Baut die Spiegelungs-Umgebung: dunkler Gehäuseraum, ein großes Sprossenfenster
 * in Richtung des Hauptlichts, warme Werkstattlampe, schwacher Deckenstreifen.
 * Das Fenster samt Sprossen spiegelt sich dadurch in jeder Lötstelle.
 */
export function makeEnvironment(renderer: THREE.WebGLRenderer, rig: LightRig): { texture: THREE.Texture; maxLod: number } {
  const scene = new THREE.Scene();
  const add = (geo: THREE.BufferGeometry, color: THREE.Color, power: number, place: (m: THREE.Mesh) => void, side: THREE.Side = THREE.DoubleSide) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(power), side }));
    place(m);
    scene.add(m);
    return m;
  };
  // Raum: Verlauf von Boden zu Decke
  const room = new THREE.SphereGeometry(20, 32, 24);
  const col = new Float32Array(room.attributes.position.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < room.attributes.position.count; i++) {
    const y = room.attributes.position.getY(i) / 20;
    if (y > 0) c.lerpColors(rig.ambientSide, rig.ambientTop, Math.pow(y, 0.7));
    else c.lerpColors(rig.ambientSide, rig.ambientFloor, Math.pow(-y, 0.5));
    c.toArray(col, i * 3);
  }
  room.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(room, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));

  const facing = (dir: THREE.Vector3, dist: number) => (m: THREE.Mesh) => {
    m.position.copy(dir).normalize().multiplyScalar(dist);
    m.lookAt(0, 0, 0);
  };
  // Fenster 2×3 Scheiben
  const w = 7.6, h = 6.2;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 3; j++) {
      const pane = new THREE.PlaneGeometry(w / 2 - 0.35, h / 3 - 0.3);
      pane.translate((i - 0.5) * (w / 2), (j - 1) * (h / 3), 0);
      add(pane, rig.windowColor, rig.windowPower * (0.8 + 0.2 * j), facing(rig.keyDir, 12));
    }
  }
  // Lampe gegenüber, klein und warm
  const lampDir = new THREE.Vector3(-rig.keyDir.x * 0.9, 0.55, -rig.keyDir.z * 0.55);
  add(new THREE.CircleGeometry(1.25, 24), rig.lampColor, rig.lampPower, facing(lampDir, 11));
  // Deckenstreifen für lange Glanzkanten auf Metall
  add(new THREE.PlaneGeometry(1.1, 12), rig.windowColor, rig.windowPower * 0.18, facing(new THREE.Vector3(0.5, 1, 0.25), 10));
  // dunkle Gehäusekanten gliedern die Spiegelung
  const dark = new THREE.Color(0.004, 0.004, 0.005);
  for (const [x, z, ry] of [[-9, 3, 0.4], [9, -2, 1.2], [2, 10, 0.1]] as const) {
    add(new THREE.BoxGeometry(2.2, 16, 0.4), dark, 1, (m) => {
      m.position.set(x, 0, z);
      m.rotation.y = ry;
    });
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.012, 0.1, 60, { size: 256 });
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return { texture: rt.texture, maxLod: Math.max(0, (rt.texture.mipmaps?.length ?? 1) - 1) };
}
