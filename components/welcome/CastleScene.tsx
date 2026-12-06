'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { buildCastleWorld, FLY_BOUNDS, PERIOD, type Lamp, type Part } from './castleWorld';

const INK = '#06070d';
const FOG_DENSITY = 0.034;
const LAMP_BLUE = new THREE.Color('#2f7dff');

type Quality = 'high' | 'low';

/* ---------- Materialien & Geometrien (einmal pro Modul) ---------- */

// Kumiko-Gitter der Schiebetüren als kleine, prozedurale Textur (kein Download)
function makeLatticeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe6d2';
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = '#2c1d13';
  g.lineWidth = 3;
  for (let x = 0; x <= 128; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 256);
    g.stroke();
  }
  for (let y = 0; y <= 256; y += 42) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
  }
  g.lineWidth = 10;
  g.strokeRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const glowVertex = /* glsl */ `
  uniform float uFogDensity;
  uniform float uBillboard;
  varying vec2 vUv;
  varying float vFog;
  void main() {
    vUv = uv;
    vec4 mv;
    if (uBillboard > 0.5) {
      // Lichthof: Mittelpunkt der Instanz, Quad im Blickraum aufgespannt → zeigt immer zur Kamera
      mv = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float scale = length(instanceMatrix[0].xyz);
      mv.xy += position.xy * scale;
    } else {
      mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }
    float d = length(mv.xyz);
    vFog = exp(-uFogDensity * uFogDensity * d * d);
    gl_Position = projectionMatrix * mv;
  }
`;

const glowFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  varying float vFog;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float a = pow(max(0.0, 1.0 - r), 2.4);
    gl_FragColor = vec4(uColor * a * uIntensity * vFog, 1.0);
  }
