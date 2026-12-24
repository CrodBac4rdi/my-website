import * as THREE from 'three';
import { FullscreenPass } from '../render/fullscreen';

/**
 * Berechnet einmalig aus der Höhenkarte, wie viel Himmel jeder Punkt in vier
 * Höhen sieht (RGBA = 0 / 0,3 / 0,8 / 1,6 cm). Ersetzt SSAO: kostet zur
 * Laufzeit nur einen Texturzugriff und rauscht nicht.
 */
export function bakeSkyVisibility(renderer: THREE.WebGLRenderer, dustTexture: THREE.Texture, rect: THREE.Vector4, nx: number, nz: number): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(nx, nz, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const pass = new FullscreenPass(
    /* glsl */ `
    uniform sampler2D tH; uniform vec4 uRect; varying vec2 vUv;
    float H(vec2 uv){ return textureLod(tH, uv, 0.0).a * 2.55; }
    void main(){
      vec4 y = vec4(0.0, 0.3, 0.8, 1.6);
      vec4 vis = vec4(0.0);
      const int DIRS = 18;
      for (int i = 0; i < DIRS; i++) {
        float a = (float(i) + 0.5) / float(DIRS) * 6.2831853;
        vec2 d = vec2(cos(a), sin(a));
        vec4 t = vec4(0.0);
        float r = 0.028;
        for (int k = 0; k < 11; k++) {
          float h = H(vUv + d * r * uRect.zw);
          t = max(t, (vec4(h) - y) / r);
          r *= 1.56;
        }
        vis += 1.0 - t / sqrt(1.0 + t * t);
      }
      gl_FragColor = vis / float(DIRS);
    }`,
    { tH: { value: dustTexture }, uRect: { value: rect } },
  );
  pass.render(renderer, rt);
  pass.dispose();
  return rt;
}
