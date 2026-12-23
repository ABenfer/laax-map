// Low-poly models, all in metres. Material ids (attribute aM): 0 paint, 1 glass, 2 metal, 3 jacket, 4 tinted by lift, 5 snow.
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export function merge(parts) {
  const P = [], N = [], C = [], M = [];
  for (const { g, c, m = 0, s = 0 } of parts.flat(9)) {
    const q = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c); col.convertLinearToSRGB(); if (!s) q.computeVertexNormals();
    const a = q.attributes.position.array, b = q.attributes.normal.array;
    for (let i = 0; i < a.length; i++) { P.push(a[i]); N.push(b[i]); } for (let i = 0; i < a.length / 3; i++) { C.push(col.r, col.g, col.b); M.push(m); }
  }
  const o = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
  o.setAttribute('position', new F(P, 3)); o.setAttribute('normal', new F(N, 3)); o.setAttribute('color', new F(C, 3)); o.setAttribute('aM', new F(M, 1)); return o;
}
export const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (a, b, r = .06, r2 = r, n = LOW ? 4 : 6) => { const A = V(...a), B = V(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); return g.translate(...A.add(B).multiplyScalar(.5).toArray()); };
let LOW = 0;                                            // 1 while building the small crowd figures
const limb = (a, b, r, r2 = r) => { const A = V(...a), B = V(...b), d = B.clone().sub(A), g = new THREE.CapsuleGeometry(1, 1, LOW ? 1 : 3, LOW ? 5 : 8); const p = g.attributes.position, L = d.length(); for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y > 0 ? r2 : r, e = y > 0 ? y - .5 : y + .5; p.setXYZ(i, p.getX(i) * t, (y > 0 ? L / 2 : -L / 2) + e * t, p.getZ(i) * t); } g.computeVertexNormals(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); return g.translate(...A.add(B).multiplyScalar(.5).toArray()); };
const ball = (r, x, y, z, sy = 1, sz = 1) => new THREE.SphereGeometry(r, LOW ? 6 : 12, LOW ? 4 : 9).scale(1, sy, sz).translate(x, y, z);
const wheel = (r, w, x, y, z) => new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2).translate(x, y, z);
function round(w, h, d, r, x = 0, y = 0, z = 0) {       // box with rounded corners, d along z
  const s = new THREE.Shape(), a = w / 2, b = h / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  const e = Math.min(r, .3); return new THREE.ExtrudeGeometry(s, { depth: d - 2 * e, bevelEnabled: true, bevelSize: e * .5, bevelThickness: e, bevelSegments: LOW ? 1 : 2, curveSegments: LOW ? 1 : 4 }).translate(x, y, z - d / 2 + e);
}
const DARK = '#1b2125', STEEL = '#8d979d', GREY = '#5f696f';

