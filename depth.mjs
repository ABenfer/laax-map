// Today's snow depth for the whole area, once a day, from two open SLF sources (CC BY 4.0):
//  1. today's measurements at SLF stations, 2. what the SLF snow model showed on every second day of ten past winters.
// It looks for past days on which the stations looked like today, averages their maps and corrects the
// result towards today's measurements by distance and height. `node depth.mjs --check` tests it.
import fs from 'fs'; import zlib from 'zlib';
const H = JSON.parse(fs.readFileSync('tools/history.json')), RAW = zlib.gunzipSync(fs.readFileSync('tools/history.bin.gz')), ST = JSON.parse(fs.readFileSync('tools/stations.json')), N = H.nx * H.ny;
const T = (() => { const j = JSON.parse(fs.readFileSync('site/data/terrain.json')), b = Buffer.from(j.data, 'base64'), raw = zlib.inflateSync(b), n = j.w * j.h, z = new Float32Array(n); let first = 0; for (let i = 0, k = 0; i < j.h; i++) { let v = 0; for (let x = 0; x < j.w; x++, k++) { const d = ((raw[k] | raw[n + k] << 8) << 16) >> 16; if (!x) { first += d; v = first; } else v += d; z[k] = v / 10; } } return { ...j, z }; })();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function lv03(la, lo) { const p = (la * 3600 - 169028.66) / 1e4, l = (lo * 3600 - 26782.5) / 1e4; return [600072.37 + 211455.93 * l - 10938.51 * l * p - .36 * l * p * p - 44.54 * l ** 3, 200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3]; }
const S = ST.map((s, i) => { const [e, n] = lv03(s.lat, s.lon); return { ...s, i, e, n, km: Math.hypot(e - 738000, n - 189500) / 1000 }; });
// mean height of every model cell, from the terrain of the map
const elev = new Float32Array(N); for (let j = 0; j < H.ny; j++) for (let i = 0; i < H.nx; i++) { let a = 0, c = 0; for (let dy = -100; dy <= 100; dy += 50) for (let dx = -100; dx <= 100; dx += 50) { const x = clamp(Math.round((H.e0 + i * H.step + dx - 738000) / T.cell + (T.w - 1) / 2), 0, T.w - 1), y = clamp(Math.round((189500 - (H.n0 - j * H.step) + dy) / T.cell + (T.h - 1) / 2), 0, T.h - 1); a += T.z[y * T.w + x]; c++; } elev[j * H.nx + i] = a / c; }
const doy = d => { const t = new Date(d); return (Date.UTC(2001, t.getUTCMonth(), t.getUTCDate()) - Date.UTC(2001, 0, 1)) / 864e5; }, DOY = H.days.map(doy);
// how much a station says about a place: near in distance and in height
const near = (s, e, n, h) => 1 / (.12 + (Math.hypot(s.e - e, s.n - n) / 9000) ** 2 + ((s.elev - h) / 330) ** 2) ** 2;
export function analogs(obs, date, skip = '') {
  const day = doy(date), use = obs.filter(o => o.hs != null), out = [];
  for (let d = 0; d < H.days.length; d++) {
    let g = Math.abs(DOY[d] - day); g = Math.min(g, 365 - g); if (g > 45 || (skip && H.days[d].slice(0, 7) === skip)) continue; let a = 0, w = 0;
    for (const o of use) { const m = H.points[d][o.i]; if (m == null) continue; const k = Math.exp(-((o.km / 14) ** 2)) + .12; a += k * (Math.sqrt(o.hs) - Math.sqrt(m)) ** 2; w += k; }
    if (w) out.push([a / w + (g / 45) ** 2 * .15, d]);
  }
  out.sort((a, b) => a[0] - b[0]); const top = out.slice(0, 14).map(([a, d]) => [1 / (a + .15), d]), s = top.reduce((a, t) => a + t[0], 0); return top.map(([w, d]) => [w / s, d]);
}
export function correct(obs, A) { // measured against model at each station, as a factor
  return obs.filter(o => o.hs != null).map(o => { let m = 0, w = 0; for (const [k, d] of A) { const v = H.points[d][o.i]; if (v != null) { m += k * v; w += k; } } return w ? { ...o, m: m / w, f: Math.log(clamp((o.hs + 6) / (m / w + 6), .35, 2.8)) } : null; }).filter(Boolean);
}
export const factor = (C, e, n, h) => { let a = 0, w = .02; for (const c of C) { const k = near(c, e, n, h); a += k * c.f; w += k; } return Math.exp(a / w); };
export function grid(obs, date) {
  const A = analogs(obs, date), C = correct(obs, A), v = new Array(N);
  for (let c = 0; c < N; c++) { let m = 0, w = 0; for (const [k, d] of A) { const g = RAW[d * N + c]; if (g < 255) { m += k * g * 2; w += k; } } const e = H.e0 + (c % H.nx) * H.step, n = H.n0 - (c / H.nx | 0) * H.step; v[c] = w ? Math.round(clamp((m / w + 6) * factor(C, e, n, elev[c]) - 6, 0, 600)) : -1; }
  return { v, A, C };
}
export function leaveOut(obs, date) { // guess every station from the others
  return obs.filter(o => o.hs != null).map(o => { const rest = obs.filter(x => x !== o), A = analogs(rest, date), C = correct(rest, A); let m = 0, w = 0; for (const [k, d] of A) { const v = H.points[d][o.i]; if (v != null) { m += k * v; w += k; } } return w ? { name: o.name, km: +o.km.toFixed(1), elev: o.elev, real: Math.round(o.hs), guess: Math.max(0, Math.round((m / w + 6) * factor(C, o.e, o.n, o.elev) - 6)) } : null; }).filter(Boolean);
}
export function make(auto, plots, now = Date.now()) {
  const fresh = (r, h) => r.HS != null && r.HS >= 0 && r.HS < 700 && now - Date.parse(r.measure_date + (/Z|\+/.test(r.measure_date) ? '' : 'Z')) < h * 36e5;
  const obs = S.map(s => { const r = [...auto, ...plots].filter(x => x.station_code === s.code && fresh(x, 40)).sort((a, b) => a.measure_date < b.measure_date ? 1 : -1)[0]; return { ...s, hs: r ? r.HS : null, at: r?.measure_date }; }), have = obs.filter(o => o.hs != null);
  if (have.length < 5 || !have.some(o => o.km < 4)) return null; // too little to go by: better no map than a wrong one
  const date = have.map(o => o.at).sort().at(-1).slice(0, 10), { v } = grid(obs, date), L = leaveOut(obs, date).filter(l => l.km < 18), err = Math.round(L.reduce((a, l) => a + Math.abs(l.real - l.guess), 0) / L.length);
  return { date, x0: H.e0 - 738000, z0: 189500 - H.n0, step: H.step, nx: H.nx, ny: H.ny, err, used: have.length, points: have.filter(o => o.km < 9).map(o => ({ name: o.name, elev: o.elev, cm: Math.round(o.hs), x: Math.round(o.e - 738000), z: Math.round(189500 - o.n), kind: /^\d/.test(o.code) ? 'manual' : 'auto' })), v };
}
if (process.argv[2] === '--check') { // 60 past days: hide each station in turn, guess it, compare with the model
  let E = {}, all = []; for (let d = 11; d < H.days.length; d += Math.floor(H.days.length / 60)) { const obs = S.map(s => ({ ...s, hs: H.points[d][s.i] })), real = RAW.subarray(d * N, d * N + N), A = analogs(obs, H.days[d], H.days[d].slice(0, 7)), C = correct(obs, A); let a = 0, b = 0, n = 0; for (let c = 0; c < N; c++) { if (real[c] === 255) continue; let m = 0, w = 0; for (const [k, q] of A) { const g = RAW[q * N + c]; if (g < 255) { m += k * g * 2; w += k; } } const e = H.e0 + (c % H.nx) * H.step, nn = H.n0 - (c / H.nx | 0) * H.step, p = Math.max(0, (m / w + 6) * factor(C, e, nn, elev[c]) - 6); a += Math.abs(p - real[c] * 2); b += p - real[c] * 2; n++; } all.push([H.days[d], (a / n).toFixed(1), (b / n).toFixed(1), (real.reduce((x, y) => x + (y < 255 ? y * 2 : 0), 0) / n).toFixed(0)]); }
  console.log('day, mean error cm, bias cm, mean depth cm'); for (const r of all) console.log(r.join('  ')); const m = k => (all.reduce((a, r) => a + +r[k], 0) / all.length).toFixed(1); console.log('mean', m(1), m(2), m(3));
}
