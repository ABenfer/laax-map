// 3D scene: terrain, pistes, lifts, forest, sun. World units are metres; x = east, z = south.
import * as THREE from 'three';
import { Controls } from './controls.js';
import * as M from './models.js';
import { build } from './piste.js';

export const W = 19000, H = 17000, VE = 1.3;            // model size in metres, height exaggeration
export const COL = ['#0a5fd0', '#dc1f2e', '#15181c', '#f2b705', '#8b9296', '#c8147d'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

/* ---------- height field ---------- */
export class Terrain {
  constructor(json, raw) {
    this.w = json.w; this.h = json.h; const n = this.w * this.h, lo = raw.subarray(0, n), hi = raw.subarray(n);
    const z = this.z = new Float32Array(n);
    let first = 0;
    for (let i = 0, k = 0; i < this.h; i++) {
      let v = 0;
      for (let j = 0; j < this.w; j++, k++) {
        const d = ((lo[k] | hi[k] << 8) << 16) >> 16;
        if (j === 0) { first += d; v = first; } else v += d;
        z[k] = v / 10;
      }
    }
  }
  at(x, y) {                                            // bilinear height in real metres
    const c = clamp((x + W / 2) / 25, 0, this.w - 1.001), r = clamp((y + H / 2) / 25, 0, this.h - 1.001);
    const i = r | 0, j = c | 0, f = r - i, g = c - j, k = i * this.w + j, z = this.z;
    return (z[k] * (1 - g) + z[k + 1] * g) * (1 - f) + (z[k + this.w] * (1 - g) + z[k + this.w + 1] * g) * f;
  }
  normal(x, y) {                                        // true (unexaggerated) normal
    const e = 25, a = this.at(x - e, y) - this.at(x + e, y), b = this.at(x, y - e) - this.at(x, y + e), l = Math.hypot(a, 2 * e, b);
    return [a / l, 2 * e / l, b / l];
  }
  lit(x, y, sun) {                                      // is this point in direct sun?
    if (sun.y <= 0.05) return false;                     // ranges beyond the map edge hide a sun this low
    const n = this.normal(x, y); if (n[0] * sun.x + n[1] * sun.y + n[2] * sun.z < 0.02) return false;
    const hl = Math.hypot(sun.x, sun.z), dx = sun.x / hl, dz = sun.z / hl, tan = sun.y / hl, h0 = this.at(x, y) + 4;
    for (let t = 40; t < 9000; t *= 1.09) {
      const px = x + dx * t, pz = y + dz * t; if (Math.abs(px) > W / 2 || Math.abs(pz) > H / 2) return true;
      const ray = h0 + tan * t; if (ray > 3300) return true; if (this.at(px, pz) > ray) return false;
    }
    return true;
  }
}

/* ---------- sun position (NOAA approximation) for Crap Sogn Gion ---------- */
export function sunAt(date, minutes) {                  // minutes = local wall-clock time
  const lat = 46.835 * Math.PI / 180, lon = 9.215, y = date.getFullYear();
  const lastSun = m => { const d = new Date(y, m + 1, 0); return d.getDate() - d.getDay(); };
  const md = date.getMonth() * 100 + date.getDate(), dst = md >= 200 + lastSun(2) && md < 900 + lastSun(9);
  const doy = Math.round((Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 0)) / 864e5);
  const utc = minutes - (dst ? 120 : 60), g = 2 * Math.PI / 365 * (doy - 1 + (utc / 60 - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const ha = ((utc + eq + 4 * lon) / 4 - 180) * Math.PI / 180;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: -Math.cos(az) * Math.cos(el), el: el * 180 / Math.PI, az: az * 180 / Math.PI };
}

/* ---------- shared GLSL ---------- */
const COMMON = `
uniform vec3 uSun, uSunCol, uSky, uGround, uHor, uZen; uniform float uDay; uniform sampler2D uShade; uniform vec3 uCam;
const vec2 SIZE = vec2(${W}.0, ${H}.0);
vec2 mapUv(vec3 p){ return p.xz / SIZE + .5; }
vec3 skyLight(vec3 N){                                          // light from the open sky: brightest towards the sun, a little back from the snow
  vec2 s = normalize(uSun.xz + 1e-4); float to = dot(N.xz, s); vec3 c = mix(uGround, uSky, N.y * .5 + .5);
  c *= .80 + .55 * smoothstep(-.6, .75, to) * (.35 + .65 * uDay); return c + mix(uHor, uSunCol, .3) * max(to, 0.) * .20 * smoothstep(-.12, .12, uSun.y) + uGround * (1. - N.y) * .35;
}
vec3 skyCol(vec3 d){
  float h = d.y; vec3 c = mix(uHor, uZen, pow(clamp(h, 0., 1.), .55));
  float s = max(dot(d, normalize(uSun)), 0.);
  c += uSunCol * (pow(s, 6.) * .10 + pow(s, 60.) * .18 + pow(s, 1800.) * 2.5) * smoothstep(-.12, .05, uSun.y) * smoothstep(-.12, .02, h);
  vec3 mist = mix(uHor, uGround, .28);
  return mix(c, mist, smoothstep(.02, -.35, h));
}
vec3 finish(vec3 c){ c *= .66; float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, 1.16), 0.); c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = mix(c, c * c * (3. - 2. * c), .28); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
vec3 air(vec3 c, vec3 p){
  vec3 v = p - uCam; float d = length(v); vec3 dir = v / d;
  vec2 q = SIZE * .5 - abs(p.xz); float e = min(q.x, q.y);
  float edge = 1. - smoothstep(40., 1150., e + 260. * sin(p.x * .0011 + 1.) * sin(p.z * .0013));
  float hz = 1. - exp(-pow(d * .0000165, 1.6)); hz *= mix(1.25, .75, clamp(p.y / 4000., 0., 1.));
  return mix(c, skyCol(vec3(dir.x, min(dir.y, .02), dir.z)), clamp(max(edge, hz), 0., 1.));
}`;

const TERRAIN_V = `
varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const TERRAIN_F = `
varying vec3 vP; uniform sampler2D uNrm, uAux, uGroom, uNoise, uDose, uDepth; uniform vec4 uDepR; uniform float uLens, uLensA, uDays, uZoneOn, uZoneH, uAsp[8];
vec3 depthCol(float d){                                       // snow depth classes in cm, same colours as DEPTH in freeride.js
  vec3 k = d < 30. ? vec3(.80,.94,.86) : d < 60. ? vec3(.50,.84,.88) : d < 90. ? vec3(.22,.62,.90) : d < 120. ? vec3(.13,.36,.84) : d < 160. ? vec3(.30,.18,.70) : d < 200. ? vec3(.56,.12,.62) : vec3(.84,.10,.46);
  return pow(k, vec3(2.2));
}
vec3 slopeCol(float a){                                         // the classes used on Swiss slope maps: 30, 35, 40, 45 degrees
  vec3 y = vec3(.98, .80, .02), o = vec3(.98, .36, .02), r = vec3(.85, .02, .06), v = vec3(.40, .06, .55); float w = max(fwidth(a), .15);
  return mix(mix(mix(y, o, smoothstep(35. - w, 35. + w, a)), r, smoothstep(40. - w, 40. + w, a)), v, smoothstep(45. - w, 45. + w, a));
}
${COMMON}
void main(){
  vec2 uv = mapUv(vP); vec4 nh = texture2D(uNrm, uv); vec3 N = normalize(nh.xyz); float hgt = nh.w * 1000. + 1900.;
  vec4 aux = texture2D(uAux, uv); float ao = aux.r, forest = aux.g; float groom = texture2D(uGroom, uv).r;
  float dist = length(vP - uCam);
  vec4 n1 = texture2D(uNoise, vP.xz / 1500.), n2 = texture2D(uNoise, vP.zx / 340.), n3 = texture2D(uNoise, vP.xz / 52.);
  float near = smoothstep(5200., 500., dist), mid = smoothstep(16000., 3000., dist);
  float slope = 1. - N.y;                                               // .2 is about 37 degrees
  float rock = smoothstep(.215, .36, slope + (n1.b - .5) * .10 + (n2.b - .5) * .13 * mid + smoothstep(1300., 2700., hgt) * .02) * (1. - groom);
  // small-scale relief
  vec2 g = (n2.rg - .5) * (.10 + rock * .9) * mid + (n3.rg - .5) * (.14 + rock * 1.1) * near;
  g *= 1. - groom * .85;
  vec3 Nd = normalize(N * vec3(1.55, 1., 1.55) + vec3(g.x, 0., g.y));                 // light reads the relief a little stronger than it is
  vec3 snow = vec3(.86, .90, .96);
  // bedded limestone: horizontal strata on the cliffs
  float band = sin(hgt * .085 + n1.b * 9. + n2.b * 2.5) * .5 + .5;
  vec3 stone = mix(vec3(.20, .195, .20), vec3(.42, .385, .345), band * .65 + n2.b * .35);
  stone = mix(stone, snow, smoothstep(.52, .8, n2.b + (Nd.y - .72) * 1.4) * .75);
  vec3 alb = mix(snow, stone, rock);
  float wood = smoothstep(.10, .55, forest + (n2.b - .5) * .45) * (1. - groom);
  alb = mix(alb, mix(vec3(.030, .062, .055), vec3(.30, .37, .39), smoothstep(.35, .95, n3.b * .75 * near + n2.b * .55)), wood * .92);
  alb += groom * .02;
  float sh = texture2D(uShade, uv).r;
  float nl = dot(Nd, uSun); float dif = max(mix(nl, nl * .8 + .2, (1. - rock) * .18), 0.) * sh;
  vec3 amb = skyLight(normalize(N * .6 + Nd * .4)) * mix(.42, 1.06, ao);
  vec3 c = alb * (uSunCol * dif + amb);
  float rim = sh * (1. - sh) * 4.; c += alb * vec3(1., .42, .16) * rim * .10 * uDay * dot(uSunCol, vec3(.4));   // warm edge where sun meets shade
  vec3 V = normalize(uCam - vP); float gl = pow(max(dot(reflect(-uSun, Nd), V), 0.), 24.);
  c += uSunCol * gl * sh * (1. - rock) * (1. - wood) * .16;
  float sp = step(.985, texture2D(uNoise, vP.xz / 23.).a) * smoothstep(900., 100., dist); c += uSunCol * sp * sh * (1. - rock) * .6;
  if (uLens > .5) {
    float ang = degrees(acos(clamp(N.y, 0., 1.))), lit = .30 + 1.05 * dot(c, vec3(.3, .5, .2)), w = max(fwidth(ang), .2);
    if (uLens < 1.5) {                                          // steepness, strongest where the bulletin puts the danger
      float a = smoothstep(30. - w, 30. + w, ang), b = atan(N.x, -N.z) / .7853982; int k = int(mod(floor(b + .5) + 8., 8.));
      float zone = uZoneOn * uAsp[k] * smoothstep(uZoneH - 8., uZoneH + 8., hgt), st = (vP.x + vP.z * .6 + hgt * 1.3) / clamp(dist * .012, 7., 90.), fs = fwidth(st);
      float hat = zone * (1. - smoothstep(.16, .16 + fs * 1.5, abs(fract(st) - .5))) * (1. - smoothstep(.4, .9, fs));
      vec3 k3 = slopeCol(ang) * lit; k3 = mix(k3, k3 * .38, hat * .75); c = mix(c, k3, a * mix(uZoneOn > .5 ? .34 : .62, .84, zone) * uLensA);
    } else if (uLens > 2.5) {                                   // estimated snow depth, blended a little across class edges
      vec2 t = (vP.xz - uDepR.xy) / uDepR.zw; float d = texture2D(uDepth, t).r, f = clamp(fwidth(d) * .8, .6, 9.);
      vec3 k3 = (depthCol(d - f) + depthCol(d) + depthCol(d + f)) / 3.; c = mix(c, k3 * (.45 + lit * .5), smoothstep(6., 14., d) * .90 * uLensA * (1. - rock * .55));
    } else {                                                    // snow: little sun since the last snowfall and enough height = likely still soft
      float q = 1. - smoothstep(.4, 4.2, texture2D(uDose, uv).r * 9. * (.7 + .15 * uDays)); q = clamp(q - (1. - smoothstep(1300., 1900., hgt)) * .5, 0., 1.);
      vec3 cold = vec3(.05, .30, .95), mid = vec3(.86, .90, .95), sun = vec3(.98, .56, .10); vec3 k3 = q > .5 ? mix(mid, cold, (q - .5) * 2.) : mix(sun, mid, q * 2.);
      c = mix(c, k3 * lit, abs(q - .5) * 1.45 * uLensA * (1. - rock * .8) * (1. - wood * .8));
    }
  }
  gl_FragColor = vec4(finish(air(c, vP)), 1.);
}`;

const SHADE_F = `
varying vec2 vUv; uniform sampler2D uNrm; uniform vec3 uSun;
float ht(vec2 p){ return texture2D(uNrm, p).w * 1000. + 1900.; }
void main(){
  if (uSun.y < -.02) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  float hl = length(uSun.xz); vec2 d = uSun.xz / hl; float tn = max(uSun.y, .004) / hl; float h0 = ht(vUv) + 5.;
  float s = 1., t = 30.;
  for (int i = 0; i < 96; i++) {
    vec2 p = vUv + d * t / vec2(${W}., ${H}.); if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1.) break;
    float ray = h0 + tn * t; if (ray > 3300.) break;
    s = min(s, .5 + (ray - ht(p)) / (t * .022 + 6.)); if (s < 0.) break;
    t += 18. + t * .045;
  }
  s = clamp(s, 0., 1.); s = s * s * (3. - 2. * s); gl_FragColor = vec4(vec3(s * smoothstep(-.01, .03, uSun.y)), 1.);
}`;

const CLIP = `uniform float uPull;
vec4 clip(vec3 p, float k){ vec4 a = projectionMatrix * viewMatrix * vec4(p, 1.); vec3 t = uCam - p; vec4 b = projectionMatrix * viewMatrix * vec4(p + t * min(k / length(t), .5), 1.); a.z = b.z / b.w * a.w; return a; }`;

/* groomed piste surface. Far away it is a coloured line, close up it is corduroy between marker poles */
const PIS_V = `
attribute vec3 aSide, aLat; attribute vec4 aInfo; varying vec3 vP, vN, vS, vL; varying vec4 vI; varying float vD; ${COMMON} ${CLIP}
uniform float uSel, uHover; uniform float uShow[6];
void main(){
  float d = length(position - uCam), hot = step(abs(aInfo.x - uSel), .5), hov = step(abs(aInfo.x - uHover), .5);
  float want = min(d * .0028 * (1. + hot * .7 + hov * .35), 60.), ex = max(want - aLat.y, 0.);
  vec3 p = position + aSide * clamp(aInfo.z, -1.12, 1.12) * ex; float fl = smoothstep(0., 14., ex);
  p.y += fl * (abs(aInfo.z) > 1.2 ? 4. : abs(aInfo.z) > 1.05 ? -1. : 0.) + d * .0004;
  vP = p; vN = normal; vS = normalize(aSide); vL = vec3(aLat.x + sign(aLat.x) * ex, aLat.y + ex, aLat.z); vI = vec4(hot, aInfo.yzw); vD = d;
  gl_Position = clip(p, uPull + d * .012 + aInfo.y * d * .0010 + hot * d * .003 + mod(aLat.z, 13.) * d * .00004);
  if (uShow[int(aInfo.y + .5)] < .5) gl_Position = vec4(2., 2., 2., 1.);
}`;
const PIS_F = `
varying vec3 vP, vN, vS, vL; varying vec4 vI; varying float vD; ${COMMON}
uniform vec3 uCol[6]; uniform float uTime, uDim, uRide; uniform sampler2D uNoise;
float groove(float x, float w){ float f = fwidth(x) / w; return cos(x * 6.2832 / w) * (1. - smoothstep(.22, .55, f)); }
void main(){
  int k = int(vI.y + .5); vec3 col = pow(uCol[k], vec3(2.2)); float e = abs(vI.z), hw = vL.y;
  float inn = 1. - smoothstep(.985, 1.03, e);
  vec4 n1 = texture2D(uNoise, vP.xz / 19.), n2 = texture2D(uNoise, vec2(vL.x / 9., vI.w / 160.)), n3 = texture2D(uNoise, vP.xz / 5.3);
  float cord = groove(vL.x, .34) * .55 + groove(vL.x, 1.36) * .20;                       // fine tiller grooves, then what is left of them from further off
  float lane = abs(fract(vL.x / 5.4 + .5) - .5) * 5.4; float seam = (1. - smoothstep(.05, .22 + fwidth(vL.x), lane)) * (1. - smoothstep(250., 900., vD));
  vec3 N = normalize(vN); float nearF = 1. - smoothstep(60., 420., vD);
  N = normalize(N + vS * cord * inn * .34 + vS * seam * .10 * inn + vec3(n1.r - .5, 0., n1.g - .5) * mix(.75 * nearF + .25, .10, inn) + vec3(n3.r - .5, 0., n3.g - .5) * .35 * nearF * (1. - inn));
  float polish = smoothstep(.56, .8, n2.b) * inn * .5;
  vec3 snow = mix(vec3(.84, .89, .965), vec3(.78, .86, .96), polish); snow *= 1. + cord * inn * .05 - seam * .05;
  float sh = texture2D(uShade, mapUv(vP)).r, nl = max(dot(N, uSun), 0.);
  float lip = smoothstep(1.02, 1.12, e) * (1. - smoothstep(1.12, 1.25, e)); vec3 amb = skyLight(N);
  vec3 c = snow * (uSunCol * mix(nl, nl * .8 + .2, .18) * sh + amb * (1. - .10 * step(1.12, e) + lip * .12));
  vec3 Vw = normalize(uCam - vP); c += uSunCol * pow(max(dot(reflect(-uSun, N), Vw), 0.), 30.) * sh * (.14 + polish * .5);
  // colour: grows inward from the edges with distance
  float f = smoothstep(100., 4600., vD); float lit = mix(.95, 1.5, sh * .55 + .45 * uDay);
  float band = smoothstep(1. - f * 1.25 - fwidth(e), 1. - f * 1.25 + fwidth(e), e) * step(e, 1.0) * step(.002, f);
  float fw = max(fwidth(e), .02); float cas = smoothstep(.93 - fw, .93 + fw, e) * (1. - smoothstep(1.13, 1.2, e)) * smoothstep(.0, .5, f);
  float show = mix(uDim, 1., vI.x); vec3 paint = col * lit;
  float per = hw * 4.5, s = fract((vI.w - uTime * hw * 1.7) / per + e * .30), chev = vI.x * smoothstep(0., .05, s) * smoothstep(.34, .29, s) * step(e, .8) * (1. - uRide);
  c = mix(c, paint, smoothstep(.02, .30, f) * .30 * show * step(e, 1.)); c = mix(c, paint, band * show); c = mix(c, vec3(lit), cas * .9 * show);
  c = mix(c, mix(paint, vec3(lit), f), chev * mix(.62, .9, f));
  float fe = fwidth(e), al = 1. - smoothstep(1.14 - fe, 1.14 + fe * .6, e) * smoothstep(.45, .8, f); if (al < .01) discard;
  gl_FragColor = vec4(finish(air(c, vP)), al);
}`;

/* ribbons that lie on the snow, width follows the zoom */
const RIB_V = `
attribute vec3 aSide, aNorm; attribute vec4 aInfo; varying vec4 vI; varying vec3 vP; varying float vE, vHalf; ${COMMON} ${CLIP}
uniform float uSel, uHover, uWide, uLift; uniform float uShow[6];
void main(){
  float d = length(position - uCam); float hot = step(abs(aInfo.x - uSel), .5); float hov = step(abs(aInfo.x - uHover), .5);
  float w = clamp(d * .0028, 4.5, 46.) * uWide * (1. + hot * .75 + hov * .35);
  int k = int(aInfo.y + .5); w *= uShow[k];
  vec3 p = position + aSide * aInfo.z * w + aNorm * (1.2 + d * .0011 + uLift);
  vI = aInfo; vI.x = hot; vE = aInfo.z; vHalf = w; vP = p;
  gl_Position = clip(p, uPull + 3. + d * (.018 + uLift * .002 + hot * .002));
}`;
const RIB_F = `
varying vec4 vI; varying vec3 vP; varying float vE, vHalf; ${COMMON}
uniform vec3 uCol[6]; uniform float uTime, uDim, uFlow, uNear;
void main(){
  if (vHalf < .5) discard;
  int k = int(vI.y + .5); vec3 c = pow(uCol[k], vec3(2.2)); float e = abs(vE);
  float sel = max(vI.x, uFlow);
  float aa = fwidth(e) * 1.2; float a = 1. - smoothstep(1. - aa, 1., e);
  float cas = smoothstep(.82 - aa, .82 + aa, e); vec3 rim = vec3(1.); if (k == 3) rim = vec3(.10, .08, .02);
  float per = vHalf * 7.; float s = fract((vI.w - uTime * vHalf * 2.6) / per + e * .32);
  float chev = sel * smoothstep(.0, .06, s) * smoothstep(.30, .24, s) * (1. - cas);
  if (k == 3 && sel < .5) { float ds = fract(vI.w / (vHalf * 5.)); a *= smoothstep(.0, .05, ds) * smoothstep(.72, .67, ds); }
  c = mix(c, vec3(1.), cas * .92); c = mix(c, rim, cas * step(2.5, float(k)) * step(float(k), 3.5) * .8);
  c = mix(c, k == 3 ? vec3(.05) : vec3(1.), chev * .85);
  float sh = texture2D(uShade, mapUv(vP)).r;
  c *= mix(.95, 1.5, sh * .55 + .45 * uDay);
  float dim = mix(uDim, 1., sel) * smoothstep(uNear, uNear * 2.4, length(vP - uCam)) * (uNear > 70. ? mix(1., .55, uFlow) : 1.);
  gl_FragColor = vec4(finish(air(c, vP)), a * dim); if (gl_FragColor.a < .02) discard;
}`;

/* cables: thin lines, constant width on screen */
const CAB_V = `
attribute vec3 aDir; attribute vec2 aInfo; varying vec3 vP; varying float vS; uniform vec2 uRes; uniform float uSelL, uPx, uMode, uRun[32]; uniform vec3 uCam; varying float vR;
void main(){
  vP = position; vec4 a = projectionMatrix * viewMatrix * vec4(position, 1.), b = projectionMatrix * viewMatrix * vec4(position + aDir * 20., 1.);
  vec2 t = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-6); vS = step(abs(aInfo.x - uSelL), .5); vR = uRun[int(aInfo.x + .5)];
  a.xy += vec2(-t.y, t.x) * aInfo.y * (uPx * (1. + vS * 1.6) * (uMode > 1.5 ? 2.6 : uMode > .5 ? .7 : 1.)) / uRes * a.w; a.z -= .0003 * a.w; gl_Position = a;
}`;
const CAB_F = `varying vec3 vP; varying float vS, vR; uniform float uMode; ${COMMON} void main(){ vec3 c = vec3(.12, .135, .16); if (uMode > 1.5) c = mix(vec3(.80, .06, .08), vec3(.0, .40, .20), vR); else if (uMode > .5) c = vec3(.42, .46, .52); c = mix(c, vec3(.9, .02, .3), vS); gl_FragColor = vec4(finish(air(c, vP)), 1.); }`;

/* instanced props: trees, houses, cabins, pylons */
const PROP_V = `
attribute vec3 color; attribute float aM; varying vec3 vN, vP, vC; varying vec2 vBase; varying float vY, vR, vM; uniform float uScale, uGrow; ${COMMON} ${CLIP}
void main(){
  #ifdef USE_INSTANCING
  mat4 m = instanceMatrix; vR = fract(sin(float(gl_InstanceID) * 78.233 + 3.1) * 4375.85);
  #else
  mat4 m = modelMatrix; vR = .5;
  #endif
  vBase = m[3].xz; float g = uGrow > 0. ? clamp(length(uCam - m[3].xyz) * uGrow, 1., 3.4) : 1.;
  vec4 p = m * vec4(position * uScale * g, 1.); vP = p.xyz; vN = mat3(m) * normal; vC = color; vM = aM; vY = position.y;
  #ifdef USE_INSTANCING_COLOR
  if (aM > 3.5 && aM < 4.5) vC *= instanceColor;
  #endif
  gl_Position = uPull > 0. ? clip(p.xyz, uPull) : projectionMatrix * viewMatrix * p;
}`;
const PROP_F = kind => `
varying vec3 vN, vP, vC; varying vec2 vBase; varying float vY, vR, vM; ${COMMON}
void main(){
  vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; vec3 k = vC; vec3 V = normalize(uCam - vP);
  if (vM > 2.5 && vM < 3.5) k = .5 + .42 * cos(6.283 * (vR + vec3(0., .33, .62)));
  vec3 c = pow(k, vec3(2.2)); float sh = texture2D(uShade, vBase / SIZE + .5).r;
  ${kind === 'tree' ? 'c = mix(c * (.7 + vR * .6), vec3(.80,.86,.92), smoothstep(.45, 1.0, N.y + (vR - .5) * .35 + vY * .012) * .5);' : ''}
  float dif = max(dot(N, uSun) * .85 + .15, 0.) * sh; vec3 amb = skyLight(N);
  vec3 o = c * (uSunCol * dif + amb);
  float spec = pow(max(dot(reflect(-uSun, N), V), 0.), 40.) * sh, fr = pow(1. - max(dot(N, V), 0.), 4.);
  if (vM > .5 && vM < 1.5) { vec3 q = reflect(-V, N); o = mix(vec3(.010, .030, .045), skyCol(normalize(vec3(q.x, abs(q.y) + .05, q.z))), .17 + fr * .65) + uSunCol * spec * 1.6 + vec3(1.5, .85, .35) * (1. - uDay) * .75; }
  else if (vM > 1.5 && vM < 2.5) o += (uSunCol * spec + skyCol(reflect(-V, N)) * (.05 + fr * .3)) * .5;
  else if (vM > 3.5 && vM < 4.5) o += (uSunCol * spec * .5 + uSky * fr * .4);
  ${kind === 'house' ? 'float win = step(vC.r, .62) * step(abs(N.y), .1); vec2 q = fract(vec2((vP.x + vP.z) * .16, vP.y * .2)); o += vec3(1.7,.95,.35) * win * step(.35, q.x) * step(q.x, .7) * step(.3, q.y) * step(q.y, .75) * step(.25, vR) * (1. - uDay); o += vec3(1.5,.72,.22) * step(.3, vR) * (1. - uDay) * smoothstep(300., 2600., length(vP - uCam)) * .9;' : ''}
  gl_FragColor = vec4(finish(air(o, vP)), 1.);
}`;

/* ---------- helpers ---------- */
function boxBlur(src, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let i = 0; i < h; i++) { let s = 0; for (let j = 0; j < w; j++) { s += src[i * w + j]; I[(i + 1) * (w + 1) + j + 1] = I[i * (w + 1) + j + 1] + s; } }
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) {
    const a = Math.max(0, i - r), b = Math.min(h, i + r + 1), c = Math.max(0, j - r), d = Math.min(w, j + r + 1);
    out[i * w + j] = (I[b * (w + 1) + d] - I[a * (w + 1) + d] - I[b * (w + 1) + c] + I[a * (w + 1) + c]) / ((b - a) * (d - c));
  }
  return out;
}
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function noiseField(n, oct, f0) {                       // tileable value-noise fbm
  const out = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0, f = f0; o < oct; o++, f *= 2) {
    const g = Float32Array.from({ length: f * f }, rnd);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const y = i / n * f, x = j / n * f, a = y | 0, b = x | 0, u = y - a, v = x - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), a1 = (a + 1) % f, b1 = (b + 1) % f;
      out[i * n + j] += amp * ((g[a * f + b] * (1 - t) + g[a * f + b1] * t) * (1 - s) + (g[a1 * f + b] * (1 - t) + g[a1 * f + b1] * t) * s);
    }
    sum += amp; amp *= .55;
  }
  return out.map(v => clamp((v / sum - .5) * 1.7 + .5, 0, 1));
}
const merge = M.merge, box = M.box;
export function densify(p, step) {
  const out = [p[0].slice()];
  for (let i = 1; i < p.length; i++) {
    const [a, b] = p[i - 1], [c, d] = p[i], n = Math.max(1, Math.round(Math.hypot(c - a, d - b) / step));
    for (let k = 1; k <= n; k++) out.push([a + (c - a) * k / n, b + (d - b) * k / n]);
  }
  return out;
}
export const VILLAGES = [['Flims Dorf', 2979, 501, 90, 330], ['Flims Waldhaus', 3280, 1290, 80, 360], ['Laax', 861, 3930, 80, 340], ['Falera', -1263, 4569, 55, 220], ['Laax Murschetg', 1450, 2440, 34, 180], ['Fidaz', 4516, 320, 26, 200]];

/* ---------- scene ---------- */
export class Scene {
  constructor(canvas, terrain, ski, onFrame) {
    this.T = terrain; this.ski = ski; this.canvas = canvas; this.onFrame = onFrame;
    this.lite = matchMedia('(pointer:coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4;
    const R = this.R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
    // sharp when still, lighter while moving
    this.sdpr = Math.min(devicePixelRatio || 1, 2.5); this.mdpr = Math.min(this.sdpr, this.lite ? 2 : 1.75); this.dpr = this.sdpr; R.setPixelRatio(this.dpr); this.frames = 0;
    this.S = new THREE.Scene(); this.C = new THREE.PerspectiveCamera(38, 1, 20, 60000);
    const v3 = () => ({ value: new THREE.Vector3() });
    this.U = { uSun: v3(), uSunCol: v3(), uSky: v3(), uGround: v3(), uHor: v3(), uZen: v3(), uDay: { value: 1 }, uCam: v3(), uShade: { value: null }, uNrm: { value: null }, uAux: { value: null }, uGroom: { value: null }, uNoise: { value: null }, uDose: { value: null }, uDepth: { value: null }, uDepR: { value: new THREE.Vector4(0, 0, 1, 1) }, uLens: { value: 0 }, uLensA: { value: 1 }, uDays: { value: 2 }, uZoneOn: { value: 0 }, uZoneH: { value: 2000 }, uAsp: { value: [0, 0, 0, 0, 0, 0, 0, 0] } };
    this.minutes = 660; this.built = build(terrain, VE, ski); this.pullK = this.lite ? 7 : 2.2;
    this.maps(); this.sky(); this.land(); this.pistes(); this.lifts(); this.forest(); this.villages(); this.huts();
    this.K = new Controls(this.C, canvas, terrain, VE, [-8300, 7600, -7000, 7600], () => { this.fly = null; }, () => this.wake()); this.rideInput();
    this.resize(); this.home(true);
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }
  mat(vs, fs, extra = {}, opt = {}) { return new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...this.U, uPull: { value: 0 }, uGrow: { value: 0 }, ...extra }, ...opt }); }
  pos(x, z, up = 0) { return new THREE.Vector3(x, this.T.at(x, z) * VE + up, z); }

  tiles(geo, mat, items, set, own) {                    // instanced props in map tiles, so that what is off screen costs nothing
    const G = new Map(); for (const it of items) { const k = Math.floor((it.x + W / 2) / 2400) * 100 + Math.floor((it.z + H / 2) / 2400); G.has(k) ? G.get(k).push(it) : G.set(k, [it]); }
    return [...G.values()].map(L => { const m = new THREE.InstancedMesh(own ? own(L) : geo, mat, L.length); L.forEach((it, i) => set(m, it, i)); m.computeBoundingSphere(); m.boundingSphere.radius += 60; m.full = L.length; this.S.add(m); return m; });
  }
  maps() {
    const { w, h, z } = this.T, nrm = new Uint16Array(w * h * 4), hf = THREE.DataUtils.toHalfFloat;
    const b1 = boxBlur(z, w, h, 3), b2 = boxBlur(z, w, h, 10), b3 = boxBlur(z, w, h, 34);
    // groomed areas
    const cv = document.createElement('canvas'); cv.width = this.lite ? 1520 : 3040; cv.height = cv.width * H / W;
    const c = cv.getContext('2d'), s = cv.width / W, X = x => (x + W / 2) * s, Y = y => (y + H / 2) * s;
    c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = c.lineCap = 'round';
    const path = (k, p, f) => { k.beginPath(); p.forEach(([x, y], i) => i ? k.lineTo(f(x, W), f(y, H)) : k.moveTo(f(x, W), f(y, H))); };
    const F = (v, S) => (v + S / 2) * s;
    for (const a of this.ski.groomed) if (a.d !== 3) { path(c, a.p, F); c.fill(); }
    c.lineWidth = 22 * s; for (const p of this.ski.pistes) for (const g of p.segs) if (g.d !== 3) { path(c, g.p, F); c.stroke(); }
    const gt = this.U.uGroom.value = new THREE.CanvasTexture(cv); gt.flipY = false; gt.anisotropy = 8;
    // forest clearings
    const k2 = document.createElement('canvas'); k2.width = w; k2.height = h; const c2 = k2.getContext('2d', { willReadFrequently: true }), G = (v, S) => (v + S / 2) / 25;
    c2.fillStyle = c2.strokeStyle = '#fff'; c2.lineJoin = c2.lineCap = 'round';
    c2.lineWidth = 2; for (const a of this.ski.groomed) { path(c2, a.p, G); c2.fill(); c2.stroke(); }
    c2.lineWidth = 3; for (const p of this.ski.pistes) for (const g of p.segs) { path(c2, g.p, G); c2.stroke(); }
    c2.lineWidth = 1.6; for (const l of this.ski.lifts) { path(c2, l.p, G); c2.stroke(); }
    const clr = c2.getImageData(0, 0, w, h).data;
    const ends = this.ski.lifts.flatMap(l => [l.p[0], l.p.at(-1)]); this.keep = (x, z) => clr[(clamp(Math.round((z + H / 2) / 25), 0, h - 1) * w + clamp(Math.round((x + W / 2) / 25), 0, w - 1)) * 4 + 3] > 60 || ends.some(e => Math.hypot(e[0] - x, e[1] - z) < 58);
    const N = 256, f1 = noiseField(N, 4, 6), f2 = noiseField(N, 5, 8), f3 = noiseField(N, 3, 32), nt = new Uint8Array(N * N * 4);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const o = i * N + j, dx = f2[i * N + (j + 1) % N] - f2[i * N + (j + N - 1) % N], dy = f2[((i + 1) % N) * N + j] - f2[((i + N - 1) % N) * N + j];
      nt[o * 4] = clamp(.5 - dx * 2.2, 0, 1) * 255; nt[o * 4 + 1] = clamp(.5 - dy * 2.2, 0, 1) * 255; nt[o * 4 + 2] = f2[o] * 255; nt[o * 4 + 3] = rnd() * 255;
    }
    const nT = this.U.uNoise.value = new THREE.DataTexture(nt, N, N); nT.wrapS = nT.wrapT = THREE.RepeatWrapping; nT.generateMipmaps = true; nT.minFilter = THREE.LinearMipmapLinearFilter; nT.magFilter = THREE.LinearFilter; nT.anisotropy = 4; nT.needsUpdate = true;
    const aux = new Uint8Array(w * h * 4), dens = this.dens = new Float32Array(w * h);
    for (let i = 0, k = 0; i < h; i++) for (let j = 0; j < w; j++, k++) {
      const a = z[i * w + Math.max(0, j - 1)] - z[i * w + Math.min(w - 1, j + 1)], b = z[Math.max(0, i - 1) * w + j] - z[Math.min(h - 1, i + 1) * w + j], l = Math.hypot(a, 50, b);
      nrm[k * 4] = hf(a / l); nrm[k * 4 + 1] = hf(50 / l); nrm[k * 4 + 2] = hf(b / l); nrm[k * 4 + 3] = hf((z[k] - 1900) / 1000);
      const cc = (b1[k] - z[k]) / 26 + (b2[k] - z[k]) / 105 + (b3[k] - z[k]) / 420;
      aux[k * 4] = clamp(.80 - cc * .42, .12, 1) * 255;
      // illustrative forest: below the tree line, on wooded slopes, never on a piste
      const x = j * 25 - W / 2, y = i * 25 - H / 2, n1 = f1[(i % N) * N + j % N], n2 = f1[((i * 3) % N) * N + (j * 3) % N], ny = 50 / l;
      let d = 1 - smooth(1720 + n1 * 230, 1880 + n1 * 230, z[k]);
      const grond = smooth(1700, 2700, x) * smooth(1500, 2500, y);
      d *= smooth(.36, .62, n1 * .55 + n2 * .35 + clamp((1 - ny) * 1.5, 0, .4) + smooth(1250, 1600, z[k]) * .16 + Math.min(1, grond) * .4 - .02);
      d *= smooth(.60, .74, ny);
      for (const v of VILLAGES) d *= smooth(v[4] * .8, v[4] * 1.7, Math.hypot(x - v[1], y - v[2]));
      d *= 1 - clr[k * 4 + 3] / 255; for (const e of ends) { const q = Math.abs(x - e[0]) + Math.abs(y - e[1]); if (q < 90) d = 0; } dens[k] = d; aux[k * 4 + 1] = d * 255; aux[k * 4 + 3] = 255;
    }
    const n = this.U.uNrm.value = new THREE.DataTexture(nrm, w, h, THREE.RGBAFormat, THREE.HalfFloatType); n.minFilter = n.magFilter = THREE.LinearFilter; n.needsUpdate = true;
    const x = this.U.uAux.value = new THREE.DataTexture(aux, w, h); x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true;
    this.rt = new THREE.WebGLRenderTarget(1140, 1020, { depthBuffer: false }); this.U.uShade.value = this.rt.texture;
    this.quad = new THREE.Scene(); this.quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHADE_F, uniforms: this.U })));
    this.quadCam = new THREE.Camera(); const du = this.doseSun = { uNrm: this.U.uNrm, uSun: { value: new THREE.Vector3(0, 1, 0) } };
    this.doseRT = new THREE.WebGLRenderTarget(760, 680, { depthBuffer: false }); this.U.uDose.value = this.doseRT.texture; this.doseQuad = new THREE.Scene();
    this.doseQuad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: du, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHADE_F.replace('gl_FragColor = vec4(vec3(s * smoothstep(-.01, .03, uSun.y)), 1.);', 'float nl = max(dot(normalize(texture2D(uNrm, vUv).xyz), uSun), 0.); gl_FragColor = vec4(vec3(s * nl / 9. * step(.05, uSun.y)), 1.);') })));
  }
  sky() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.mat('varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      `varying vec3 vD; ${COMMON} float hs(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
       void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d); vec2 g = vec2(atan(d.x, d.z) * 130., d.y * 170.); float st = step(.9965, hs(floor(g))) * smoothstep(.5, .1, length(fract(g) - .5)); c += st * (1. - uDay) * smoothstep(.02, .25, d.y) * .7;
       gl_FragColor = vec4(finish(c) + (hs(gl_FragCoord.xy) - .5) / 200., 1.); }`, {}, { side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth }));
    m.frustumCulled = false; m.renderOrder = 5; this.S.add(m);
  }
  land() {
    const { w, h, z } = this.T, st = this.lite ? 2 : 1, nx = Math.floor((w - 1) / st) + 1, ny = Math.floor((h - 1) / st) + 1, B = 85;
    // split into tiles so that off-screen parts are skipped
    const mat = this.mat(TERRAIN_V, TERRAIN_F);
    for (let bi = 0; bi < ny - 1; bi += B) for (let bj = 0; bj < nx - 1; bj += B) {
      const r = Math.min(B, ny - 1 - bi) + 1, c = Math.min(B, nx - 1 - bj) + 1, p = new Float32Array(r * c * 3), ix = [];
      for (let i = 0, k = 0; i < r; i++) for (let j = 0; j < c; j++, k += 3) {
        const a = (bi + i) * st, b = (bj + j) * st; p[k] = b * 25 - W / 2; p[k + 1] = (z[a * w + b] - this.built.cut[a * w + b]) * VE; p[k + 2] = a * 25 - H / 2;
        if (i < r - 1 && j < c - 1) { const q = i * c + j; if ((i + j) & 1) ix.push(q, q + c, q + 1, q + 1, q + c, q + c + 1); else ix.push(q, q + c, q + c + 1, q, q + c + 1, q + 1); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix); g.computeBoundingSphere();
      this.S.add(new THREE.Mesh(g, mat));
    }
  }
  ribbon(list, extra, opt) {                            // list: [{p:[[x,z]...], id, d, y?}]
    const P = [], A = [], N = [], I = [], ix = [];
    for (const s of list) {
      const q = s.raw ? s.p : densify(s.p, 12); let run = 0; const b0 = P.length / 3;
      q.forEach((c, i) => {
        const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], n = this.T.normal(c[0], c[1]), nv = new THREE.Vector3(n[0] * VE, n[1], n[2] * VE).normalize();
        const t = new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]); t.y = -(nv.x * t.x + nv.z * t.z) / nv.y; const sd = nv.clone().cross(t.normalize()).normalize();
        if (i) run += Math.hypot(c[0] - q[i - 1][0], c[1] - q[i - 1][1]); const y = c.length > 2 ? c[2] : this.T.at(c[0], c[1]) * VE;
        for (const e of [-1, 1]) { P.push(c[0], y, c[1]); A.push(sd.x, sd.y, sd.z); N.push(nv.x, nv.y, nv.z); I.push(s.id, s.d, e, run); }
        if (i) { const k = b0 + i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      });
    }
    const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(P, 3)); g.setAttribute('aSide', new F(A, 3)); g.setAttribute('aNorm', new F(N, 3)); g.setAttribute('aInfo', new F(I, 4)); g.setIndex(ix);
    const m = new THREE.Mesh(g, this.mat(RIB_V, RIB_F, { uCol: this.uCol, uTime: this.uTime, uShow: this.uShow, uSel: this.uSel, uHover: this.uHover, uDim: this.uDimF ||= { value: 1 }, uWide: { value: 1 }, uLift: { value: 0 }, uFlow: { value: 0 }, uNear: this.uNear ||= { value: 60 }, uPull: { value: this.pullK }, ...extra }, { transparent: true, depthWrite: false, side: THREE.DoubleSide, ...opt }));
    m.frustumCulled = false; return m;
  }
  pistes() {
    this.uCol = { value: COL.map(c => { const k = new THREE.Color(c).convertLinearToSRGB(); return new THREE.Vector3(k.r, k.g, k.b); }) };
    this.uTime = { value: 0 }; this.uShow = { value: [1, 1, 1, 1, 1, 1] }; this.uSel = { value: -1 }; this.uHover = { value: -1 }; this.uDim = { value: 1 };
    const L = []; this.pick = [];
    this.ski.pistes.forEach((p, i) => [...p.segs].sort((a, b) => a.d - b.d).forEach(s => {
      if (!s.w) L.push({ p: s.p, id: i, d: s.d }); for (const q of densify(s.p, 40)) this.pick.push([this.pos(q[0], q[1], 3), 'p', i, s.d]);
    }));
    const m = this.pmesh = this.ribbon(L); m.renderOrder = 10; this.S.add(m);
    this.uRide = { value: 0 };
    const gm = new THREE.Mesh(this.built.geo, this.mat(PIS_V, PIS_F, { uCol: this.uCol, uTime: this.uTime, uShow: this.uShow, uSel: this.uSel, uHover: this.uHover, uDim: this.uDim, uRide: this.uRide, uPull: { value: this.pullK } }, { transparent: true, depthWrite: true })); gm.frustumCulled = false; gm.renderOrder = 1; this.S.add(gm);
    // marker poles and number discs
    const tmp = new THREE.Matrix4(), col = new THREE.Color(), pp = this.built.poles, pull = { value: this.pullK + 1.2 };
    this.poles = this.tiles(M.pole(), this.mat(PROP_V, PROP_F('x'), { uScale: { value: 1.25 }, uGrow: { value: .0055 }, uPull: pull }), pp.map(([x, y, z, d]) => ({ x, y, z, d })), (m, o, i) => { m.setMatrixAt(i, tmp.makeTranslation(o.x, o.y, o.z)); m.setColorAt(i, col.set(COL[o.d]).convertLinearToSRGB()); });
    const D = this.built.discs, keys = [...new Set(D.map(d => d[4] + '_' + d[5]))], cv = document.createElement('canvas'); cv.width = cv.height = 1024; const c = cv.getContext('2d'); c.textAlign = 'center'; c.textBaseline = 'middle';
    keys.forEach((k, i) => { const [n, d] = k.split('_'), x = i % 8 * 128 + 64, y = (i >> 3) * 128 + 64; c.beginPath(); c.arc(x, y, 61, 0, 7); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(x, y, 54, 0, 7); c.fillStyle = COL[d]; c.fill(); c.fillStyle = d === '3' ? '#15181c' : '#fff'; c.font = '700 70px -apple-system,Inter,sans-serif'; c.fillText(n, x, y + 5); });
    const tx = new THREE.CanvasTexture(cv); tx.flipY = false; tx.anisotropy = 8; const Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3(1, 1, 1), dmat = this.mat(`attribute vec2 aCell; varying vec2 vU; varying vec3 vP; ${COMMON} ${CLIP} void main(){ float g = clamp(length(uCam - instanceMatrix[3].xyz) * .0055, 1., 3.4) * 1.25; vec4 p = instanceMatrix * vec4(position * g, 1.); vP = p.xyz; vU = (aCell + vec2(uv.x, 1. - uv.y)) / 8.; gl_Position = clip(vP, uPull); }`, `varying vec2 vU; varying vec3 vP; uniform sampler2D uMap; ${COMMON} void main(){ vec4 t = texture2D(uMap, vU); if (t.a < .5) discard; float sh = texture2D(uShade, mapUv(vP)).r; gl_FragColor = vec4(finish(air(pow(t.rgb, vec3(2.2)) * mix(.6, 1.35, sh * .6 + .4 * uDay), vP)), 1.); }`, { uMap: { value: tx }, uPull: pull }, { side: THREE.DoubleSide });
    this.discs = this.tiles(null, dmat, D.map(d => ({ x: d[0], y: d[1], z: d[2], a: d[3], k: keys.indexOf(d[4] + '_' + d[5]) })), (m, d, i) => m.setMatrixAt(i, tmp.compose(new THREE.Vector3(d.x, d.y, d.z), Q.setFromAxisAngle(Y, d.a), O)), L => new THREE.PlaneGeometry(1.15, 1.15).translate(0, 2.55, .08).setAttribute('aCell', new THREE.InstancedBufferAttribute(Float32Array.from(L.flatMap(d => [d.k % 8, d.k >> 3])), 2)));
    const pin = this.pin = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), this.mat('varying vec3 vP; varying vec3 vN; void main(){ vN = normal; vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); gl_Position.z -= .002 * gl_Position.w; }', `varying vec3 vP, vN; ${COMMON} void main(){ gl_FragColor = vec4(mix(vec3(.72, .03, .42), vec3(1.), pow(max(vN.y, 0.), 6.)), 1.); }`));
    pin.visible = false; pin.renderOrder = 14; this.S.add(pin);
  }
  setRoute(paths) {                                     // [{p:[[x,z,(y)]]}]
    if (this.route) { this.S.remove(this.route); this.route.geometry.dispose(); this.route = null; }
    if (!paths) return;
    this.route = this.ribbon(paths.map(p => ({ ...p, id: 9999, d: 5 })), { uWide: { value: 1.45 }, uLift: { value: 3 }, uFlow: { value: 1 }, uDim: { value: 1 } }); this.route.renderOrder = 12; this.S.add(this.route);
  }
  lifts() {
    const tow = [], drg = [], big = [], sta = { g: [], b: [], c: [], d: [] }, P = [], D = [], I = [], ix = []; this.cars = [];
    this.ski.lifts.forEach((l, li) => {
      const drag = /platter|t-bar|rope/.test(l.t), cc = l.t === 'cable_car', kind = l.kind = drag ? 'd' : cc ? 'b' : l.t === 'chair_lift' ? 'c' : 'g', top = drag ? 6 : cc ? 34 : 13, endY = drag ? 4.2 : 9.1, off = l.off_ = drag ? 1.3 : cc ? 5 : 3.2;
      const n = l.p.length, sup = l.p.map(([x, z], i) => { const end = !i || i === n - 1; return new THREE.Vector3(x, this.T.at(x, z) * VE + (end ? endY : top * VE), z); }), line = [];
      for (let i = 0; i < n - 1; i++) {
        const a = sup[i], b = sup[i + 1], len = a.distanceTo(b), k = Math.max(2, Math.round(len / 25)), sag = Math.min(len * (cc ? .035 : .018), 45);
        for (let j = i ? 1 : 0; j <= k; j++) { const t = j / k, v = a.clone().lerp(b, t); v.y -= sag * 4 * t * (1 - t); if (j && j < k) v.y = Math.max(v.y, this.T.at(v.x, v.z) * VE + (drag ? 3.6 : cc ? 11 : 6.5)); line.push(v); }
        if (i) { const A = sup[i - 1], B = sup[i + 1], dir = Math.atan2(B.x - A.x, B.z - A.z), pt = Math.atan2(B.y - A.y, Math.hypot(B.x - A.x, B.z - A.z)); (drag ? drg : cc ? big : tow).push([sup[i], dir, pt]); }
      }
      const an = (a, b) => Math.atan2(b.x - a.x, b.z - a.z), k0 = line[Math.min(3, line.length - 1)], k1 = line.at(-Math.min(4, line.length));
      sta[kind].push([line[0], an(k0, line[0])], [line.at(-1), an(k1, line.at(-1))]);
      const acc = [0]; for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + line[i].distanceTo(line[i - 1])); l.cable = line; l.acc = acc; l.clen = acc.at(-1); l.sup = sup;
      l.sides = line.map((v, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1; return [(b.z - a.z) / d, -(b.x - a.x) / d]; });
      for (const e of cc ? [-off - .45, -off + .45, off - .45, off + .45] : [-off, off]) {
        const b0 = P.length / 3;
        line.forEach((v, i) => { const t = (line[i + 1] || v).clone().sub(line[i - 1] || v).normalize(), s = l.sides[i]; for (const u of [-1, 1]) { P.push(v.x + s[0] * e, v.y, v.z + s[1] * e); D.push(t.x, t.y, t.z); I.push(li, u); } if (i) { const k = b0 + i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } });
      }
      const gap = drag ? 60 : kind === 'c' ? 75 : 130, cnt = cc ? 2 : Math.max(2, Math.round(2 * l.clen / gap)), fx = /FlemX/.test(l.name) ? '#23292e' : /Larnags/.test(l.name) ? '#eef1f3' : /Fuorcla|Siala/.test(l.name) ? '#2f5f86' : '#d21f36';
      for (let i = 0; i < cnt; i++) this.cars.push({ l, o: cc ? i : i / cnt, cc, kind, seats: l.seats, tint: fx, v: cc ? 9 : drag ? 3 : kind === 'c' ? 5 : 6 });
      for (const q of line) this.pick.push([q, 'l', li, -1]);
    });
    this.uMode = { value: 0 }; this.uRun = { value: new Array(32).fill(1) }; this.uSelL = { value: -1 }; this.uRes = { value: new THREE.Vector2(1, 1) }; this.uPx = { value: 2 };
    const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(P, 3)); g.setAttribute('aDir', new F(D, 3)); g.setAttribute('aInfo', new F(I, 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, this.mat(CAB_V, CAB_F, { uSelL: this.uSelL, uRes: this.uRes, uPx: this.uPx, uMode: this.uMode, uRun: this.uRun }, { side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 11; this.S.add(m);
    const one = { uScale: { value: 1 } }, M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0), V1 = new THREE.Vector3(1, 1, 1);
    const inst = (geo, n, u = one) => { const k = new THREE.InstancedMesh(geo, this.mat(PROP_V, PROP_F('x'), u, { side: THREE.DoubleSide }), Math.max(1, n)); k.count = n; k.frustumCulled = false; this.S.add(k); return k; };
    const gy = p => this.T.at(p.x, p.z) * VE; this.detail = [];
    const towers = (L, hg, mg, fg) => { const h = inst(hg, L.length), t = inst(mg, L.length), f = fg && inst(fg, L.length); this.detail.push(h); if (f) this.detail.push(f); L.forEach(([p, a, pt], i) => { h.setMatrixAt(i, M4.compose(p, Q.setFromEuler(E.set(-pt, a, 0)), V1)); const y = p.y - 1, H = y - gy(p) + (f ? .4 : 3); Q.setFromAxisAngle(UP, a); t.setMatrixAt(i, M4.compose(new THREE.Vector3(p.x, y, p.z), Q, new THREE.Vector3(1, H, 1))); f?.setMatrixAt(i, M4.compose(new THREE.Vector3(p.x, gy(p), p.z), Q, V1)); }); };
    towers(tow, M.head(3.2), M.mast(), M.foot()); for (const [p, a, pt] of big) { const h = inst(M.bigHead(5), 1), y = p.y - 2.1, t = inst(M.lattice(y - gy(p) + 1.5), 1); h.setMatrixAt(0, M4.compose(p, Q.setFromEuler(E.set(-pt, a, 0)), V1)); t.setMatrixAt(0, M4.compose(new THREE.Vector3(p.x, y, p.z), Q.setFromAxisAngle(UP, a), V1)); } towers(drg, M.dragHead(), M.dragMast());
    for (const k of 'gbcd') { const h = inst(k === 'd' ? M.dragStation() : M.station(k), sta[k].length); sta[k].forEach(([p, a], i) => h.setMatrixAt(i, M4.compose(new THREE.Vector3(p.x, p.y - (k === 'd' ? 0 : 9.1), p.z), Q.setFromAxisAngle(UP, a), V1))); }
    this.uCar = { value: 1 }; const cu = { uScale: this.uCar }, cnt = f => this.cars.filter(f).length;
    this.carMesh = { g: inst(M.gondola(), cnt(c => c.kind === 'g'), cu), b: inst(M.cableCar(), cnt(c => c.cc), cu) };
    for (const n of [4, 6]) { const k = cnt(c => c.kind === 'c' && c.seats === n); this.carMesh['c' + n] = inst(M.chair(n), k, cu); this.carMesh['r' + n] = inst(M.chairRiders(n), k, cu); }
    const nd = cnt(c => c.kind === 'd'); this.carMesh.d = inst(M.rope(), nd); this.carMesh.t = inst(M.towBar(), nd); this.carMesh.u = inst(M.towRider(), nd); for (const c of this.cars) (c.l.cars ||= []).push(c); const C = new THREE.Color(); let gi = 0, bi = 0;
    for (const c of this.cars) if (c.kind === 'g') this.carMesh.g.setColorAt(c.ci = gi++, C.set(c.tint).convertLinearToSRGB()); else if (c.cc) this.carMesh.b.setColorAt(c.ci = bi++, C.set('#eef1f3').convertLinearToSRGB());
    this.moveCars(0, true); this.makeSkier();
  }
  along(l, d) { const a = l.acc; d = clamp(d, 0, l.clen); let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; a[m] <= d ? lo = m : hi = m; } return l.cable[lo].clone().lerp(l.cable[hi], (d - a[lo]) / (a[hi] - a[lo] || 1)); }
  running(l) { if (!l.on) return false; const f = s => +s.slice(0, 2) * 60 + +s.slice(3); return this.minutes >= f(l.on) && this.minutes <= f(l.off); }
  hang(l, d, side) {                                    // place on the rope: d metres from the valley, side -1 up / +1 down
    const e = Math.min(d, l.clen - d), s = side * Math.sin(clamp(e / 6, 0, 1) * Math.PI / 2) * l.off_, p = this.along(l, d), a = l.acc; let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; a[m] <= d ? lo = m : hi = m; }
    const q = l.sides[lo]; p.x += q[0] * s; p.z += q[1] * s; p.dir = Math.atan2(-q[1], q[0]); return p;
  }
  place(c) {                                            // where a car hangs right now
    const l = c.l; let p, s;
    if (c.cc) { const k = (c.ph ?? .35) % 2, tri = l.force ?? smooth(0, 1, k < 1 ? k : 2 - k), u = c.o ? 1 - tri : tri, q = l.sides[l.sides.length >> 1]; s = c.o ? 1 : -1; p = this.along(l, clamp(u * l.clen, 4, l.clen - 4)); p.x += q[0] * 5 * s; p.z += q[1] * 5 * s; p.dir = Math.atan2(-q[1], q[0]); }
    else { const u = c.o < .5 ? c.o * 2 : 2 - c.o * 2; s = c.o < .5 ? -1 : 1; p = this.hang(l, u * l.clen, s); }
    p.s = s; return p;
  }
  take(c) {                                             // the car you travel in: same rope, same speed, only its colour changes
    const old = this.mine; if (old === c) return; const paint = (k, v) => { const m = this.carMesh[k.cc ? 'b' : 'g']; m.setColorAt(k.ci, new THREE.Color(v).convertLinearToSRGB()); m.instanceColor.needsUpdate = true; };
    if (old) { old.mine = false; old.l.drive = false; if (old.cc) { for (const k of old.l.cars) k.ph = clamp(old.l.force ?? 0, .02, .98); old.l.force = null; } if (old.ci != null) paint(old, old.cc ? '#eef1f3' : old.tint); }
    this.mine = c; if (c) { c.mine = true; c.l.drive = true; if (c.ci != null) paint(c, '#e01a86'); }
  }
  board(l, t, down) {                                   // move the whole rope so that one of its cars is at t (0..1)
    if (l.kind === 'b') { this.take(l.cars[0]); l.force = down ? 1 - t : t; return this.place(l.cars[0]); }
    const o = down ? .5 + t / 2 : t / 2, gap = c => { const d = Math.abs(o - c.o) % 1; return Math.min(d, 1 - d); };
    if (this.mine?.l !== l) this.take(l.cars.reduce((a, c) => gap(c) < gap(a) ? c : a)); const d = o - this.mine.o; for (const c of l.cars) c.o = ((c.o + d) % 1 + 1) % 1;
    return this.place(this.mine);
  }
  moveCars(dt, force) {
    const X = this._m ||= new THREE.Matrix4(), Q = this._q ||= new THREE.Quaternion(), UP = this._u ||= new THREE.Vector3(0, 1, 0), S1 = this._s ||= new THREE.Vector3(1, 1, 1), Z = this._z ||= new THREE.Vector3(1e-4, 1e-4, 1e-4), ix = {}, near = clamp((this.dist || 9000) / 3000, 1, 3), C = this.carMesh, nx = k => ix[k] = (ix[k] ?? -1) + 1, F = this._fr ||= new THREE.Frustum(); this._sph ||= new THREE.Sphere(); this.C.updateMatrixWorld(); F.setFromProjectionMatrix(this._pm = (this._pm || new THREE.Matrix4()).multiplyMatrices(this.C.projectionMatrix, this.C.matrixWorldInverse));
    this.ski.lifts.forEach((l, i) => { l.run = this.running(l) && !l.out; this.uRun.value[i] = +l.run; });
    for (const c of this.cars) {
      const l = c.l; if (!l.run && !l.drive && !force && c.done && (c.kind === 'g' || c.cc)) { nx(c.kind === 'c' ? 'c' + c.seats : c.cc ? 'b' : c.kind); continue; } c.done = !l.run && !l.drive;
      if (l.run && !l.drive) { if (c.cc) c.ph = (c.ph ?? .35) + dt * c.v * near / l.clen; else c.o = (c.o + dt * c.v * near / (2 * l.clen)) % 1; }
      const p = this.place(c), s = p.s; if (c.kind !== 'g' && !c.cc) { const q = p.distanceToSquared(this.C.position); if ((this.dist < 6500 && q > 1.1e7) || (q > 2500 && !F.intersectsSphere(this._sph.set(p, 45)))) continue; }
      Q.setFromAxisAngle(UP, p.dir + (s > 0 && !c.cc ? Math.PI : 0)); X.compose(p, Q, S1);
      if (c.kind === 'g' || c.cc) { const k = c.cc ? 'b' : 'g'; C[k].setMatrixAt(nx(k), X); }
      else if (c.kind === 'c') { const i = nx('c' + c.seats), m = C['c' + c.seats]; m.setMatrixAt(i, X); m.setColorAt(i, c.mine ? this._pk ||= new THREE.Color('#e01a86').convertLinearToSRGB() : this._dk ||= new THREE.Color('#22282d').convertLinearToSRGB()); m.instanceColor.needsUpdate = true; C['r' + c.seats].setMatrixAt(i, s < 0 && (l.run || l.drive) && !c.mine ? X : X.compose(p, Q, Z)); }
      else { const i = nx('d'), g = this.T.at(p.x, p.z) * VE + .1, tow = s < 0 && (l.run || l.drive), h = tow ? p.y - g - 2.35 : 1.4; C.d.setMatrixAt(i, X.compose(p, Q, this._v3 = (this._v3 || new THREE.Vector3()).set(1, h, 1))); const b = p.clone(); b.y = p.y - h - 2.35; C.t.setMatrixAt(i, X.compose(b, Q, S1)); C.u.setMatrixAt(i, X.compose(b, Q, tow && !c.mine ? S1 : Z)); }
    }
    for (const n of [4, 6]) C['c' + n].count = C['r' + n].count = (ix['c' + n] ?? -1) + 1; C.d.count = C.t.count = C.u.count = (ix.d ?? -1) + 1;
    for (const k in C) C[k].instanceMatrix.needsUpdate = true;
  }

  /* ---------- the skier you follow ---------- */
  makeSkier() {
    const mk = (g, tint) => { const m = new THREE.Mesh(g, this.mat(PROP_V, PROP_F('x'), { uScale: { value: 1 }, uPull: { value: 0 } }, { side: THREE.DoubleSide })); m.visible = false; m.frustumCulled = false; this.S.add(m); return m; };
    this.sk = { ski: mk(M.merge(M.person('ski'))), sit: mk(M.merge(M.person('sit'))), stand: mk(M.merge(M.person('stand'))) };
    for (const k of ['ski', 'stand']) this.sk[k].material.uniforms.uPull.value = this.pullK + 1.5;
    // two ski tracks behind, and spray
    const n = this.trN = 150, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 1)); const ix = []; for (let i = 1; i < n; i++) for (const o of [0, 2]) { const a = (i - 1) * 4 + o, b = i * 4 + o; ix.push(a, a + 1, b, b, a + 1, b + 1); } g.setIndex(ix);
    this.track = new THREE.Mesh(g, this.mat(`attribute float aA; varying float vA; varying vec3 vP; ${COMMON} ${CLIP} void main(){ vA = aA; vP = position; gl_Position = clip(position, uPull); }`, `varying float vA; varying vec3 vP; ${COMMON} void main(){ gl_FragColor = vec4(finish(mix(uSky * .75, uSunCol * .25, .25)), vA * .5); }`, { uPull: { value: this.pullK + .8 } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.track.frustumCulled = false; this.track.visible = false; this.track.renderOrder = 13; this.S.add(this.track);
    const N = this.spN = 260, h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); h.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(N), 1)); this.sp = Array.from({ length: N }, () => ({ l: 0, p: new THREE.Vector3(), v: new THREE.Vector3() })); this.spi = 0;
    this.spray = new THREE.Points(h, this.mat(`attribute float aA; varying float vA; varying vec3 vP; ${COMMON} ${CLIP} uniform float uH; void main(){ vA = aA; vP = position; gl_Position = clip(position, uPull); gl_PointSize = clamp(uH * (1.5 - aA) * .8 / gl_Position.w, 1., 60.); }`, `varying float vA; varying vec3 vP; ${COMMON} void main(){ float r = length(gl_PointCoord - .5) * 2.; if (vA <= 0. || r > 1.) discard; gl_FragColor = vec4(finish(uSunCol * .45 * texture2D(uShade, mapUv(vP)).r + uSky * .9), (1. - r) * vA * .55); }`, { uPull: { value: this.pullK + 2 }, uH: this.uH = { value: 900 } }, { transparent: true, depthWrite: false })); this.spray.frustumCulled = false; this.spray.visible = false; this.spray.renderOrder = 15; this.S.add(this.spray);
  }
  hideSkier() { for (const k in this.sk) this.sk[k].visible = false; this.track.visible = this.spray.visible = false; }
  treeGeo() { return M.tree(); }
  forest() {
    seed = 99; const { w } = this.T, max = this.lite ? 26000 : 70000, spot = [];
    let sum = 0; for (const d of this.dens) sum += d; const keep = max / sum;
    for (let k = 0; k < this.dens.length; k++) { let e = this.dens[k] * keep; while (e > 0) { if (rnd() < e && this.dens[k] > .15) spot.push(k); e--; } }
    for (let i = spot.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spot[i], spot[j]] = [spot[j], spot[i]]; } const g = this.treeGeo();
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
    this.trees = this.tiles(g, this.mat(PROP_V, PROP_F('tree'), { uScale: { value: 1 } }, { side: THREE.DoubleSide }), spot.map(k => ({ x: (k % w + rnd() - .5) * 25 - W / 2, z: (Math.floor(k / w) + rnd() - .5) * 25 - H / 2 })), (m, o, i) => { const s = (this.lite ? 1.25 : 1) * (.62 + rnd() * .75); m.setMatrixAt(i, M4.compose(this.pos(o.x, o.z, -1.5), Q.setFromAxisAngle(UP, rnd() * 6.3), new THREE.Vector3(s, s * (1.05 + rnd() * .3), s))); });
  }
  freeSpot(x, z) {                                       // a spot beside the pistes and clear of lift stations
    const ends = this.ski.lifts.flatMap(l => [[l.cable[0], l.cable[3]], [l.cable.at(-1), l.cable.at(-4)]].map(([p, q]) => { const d = Math.hypot(p.x - q.x, p.z - q.z) || 1; return [p.x + (p.x - q.x) / d * 12, p.z + (p.z - q.z) / d * 12]; })), ok = (a, b) => !ends.some(e => Math.hypot(e[0] - a, e[1] - b) < 36) && !this.built.rings.some(q => Math.abs(q.x - a) < 60 && Math.abs(q.z - b) < 60 && Math.hypot(q.x - a, q.z - b) < Math.max(q.wl, q.wr) + 15) && !(this.hutAt || []).some(h => Math.hypot(h[0] - a, h[1] - b) < 30);
    for (let r = 0; r < 130; r += 8) for (let k = 0; k < (r ? 12 : 1); k++) { const a = x + Math.cos(k * .5236) * r, b = z + Math.sin(k * .5236) * r; if (ok(a, b)) return [a, b]; } return [x, z];
  }
  huts() {
    const L = this.ski.huts, B = L.filter(h => h.m), m = new THREE.InstancedMesh(M.hut(), this.mat(PROP_V, PROP_F('x'), { uScale: { value: 1.15 }, uGrow: { value: .0011 } }, { side: THREE.DoubleSide }), B.length), X = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(1, 1, 1); this.hutAt = [];
    for (const h of L) { h.at = h.m ? this.freeSpot(...h.p) : h.p; if (h.m) { this.hutAt.push(h.at); const n = this.T.normal(...h.at); m.setMatrixAt(this.hutAt.length - 1, X.compose(this.pos(h.at[0], h.at[1], .6), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(n[0], n[2])), V)); } }
    m.frustumCulled = false; this.S.add(m); L.forEach((h, i) => { h.v = this.pos(h.at[0], h.at[1], h.m ? 15 : 9); this.pick.push([this.pos(h.at[0], h.at[1], 5), 'h', i, -1]); });
  }
  villages() {
    const L = [];
    for (const [, x, z, n, r] of VILLAGES) for (let i = 0, g = 0; i < n && g < 2000; g++) {
      const a = rnd() * 6.283, d = r * Math.sqrt(rnd()) * 1.15, px = x + Math.cos(a) * d * 1.3, pz = z + Math.sin(a) * d * .8;
      if (this.T.normal(px, pz)[1] < .93 || this.keep(px, pz) || L.some(q => Math.hypot(q[0] - px, q[1] - pz) < 30)) continue; L.push([px, pz]); i++;
    }
    const roof = new THREE.BufferGeometry(), v = [[-8.5, 7, -10.5], [8.5, 7, -10.5], [0, 13, -10.5], [-8.5, 7, 10.5], [8.5, 7, 10.5], [0, 13, 10.5]], f = [0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 2, 1, 3, 4, 5];
    roof.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(i => v[i]), 3));
    const m = new THREE.InstancedMesh(merge([{ g: box(14, 10, 18, 0, 2, 0), c: '#8d6346' }, { g: roof, c: '#eef3f7' }]), this.mat(PROP_V, PROP_F('house'), { uScale: { value: 1 } }, { side: THREE.DoubleSide }), L.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion();
    L.forEach(([x, z], i) => { const s = .8 + rnd() * .55; m.setMatrixAt(i, M.compose(this.pos(x, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - .5) * .9 + (rnd() < .3 ? 1.57 : 0)), new THREE.Vector3(s, s, s))); });
    m.frustumCulled = false; this.S.add(m);
  }

  /* ---------- light ---------- */
  setSun(s, minutes) {
    this.minutes = minutes; const U = this.U, e = s.el, K = [ // elevation: sun, sky, ground, horizon, zenith
      [-12, [0, 0, 0], [.045, .075, .16], [.02, .03, .06], [.05, .085, .19], [.008, .016, .05]],
      [-4, [.10, .03, .03], [.18, .25, .48], [.08, .10, .17], [.62, .42, .50], [.07, .14, .38]],
      [1, [1.7, .58, .22], [.28, .37, .66], [.17, .17, .26], [1.35, .70, .46], [.14, .27, .66]],
      [6, [2.05, 1.16, .60], [.24, .37, .70], [.17, .21, .33], [1.10, .92, .86], [.08, .28, .84]],
      [13, [2.20, 1.62, 1.10], [.21, .37, .78], [.18, .25, .40], [.58, .86, 1.25], [.035, .22, .85]],
      [22, [2.18, 1.80, 1.38], [.20, .36, .76], [.19, .27, .42], [.46, .80, 1.25], [.026, .20, .84]],
      [55, [2.15, 1.92, 1.62], [.21, .37, .74], [.21, .29, .44], [.46, .80, 1.25], [.024, .19, .82]]];
    let i = 0; while (i < K.length - 2 && e > K[i + 1][0]) i++; const t = clamp((e - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1);
    ['uSunCol', 'uSky', 'uGround', 'uHor', 'uZen'].forEach((n, k) => U[n].value.set(...[0, 1, 2].map(c => mix(K[i][k + 1][c], K[i + 1][k + 1][c], t))));
    U.uSun.value.set(s.x, s.y, s.z).normalize(); U.uDay.value = smooth(-4, 6, e); this.dirty = true; this.wake(60);
  }

  /* ---------- camera ---------- */
  resize() {
    const e = this.canvas.parentElement; this.vw = e.clientWidth || 1; this.vh = e.clientHeight || 1; this.R.setSize(this.vw, this.vh, false); this.uRes.value.set(this.vw, this.vh);
    const I = this.inset ||= { l: 0, b: 0, L: 0, B: 0, f: 0 }; this.aim(); if (!I.f) { I.l = I.L; I.b = I.B; I.f = this.fb; } this.view(); this.wake();
  }
  setInset(l, b) { this.inset.L = l; this.inset.B = b; this.aim(); this.wake(); } // panels float over the map: keep the view centred in the free part
  aim() { const I = this.inset, w = this.vw - I.L, h = this.vh - I.B; this.ea = w / h; this.fb = w < h ? 50 : 38; }
  view() { const I = this.inset, h = this.vh, k = h / Math.max(h - I.b, 80); this.C.aspect = this.vw / h; this.C.fov = 2 * Math.atan(Math.tan(I.f * Math.PI / 360) * k) * 180 / Math.PI; this.C.setViewOffset(this.vw, h, -I.l / 2, I.b / 2, this.vw, h); }
  ease(dt) { const I = this.inset, a = I.L - I.l, b = I.B - I.b, f = this.fb - I.f; if (!a && !b && !f) return; const k = Math.abs(a) + Math.abs(b) < .6 && Math.abs(f) < .05 ? 1 : 1 - Math.exp(-dt * 10); I.l += a * k; I.b += b * k; I.f += f * k; this.view(); this.wake(80); }
  setLayer(m) { this.layer = m; this.pmesh.material.uniforms.uWide.value = m === 'f' ? 1.55 : 1; this.uMode.value = { all: 0, p: 1, l: 2, h: 1, f: 1 }[m] ?? 0; this.wake(); }
  setDose(suns) {                                        // direct sun over one clear day, added up hour by hour
    const R = this.R; R.setRenderTarget(this.doseRT); R.setClearColor(0, 1); R.clear(); R.autoClear = false; for (const s of suns) { if (s.y <= .05) continue; this.doseSun.uSun.value.set(s.x, s.y, s.z); R.render(this.doseQuad, this.quadCam); } R.autoClear = true; R.setRenderTarget(null); this.wake();
  }
  setDepth(D) {                                          // 250 m grid, smoothed to 62 m so that the edges do not look like steps
    const k = 4, W = (D.nx - 1) * k + 1, H = (D.ny - 1) * k + 1, a = new Uint16Array(W * H), g = (i, j) => Math.max(0, D.v[Math.min(D.ny - 1, Math.max(0, j)) * D.nx + Math.min(D.nx - 1, Math.max(0, i))]), B = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = x / k | 0, j = y / k | 0, u = B(x % k / k), v = B(y % k / k); let s = 0; for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) s += v[m] * u[n] * g(i + n - 1, j + m - 1); a[y * W + x] = THREE.DataUtils.toHalfFloat(s); }
    const t = new THREE.DataTexture(a, W, H, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; const px = D.step / k; this.U.uDepth.value = t; this.U.uDepR.value.set(D.x0 - px / 2, D.z0 - px / 2, W * px, H * px); this.wake();
  }
  setLens(n, z) { const U = this.U; U.uLens.value = n; U.uZoneOn.value = z ? 1 : 0; if (z) { U.uZoneH.value = z.above; U.uAsp.value = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map(a => +z.aspects.includes(a)); } this.wake(); }
  home(jump) {
    const tall = (this.ea ?? 1.4) < 1, t = this.pos(tall ? -2250 : -1700, tall ? -700 : 0), p = new THREE.Vector3(t.x, tall ? 18600 : 9900, tall ? 15300 : 12400);
    if (jump) { this.C.position.copy(p); this.K.target.copy(t); this.K.update(); } else this.go(p, t);
  }
  go(p, t, ms = 1500, keep) {
    if (!keep && this.me?.follow) { this.me.follow = 0; this.onFree?.(); }
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) ms = 1;
    this.fly = { a: this.C.position.clone(), b: this.K.target.clone(), p, t, ms, s: performance.now() }; this.wake();
  }
  frame(pts, tilt = .75, south) {                              // look at a set of [x,z] points from their downhill side
    const b = new THREE.Box3(); for (const [x, z] of pts) b.expandByPoint(this.pos(x, z)); const c = b.getCenter(new THREE.Vector3()), r = Math.max(b.getSize(new THREE.Vector3()).length() / 2, 350);
    const [a, z] = [pts[0], pts.at(-1)]; let dx = z[0] - a[0], dz = z[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx = dx / l * .7; dz = dz / l * .7 + .45; if (south) { dx = .18; dz = 1; } const m = Math.hypot(dx, dz) || 1;
    const d = r / Math.sin(this.fb * Math.PI / 360) * (this.ea < 1 ? 1.15 / this.ea : 1.2), p = new THREE.Vector3(c.x + dx / m * d * Math.cos(tilt), c.y + d * Math.sin(tilt), c.z + dz / m * d * Math.cos(tilt));
    p.y = Math.max(p.y, this.T.at(p.x, p.z) * VE + 150); this.go(p, c);
  }
  turn(a) { if (this.rid) { this.ra += a; return this.wake(); } this.K.settle(); const o = this.C.position.clone().sub(this.K.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a); this.go(this.K.target.clone().add(o), this.K.target.clone(), 500); }
  zoom(f) { if (this.rid) { this.rz = clamp(this.rz * f, .3, 4); return this.wake(); } this.K.settle(); const o = this.C.position.clone().sub(this.K.target); o.setLength(clamp(o.length() * f, 40, 21000)); this.go(this.K.target.clone().add(o), this.K.target.clone(), 350, 1); }
  tilt() { if (this.rid) { this.re = this.re > 1 ? .52 : 1.25; return this.wake(); } this.K.settle(); const o = this.C.position.clone().sub(this.K.target), l = o.length(), flat = o.y / l > .93, a = Math.atan2(o.x, o.z), e = flat ? .55 : 1.52; this.go(this.K.target.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(l)), this.K.target.clone(), 900, 1); return !flat; }
  north() { const o = this.C.position.clone().sub(this.K.target), h = Math.hypot(o.x, o.z); if (Math.abs(Math.sin(this.heading() / 2)) < .03) return; this.go(this.K.target.clone().add(new THREE.Vector3(0, o.y, h)), this.K.target.clone(), 600); }
  heading() { const d = this.K.target.clone().sub(this.C.position); return Math.atan2(d.x, -d.z); }

  /* ride: camera follows a path of {x,y,z,k} points */
  ride(pts, cb) {
    const acc = [0], segs = []; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    pts.forEach((p, i) => { const l = segs.at(-1); if (l && l.k === p.k) l.b = acc[i]; else segs.push({ k: p.k, a: l ? l.b : 0, b: acc[i] }); });
    const len = acc.at(-1), T = 14 + 11 * Math.sqrt(len / 1000);      // seconds at 1x: about 25 for a short piste, 70 for a whole tour
    this.rid = { pts, acc, segs, len, T, d: 0, cb, tr: [], ph: 0, in: 0, c0: this.C.position.clone(), t0: this.K.target.clone() }; this.rz = 1; this.ra = 0; this.re = .52;
    this.uRide.value = 1; this.U.uLensA.value = .55; this.selL = this.uSelL.value; this.uSelL.value = -1; this.K.enabled = false; this.fly = null; this.pin.visible = false; this.wake();
  }
  stopRide() {
    if (!this.rid) return; const r = this.rid; this.rid = null; this.take(null); this.uRide.value = 0; this.U.uLensA.value = 1; this.uNear.value = 60; if (this.route) this.route.material.uniforms.uWide.value = 1.45; this.uSelL.value = this.selL; this.hideSkier(); this.K.enabled = true;
    const t = r.tgt || this.K.target; this.K.target.set(t.x, this.T.at(t.x, t.z) * VE, t.z); this.touch(); r.cb(null);
  }
  seek(f) { const r = this.rid; if (!r) return; r.d = clamp(f, 0, .999) * r.len; r.tr.length = 0; r.yaw = null; this.touch(); }
  skip() { const r = this.rid; if (!r) return; const s = r.segs.find(s => s.a > r.d + 1); s ? this.seek((s.a + 1) / r.len) : this.stopRide(); }
  rideInput() {                                         // during a ride: drag looks around, wheel and pinch change the distance
    const cv = this.canvas, P = new Map(); let gap = 0;
    cv.addEventListener('pointerdown', e => { if (this.rid) { P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; } });
    cv.addEventListener('pointermove', e => { const q = P.get(e.pointerId); if (!this.rid || !q) return; if (P.size === 1) { this.ra -= (e.clientX - q[0]) * .006; this.re = clamp(this.re + (e.clientY - q[1]) * .004, .1, 1.4); } P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.rz = clamp(this.rz * gap / d, .3, 4); gap = d; } this.wake(); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) cv.addEventListener(n, e => { P.delete(e.pointerId); gap = 0; });
    cv.addEventListener('wheel', e => { if (this.rid) { e.preventDefault(); this.rz = clamp(this.rz * Math.exp(e.deltaY * .0012), .3, 4); this.wake(); } }, { passive: false });
  }
  stepRide(dt) {
    const r = this.rid, at = d => { d = clamp(d, 0, r.len); let lo = 0, hi = r.acc.length - 1; while (hi - lo > 1) { const m = lo + hi >> 1; r.acc[m] <= d ? lo = m : hi = m; } const t = (d - r.acc[lo]) / (r.acc[hi] - r.acc[lo] || 1), a = r.pts[lo], b = r.pts[hi]; return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: mix(a.z, b.z, t), k: a.k, i: lo }; };
    const surf = this.built.surf, rate = this.rate || 1, seg = r.segs.find(s => r.d < s.b) || r.segs.at(-1), lift = seg.k.lift, base = r.len / r.T, goal = r.pause ? 0 : base * rate * (lift ? 1.35 : .85);
    r.sp = mix(r.sp ?? goal * .3, goal, Math.min(1, dt * 2.2)); if (r.pause) r.sp = 0; const ds = r.sp * dt; r.d = Math.min(r.len, r.d + ds); const now = at(r.d), v = base * Math.min(rate, 2);
    r.dist = mix(r.dist ?? 0, clamp(42 + v * .55, 66, 270) * this.rz, r.dist ? Math.min(1, dt * 4) : 1); const D = r.dist, sc = clamp(D * .021, 1.35, 6); this.uNear.value = Math.max(75, D * 1.25); if (this.route) this.route.material.uniforms.uWide.value = .6;
    const w = Math.max(34, v * .55), f1 = at(r.d + w), b1 = at(r.d - w * .5), S = this.sk, P = new THREE.Vector3(); let hx = f1.x - b1.x, hz = f1.z - b1.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    this.hideSkier();
    if (lift) {
      const down = seg.k.up === 0, p = this.board(lift, clamp((r.d - seg.a) / (seg.b - seg.a || 1), 0, 1), down), yaw = p.dir + (down && lift.kind !== 'b' ? Math.PI : 0), k = lift.kind; P.copy(p); r.tr.length = 0; const cs = this.uCar.value;
      if (k === 'c') { S.sit.visible = true; S.sit.position.set(p.x, p.y - 3.9 * cs, p.z); S.sit.rotation.set(0, yaw, 0); S.sit.scale.setScalar(cs); }
      if (k === 'd') { P.y = this.T.at(p.x, p.z) * VE + .1; S.stand.visible = true; S.stand.position.copy(P); S.stand.rotation.set(0, yaw, 0); S.stand.scale.setScalar(Math.min(sc, 2.4)); } else P.y -= 4 * cs;
    } else {
      this.take(null); const lam = Math.max(170, r.sp * 4.2); r.ph += ds * 6.2832 / lam; // one easy S every few seconds, whatever the speed
      const a = at(r.d - 9), b = at(r.d + 9), L = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / L, tz = (b.z - a.z) / L, A = 6 * smooth(0, 60, r.d - seg.a) * smooth(0, 60, seg.b - r.d), o = A * Math.sin(r.ph), sl = A * Math.cos(r.ph) * 6.2832 / lam;
      P.set(now.x + tz * o, 0, now.z - tx * o); P.y = surf(P.x, P.z); let fx = tx + tz * sl, fz = tz - tx * sl; const fl = Math.hypot(fx, fz); fx /= fl; fz /= fl;
      const e = 2.4 * sc, f = new THREE.Vector3(fx * e * 2, surf(P.x + fx * e, P.z + fz * e) - surf(P.x - fx * e, P.z - fz * e), fz * e * 2).normalize(), lat = new THREE.Vector3(fz * e * 2, surf(P.x + fz * e, P.z - fx * e) - surf(P.x - fz * e, P.z + fx * e), -fx * e * 2).normalize(), nrm = f.clone().cross(lat).normalize(); lat.copy(nrm).cross(f).normalize();
      const turn = Math.sin(r.ph) * A / 6, q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(lat, nrm, f)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn * .36)), m = S.ski; r.q = r.q ? r.q.slerp(q, 1 - Math.exp(-dt * 12)) : q; m.visible = true; m.position.copy(P); m.quaternion.copy(r.q); m.scale.setScalar(sc);
      const T = r.tr, tw = sc / 1.5; if (!T.length || T[0].p.distanceTo(P) > Math.max(1.1, D * .012)) { T.unshift({ p: P.clone(), s: lat.clone() }); if (T.length > this.trN) T.pop(); }
      const pa = this.track.geometry.attributes.position, aa = this.track.geometry.attributes.aA; for (let i = 0; i < this.trN; i++) { const c = T[Math.min(i, T.length - 1)], g = i ? c.p : P, z = i ? c.s : lat; [-.36, -.18, .18, .36].forEach((o, j) => { pa.setXYZ(i * 4 + j, g.x + z.x * o * tw, g.y + z.y * o * tw + .05, g.z + z.z * o * tw); aa.setX(i * 4 + j, i < T.length ? 1 - i / this.trN : 0); }); } pa.needsUpdate = aa.needsUpdate = true; this.track.visible = true;
      const out = Math.sign(turn); let em = Math.round(turn ** 4 * dt * 150); if (r.pause) em = 0; while (em-- > 0) { const s = this.sp[this.spi = (this.spi + 1) % this.spN]; s.l = 1; s.p.copy(P).addScaledVector(lat, out * (.3 + rnd() * .5) * sc).addScaledVector(f, -rnd() * sc); s.p.y += .1 * sc; s.v.copy(lat).multiplyScalar(out * (1.5 + rnd() * 3) * sc).addScaledVector(f, r.sp * .3); s.v.y += (1 + rnd() * 2) * sc; }
      const sp = this.spray.geometry.attributes; this.sp.forEach((s, i) => { if (s.l > 0) { s.l -= dt * 1.4; s.v.y -= 6 * sc * dt; s.p.addScaledVector(s.v, dt); } sp.position.setXYZ(i, s.p.x, s.p.y, s.p.z); sp.aA.setX(i, Math.max(0, s.l)); }); sp.position.needsUpdate = sp.aA.needsUpdate = true; this.spray.visible = true; this.uH.value = this.vh * this.dpr * sc / 1.6;
    }
    // camera: behind and above, turns slowly, always sees over ridges
    const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ya = Math.atan2(hx, hz); r.yaw = r.yaw == null ? ya : r.yaw + wrap(ya - r.yaw) * (1 - Math.exp(-dt * 1.15 * Math.sqrt(rate)));
    const c = new THREE.Vector3(); for (const o of [-1, -.5, 0, .5, 1]) { const q = at(r.d + o * v * .16); c.x += q.x / 5; c.z += q.z / 5; } r.cy = r.cy == null ? P.y : mix(r.cy, P.y, 1 - Math.exp(-dt * 5)); c.y = r.cy;
    const inc = Math.atan2(f1.y - b1.y, hl); r.inc = r.inc == null ? inc : mix(r.inc, inc, 1 - Math.exp(-dt * 1.5)); const el = clamp(this.re - r.inc * (r.inc > 0 ? .85 : .3), .06, 1.42), y = r.yaw + this.ra, ce = Math.cos(el), want = new THREE.Vector3(c.x - Math.sin(y) * D * ce, c.y + D * Math.sin(el), c.z - Math.cos(y) * D * ce); let need = Math.max(want.y, this.T.at(want.x, want.z) * VE + 14);
    for (const t of [.3, .5, .7, .88]) { const g = this.T.at(mix(P.x, want.x, t), mix(P.z, want.z, t)) * VE + 5, l = mix(P.y + 2, need, t); if (g > l) need += (g - l) / t; }
    r.up = r.up == null ? need - want.y : mix(r.up, need - want.y, 1 - Math.exp(-dt * 3)); want.y += r.up; const tgt = new THREE.Vector3(c.x + Math.sin(r.yaw) * D * .10, c.y + 2, c.z + Math.cos(r.yaw) * D * .10);
    r.in = Math.min(1, r.in + dt / 1.7); const e = r.in * r.in * (3 - 2 * r.in); this.C.position.lerpVectors(r.c0, want, e); r.tgt = new THREE.Vector3().lerpVectors(r.t0, tgt, e); this.C.lookAt(r.tgt);
    r.cb(now, r.d / r.len, r.segs.indexOf(seg), (r.len - r.d) / (base * rate)); if (r.d >= r.len) this.stopRide();
  }
  /* ---------- you are here: a blue dot, a beam lying on the snow, an accuracy circle ---------- */
  meInit() {
    const ball = (c, r, o) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false, transparent: true })); m.renderOrder = o; m.frustumCulled = false; this.S.add(m); return m; };
    const sheet = (n, m, col, frag) => { const g = new THREE.BufferGeometry(), a = [], ix = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { a.push(j / m, i / n); if (i < n && j < m) { const k = j * (n + 1) + i; ix.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a.length / 2 * 3), 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(a, 2)); g.setIndex(ix); const e = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); gl_Position.z -= .004 * gl_Position.w; }', fragmentShader: `varying vec2 vP; void main(){ gl_FragColor = vec4(${col}, ${frag}); }` })); e.frustumCulled = false; e.renderOrder = 12; e.userData = { n, m }; this.S.add(e); return e; };
    this.me = { ring: ball(0xffffff, 1, 20), dot: ball(0x0a6cff, .72, 21), fan: sheet(18, 14, '.04,.40,1.', '(1. - vP.x) * .95 * smoothstep(0., .14, vP.y) * (1. - smoothstep(.86, 1., vP.y))'), acc: sheet(56, 10, '.04,.40,1.', 'mix(.10, .5, smoothstep(.965, .985, vP.x))'), on: false, follow: 0, h: null, hd: null };
  }
  drape(e, x, z, r, a0, a1) { const { n, m } = e.userData, p = e.geometry.attributes.position; for (let j = 0, k = 0; j <= m; j++) for (let i = 0; i <= n; i++, k++) { const a = a0 + (a1 - a0) * i / n, d = r * j / m, u = x + Math.sin(a) * d, w = z - Math.cos(a) * d; p.setXYZ(k, u, this.T.at(u, w) * VE + 3 + r * .012, w); } p.needsUpdate = true; }
  setMe(x, z, acc = 0) { if (!this.me) this.meInit(); const m = this.me; if (x == null) { m.on = false; m.follow = 0; m.h = m.hd = null; for (const k of ['ring', 'dot', 'fan', 'acc']) m[k].visible = false; return this.wake(); } if (!m.on) m.key = ''; m.on = true; m.x = x; m.z = z; m.a = acc; this.wake(400); }
  setFacing(h) { const m = this.me; if (!m?.on) return; m.hd = h; m.h ??= h; this.wake(120); }
  follow(n) { const m = this.me; if (!m?.on) return; m.follow = n; if (!n) return; const g = this.pos(m.x, m.z), o = this.C.position.clone().sub(this.K.target), l = Math.min(o.length(), 1500), a = n === 2 && m.h != null ? -m.h : Math.atan2(o.x, o.z), e = clamp(Math.asin(o.y / o.length()), .5, 1.52); this.go(g.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(l)), g, 1100, 1); }
  stepMe(dt) {
    const m = this.me, w = a => Math.atan2(Math.sin(a), Math.cos(a)); let mv = 0;
    if (m.h != null) { const d = w(m.hd - m.h); m.h = w(m.h + d * (1 - Math.exp(-(dt || .016) * 9))); if (Math.abs(d) < .006) m.h = m.hd; else mv = 1; }
    if (m.follow && !this.fly && !this.rid) { const k = 1 - Math.exp(-(dt || .016) * 5), d = this.pos(m.x, m.z).sub(this.K.target); if (d.length() > .4) mv = 1; this.C.position.addScaledVector(d, k); this.K.target.addScaledVector(d, k); if (m.follow === 2 && m.h != null) { const b = w(m.h - this.heading()); if (Math.abs(b) > .004) { mv = 1; this.C.position.sub(this.K.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), -b * k).add(this.K.target); } } this.C.lookAt(this.K.target); }
    if (mv) this.wake(120);
  }
  drawMe(d) {
    const m = this.me, s = clamp(d * .0095, 1.6, 120), R = clamp(d * .13, 26, 1600), key = [m.x, m.z, m.a, R.toFixed(0), m.h?.toFixed(3)].join(); m.ring.visible = m.dot.visible = !this.rid; m.fan.visible = m.h != null && !this.rid; m.acc.visible = m.a > s * 1.3 && !this.rid;
    m.ring.scale.setScalar(s); m.dot.scale.setScalar(s); if (key === m.key) return; m.key = key; const y = this.T.at(m.x, m.z) * VE + 3; m.ring.position.set(m.x, y, m.z); m.dot.position.set(m.x, y, m.z); if (m.h != null) this.drape(m.fan, m.x, m.z, R, m.h - .56, m.h + .56); if (m.acc.visible) this.drape(m.acc, m.x, m.z, Math.min(m.a, 3000), 0, Math.PI * 2);
  }
  mark(x, z, y) { if (x == null) { this.pin.visible = false; return; } this.pin.visible = true; this.pin.position.set(x, (y ?? this.T.at(x, z) * VE) + 5, z); }

  /* ---------- screen <-> world ---------- */
  project(v) { const p = this._v ||= new THREE.Vector3(); p.copy(v).project(this.C); return { x: (p.x + 1) / 2 * this.vw, y: (1 - p.y) / 2 * this.vh, z: p.z }; }
  visible(v) {                                          // not hidden behind a ridge
    const c = this.C.position, dx = c.x - v.x, dy = c.y - v.y, dz = c.z - v.z, L = Math.hypot(dx, dz);
    for (let i = 1; i <= 26; i++) { const t = (i / 26) ** 1.6 * Math.min(1, 7000 / L); if (t * L < 60) continue; const y = v.y + dy * t; if (y > 3300 * VE) return true; if (this.T.at(v.x + dx * t, v.z + dz * t) * VE > y + 14) return false; } return true;
  }
  hit(mx, my, coarse, kinds = 'plh') {
    let best = null, bd = coarse ? 22 : 13;
    for (const q of this.pick) { if (kinds === 'f' ? q[1] !== 'p' || q[3] !== 3 : !kinds.includes(q[1]) || (q[1] === 'p' && !this.uShow.value[q[3]])) continue; const s = this.project(q[0]); if (s.z > 1) continue; const d = Math.hypot(s.x - mx, s.y - my) + (q[1] === 'l' ? 2 : 0); if (d < bd && this.visible(q[0])) { bd = d; best = q; } }
    return best && { kind: best[1], i: best[2] };
  }

  /* ---------- loop: draws only while something moves, then rests ---------- */
  start() {
    this.ready = true; this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches; let n = 0, acc = 0;
    this.loop = t => {
      if (this.halt || document.hidden) { this.on = false; return; }
      const now = performance.now(), busy = (this.rid && !this.rid.pause) || this.fly || this.playing || now < this.until, amb = !this.calm && now < this.amb && (this.dist < 5200 || this.uSel.value >= 0 || this.route);
      if (!busy && !amb) { this.setDpr(this.sdpr); this.tick(0, now, true); this.on = false; return; }
      const raw = t - this.last; if (raw < (busy ? 15.2 : 48)) { busy ? requestAnimationFrame(this.loop) : setTimeout(() => requestAnimationFrame(this.loop), 40); return; }
      this.last = t; this.setDpr(busy ? this.mdpr : this.sdpr);
      if (busy && raw < 300) { acc += raw; if (++n === 40) { if (acc / n > 48 && this.mdpr > 1.3) this.mdpr = Math.max(1.25, this.mdpr * .85); n = acc = 0; // 33 ms is only Low Power Mode, not a slow phone
      } }
      this.tick(Math.min(raw / 1000, .1), now); requestAnimationFrame(this.loop);
    }; this.touch();
  }
  setDpr(v) { if (v !== this.dpr) { this.dpr = v; this.R.setPixelRatio(v); } }
  wake(ms = 250) { const now = performance.now(); this.until = Math.max(this.until || 0, now + ms); if (this.ready && !this.on && !this.halt) { this.on = true; this.last = now - 16; requestAnimationFrame(this.loop); } }
  touch() { this.amb = performance.now() + (this.lite ? 6000 : 12000); this.wake(); }
  tick(dt, t = performance.now(), last) {
    this.ease(dt || .016); if (this.me?.on) this.stepMe(dt);
    this.frames++; this.uTime.value += dt;
    if (this.rid) this.stepRide(dt);
    else {
      if (this.fly) { const f = this.fly, k = clamp((t - f.s) / f.ms, 0, 1), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; this.C.position.lerpVectors(f.a, f.p, e); this.K.target.lerpVectors(f.b, f.t, e); if (k >= 1) this.fly = null; this.C.lookAt(this.K.target); }
      if (this.K.update(dt)) this.until = Math.max(this.until || 0, t + 120);
    }
    const d = this.dist = this.rid ? this.rid.dist : this.C.position.distanceTo(this.K.target); this.C.near = clamp(d * .02, this.rid ? .8 : 2.5, 120); for (const m of this.trees) { const q = this.C.position.distanceTo(m.boundingSphere.center); m.count = Math.ceil(m.full * clamp(4200 / q, .2, 1)); }
    for (const L of [this.poles, this.discs]) for (const m of L) m.visible = d < 4200 && this.C.position.distanceTo(m.boundingSphere.center) < 6500; for (const m of [...this.detail, this.carMesh.d, this.carMesh.t, this.carMesh.u]) m.visible = d < 6500; this.carMesh.r4.visible = this.carMesh.r6.visible = d < 2600; this.C.updateProjectionMatrix(); this.C.updateMatrixWorld();
    this.U.uCam.value.copy(this.C.position); this.uCar.value = this.rid ? clamp(d * .0095, 1, 2.8) : clamp(d / 1900, 1, 4.5); this.pin.scale.setScalar(clamp(d * .006, 3, 70)); this.uPx.value = clamp(3600 / d, .8, 1.5);
    this.moveCars(dt); if (this.me?.on) this.drawMe(d);
    if (this.dirty && (last || !this.playing || t - (this.shT || 0) > 70)) { this.shT = t; this.dirty = false; this.R.setRenderTarget(this.rt); this.R.render(this.quad, this.quadCam); this.R.setRenderTarget(null); }
    this.R.render(this.S, this.C); this.onFrame?.(dt, last);
  }
}