/* ---- people, facing +z, feet at y = 0 ---- */
export function person(pose = 'ski', j = '#d6137e', jm = 0) {
  const sit = pose === 'sit', stand = pose === 'stand';
  const hip = sit ? [0, .52, 0] : stand ? [0, .92, -.04] : [0, .74, -.24], sh = sit ? [0, 1.02, -.02] : stand ? [0, 1.42, .02] : [0, 1.16, .16], hd = [0, sh[1] + .24, sh[2] + (pose === 'ski' ? .1 : .03)];
  const o = [], pants = '#20262d', add = (g, c, m = 0) => o.push({ g, c, m, s: 1 });
  for (const e of [-1, 1]) {
    const x = e * .17, an = sit ? [x, .06, .52] : [x, .2, 0], kn = sit ? [x, .5, .46] : stand ? [x * 1.02, .54, .1] : [x * 1.15, .56, .26];
    o.push({ g: box(.1, .025, 1.5, x, sit ? -.09 : .015, an[2] + .05), c: '#e9eef2' }, { g: box(.1, .02, .22, x, 0, .11).rotateX(-.28).translate(0, sit ? -.09 : .015, an[2] + .79), c: '#d6137e' }, { g: box(.13, .24, .32, x, an[1] - .06, an[2] + .03), c: '#f2f4f5' });
    add(limb([an[0], an[1] + .1, an[2]], kn, .085, .095), pants); add(limb(kn, [e * .1, hip[1], hip[2]], .1, .13), pants);
    const s = [e * .21, sh[1] - .04, sh[2]], el = sit ? [e * .3, .76, .14] : stand ? [e * .3, 1.12, .12] : [e * .4, .94, .3], ha = sit ? [e * .2, .72, .4] : stand ? [e * .16, 1.02, .34] : [e * .42, .92, .58];
    add(limb(s, el, .08, .07), j, jm); add(limb(el, ha, .065, .055), j, jm); add(ball(.065, ...ha), '#15181c');
    if (pose === 'ski') o.push({ g: tube(ha, [e * .62, .34, -.42], .014), c: '#c9d1d6', m: 2 }, { g: tube([e * .605, .4, -.35], [e * .612, .38, -.375], .06), c: '#15181c' });
  }
  add(limb(hip, sh, .165, .19), j, jm); add(ball(.115, ...hd), '#d9a98a'); add(ball(.142, hd[0], hd[1] + .035, hd[2] - .025, .95, 1.05), '#f4f6f7'); o.push({ g: box(.2, .085, .1, hd[0], hd[1] + .01, hd[2] + .09), c: '#0d2f4d', m: 1 });
  if (pose !== 'sit') o.push({ g: round(.28, .42, .16, .06, 0, (hip[1] + sh[1]) / 2 + .06, (hip[2] + sh[2]) / 2 - .24).rotateX(0), c: '#22303a' });
  return o;
}
const shift = (list, x, y, z) => list.map(p => ({ ...p, g: p.g.clone().translate(x, y, z) }));

