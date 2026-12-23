// Route planner: shortest time over pistes and lifts, limited by difficulty.
import { densify } from './scene.js';
const SPEED = [6, 7, 6, 4, 6], LIFT = { cable_car: 9, gondola: 5.5, chair_lift: 4.5 };
export class Router {
  constructor(T, ski) {
    this.ski = ski; const N = this.N = [], E = this.E = [], add = (x, z, f) => { N.push({ x, z, y: T.at(x, z), f }); E.push([]); return N.length - 1; };
    ski.pistes.forEach((p, i) => p.segs.forEach((s, k) => {
      const q = densify(s.p, 25); let prev = -1;
      q.forEach(([x, z]) => { const n = add(x, z, 'p' + i + '.' + k); if (prev >= 0) { const d = Math.hypot(N[n].x - N[prev].x, N[n].z - N[prev].z), up = N[n].y - N[prev].y; E[prev].push({ to: n, t: d / SPEED[s.d] + Math.max(0, up - 1) * 6, len: d, p: i, d: s.d }); } prev = n; });
    }));
    ski.lifts.forEach((l, i) => {
      const a = l.a = add(...l.p[0], 'l' + i), b = l.b = add(...l.p.at(-1), 'l' + i); if (!l.on) return; const v = LIFT[l.t] || 3, wait = l.t === 'cable_car' ? 420 : 150;
      E[a].push({ to: b, t: l.len / v + wait, len: l.len, l: i, up: 1 }); if (/cable|gondola/.test(l.t)) E[b].push({ to: a, t: (l.len / v + wait) * 2.2, real: l.len / v + wait, len: l.len, l: i, up: 0 });
    });
    const G = new Map(), C = 80, key = (a, b) => a * 9973 + b; N.forEach((n, i) => { const k = key(Math.floor(n.x / C), Math.floor(n.z / C)); G.has(k) ? G.get(k).push(i) : G.set(k, [i]); });
    N.forEach((n, i) => { const a = Math.floor(n.x / C), b = Math.floor(n.z / C); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const j of G.get(key(a + u, b + v)) || []) { if (N[j].f === n.f) continue; const d = Math.hypot(N[j].x - n.x, N[j].z - n.z), up = N[j].y - n.y, lim = n.f[0] === 'l' || N[j].f[0] === 'l' ? 80 : 32; if (d < lim && up < 14) E[i].push({ to: j, t: 4 + d / 1.3 + Math.max(0, up) * 9, len: d, w: 1 }); } });
  }
  near(x, z, r = 170) { const o = []; this.N.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < r) o.push([i, d]); }); return o; }
  find(A, B, max) {                                     // A, B: [x, z]; max: 0 blue .. 3 freeride
    const { N, E } = this, D = new Float64Array(N.length).fill(Infinity), P = new Array(N.length), end = new Map(this.near(...B)), H = [];
    const push = (d, i) => { H.push([d, i]); let c = H.length - 1; while (c && H[c][0] < H[c - 1 >> 1][0]) { [H[c], H[c - 1 >> 1]] = [H[c - 1 >> 1], H[c]]; c = c - 1 >> 1; } };
    const pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let c = 0; for (;;) { let k = 2 * c + 1; if (k >= H.length) break; if (k + 1 < H.length && H[k + 1][0] < H[k][0]) k++; if (H[k][0] >= H[c][0]) break; [H[c], H[k]] = [H[k], H[c]]; c = k; } } return r; };
    for (const [i, d] of this.near(...A)) { D[i] = d / 1.3; push(D[i], i); }
    let goal = -1, best = Infinity;
    while (H.length) {
      const [d, u] = pop(); if (d > D[u]) continue; if (d >= best) break;
      if (end.has(u) && d + end.get(u) / 1.3 < best) { best = d + end.get(u) / 1.3; goal = u; }
      for (const e of E[u]) { if (e.p != null && (e.d === 4 ? max < 2 : e.d > max)) continue; const t = d + e.t; if (t < D[e.to]) { D[e.to] = t; P[e.to] = [u, e]; push(t, e.to); } }
    }
    if (goal < 0) return null;
    const seq = []; for (let u = goal; P[u]; u = P[u][0]) seq.push([P[u][0], u, P[u][1]]); seq.reverse();
    const steps = [];
    for (const [a, b, e] of seq) {
      const k = e.l != null ? 'l' + e.l + e.up : e.p != null ? 'p' + e.p : 'w', last = steps.at(-1), t = e.real || e.t;
      if (last && last.k === k) { last.pts.push(b); last.len += e.len; last.t += t; if (e.d != null) last.ds.add(e.d); } else steps.push({ k, l: e.l, p: e.p, up: e.up, pts: [a, b], len: e.len, t, ds: new Set(e.d != null ? [e.d] : []) });
    }
    // short joins vanish into their neighbours
    const out = []; for (const s of steps) { if (s.k === 'w' || (s.p != null && s.len < 140)) { if (out.length) { const o = out.at(-1); if (o.p != null) o.pts.push(...s.pts.slice(1)); o.t += s.t; } continue; } const o = out.at(-1); if (o && o.k === s.k) { o.pts.push(...s.pts); o.len += s.len; o.t += s.t; s.ds.forEach(d => o.ds.add(d)); } else out.push(s); }
    for (const s of out) { s.drop = N[s.pts[0]].y - N[s.pts.at(-1)].y; s.d = Math.max(...s.ds, 0); }
    return { steps: out, t: out.reduce((a, s) => a + s.t, 0) };
  }
}
