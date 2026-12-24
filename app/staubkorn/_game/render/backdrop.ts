import * as THREE from 'three';
import { makeRng } from '../core/math';

/** Halbmesser und Höhe der Werkstattwand in cm */
const R = 112, LOW = -58, HIGH = 92;

/**
 * Werkstatt rund um die Werkbank: gemalte Lochwand mit Werkzeug, Regal, Schreibtischlampe, gegenüber das Fenster.
 * Man sieht sie nur unscharf. Fast weiße Stellen leuchten und werden zu Lichtkreisen.
 */
export class Backdrop {
  readonly mesh: THREE.Mesh;
  private readonly texture: THREE.CanvasTexture;

  constructor(small: boolean, window: THREE.Vector3) {
    const canvas = document.createElement('canvas');
    canvas.width = small ? 1024 : 2048;
    canvas.height = small ? 340 : 680;
    paint(canvas, window);
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const g = new THREE.CylinderGeometry(R, R, HIGH - LOW, 48, 1, true).translate(0, (HIGH + LOW) / 2, 6);
    const m = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.texture } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec3 vP;
        void main(){
          // u = 0,5 liegt hinter dem PC; Ableitung über die Naht hinweg vermeiden
          float a = atan(vP.x, 6.0 - vP.z) / 6.2831853;
          vec2 uv = vec2(a + 0.5, (vP.y - ${LOW.toFixed(1)}) / ${(HIGH - LOW).toFixed(1)});
          vec3 t = textureLod(uMap, uv, 0.0).rgb;
          float l = max(t.r, max(t.g, t.b));
          vec3 c = pow(t, vec3(2.2)) * 0.62;
          gl_FragColor = vec4(c * (1.0 + 16.0 * smoothstep(0.93, 1.0, l)), 1.0);
        }`,
      side: THREE.BackSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'Werkstatt';
    this.mesh.matrixAutoUpdate = false;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function paint(canvas: HTMLCanvasElement, window: THREE.Vector3) {
  const g = canvas.getContext('2d')!, W = canvas.width, H = canvas.height, rng = makeRng(311);
  const pxX = W / (2 * Math.PI * R), pxY = H / (HIGH - LOW);
  /** cm entlang der Wand (0 = hinter dem PC, + = rechts) und Höhe → Pixel */
  const X = (cm: number) => W / 2 + cm * pxX, Y = (cm: number) => H - (cm - LOW) * pxY;
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(X(x), Y(y + h), w * pxX, h * pxY);
  };
  const dot = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(X(x), Y(y), r * pxX, r * pxY, 0, 0, 7);
    g.fill();
  };
  const line = (points: [number, number][], w: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = w * pxX;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    g.stroke();
  };
  const glow = (x: number, y: number, r: number, color: string, a: number) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    f.addColorStop(0, `rgba(${color},${a})`);
    f.addColorStop(0.45, `rgba(${color},${a * 0.36})`);
    f.addColorStop(1, `rgba(${color},0)`);
    g.save();
    g.translate(X(x), Y(y));
    g.scale(r * pxX, r * pxY);
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = f;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };

  const wall = g.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, '#141b26');
  wall.addColorStop(0.45, '#1d2734');
  wall.addColorStop(1, '#12161d');
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);

  // Lochwand
  box(-150, 2, 262, 62, '#2c3943');
  g.fillStyle = '#141b22';
  for (let x = -147; x < 111; x += 5) for (let y = 5; y < 62; y += 5) g.fillRect(X(x), Y(y), 1.1 * pxX, 1.1 * pxY);
  // Schraubendreher
  ['#d9a11c', '#b63a2b', '#22262b', '#d9a11c', '#2f6f8f', '#22262b', '#b63a2b'].forEach((c, i) => {
    const x = -96 + i * 7.5, l = 11 + (i % 3) * 3;
    box(x + 0.9, 46 - l, 0.9, l, '#8d969c');
    box(x, 46, 2.8, 9, c);
  });
  // Zangen, Schere
  for (const [x, c] of [[-36, '#b63a2b'], [-22, '#2f6f8f'], [-8, '#d9a11c']] as const) {
    line([[x - 3.4, 28], [x - 2.2, 38], [x, 44]], 2, c);
    line([[x + 3.4, 28], [x + 2.2, 38], [x, 44]], 2, c);
    line([[x, 44], [x, 52]], 3.2, '#7d868c');
  }
  // Schraubenschlüssel, der Größe nach
  for (let i = 0; i < 7; i++) {
    const x = 12 + i * 6.4, l = 27 - i * 2.4;
    line([[x, 54], [x, 54 - l]], 1.5, '#78828a');
    dot(x, 54, 2.4 - i * 0.1, '#828c94');
    dot(x, 54 - l, 2.1 - i * 0.1, '#828c94');
  }
  // Kabelrollen, Klebeband, Geodreieck
  for (const [x, y, r, c] of [[-128, 44, 9, '#9c3427'], [-107, 25, 7, '#c08a1c'], [70, 42, 9.5, '#2a5f78'], [92, 45, 7.5, '#c9c2b0']] as const) {
    dot(x, y, r, c);
    dot(x, y, r * 0.42, '#1d262e');
  }
  line([[-62, 12], [-36, 12], [-62, 24], [-62, 12]], 1.1, '#6f8f8a');

  // Regal mit Sortierkästen
  box(-160, -4, 282, 3.4, '#5a4330');
  for (let i = 0; i < 17; i++) {
    const x = -156 + i * 16, h = rng.range(9, 13), c = rng.pick(['#28536a', '#28536a', '#3a434b', '#8a6a1a', '#772f25', '#3a434b', '#2c4a44']);
    box(x, -20.5, 14, h, c);
    box(x + 3, -18.5, 8, 3.4, '#9aa09c');
  }
  box(-160, -24, 282, 3.4, '#4e3a2a');
  for (let i = 0; i < 9; i++) {
    box(-158 + i * 31, -54, 29.5, 28, '#232c35');
    box(-150 + i * 31, -40, 13, 1.8, '#76818a');
  }
  // Oszilloskop
  box(56, -20.5, 34, 19, '#59626a');
  box(58.5, -17.5, 20, 13.5, '#0a2a2c');
  line(Array.from({ length: 40 }, (_, i): [number, number] => [59 + i * 0.49, -10.6 + 4.2 * Math.sin(i * 0.62)]), 0.9, '#8dffe0');
  glow(68, -11, 30, '60,220,190', 0.24);
  for (const [x, y] of [[83, -7], [87, -7], [83, -12], [87, -12]] as const) dot(x, y, 1.3, '#23292f');

  // Schreibtischlampe: Schirm, Lichtkegel, Lichtfleck an der Wand
  glow(-92, 22, 74, '255,170,84', 0.62);
  line([[-126, -4], [-122, 40], [-104, 62]], 1.7, '#0d1013');
  g.fillStyle = '#101417';
  g.beginPath();
  g.moveTo(X(-110), Y(66));
  g.lineTo(X(-98), Y(68));
  g.lineTo(X(-84), Y(52));
  g.lineTo(X(-106), Y(48));
  g.fill();
  dot(-95, 50.6, 6.4, '#fff2d2');
  // Hängelampen weiter hinten im Raum
  for (const [x, y] of [[34, 78], [66, 74], [102, 80], [-30, 82]] as const) {
    glow(x, y, 26, '255,176,92', 0.34);
    dot(x, y, 3.1, '#fff0cc');
  }
  // Leuchtdioden an Geräten
  for (const [x, y, c] of [[86, -4.5, '#ff5a3c'], [-48, -7.6, '#59ffa6'], [-44, -7.6, '#59ffa6'], [18, -7.4, '#63c8ff'], [108, -10, '#ffc34a'], [-139, -8, '#63c8ff']] as const) {
    glow(x, y, 7, c === '#ff5a3c' ? '255,90,60' : c === '#59ffa6' ? '80,255,160' : c === '#63c8ff' ? '90,190,255' : '255,190,70', 0.5);
    dot(x, y, 1.1, c);
  }

  // Gegenüber: dunkler Raum mit Sprossenfenster in Richtung des Hauptlichts
  const az = Math.atan2(window.x, -window.z) * R, el = (window.y / Math.hypot(window.x, window.z)) * R;
  glow(az, el - 8, 120, '150,190,230', 0.4);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
    const x = az + (i - 1) * 33 + 1.5, y = el - 44 + j * 27;
    for (const o of [0, -2 * Math.PI * R, 2 * Math.PI * R]) box(x + o, y, 30, 24.5, j === 2 ? '#f4fbff' : '#eaf6ff');
  }
  box(170, -58, 60, 120, '#171d25');
  box(-300, -58, 70, 96, '#1a212a');

  // Zweite Werkbank an der Fensterseite. Aus Robotersicht liegt sie knapp über dem Blechrand
  for (const k of [0, -1]) {
    g.save();
    // 0 cm = genau gegenüber vom PC, dort treffen sich linker und rechter Bildrand
    g.translate(k * W + W / 2, 0);
    box(-150, -58, 300, 60, '#161d26');
    box(-150, -34, 300, 4, '#5a4330');
    box(-92, -30, 44, 25, '#0c1117');
    box(-90, -28, 40, 21, '#1d3d55');
    box(-90, -12, 40, 5, '#2f6f92');
    for (const [y, w, c] of [[-15, 26, '#5b93b8'], [-18.4, 32, '#3f7396'], [-21.8, 20, '#5b93b8'], [-25.2, 28, '#3f7396']] as const) box(-87, y, w, 1.5, c);
    glow(-70, -18, 60, '80,140,205', 0.22);
    for (const [x, h, c] of [[-38, 14, '#28536a'], [-20, 9, '#772f25'], [-4, 17, '#3a434b'], [66, 12, '#8a6a1a'], [84, 18, '#2c4a44'], [104, 10, '#28536a']] as const) box(x, -30, 15, h, c);
    // Tischlampe
    line([[44, -30], [47, -13], [36, -3]], 1.5, '#0b0e11');
    glow(28, -16, 58, '255,164,78', 0.6);
    dot(30, -6, 4.6, '#fff0cc');
    // Lichterkette in Bögen
    for (let i = 0; i <= 26; i++) {
      const x = -143 + i * 11, sag = ((x + 143) % 71.5) / 71.5;
      const y = 2 - 15 * 4 * sag * (1 - sag) * 0.55;
      glow(x, y - 6, 9, '255,140,60', 0.26);
      dot(x, y - 6, 1.05, '#ffa850');
    }
    for (const [x, y, c] of [[-31, -20, '#59ffa6'], [-27, -20, '#59ffa6'], [3, -17, '#ff5a3c'], [90, -16, '#63c8ff'], [110, -23, '#ffc34a']] as const) dot(x, y, 0.95, c);
    g.restore();
  }
}
