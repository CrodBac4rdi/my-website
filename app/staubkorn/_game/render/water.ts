import * as THREE from 'three';
import { CHAMBER_RUN } from '../build/waterMesh';
import { GLSL_DUST, GLSL_LIGHT, GLSL_POWER, GLSL_RING, GLSL_ROOM, GLSL_UTIL, GLSL_WATER } from './glsl';
import type { Shared } from './shared';

/** Farbe der Bodenplatte links und rechts von x: Sie schimmert durch das Wasser */
export interface Ground {
  x: number;
  left: THREE.Color;
  right: THREE.Color;
}

/**
 * Hartrohre, Kühlkammer und Ausgleichsbehälter samt Wasser. Jeder Bildpunkt verfolgt seinen Blick: Brechung an der
 * Außenwand, Weg durchs Wasser, Austritt auf der anderen Seite, dahinter Boden oder Werkstatt. Volle Rohre decken deshalb
 * ganz, leere sind durchsichtig. Gerechnet wird in PC-Koordinaten, auf der Werkbank steht er gedreht.
 *
 * `fade` = Anteil der Totale (dort kein Guckloch), `stand` = Werkbank: Staub aus dem Schleier statt aus der Karte.
 */
export function makeWaterMaterial(shared: Shared, o: { ground: Ground; fade: { value: number }; stand: boolean }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...(shared as unknown as Record<string, THREE.IUniform>),
      uFade: o.fade, uGroundX: { value: o.ground.x }, uGroundL: { value: o.ground.left }, uGroundR: { value: o.ground.right },
    },
    defines: o.stand ? { STAND: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec4 aRun; attribute vec3 aAxis; attribute vec3 aSide;
      varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec4 vRun; varying vec3 vAxis; varying vec3 vSide;
      void main(){
        vP = position; vN = normal; vRun = aRun; vAxis = aAxis; vSide = aSide;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec3 vN; varying vec3 vW; varying vec4 vRun; varying vec3 vAxis; varying vec3 vSide;
      uniform float uTime; uniform mat4 uHome; uniform vec3 uInMin; uniform vec3 uInMax; uniform float uPool; uniform vec4 uPeekA;
      uniform float uFade; uniform float uGroundX; uniform vec3 uGroundL; uniform vec3 uGroundR;
      ${GLSL_UTIL}${GLSL_POWER}${GLSL_DUST}${GLSL_LIGHT}${GLSL_ROOM}${GLSL_RING}${GLSL_WATER}
      #define WDIR(v) ((v) * mat3(uHome))
      #define CDIR(v) (mat3(uHome) * (v))
      const float DENSE = 1.42;

      vec3 gL, gAmb; vec4 gRoom; float gLod; bool gBefore;
      // Ergebnis: Farbe (schon mit Deckung multipliziert), Deckung, Wasser davor (cm, für Staub und Schaum)
      vec3 gCol; float gA; float gHead;

      vec3 skyOf(vec3 d, float lod){ return textureLod(uEnv, WDIR(d), lod).rgb * uEnvGain; }
      float sunAt(vec3 p){ return keyShadow1(vW + WDIR(p - vP)); }
      // Trübes Wasser verwischt Schattenkanten
      float sunSoft(vec3 p, float cm, float phi){
        vec3 c = (uKeyMat * vec4(vW + WDIR(p - vP), 1.0)).xyz;
        if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
        float uv = cm * length(vec3(uKeyMat[0][0], uKeyMat[1][0], uKeyMat[2][0])), s = 0.0;
        for (int i = 0; i < 6; i++) s += step(c.z - uKeyPar.y, textureLod(uKeyMap, c.xy + skVogel(i, 6, phi) * uv, 0.0).r);
        return s / 6.0;
      }

      // Was hinter dem Rohr liegt: nach unten die Bodenplatte in der Sonne, sonst die Werkstatt
      vec3 beyond(vec3 at, vec3 d, float blur){
        vec3 sky = skyOf(d, 1.6) * mix(0.3, 1.0, gRoom.a);
        if (d.y > -0.02) return sky;
        float t = -at.y / d.y;
        vec3 f = at + d * t;
        float in_ = step(uInMin.x, f.x) * step(f.x, uInMax.x) * step(uInMin.z, f.z) * step(f.z, uInMax.z);
        vec3 alb = mix(uGroundL, uGroundR, smoothstep(-0.1, 0.1, f.x - uGroundX));
        #ifdef STAND
          float m = uVeil[0];
        #else
          float m = dustState(f.xz).x;
        #endif
        alb = mix(alb, vec3(0.29, 0.27, 0.245), smoothstep(0.04, 0.4, m));
        vec3 c = alb * (uKeyCol * gL.y * (blur > 0.0 ? sunSoft(f + vec3(0.0, 0.05, 0.0), blur, 1.0) : sunAt(f + vec3(0.0, 0.05, 0.0))) + envDiffuse(vec3(0.0, 1.0, 0.0)) * gRoom.a + gRoom.rgb);
        return mix(sky, mix(vec3(0.03), c, in_), smoothstep(0.02, -0.42, d.y));
      }

      // Luftbläschen an der Wand: x = Fläche, y = Glanzpunkt
      vec2 bubble(vec2 uv, float many){
        vec2 c = floor(uv), f = fract(uv) - 0.5;
        if (skHash(c + 7.3) > many) return vec2(0.0);
        vec2 q = f - (vec2(skHash(c + 1.7), skHash(c + 4.1)) - 0.5) * 0.5;
        float r = 0.07 + 0.14 * skHash(c + 9.2);
        return vec2(smoothstep(r, r * 0.8, length(q)) * (0.35 + 0.65 * smoothstep(r * 0.35, r * 0.95, length(q))), smoothstep(r * 0.36, 0.0, length(q - vec2(-0.3, 0.34) * r)));
      }

      // Licht, das im Wasser an den Plättchen hängen bleibt. T = was bis hierher noch durchkommt, thin = Verdünnung des Farbstoffs
      vec3 soak(inout vec3 T, float dens, float dl, float sunPath, float sun, float thin){
        vec3 sig = WATER_SIG * thin, k = exp(-(sig + dens) * dl);
        vec3 lit = uKeyCol * sun * 0.72 * exp(-(sig + dens * 0.42) * sunPath) + uKeyCol * vec3(0.012, 0.06, 0.055) * mix(0.3, 1.0, sun) + gAmb * exp(-sig * 0.35) * 0.8;
        vec3 c = T * WATER_FLAKE * lit * dens * dl * exp(-(sig + dens) * dl * 0.5);
        T *= k;
        return c;
      }

      void pipe(vec3 V, vec3 N, vec4 fl){
        float ro = length(vAxis), ri = length(vSide);
        vec3 D = vAxis / ro, A = vSide / ri, B = cross(D, A);
        // Querschnitt: Ort und Strahl in (A, B), der Rest läuft das Rohr entlang
        vec2 p = vec2(dot(N, A), dot(N, B)) * ro;
        vec3 R = refract(V, N, 1.0 / DENSE), r = vec3(dot(R, A), dot(R, B), dot(R, D));
        float a = max(dot(r.xy, r.xy), 1e-4), b = dot(p, r.xy), q = sqrt(max(b * b - a * (ro * ro - ri * ri), 0.0));
        float t0 = (-b - q) / a, t1 = (-b + q) / a;
        vec2 e0 = p + r.xy * t0, e1 = p + r.xy * t1, mid = (e0 + e1) * 0.5;

        // Wie weit steht das Wasser? Vorn läuft es unten voraus
        float s = vRun.x + r.z * (t0 + t1) * 0.5, level = dot(A * mid.x + B * mid.y, vec3(0.0, 1.0, 0.0)) / ri;
        gHead = fl.x - s - 0.55 * level * (1.0 - abs(D.y)) + 0.10 * sin(mid.x * 9.0 + uTime * 23.0) + 0.08 * sin(mid.y * 13.0 - uTime * 17.0);
        float moving = 1.0 - step(fl.y, fl.x);
        // Volle Rohre bleiben auch dort voll, wo der Blick schräg über ihr Ende hinausläuft
        if (moving < 0.5) gHead = 9.0;
        float fill = smoothstep(-0.07, 0.07, gHead);

        // leeres Rohr: in der Mitte klar, an den Rändern bricht die Wand
        vec2 v2 = vec2(dot(V, A), dot(V, B));
        float h = abs(p.x * v2.y - p.y * v2.x) / max(length(v2), 1e-3), wall = smoothstep(ri - 0.07, ri + 0.03, h);
        float aDry = mix(0.05, 0.72, wall);
        vec3 col = beyond(vP, normalize(V - N * 1.15), 0.0) * aDry * mix(1.0, 0.86, wall) + (gAmb * 0.05 + gRoom.rgb * 0.1) * (1.0 - wall);
        float al = aDry;

        if (fill > 0.0) {
          vec2 l = vec2(dot(gL, A), dot(gL, B));
          float ll = max(length(l), 0.2), phi = skIgn(gl_FragCoord.xy) * 6.2831853;
          vec2 lp = l / ll;
          vec3 T = vec3(1.0), body = vec3(0.0);
          float dl = (t1 - t0) / 3.0, n = 0.0, sun = sunSoft(vP + R * (t0 + t1) * 0.5 + gL * 0.9, 0.4, phi);
          for (int i = 0; i < 3; i++) {
            float t = t0 + dl * (float(i) + 0.5), k;
            vec2 x = p + r.xy * t;
            k = waterStreaks(x, vRun.x + r.z * t, fl.w, gLod);
            float dx = dot(x, lp);
            body += soak(T, mix(0.08, 2.7, k), dl, (sqrt(max(ri * ri - dot(x, x) + dx * dx, 0.0)) - dx) / ll, sun, 1.0);
            n = max(n, k * (1.0 - 0.3 * float(i)));
          }
          // Seidiger Schimmer: Die Plättchen richten sich in der Strömung aus
          float th = dot(normalize(gL - V), D);
          body += WATER_FLAKE * vec3(0.6, 1.0, 0.98) * n * pow(max(1.0 - th * th, 0.0), 40.0) * uKeyCol * sun * 0.28 * smoothstep(-0.5, 0.6, dot(N, gL));
          // Das volle Rohr ist eine Linse: Gegenüber der Sonne sammelt sich ihr Licht zu einem Streifen
          vec3 focus = uKeyCol * sun * exp(-WATER_SIG * 1.5 * ri) * vec3(0.7, 1.0, 0.95) * ll;
          float f1 = pow(max(dot(e1, -lp) / ri, 0.0), 12.0), f0 = pow(max(dot(e0, -lp) / ri, 0.0), 12.0);
          body += (T * f1 + f0 * 0.8) * focus * (0.8 + 1.4 * n);
          vec3 nq = normalize(A * e1.x + B * e1.y), out_ = refract(R, -nq, DENSE);
          if (dot(out_, out_) < 0.1) out_ = reflect(R, -nq);
          vec3 wet = body + T * beyond(vP + R * t1, out_, 0.7);
          // Schaum hinter der Spitze, später nur noch einzelne Bläschen
          float ang = atan(e0.y, e0.x);
          vec4 g = textureLod(uFelt, vec2(ang * 0.22, (vRun.x - fl.w) * 0.31), gLod);
          float foam = moving * smoothstep(3.4, 0.2, gHead) * smoothstep(0.25, 0.8, g.r + 0.45 * smoothstep(1.2, 0.0, gHead));
          wet = mix(wet, vec3(0.72, 0.86, 0.85) * (uKeyCol * sun * (0.35 + 0.65 * clamp(dot(N, gL), 0.0, 1.0)) + gAmb), foam * 0.8);
          vec2 bub = bubble(vec2(ang * ri * 2.6, (vRun.x - fl.w * 1.1) * 1.5), mix(0.06, 0.4, moving)) * smoothstep(-0.2, 0.7, dot(nq, vec3(0.0, -1.0, 0.0)) + 0.5);
          wet += bub.x * (gAmb * 0.35 + uKeyCol * sun * 0.12) + bub.y * uKeyCol * sun * 1.6;
          col = mix(col, wet, fill);
          al = mix(al, 1.0, fill);
        }
        gCol = col;
        gA = al;
      }

      void cup(vec3 V, vec3 N, vec4 fl, bool pool){
        vec3 P = vP - vec3(vAxis.x, 0.0, vAxis.z), R = refract(V, N, 1.0 / DENSE);
        float y0 = vAxis.y, ri = vSide.x, y1 = vSide.y, rod = vSide.z;
        float yl = pool ? uPool : mix(y0, y1, smoothstep(0.0, ${CHAMBER_RUN.toFixed(1)}, fl.x));
        if (gBefore && !pool) yl = y0;
        bool stir = fl.x > 0.0;
        float a = max(dot(R.xz, R.xz), 1e-4), b = dot(P.xz, R.xz), q = sqrt(max(b * b - a * (dot(P.xz, P.xz) - ri * ri), 0.0));
        float t0 = max((-b - q) / a, 0.0), tE = max((-b + q) / a, t0), tB = R.y < 0.0 ? (y0 - P.y) / R.y : 1e4, tT = R.y > 0.0 ? (max(y1, vP.y) - P.y) / R.y : 1e4;
        // was der Blick als Nächstes trifft: 0 Wand gegenüber, 1 Boden, 2 Decke, 3 Stab
        int hit = 0;
        if (tB < tE) { tE = tB; hit = 1; }
        if (tT < tE) { tE = tT; hit = 2; }
        if (rod > 0.0) {
          float dr = b * b - a * (dot(P.xz, P.xz) - rod * rod), tR = dr > 0.0 ? (-b - sqrt(dr)) / a : -1.0;
          if (tR > 0.0 && tR < tE) { tE = tR; hit = 3; }
        }
        vec3 e0 = P + R * t0;
        float rip = stir ? 0.018 * sin(e0.x * 5.0 + uTime * 5.0) + 0.014 * sin(e0.z * 7.0 - uTime * 6.3) : 0.0;
        float tl = abs(R.y) > 1e-4 ? (yl + rip - P.y) / R.y : 1e4, w0 = t0, w1 = tE;
        bool top = false;
        if (R.y < 0.0) { if (tl > w0) { w0 = tl; top = true; } }
        else if (tl < w1) { w1 = tl; hit = 2; }
        float len = w1 - w0;
        float edge = pow(1.0 - clamp(-dot(N, V), 0.0, 1.0), 2.5);
        gHead = stir ? 9.0 : -9.0;
        if (len <= 0.0) {
          gA = 0.05 + 0.4 * edge;
          gCol = (gAmb * 0.06 + gRoom.rgb * 0.12) + beyond(vP, normalize(V - N), 0.0) * 0.35 * edge;
          return;
        }
        vec2 lp = normalize(gL.xz);
        float ll = length(gL.xz);
        vec3 T = vec3(1.0), body = vec3(0.0), at = vec3(vAxis.x, 0.0, vAxis.z);
        // Der Behälter ist fünfmal so dick wie ein Rohr: entsprechend dünner gerechnet, sonst sähe man nur die erste Schicht
        float dl = len / 5.0, sun = 0.0, phi = skIgn(gl_FragCoord.xy) * 6.2831853, thin = pool ? 0.3 : 0.6;
        for (int i = 0; i < 5; i++) {
          vec3 x = P + R * (w0 + dl * (float(i) + 0.5));
          float dx = dot(x.xz, lp), side = (sqrt(max(ri * ri - dot(x.xz, x.xz) + dx * dx, 0.0)) - dx) / ll;
          float rr = length(x.xz), an = atan(x.z, x.x) / 6.2831853, sh = sunSoft(x + at + gL * min(side, 1.6), 0.5, phi + float(i) * 2.4);
          sun += sh * 0.2;
          // Strudel um die Mitte, ohne Naht: ganze Zahl von Wiederholungen
          float k1 = textureLod(uFelt, vec2(an * 2.0 + rr * 0.21 - fl.w * 0.011, x.y * 0.10 + rr * 0.07), gLod).a;
          float k2 = textureLod(uFelt, vec2(an * 3.0 - rr * 0.34 - fl.w * 0.019, x.y * 0.21 - rr * 0.12 + 0.4), gLod).a;
          float k = mix(0.3, smoothstep(0.38, 0.74, k1 * 0.6 + k2 * 0.44), smoothstep(0.1, 0.8, rr));
          float lid = pool ? smoothstep(0.4, -0.4, x.y + side * gL.y - y1) : 1.0;
          body += soak(T, pool ? mix(0.02, 0.42, k * k) : mix(0.1, 1.9, k), dl, pool ? side : min(side, (yl - x.y) / gL.y), sh * lid, thin);
        }
        vec3 e1 = P + R * w1, end;
        vec3 deep = (gAmb + uKeyCol * sun * 0.7) * exp(-WATER_SIG * thin * 2.0);
        if (hit == 3) {
          vec3 rn = normalize(vec3(e1.x, 0.0, e1.z));
          vec3 rr = reflect(R, rn);
          end = vec3(0.83, 0.58, 0.25) * (skyOf(rr, 1.5) + deep * 0.25 + uKeyCol * sun * 3.0 * pow(max(dot(rr, gL), 0.0), 24.0)) * exp(-WATER_SIG * thin * ri * 0.5);
        } else if (hit == 1) {
          // feine Kühlrippen aus vernickeltem Kupfer
          float f = 0.5 + 0.5 * sin(e1.x * 46.0), keep = clamp(1.4 - fwidth(e1.x) * 30.0, 0.0, 1.0);
          float fins = pool ? 0.0 : step(max(abs(e1.x), abs(e1.z)), ri * 0.62);
          end = pool ? deep * 0.05 : mix(vec3(0.62), mix(vec3(0.42), vec3(0.12 + 0.75 * f), keep), fins) * (skyOf(vec3(R.x, -R.y, R.z), 2.5) + deep * 0.6);
        } else if (hit == 2) end = WATER_FLAKE * deep * 0.4;
        else {
          vec3 nq = normalize(vec3(e1.x, 0.0, e1.z)), out_ = refract(R, -nq, DENSE);
          if (dot(out_, out_) < 0.1) out_ = reflect(R, -nq);
          end = beyond(e1 + at, out_, 1.6);
          // Gegenüber der Sonne sammelt die Säule ihr Licht, Wellen lassen es tanzen
          float w1_ = 0.12 * sin(e1.y * 3.1 + uTime * 1.7) + 0.07 * sin(e1.y * 7.3 - uTime * 2.6), f1 = pow(max(dot(normalize(e1.xz + vec2(lp.y, -lp.x) * w1_ * ri), -lp), 0.0), 26.0);
          body += T * f1 * uKeyCol * sun * exp(-WATER_SIG * thin * 2.0 * ri) * 2.6;
        }
        gCol = body + T * end;
        if (top) {
          // von oben auf den Wasserspiegel
          vec3 wn = normalize(vec3(rip * 2.4, 1.0, -rip * 1.8));
          gCol += skyOf(reflect(R, wn), 0.8) * (0.03 + 0.5 * pow(1.0 - clamp(-R.y, 0.0, 1.0), 4.0));
        }
        if (stir) {
          vec2 bub = bubble(vec2(atan(e0.z, e0.x) * ri * 1.7, e0.y * 1.7 - uTime * 1.9), 0.13) * step(e0.y, yl - 0.1);
          gCol += bub.x * (gAmb * 0.3 + uKeyCol * sun * 0.10) + bub.y * uKeyCol * sun * 1.3;
        }
        // Wasserlinie an der Glaswand
        if (pool) gCol += (gAmb * 0.4 + uKeyCol * sun * 0.22) * smoothstep(0.05, 0.0, abs(e0.y - yl - rip)) * step(abs(N.y), 0.5);
        gA = 1.0;
      }

      void main(){
        #ifndef STAND
          // Guckloch vor dem Roboter: Die Kamera schaut oft unter einem Rohr hindurch
          if (uFade < 1.0) {
            // Dicht vor der Linse lösen sich Rohre auf
            if (mix(smoothstep(2.2, 5.0, distance(vW, cameraPosition)), 1.0, uFade) < skIgn(gl_FragCoord.xy + 17.0)) discard;
            vec3 a = uPeekA.xyz - cameraPosition, p = vW - cameraPosition;
            float la = length(a), z = dot(p, a) / la, d = length(p * (la / max(z, 0.1)) - a);
            float keep = max(smoothstep(0.45, 1.5, d), smoothstep(-0.7, -0.3, z - la));
            if (mix(keep, 1.0, uFade) < skIgn(gl_FragCoord.xy)) discard;
          }
        #endif
        vec3 cam = (uHome * vec4(cameraPosition, 1.0)).xyz, V = normalize(vP - cam), N = normalize(vN);
        if (dot(N, V) > 0.0) N = normalize(N - V * dot(N, V) * 1.02);
        gL = CDIR(uKeyDir);
        gRoom = roomAt(vP + N * 0.6);
        gAmb = envDiffuse(WDIR(N)) * gRoom.a + gRoom.rgb + glowLight(vW, WDIR(N), 0.8);
        gLod = clamp(log2(max(length(fwidth(vP)) * 95.0, 1.0)), 0.0, 6.0);
        gBefore = vP.x < uWipe;
        vec4 fl = uFlow[int(vRun.y + 0.5)];
        if (gBefore) fl = vec4(-1.0, fl.y, 1.0, 0.0);
        if (vRun.z < 0.5) pipe(V, N, fl); else cup(V, N, fl, vRun.z > 1.5);

        // Glanz: Werkstatt, Sonne, Leuchtringe
        float nv = clamp(-dot(N, V), 0.0, 1.0), F = 0.04 + 0.96 * pow(1.0 - nv, 5.0), sh = sunAt(vP + N * 0.05);
        vec3 M = reflect(V, N);
        float spec = pow(clamp(dot(N, normalize(gL - V)), 0.0, 1.0), 900.0) * sh;
        gCol = gCol * (1.0 - F) + skyOf(M, 0.4) * F * mix(0.35, 1.0, gRoom.a) + uKeyCol * spec * 22.0 + ringGloss(vP, M, 0.05) * (0.06 + F);
        gA = clamp(gA + F * 0.6 + spec, 0.0, 1.0);

        // Staubfilm. Schießt das Wasser durch, schüttelt das Rohr ihn ab
        float dust = fl.z * (vRun.z < 0.5 ? 1.0 - smoothstep(-0.6, 1.6, gHead) : gBefore ? 1.0 : uVeil[int(vRun.w + 0.5)]);
        if (dust > 0.003) {
          float up = smoothstep(0.05, 0.9, N.y), m = dust * (0.13 * smoothstep(-0.9, 0.0, N.y) + 0.78 * up);
          vec2 q = vRun.z < 0.5 ? vec2(vRun.x, atan(dot(N, cross(vAxis, vSide)), dot(N, vSide)) * 0.7) : vec2(atan(N.z, N.x) * 2.9, vP.y);
          vec4 f = textureLod(uFelt, q * 0.55, gLod), g = textureLod(uFelt, q * 1.7 + 0.23, gLod + 1.0);
          float lump = textureLod(uFelt, q * 0.13 + 0.7, 0.0).a;
          m *= mix(1.0, smoothstep(0.2, 0.62, lump + 0.12), up * 0.8);
          float nz = 0.12 + 0.46 * f.r + 0.30 * g.r + 0.22 * (1.0 - f.a);
          float haze = smoothstep(0.0, 0.22, m) * (0.34 + 0.8 * g.r * f.g), cov = 1.0 - (1.0 - smoothstep(nz * 0.42, nz * 0.42 + 0.2, m)) * (1.0 - clamp(haze, 0.0, 0.8));
          vec3 c = dustAlbedo(vP.xz + vP.y * 0.7, mix(f.g, g.g, 0.4)) * (uKeyCol * sh * clamp(dot(N, gL), 0.0, 1.0) + gAmb);
          gCol = mix(gCol, c, cov);
          gA = mix(gA, 1.0, cov);
        }
        gl_FragColor = vec4(min(gCol, vec3(22.0)), gA);
      }`,
    transparent: true, depthWrite: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
  });
}