`;

function glowMaterial(intensity: number, billboard: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: LAMP_BLUE },
      uIntensity: { value: intensity },
      uFogDensity: { value: FOG_DENSITY },
      uBillboard: { value: billboard ? 1 : 0 },
    },
    vertexShader: glowVertex,
    fragmentShader: glowFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/* ---------- Instanzierte Teile ---------- */

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpColor = new THREE.Color();

function Instanced({
  parts,
  geometry,
  material,
  color,
}: {
  parts: Part[];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  color?: (part: Part, i: number, out: THREE.Color) => THREE.Color;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    parts.forEach((part, i) => {
      tmpEuler.set(...(part.r ?? [0, 0, 0]));
      tmpQuat.setFromEuler(tmpEuler);
      tmpMatrix.compose(tmpPos.set(...part.p), tmpQuat, tmpScale.set(...part.s));
      mesh.setMatrixAt(i, tmpMatrix);
      if (color) mesh.setColorAt(i, color(part, i, tmpColor));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [parts, color]);
  // Die ganze Welt ist im Blick oder im Nebel; Culling einer einzigen Hülle bringt nichts.
  return <instancedMesh ref={ref} args={[geometry, material, parts.length]} frustumCulled={false} />;
}

const WOOD_DARK = new THREE.Color('#5a321d');
const WOOD_LIGHT = new THREE.Color('#7a4527');
const WOOD_LIT = new THREE.Color('#4a78e6');
const PAPER_DIM = new THREE.Color('#4d3f2c');
const PAPER_LIT = new THREE.Color('#bfe0ff');

function woodColor(part: Part, i: number, out: THREE.Color) {
  const light = part.light ?? 0;
  out.copy(WOOD_DARK).lerp(WOOD_LIGHT, ((i * 9301 + 49297) % 233280) / 233280);
  out.lerp(WOOD_LIT, light * 0.6);
  return out.multiplyScalar(0.85 + light * 1.25);
}

function paperColor(part: Part, _i: number, out: THREE.Color) {
  const light = part.light ?? 0;
  return out.copy(PAPER_DIM).lerp(PAPER_LIT, Math.min(1, light * 1.3)).multiplyScalar(0.5 + light * 1.1);
}

function lampColor(_part: Part, i: number, out: THREE.Color) {
  // leichte Unterschiede, damit nicht jede Laterne identisch leuchtet
  return out.setHSL(0.585 + (i % 5) * 0.006, 1, 0.72 + (i % 3) * 0.05).multiplyScalar(1.35);
}

function World({ quality }: { quality: Quality }) {
  const world = useMemo(() => buildCastleWorld(quality === 'high' ? 1 : 0.6), [quality]);
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const woodMat = useMemo(() => new THREE.MeshLambertMaterial({ color: '#ffffff' }), []);
  const lattice = useMemo(() => makeLatticeTexture(), []);
  const paperMat = useMemo(() => new THREE.MeshBasicMaterial({ map: lattice }), [lattice]);
  // Laternen tragen dasselbe Gitter: Papierlaterne statt leuchtender Quader
  const lampMat = useMemo(() => new THREE.MeshBasicMaterial({ map: lattice, toneMapped: false }), [lattice]);
  const haloMat = useMemo(() => glowMaterial(1.6, true), []);
  const poolMat = useMemo(() => glowMaterial(0.85, false), []);

  const halos = useMemo<Part[]>(() => world.lamps.map((l) => ({ p: l.p, s: [4.2, 4.2, 4.2] })), [world]);
  const pools = useMemo<Part[]>(
    () =>
      world.lamps.map((l: Lamp) => ({
        p: [l.p[0], l.p[1] - (l.inverted ? -1 : 1) * 0.58, l.p[2]],
        s: [4.6, 4.6, 4.6],
        r: [-Math.PI / 2, 0, 0],
      })),
    [world],
  );

  useEffect(
    () => () => {
      [box, plane, woodMat, paperMat, lampMat, haloMat, poolMat, lattice].forEach((d) => d.dispose());
    },
    [box, plane, woodMat, paperMat, lampMat, haloMat, poolMat, lattice],
  );

  return (
    <>
      <Instanced parts={world.wood} geometry={box} material={woodMat} color={woodColor} />
      <Instanced parts={world.paper} geometry={box} material={paperMat} color={paperColor} />
      <Instanced parts={world.lampBodies} geometry={box} material={lampMat} color={lampColor} />
      <Instanced parts={pools} geometry={plane} material={poolMat} />
      <Instanced parts={halos} geometry={plane} material={haloMat} />
    </>
  );
}

/* ---------- Kamera: Maus lenkt, langsames Vorwärtsgleiten ---------- */

function FlightRig({ drift }: { drift: boolean }) {
  const camera = useThree((s) => s.camera);
  const lantern = useRef<THREE.PointLight>(null);
  const ahead = useMemo(() => new THREE.Vector3(), []);
  const pointer = useRef({ x: 0, y: 0 });
  const look = useRef({ yaw: 0, pitch: 0 });
  const pos = useRef(new THREE.Vector3(0, 2.4, 6));

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05); // nach Tab-Wechsel keinen Sprung
    const t = state.clock.elapsedTime;
    const ease = 1 - Math.exp(-dt * 2.2);
    const targetYaw = -pointer.current.x * 0.75;
    const targetPitch = -pointer.current.y * 0.42;
    look.current.yaw += (targetYaw - look.current.yaw) * ease;
    look.current.pitch += (targetPitch - look.current.pitch) * ease;
    const { yaw, pitch } = look.current;

    if (drift) {
      const speed = 3.1;
      pos.current.z -= Math.cos(yaw) * speed * dt;
      pos.current.x -= Math.sin(yaw) * speed * 0.7 * dt;
      pos.current.y += Math.sin(pitch) * speed * 0.6 * dt;
      // sanft zurück in den Flugkorridor, statt hart abzuschneiden
      pos.current.x += (THREE.MathUtils.clamp(pos.current.x, -FLY_BOUNDS.x, FLY_BOUNDS.x) - pos.current.x) * ease * 2;
      pos.current.y += (THREE.MathUtils.clamp(pos.current.y, FLY_BOUNDS.yMin, FLY_BOUNDS.yMax) - pos.current.y) * ease * 2;
      if (pos.current.z < -PERIOD) pos.current.z += PERIOD; // nahtloser Sprung: die Welt ist periodisch
    }

    camera.position.set(pos.current.x, pos.current.y + (drift ? Math.sin(t * 0.7) * 0.08 : 0), pos.current.z);
    camera.rotation.set(pitch, yaw, drift ? -yaw * 0.08 : 0, 'YXZ');
    // Ein weiches Licht schwebt vor der Kamera und streift die nahe Architektur
    camera.getWorldDirection(ahead);
    lantern.current?.position.copy(camera.position).addScaledVector(ahead, 3.5).add(tmpPos.set(0, 0.8, 0));
  });

  return <pointLight ref={lantern} color="#a8bdff" intensity={14} distance={16} decay={2} />;
}

/* ---------- Canvas ---------- */

export default function CastleScene({ drift, quality, onReady }: { drift: boolean; quality: Quality; onReady?: () => void }) {
  const maxDpr = quality === 'high' ? 1.5 : 1;
  const [dpr, setDpr] = useState<number | [number, number]>([1, maxDpr]);

  return (
    <Canvas
      dpr={dpr}
      camera={{ fov: 62, near: 0.1, far: 140, position: [0, 2.4, 6] }}
      gl={{ antialias: quality === 'high', powerPreference: 'high-performance' }}
      onCreated={() => onReady?.()}
      style={{ position: 'absolute', inset: 0 }}
    >
      <color attach="background" args={[INK]} />
      <fogExp2 attach="fog" args={[INK, FOG_DENSITY]} />
      <hemisphereLight args={['#8a6142', '#1a0f08', 3.2]} />
      <ambientLight color="#3a2c36" intensity={0.8} />
      <PerformanceMonitor onDecline={() => setDpr(1)} onFallback={() => setDpr(1)} flipflops={3} />
      <World quality={quality} />
      <FlightRig drift={drift} />
    </Canvas>
  );
}
