import * as THREE from 'three';
import type { CaseFan, CaseMover } from '../cases/caseTypes';
import { clamp01, damp, makeRng, smoothstep } from '../core/math';
import { GLSL_LIGHT, GLSL_ROOM, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

const UP = new THREE.Vector3(0, 1, 0);

/** Teil auf einer Schiene: ruckt von Spur zu Spur, solange seine Maschine läuft */
export class MoverFx {
  running = false;
  private at = 0;
  private aim = 0;
  private wait = 0.4;
  private readonly rng = makeRng(311);

  constructor(readonly mover: CaseMover, private readonly mesh: THREE.Mesh) {
    mesh.position.set(...mover.at);
  }

  update(dt: number) {
    const { rng } = this, { at, way } = this.mover;
    if (this.running && (this.wait -= dt) < 0) {
      // Meist ein paar Spuren weiter, ab und zu quer über die ganze Scheibe
      this.aim = clamp01(rng() < 0.18 ? rng() : this.aim + (rng() < 0.6 ? 0.07 : -0.07));
      this.wait = rng.range(0.05, 0.42);
    }
    const d = this.aim - this.at, v = dt * 6;
    this.at += Math.abs(d) < v ? d : Math.sign(d) * v;
    this.mesh.position.set(at[0] + way[0] * this.at, at[1] + way[1] * this.at, at[2] + way[2] * this.at);
  }
}

/** Lüfter: Rotor hochdrehen und Bewegungsunschärfe als Glanzscheibe darüberlegen. Achse beliebig. */
export class FanFx {
  readonly disc: THREE.Mesh;
  speed = 0;
  running = false;
  private angle = 0;
  private readonly blur = { value: 0 };
  private readonly turn = { value: 0 };
  private readonly lay = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();

  constructor(shared: Shared, readonly fan: CaseFan, private readonly rotor: THREE.Mesh) {
    this.lay.setFromUnitVectors(UP, new THREE.Vector3(...fan.axis));
    rotor.position.set(...fan.at);
    rotor.quaternion.copy(this.lay);
    const g = new THREE.RingGeometry(fan.radius * 0.36, fan.radius * 0.985, 72, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), uBlur: this.blur, uTurn: this.turn, uR: { value: fan.radius } },
      vertexShader: /* glsl */ `
        varying vec3 vW; varying vec2 vP; varying vec3 vL; varying vec3 vV; uniform vec3 uKeyDir;
        void main(){
          vP = position.xz;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          // Licht und Blick in der Ebene des Rotors
          vL = transpose(mat3(modelMatrix)) * uKeyDir;
          vV = transpose(mat3(modelMatrix)) * (cameraPosition - w.xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec2 vP; varying vec3 vL; varying vec3 vV; uniform float uBlur; uniform float uTurn; uniform float uR; uniform mat4 uHome;
        ${GLSL_UTIL}${GLSL_LIGHT}${GLSL_ROOM}
        void main(){
          float r = length(vP) / uR, a = atan(vP.y, vP.x);
          // verschmierte Blätter glänzen als Fächer quer zum Licht
          float fan = pow(abs(cos(a - atan(vL.z, vL.x))), 10.0) * 0.8 + pow(abs(cos(a - atan(vV.z, vV.x))), 14.0) * 0.35;
          float streak = 0.88 + 0.12 * sin(a * 11.0 + uTurn * 0.37 + r * 3.0);
          float sh = keyShadow1(vW + uKeyDir * 0.4);
          vec4 room = roomAt((uHome * vec4(vW, 1.0)).xyz);
          vec3 c = vec3(0.012) + vec3(0.05) * envDiffuse(vec3(0.0, 1.0, 0.0)) * room.a + uKeyCol * sh * 0.055 * fan * streak + room.rgb * 0.10 * (0.4 + fan) * streak;
          float k = uBlur * 0.72 * smoothstep(1.0, 0.985, r);
          gl_FragColor = vec4(c * k, k);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.disc = new THREE.Mesh(g, m);
    this.disc.position.set(...fan.at);
    this.disc.quaternion.copy(this.lay);
    this.disc.renderOrder = 4;
    this.disc.visible = false;
  }

  update(dt: number) {
    const top = Math.abs(this.fan.speed), way = Math.sign(this.fan.speed);
    this.speed = damp(this.speed, this.running ? top : 0, this.running ? 0.75 : 1.2, dt);
    // Sichtbar gedreht wird höchstens so schnell, dass die Blätter nicht rückwärts zu laufen scheinen
    this.angle += Math.min(this.speed, 11 + (this.speed - 11) * 0.08) * dt * way;
    this.rotor.quaternion.copy(this.lay).multiply(this.spin.setFromAxisAngle(UP, this.angle));
    this.turn.value += this.speed * dt * way;
    this.blur.value = smoothstep(top * 0.17, top * 0.57, this.speed);
    this.disc.visible = !this.fan.bare && this.blur.value > 0.01;
  }

  dispose() {
    this.disc.geometry.dispose();
    (this.disc.material as THREE.Material).dispose();
  }
}
