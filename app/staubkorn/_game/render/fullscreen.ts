import * as THREE from 'three';

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Ein bildschirmfüllender Shader-Durchgang. */
export class FullscreenPass {
  readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly scene = new THREE.Scene();

  constructor(fragment: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, string | number> = {}) {
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: fragment, uniforms, defines,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    // Ein großes Dreieck statt zwei: keine Naht, weniger Quad-Overdraw
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  render(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, camera);
    renderer.autoClear = prev;
  }

  /** Shader im Hintergrund übersetzen; das Ziel bestimmt den Farbraum und damit das Programm. */
  compile(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    return renderer.compileAsync(this.scene, camera);
  }

  dispose() {
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
