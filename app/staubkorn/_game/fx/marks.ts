import * as THREE from 'three';

const MAX = 6;

/** Ringe am Boden: markieren Ereignisse und Ziele, als Uhr laufen sie ab. */
export class Marks {
  readonly mesh: THREE.InstancedMesh;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private used = 0;

  constructor() {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    g.setAttribute('aLook', this.look);
    g.setAttribute('aTint', this.tint);
    const m = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aLook; attribute vec3 aTint; varying vec2 vQ; varying vec3 vLook; varying vec3 vTint;
        void main(){ vQ = position.xz; vLook = aLook; vTint = aTint; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec3 vLook; varying vec3 vTint; // Restzeit 0..1, Stärke, Radius in cm
        void main(){
          float r = length(vQ), px = fwidth(r) + 1e-4, w = 0.035 / vLook.z;
          float ring = smoothstep(w + px, w, abs(r - 0.94));
          float a = atan(vQ.x, -vQ.y) / 6.2831853; a = a < 0.0 ? a + 1.0 : a;
          float on = a < vLook.x ? 1.0 : 0.22;
          float k = ring * on * vLook.y;
          if (k < 0.004) discard;
          gl_FragColor = vec4(vTint * k * 1.5, k * 0.85);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    });
    this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.name = 'Markierungen';
  }

  begin() {
    this.used = 0;
  }

  /** Welt; `left` = Restzeit 0..1 */
  ring(x: number, y: number, z: number, r: number, color: THREE.Color, left = 1, alpha = 1) {
    if (this.used >= MAX) return;
    const i = this.used++;
    this.mesh.setMatrixAt(i, this.m.makeScale(r, 1, r).setPosition(x, y, z));
    this.look.setXYZ(i, left, alpha, r);
    this.tint.setXYZ(i, color.r, color.g, color.b);
  }

  end() {
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