/* ---- cars, hanging point at y = 0, travelling towards +z ---- */
export const gondola = () => {
  const o = [{ g: box(.3, .34, 1), c: DARK, m: 2 }, { g: wheel(.12, .3, .25, .12, .3), c: STEEL, m: 2 }, { g: wheel(.12, .3, .25, .12, -.3), c: STEEL, m: 2 }, { g: tube([0, 0, 0], [0, -1.7, 0], .08), c: GREY, m: 2 }, { g: tube([0, -1.7, -.75], [0, -1.7, .75], .06), c: GREY, m: 2 }];
  for (const z of [-.75, .75]) o.push({ g: tube([0, -1.7, z], [0, -2.15, z], .05), c: GREY, m: 2 });
  o.push({ g: round(2.3, .26, 2.75, .12, 0, -2.25), c: '#fff', m: 4 }, { g: round(2.16, 1.45, 2.6, .3, 0, -3.02), c: '#123047', m: 1 }, { g: round(2.32, 1.12, 2.78, .3, 0, -4.2), c: '#fff', m: 4 }, { g: box(1.9, .12, 2.2, 0, -4.82), c: DARK });
  for (const x of [-1, 1]) for (const z of [-1.18, 1.18]) o.push({ g: box(.13, 1.5, .13, x * 1.05, -3, z), c: '#fff', m: 4 });
  o.push({ g: box(.03, 2.2, .05, 1.2, -3.5, 0), c: DARK }, { g: box(.05, 2.2, .06, 1.17, -3.5, -.6), c: '#fff', m: 4 }, { g: box(.05, 2.2, .06, 1.17, -3.5, .6), c: '#fff', m: 4 });
  for (const z of [-1, -.88, .88, 1]) o.push({ g: box(.05, 1.5, .1, 1.36, -3.75, z), c: z < 0 ? '#e9c22b' : '#e8eef2' }); o.push({ g: box(.2, .12, 2.3, 1.32, -4.45, 0), c: DARK });
  return merge(o);
};
export const cableCar = () => {
  const o = [{ g: box(.7, .5, 6), c: GREY, m: 2 }, { g: box(1.6, .3, 1.2, 0, -.3), c: DARK }];
  for (let i = 0; i < 8; i++) for (const x of [-.45, .45]) o.push({ g: wheel(.24, .16, x, .3, -2.7 + i * .77), c: '#c33', m: 2 });
  for (const z of [-1.2, 1.2]) o.push({ g: tube([0, -.3, 0], [0, -4.6, z], .16, .13), c: GREY, m: 2 }); for (const y of [-1.8, -3.1]) o.push({ g: tube([0, y, -1.2 * (-y - .3) / 4.3], [0, y, 1.2 * (-y - .3) / 4.3], .07), c: GREY, m: 2 });
  o.push({ g: round(4.3, .35, 8.4, .15, 0, -4.75), c: '#e8edf0' }, { g: round(4.1, 1.65, 8.2, .4, 0, -5.7), c: '#123047', m: 1 }, { g: round(4.35, 1.35, 8.45, .4, 0, -7.1), c: '#fff', m: 4 }, { g: box(3.8, .2, 7.6, 0, -7.85), c: DARK });
  for (let i = 0; i < 6; i++) for (const x of [-2.1, 2.1]) o.push({ g: box(.12, 1.7, .14, x, -5.7, -3.75 + i * 1.5), c: '#fff', m: 4 }); o.push({ g: box(.06, 2.7, 1.6, 2.2, -6.3, 0), c: '#d5dce0' }, { g: box(.08, 1.3, .55, 2.22, -5.8, -.36), c: '#123047', m: 1 }, { g: box(.08, 1.3, .55, 2.22, -5.8, .36), c: '#123047', m: 1 });
  return merge(o);
};
export const chair = n => { LOW = 1; try { return chair_(n); } finally { LOW = 0; } };
const chair_ = n => {
  const w = n * .52, o = [{ g: box(.28, .32, .9), c: DARK, m: 2 }, { g: tube([0, 0, 0], [0, -1.3, -.55], .07), c: GREY, m: 2 }, { g: tube([0, -1.3, -.55], [0, -2.5, -.55], .07), c: GREY, m: 2 }, { g: tube([-w / 2, -2.5, -.5], [w / 2, -2.5, -.5], .06), c: GREY, m: 2 }];
  for (const e of [-1, 1]) o.push({ g: tube([e * w / 2, -2.5, -.5], [e * w / 2, -3.52, -.35], .05), c: GREY, m: 2 }, { g: tube([e * w / 2, -3.52, -.35], [e * w / 2, -3.5, .3], .05), c: GREY, m: 2 }, { g: tube([e * w / 2, -2.75, -.45], [e * w / 2, -2.95, .42], .035), c: STEEL, m: 2 }, { g: tube([e * w * .28, -2.95, .42], [e * w * .28, -4.1, .62], .03), c: STEEL, m: 2 });
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * .52; o.push({ g: round(.47, .14, .5, .06, x, -3.46, 0), c: '#22282d' }, { g: round(.47, .66, .12, .06, x, -3.06, -.34), c: '#ffffff', m: 4 }, { g: tube([x - .15, -4.1, .62], [x + .15, -4.1, .62], .035), c: STEEL, m: 2 }); }
  o.push({ g: tube([-w / 2, -2.95, .42], [w / 2, -2.95, .42], .035), c: STEEL, m: 2 }); return merge(o);
};
export const chairRiders = n => { LOW = 1; const o = []; for (let i = 0; i < n; i++) if (i % 2 || n < 5) o.push(shift(person('sit', ['#d9482b', '#1f7fb8', '#e0b01c', '#5a3b8c', '#2f8f6b', '#c23a74'][i % 6]), (i - (n - 1) / 2) * .52, -3.9, -.12)); LOW = 0; return merge(o); };
export const towBar = () => merge([{ g: tube([0, .95, 0], [0, 2.4, .1], .035), c: STEEL, m: 2 }, { g: tube([-.6, .82, 0], [.6, .82, 0], .06), c: '#1e2529' }]);
export const towRider = () => { LOW = 1; const g = merge(shift(person('stand', '#ffffff', 3), 0, 0, .16)); LOW = 0; return g; };
export const rope = () => merge([{ g: box(.035, 1, .035, 0, -.5, 0), c: '#2a3034' }]);

