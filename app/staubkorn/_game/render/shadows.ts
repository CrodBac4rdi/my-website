import * as THREE from 'three';
import type { Quality } from '../config/quality';

let original: string | null = null;

/**
 * Ersetzt den harten BasicShadow-Zweig durch PCSS: Schatten sind am Kontakt
 * scharf und werden mit dem Abstand weich, wie bei einem großen Fenster.
 * `light.shadow.radius` = Halbschattenbreite (uv) pro Tiefeneinheit. Alle Weiten hängen daran,
 * damit Schatten gleich weich bleiben, wenn die Karte eine größere Fläche abdeckt.
 */
export function installSoftShadows(q: Quality) {
  original ??= THREE.ShaderChunk.shadowmap_pars_fragment;
  // Die letzte getShadow-Variante ist die für BasicShadowMap (Kommentare fehlen im three-Build).
  const start = original.lastIndexOf('float getShadow(');
  const end = original.indexOf('\n\t\t}\n', start);
  if (start < 0 || end < 0 || !original.slice(start, start + 60).includes('sampler2D shadowMap')) {
    throw new Error('Staubkorn: Schatten-Shader von three.js hat sich geändert (render/shadows.ts anpassen).');
  }
  THREE.ShaderChunk.shadowmap_pars_fragment =
    original.slice(0, start) +
    /* glsl */ `
    float skIgnS(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    vec2 skVogelS(int i, int n, float phi){ float r = sqrt((float(i) + 0.5) / float(n)); float t = float(i) * 2.399963 + phi; return vec2(cos(t), sin(t)) * r; }
    float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
      vec3 c = shadowCoord.xyz / shadowCoord.w;
      // Neigung der Empfängerfläche im Lichtraum: verhindert Streifen bei flachem Licht
      vec3 dx = dFdx(c), dy = dFdy(c);
      float det = dx.x * dy.y - dx.y * dy.x;
      vec2 slope = abs(det) > 1e-14 ? vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det : vec2(0.0);
      float steep = 0.78 / shadowRadius;
      slope = clamp(slope, vec2(-steep), vec2(steep));
      if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
      c.z += shadowBias;
      float phi = skIgnS(gl_FragCoord.xy) * 6.2831853;
      float search = 0.0733 * shadowRadius;
      float sum = 0.0, cnt = 0.0;
      for (int i = 0; i < ${q.shadowBlockers}; i++) {
        vec2 o = skVogelS(i, ${q.shadowBlockers}, phi) * search;
        float z = textureLod(shadowMap, c.xy + o, 0.0).r;
        float ref = c.z + dot(slope, o);
        if (z < ref - 0.0004) { sum += ref - z; cnt += 1.0; }
      }
      if (cnt < 0.5) return 1.0;
      float pen = clamp(sum / cnt * shadowRadius, 0.9 / shadowMapSize.x, 0.127 * shadowRadius);
      float s = 0.0;
      for (int i = 0; i < ${q.shadowTaps}; i++) {
        vec2 o = skVogelS(i, ${q.shadowTaps}, phi + 1.7) * pen;
        s += step(c.z + dot(slope, o), textureLod(shadowMap, c.xy + o, 0.0).r);
      }
      return mix(1.0, s / float(${q.shadowTaps}), shadowIntensity);
    }
` +
    original.slice(end + 5);
}
