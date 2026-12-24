import * as THREE from 'three';
import type { FanSpec } from '../build/parts/cooling';
import { damp, smoothstep } from '../core/math';
import { GLSL_LIGHT, GLSL_UTIL } from '../render/glsl';
import type { Shared } from '../render/shared';

/** Lüfter: Rotor hochdrehen und Bewegungsunschärfe als Glanzscheibe darüberlegen. */
export class FanFx {
  readonly disc: THREE.Mesh;
  speed = 0;
  running = false;
  private readonly blur = { value: 0 };
  private readonly turn = { value: 0 };

  constructor(shared: Shared, readonly spec: FanSpec, private readonly rotor: THREE.Mesh) {
    const g = new THREE.RingGeometry(spec.radius * 0.43, spec.radius * 0.985, 72, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...(shared as unknown as Record<string, THREE.IUniform>), uBlur: this.blur, uTurn: this.turn, uR: { value: spec.radius } },
      vertexShader: /* glsl */ `varying vec3 vW; varying vec2 vP; void main(){ vP = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec2 vP; uniform float uBlur; uniform float uTurn; uniform float uR;
        ${GLSL_UTIL}${GLSL_LIGHT}
        void main(){
          float r = length(vP) / uR, a = atan(vP.y, vP.x);
          // verschmierte Blätter glänzen als Fächer quer zum Licht
          float la = atan(uKeyDir.z, uKeyDir.x);
          vec3 V = normalize(cameraPosition - vW);
          float va = atan(V.z, V.x);
          float fan = pow(abs(cos(a - la)), 10.0) * 0.8 + pow(abs(cos(a - va)), 14.0) * 0.35;
          float streak = 0.88 + 0.12 * sin(a * 11.0 + uTurn * 0.37 + r * 3.0);
          float sh = keyShadow1(vW + vec3(0.0, 0.12, 0.0));
          vec3 c = vec3(0.012) + vec3(0.05) * envDiffuse(vec3(0.0, 1.0, 0.0)) + uKeyCol * sh * 0.055 * fan * streak + glowLight(vW, vec3(0.0, 1.0, 0.0), 0.8) * 0.03;
          float k = uBlur * 0.8 * smoothstep(1.0, 0.985, r);
          gl_FragColor = vec4(c * k, k);
        }`,
      transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.disc = new THREE.Mesh(g, m);
    this.disc.position.set(spec.x, spec.y + 0.1, spec.z);
    this.disc.renderOrder = 4;
    this.disc.visible = false;
  }

  update(dt: number) {
    this.speed = damp(this.speed, this.running ? 42 : 0, this.running ? 0.75 : 1.2, dt);
    // Sichtbar gedreht wird höchstens so schnell, dass die Blätter nicht rückwärts zu laufen scheinen
    const seen = Math.min(this.speed, 11 + (this.speed - 11) * 0.08);
    this.rotor.rotation.y += seen * dt;
    this.turn.value += this.speed * dt;
    this.blur.value = smoothstep(7, 24, this.speed);
    this.disc.visible = this.blur.value > 0.01;
  }

  dispose() {
    this.disc.geometry.dispose();
    (this.disc.material as THREE.Material).dispose();
  }
}