/* ---- towers: head at cable height, mast is one unit tall and stretched ---- */
const sheaves = (x, n, r = .3) => { const o = [{ g: box(.16, .3, n * .72, x, -.62, 0), c: GREY, m: 2 }]; for (let i = 0; i < n; i++) o.push({ g: wheel(r, .16, x, -.32, (i - (n - 1) / 2) * .72), c: '#23292d' }); return o; };
export const head = off => { const o = [{ g: box(off * 2 + 1.6, .5, .55, 0, -1.05), c: STEEL, m: 2 }, { g: tube([-off, -.8, 0], [0, 1.5, 0], .07), c: STEEL, m: 2 }, { g: tube([off, -.8, 0], [0, 1.5, 0], .07), c: STEEL, m: 2 }];
  for (const e of [-1, 1]) { o.push(sheaves(e * off, 6), { g: box(.75, .06, 4.8, e * (off + .85), -1.15, 0), c: GREY, m: 2 }); for (const y of [-.65, -.15]) o.push({ g: tube([e * (off + 1.2), y, -2.4], [e * (off + 1.2), y, 2.4], .025), c: '#e0b01c' }); for (const z of [-2.4, 0, 2.4]) o.push({ g: tube([e * (off + 1.2), -1.15, z], [e * (off + 1.2), -.1, z], .025), c: '#e0b01c' }); } return merge(o); };
export const mast = () => { const o = [{ g: new THREE.CylinderGeometry(.42, .72, 1, 12).translate(0, -.5, 0), c: STEEL, m: 2, s: 1 }, { g: box(.06, 1, .08, -.2, -.5, .78), c: GREY }, { g: box(.06, 1, .08, .2, -.5, .78), c: GREY }]; for (let i = 0; i < 40; i++) o.push({ g: box(.4, .003, .05, 0, -i / 40, .78), c: GREY }); return merge(o); };
export const foot = () => merge([{ g: box(3, 3, 3, 0, -.9, 0), c: '#9aa1a3' }, { g: box(3.3, .22, 3.3, 0, .68, 0), c: '#fff', m: 5 }]);
export const dragHead = () => merge([{ g: box(3.4, .24, .24, 0, -.55), c: STEEL, m: 2 }, sheaves(-1.3, 2, .22), sheaves(1.3, 2, .22)]);
export const dragMast = () => merge([{ g: new THREE.CylinderGeometry(.17, .26, 1, 9).translate(0, -.5, 0), c: STEEL, m: 2, s: 1 }]);
export const bigHead = off => { const o = [{ g: box(off * 2 + 3, 1, 1.2, 0, -1.7), c: STEEL, m: 2 }, { g: box(off * 2 + 4.6, .14, 5.4, 0, -1.15), c: GREY, m: 2 }]; for (const e of [-1, 1]) o.push({ g: round(1.3, .5, 6, .2, e * off, -.7, 0), c: '#3a4348' }, sheaves(e * off, 7, .26), { g: tube([e * (off + 2.2), -.1, -2.6], [e * (off + 2.2), -.1, 2.6], .04), c: '#e0b01c' }); return merge(o); };
export const lattice = H => {                            // built to its real height, so nothing is stretched
  const o = [], n = Math.max(4, Math.round(H / 6)), p = (k, e, f) => { const w = 1.3 + k / n * H * .085; return [e * w, -k / n * H, f * w]; };
  for (const e of [-1, 1]) for (const f of [-1, 1]) o.push({ g: tube(p(0, e, f), p(n, e, f), .3, .2), c: STEEL, m: 2 }, { g: box(1.6, 3, 1.6, ...p(n, e, f)), c: '#9aa1a3' });
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) o.push({ g: tube(p(i, e, -1), p(i + 1, e, 1), .085), c: STEEL, m: 2 }, { g: tube(p(i, e, 1), p(i + 1, e, -1), .085), c: STEEL, m: 2 }, { g: tube(p(i, -1, e), p(i + 1, 1, e), .085), c: STEEL, m: 2 }, { g: tube(p(i, 1, e), p(i + 1, -1, e), .085), c: STEEL, m: 2 }, { g: tube(p(i, e, -1), p(i, e, 1), .1), c: STEEL, m: 2 }, { g: tube(p(i, -1, e), p(i, 1, e), .1), c: STEEL, m: 2 });
  return merge(o);
};
export const tree = () => {                              // three ragged tiers of boughs
  const o = []; [[5.6, 1.2, 9.4], [4.4, 6.2, 13.6], [3, 11, 18.4]].forEach(([r, y0, y1], t) => { const n = 7, P = []; for (let i = 0; i < n; i++) { const q = k => { const a = (k % n) / n * 6.2832 + t * .5, j = r * (.78 + .3 * ((k % n * 5 + t * 3) % 4) / 3); return [Math.cos(a) * j, y0 - ((k % n) % 2) * .9, Math.sin(a) * j]; }; P.push(0, y1, 0, ...q(i + 1), ...q(i)); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); o.push({ g, c: ['#18332b', '#1e3c32', '#264739'][t] }); });
  o.push({ g: new THREE.CylinderGeometry(.35, .5, 4, 4, 1, true), c: '#3a2c22' }); return merge(o);
};

