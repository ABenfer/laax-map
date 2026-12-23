// Groomed pistes as real surfaces: true width, reduced side slope, banked bends, snow berms.
import * as THREE from 'three';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
function even(p, step) {                                // evenly spaced points, corners rounded
  const D = [0]; for (let i = 1; i < p.length; i++) D.push(D[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = D.at(-1), n = Math.max(3, Math.round(L / step)); let k = 0, q = [];
  for (let i = 0; i <= n; i++) { const d = L * i / n; while (k < D.length - 2 && D[k + 1] < d) k++; const t = (d - D[k]) / (D[k + 1] - D[k] || 1); q.push([mix(p[k][0], p[k + 1][0], t), mix(p[k][1], p[k + 1][1], t)]); }
  for (let r = 0; r < 3; r++) q = q.map((c, i) => i && i < n ? [(q[i - 1][0] + 2 * c[0] + q[i + 1][0]) / 4, (q[i - 1][1] + 2 * c[1] + q[i + 1][1]) / 4] : c);
  return q;
}
export function build(T, VE, ski) {
  const P = [], S = [], I = [], A = [], ix = [], rings = [], poles = [], discs = [], cut = new Float32Array(T.w * T.h), Wd = T.w, X0 = 9500, Z0 = 8500; let ord = 0;
  ski.pistes.forEach((p, pi) => p.segs.forEach(s => {
    const q = even(s.p, 10), n = q.length - 1, groomed = !!s.w, m = groomed ? s.w.length / 2 - 1 : 1, R = []; let run = 0;
    for (let i = 0; i <= n; i++) {
      const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)], c = q[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, sx = tz, sz = -tx;
      if (i) run += Math.hypot(c[0] - q[i - 1][0], c[1] - q[i - 1][1]);
      const f = i / n * m, k = Math.min(m - 1, f | 0), W = e => groomed ? mix(s.w[k * 2 + e] % 100, s.w[k * 2 + 2 + e] % 100, f - k) : 5, E = e => groomed && s.w[Math.round(f) * 2 + e] >= 100;
      let y = 0, c2 = 0; for (let j = -2; j <= 2; j++) { const g = q[clamp(i + j, 0, n)]; y += T.at(g[0], g[1]); c2++; } y /= c2;
      const u = q[Math.max(0, i - 4)], v = q[Math.min(n, i + 4)], ax = c[0] - u[0], az = c[1] - u[1], bx = v[0] - c[0], bz = v[1] - c[1], turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); // > 0: bends right
      R.push({ x: c[0], z: c[1], tx, tz, sx, sz, y, run, turn, wl: W(0), wr: W(1), el: E(0), er: E(1), pi, d: s.d });
    }
    for (const r of R) {
      const tl = T.at(r.x + r.sx * r.wl, r.z + r.sz * r.wl), tr = T.at(r.x - r.sx * r.wr, r.z - r.sz * r.wr), bank = clamp(r.turn * 2.6, -2, 2), lim = (v, t) => clamp(v, t - 1.3, t + 2.6);
      r.yl = lim(mix(r.y, tl, .55) + Math.max(bank, 0) - Math.max(-bank, 0) * .4, tl); r.yr = lim(mix(r.y, tr, .55) + Math.max(-bank, 0) - Math.max(bank, 0) * .4, tr);
      if (!groomed) { r.yl = tl; r.yr = tr; } r.bl = r.el ? 1 + Math.max(bank, 0) * .7 : .05; r.br = r.er ? 1 + Math.max(-bank, 0) * .7 : .05;
      r.at = o => { const y = o > 0 ? mix(r.y, r.yl, Math.min(1, o / r.wl)) : mix(r.y, r.yr, Math.min(1, -o / r.wr)); return (y + .5) * VE; }; rings.push(r);
    }
    R.forEach((r, i) => { r.next = R[i + 1]; });
    if (groomed) {
      const b0 = P.length / 3, hot = [];
      for (const r of R) {
        const put = (o, y, u) => { P.push(r.x + r.sx * o, y, r.z + r.sz * o); S.push(r.sx, (r.yl - r.yr) * VE / (r.wl + r.wr), r.sz); I.push(pi, s.d, u, r.run); A.push(o, o > 0 ? r.wl : r.wr, ord); }, gr = o => T.at(r.x + r.sx * o, r.z + r.sz * o) * VE;
        put(r.wl + 9, gr(r.wl + 9) - 3.4, 1.3); put(r.wl + 3, r.at(r.wl) + r.bl, 1.12); put(r.wl, r.at(r.wl), 1); put(r.wl * .5, r.at(r.wl * .5), .5); put(0, r.at(0), 0); put(-r.wr * .5, r.at(-r.wr * .5), -.5); put(-r.wr, r.at(-r.wr), -1); put(-r.wr - 3, r.at(-r.wr) + r.br, -1.12); put(-r.wr - 9, gr(-r.wr - 9) - 3.4, -1.3);
        const w = Math.max(r.wl, r.wr) + 6, c = Math.ceil(w / 25), ci = Math.round((r.x + X0) / 25), cj = Math.round((r.z + Z0) / 25);
        for (let a = -c; a <= c; a++) for (let b = -c; b <= c; b++) { const gx = ci + a, gz = cj + b; if (gx < 0 || gz < 0 || gx >= Wd || gz >= T.h) continue; const dx = gx * 25 - X0 - r.x, dz = gz * 25 - Z0 - r.z, o = dx * r.sx + dz * r.sz, al = dx * r.tx + dz * r.tz; if (Math.abs(al) < 9 && o < r.wl + 5 && o > -r.wr - 5) cut[gz * Wd + gx] = 2.6; }
      }
      for (let i = 1; i <= n; i++) for (let j = 0; j < 8; j++) { const a = b0 + (i - 1) * 9 + j, b = a + 9; ix.push(a, a + 1, b, b, a + 1, b + 1); }
      ord++;
    }
    // marker poles on both edges, a number disc on every fifth
    const gap = groomed ? 40 : 90; let next = gap / 2, c = 0;
    for (const r of R) if (r.run >= next) { next += gap; c++; for (const e of [1, -1]) { if (groomed ? !(e > 0 ? r.el : r.er) : e > 0) continue; const o = e > 0 ? r.wl + 1.6 : -r.wr - 1.6, x = r.x + r.sx * o, z = r.z + r.sz * o, y = groomed ? r.at(o) + (e > 0 ? r.bl : r.br) * .55 : T.at(x, z) * VE; poles.push([x, y, z, s.d]); if (c % 5 === 1 && e < 0 && p.n) discs.push([x, y, z, Math.atan2(-r.tx, -r.tz), p.n, s.d]); } }
  }));
  const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute; g.setAttribute('position', new F(P, 3)); g.setAttribute('aSide', new F(S, 3)); g.setAttribute('aInfo', new F(I, 4)); g.setAttribute('aLat', new F(A, 3)); g.setIndex(ix); g.computeVertexNormals();
  // height of the skied surface anywhere near a piste
  const G = new Map(), key = (a, b) => a * 7919 + b; for (const r of rings) { const k = key(Math.floor(r.x / 30), Math.floor(r.z / 30)); G.has(k) ? G.get(k).push(r) : G.set(k, [r]); }
  const surf = (x, z) => { let b = null, bd = 1e9; const a = Math.floor(x / 30), c = Math.floor(z / 30); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const r of G.get(key(a + i, c + j)) || []) { const d = (r.x - x) ** 2 + (r.z - z) ** 2; if (d < bd) { bd = d; b = r; } }
    const g = T.at(x, z) * VE; if (!b) return g; let al = (x - b.x) * b.tx + (z - b.z) * b.tz; const o = clamp((x - b.x) * b.sx + (z - b.z) * b.sz, -b.wr, b.wl); let y = b.at(o); const n = b.next; if (n && al > 0) y = mix(y, n.at(clamp(o, -n.wr, n.wl)), clamp(al / 10, 0, 1)); else if (al < 0) { const f = (n ? (n.y - b.y) : 0) * VE / 10; y += f * Math.max(al, -10); } return y; };
  return { geo: g, rings, cut, poles, discs, surf };
}