/* ---- stations: cable arrives at (0, 9.1, 0), building extends to +z ---- */
const arch = (w, rise, len, t, y, z, e = 0) => { const s = new THREE.Shape(), n = 10, f = k => [(k / n - .5) * w, rise * (1 - (2 * k / n - 1) ** 2)]; for (let i = 0; i <= n; i++) i ? s.lineTo(...f(i)) : s.moveTo(...f(0)); for (let i = n; i >= 0; i--) { const q = f(i); s.lineTo(q[0], q[1] + t); } return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }).translate(0, y, z - e); };
const bull = (r, z) => { const o = [{ g: new THREE.TorusGeometry(r, .16, 6, 28).rotateX(Math.PI / 2).translate(0, 9.1, z), c: '#d6a91d', m: 2 }]; for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; o.push({ g: tube([Math.cos(a) * r, 9.1, z + Math.sin(a) * r], [-Math.cos(a) * r, 9.1, z - Math.sin(a) * r], .09), c: STEEL, m: 2 }); } o.push({ g: tube([0, 8.2, z], [0, 11.6, z], .3), c: GREY, m: 2 }); return o; };
export const station = kind => {
  const big = kind === 'b', open = kind === 'c', w = big ? 18 : open ? 13 : 14.5, len = big ? 30 : open ? 15 : 25, r = big ? 5.5 : 3.2, fl = big ? .9 : open ? 4.4 : 3.8, eave = big ? 14.5 : 11.2, o = [];
  o.push({ g: box(w + 1.5, 18, len, 0, fl - 9, len / 2 - 1), c: '#8f9798' }, { g: box(w + 1.7, .3, len + .2, 0, fl + .02, len / 2 - 1), c: '#c7ced0' });
  o.push({ g: arch(w + 3.4, 2.5, len + 5, .5, eave, -5), c: '#54402f' }, { g: arch(w + 3.6, 2.5, len + 5.2, .75, eave + .5, -5.1), c: '#fff', m: 5 }, bull(r, r + .6), { g: round(open ? 3 : 4.6, 1.7, len * .62, .4, 0, eave + (big ? -.6 : .2), len * .31), c: DARK });
  for (const e of [-1, 1]) {
    for (let i = 0; i <= 4; i++) o.push({ g: box(.42, eave - fl + .8, .42, e * w / 2, (eave + fl) / 2 + .4, i / 4 * (len - 3) - .4), c: '#54402f' });
    if (!open) o.push({ g: box(.16, eave - fl - .8, len - 6, e * w / 2, (eave + fl) / 2, len / 2 + 1), c: '#123047', m: 1 }, { g: box(.3, 1.1, len - 6, e * w / 2, fl + .55, len / 2 + 1), c: '#5f4936' });
  }
  o.push({ g: box(w, eave - fl + 1.4, .5, 0, (eave + fl) / 2 + .6, len - 2.4), c: '#5f4936' }, { g: box(w * .7, (eave - fl) * .55, .2, 0, (eave + fl) / 2 + .7, len - 2.1), c: '#123047', m: 1 }, ...[-.25, 0, .25].map(k => ({ g: box(.22, (eave - fl) * .56, .3, k * w * .7, (eave + fl) / 2 + .7, len - 2.05), c: '#54402f' })), { g: box(w * .72, .2, .3, 0, (eave + fl) / 2 + .7, len - 2.05), c: '#54402f' }, { g: box(3, 3.2, 3, open ? 4 : -4, fl + 1.6, len - 5), c: '#e8ecee' }, { g: box(2.4, 1.2, .1, open ? 4 : -4, fl + 2.2, len - 6.55), c: '#123047', m: 1 });
  return merge(o);
};
export const dragStation = () => merge([{ g: tube([0, -8, 0], [0, .6, 0], .4, .3, 10), c: STEEL, m: 2 }, { g: new THREE.TorusGeometry(1.3, .12, 6, 22).rotateX(Math.PI / 2), c: '#d6a91d', m: 2 }, { g: box(2.6, .2, .2), c: GREY }, { g: box(2.8, 6, 2.6, 4.4, -8.2, 0), c: '#5f4936' }, { g: box(3.4, .4, 3.2, 4.4, -5, 0), c: '#fff', m: 5 }, { g: box(1.8, 1, .1, 4.4, -6.1, 1.32), c: '#123047', m: 1 }]);
export const pole = () => merge([{ g: tube([0, -1.2, 0], [0, 2.1, 0], .055, .045), c: '#fff', m: 4 }, { g: tube([0, 1.15, 0], [0, 1.35, 0], .06), c: '#ffffff' }, { g: tube([0, 2.1, 0], [0, 2.28, 0], .07), c: '#ffffff' }]);
/* ---- mountain hut: stone base, timber, snowy gable, sun terrace towards +z ---- */
export const hut = () => {
  const W = '#5b4028', o = [{ g: box(13, 14, 10, 0, -5.4, 0), c: '#8b8f8d' }, { g: box(12.6, 4.2, 9.6, 0, 3.6, 0), c: W }, { g: box(20, 10, 8, 0, -4.5, 9), c: '#a88a66' }], gable = (w, h, d, y, t) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(0, h); s.lineTo(w / 2, 0); s.lineTo(w / 2, t); s.lineTo(0, h + t * 1.25); s.lineTo(-w / 2, t); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, -d / 2); };
  const g = new THREE.Shape(); g.moveTo(-6.3, 0); g.lineTo(6.3, 0); g.lineTo(0, 4); o.push({ g: new THREE.ExtrudeGeometry(g, { depth: 9.6, bevelEnabled: false }).translate(0, 5.7, -4.8), c: W }, { g: gable(16, 5, 13, 4.9, .35), c: '#3c2b1d' }, { g: gable(16.2, 5.05, 13.2, 5.25, .8), c: '#fff', m: 5 }, { g: box(1.2, 4.5, 1.2, 3.4, 9, -2), c: '#8b8f8d' }, { g: box(1.5, .35, 1.5, 3.4, 11.4, -2), c: '#fff', m: 5 });
  for (const x of [-4.2, -1.4, 1.4, 4.2]) for (const y of [3.4]) o.push({ g: box(1.7, 1.7, .12, x, y, 4.86), c: '#123047', m: 1 }, { g: box(.35, 1.8, .16, x - 1.05, y, 4.88), c: '#9c2a22' }, { g: box(.35, 1.8, .16, x + 1.05, y, 4.88), c: '#9c2a22' }); o.push({ g: box(2.4, 1.6, .12, 0, 6.9, 4.86), c: '#123047', m: 1 });
  for (const e of [-1, 1]) for (const z of [-2.4, 1.8]) o.push({ g: box(.12, 1.6, 1.8, e * 6.33, 3.5, z), c: '#123047', m: 1 });
  [[-6.5, '#c8342c'], [0, '#f3efe4'], [6.5, '#c8342c']].forEach(([x, c]) => o.push({ g: tube([x, .5, 9.6], [x, 3.6, 9.6], .06), c: '#ddd' }, { g: new THREE.ConeGeometry(2.1, .8, 8).translate(x, 3.7, 9.6), c }, { g: box(2.6, .12, .9, x, 1.4, 9.6), c: '#7a5a3a' }, { g: box(2.6, .1, .4, x, 1, 10.7), c: '#7a5a3a' }, { g: box(2.6, .1, .4, x, 1, 8.5), c: '#7a5a3a' }));
  for (let x = -9.5; x <= 9.6; x += 3.8) o.push({ g: box(.14, 1.1, .14, x, 1.05, 12.8), c: W }); o.push({ g: box(20, .12, .16, 0, 1.6, 12.8), c: W }, { g: tube([-8.4, .5, 5.6], [-8.4, 8.6, 5.6], .07), c: '#ddd' }, { g: box(.05, 1.2, 1.9, -8.4, 7.9, 6.6), c: '#d3202c' }); return merge(o);
};
