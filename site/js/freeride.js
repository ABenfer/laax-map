// Freeride: what the terrain model, the sun and the avalanche bulletin say about a place or a route.
// It ranks only LAAX's official marked routes and never calls anything safe.
import { sunAt, densify } from './scene.js';
export const DIR = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], LEVEL = ['', 'Low', 'Moderate', 'Considerable', 'High', 'Very high'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, KEY = 'laax-bulletin';
// lift that serves the start, and what it is like (own words, after laax.com/freeride)
const INFO = { 70: ['1148032972', 'The big open Cassons face with natural halfpipes, the longest drop of the Cassons side.'], 71: ['1148032972', 'Follows the ridge, one steep key section, short climb to the Segneshütte at the end.'], 73: ['29993407', 'Moderate, past a rock edge with places to jump.'], 76: ['379062006', 'Wide, high south-east slope.'], 77: ['29996792', 'One long steep slope for big turns.'], 80: ['209858438', 'Gentle start, a ridge, then steep terraces.'], 81: ['379062006', 'A large bowl, steeper on the left behind the rock.'], 82: ['29993409', 'Boulders at first, steeper towards the trees.'], 83: ['174349172', 'Rolling alpine pasture, then a track through the forest. A gentle first freeride route.'], 84: ['29992719', 'The longest of all, flat and steep parts take turns down to the toboggan run.'], 85: ['29992719', 'A gully that rides like a natural halfpipe.'], 86: ['209858438', 'A long even slope. There is no way back up without the Lavadinas lift.'] };
// snow depth classes: from cm, colour, dark text or not (same colours as depthCol in scene.js)
export const DEPTH = [[10, '#ccf0db', 1], [30, '#80d6e0', 1], [60, '#389ee6', 1], [90, '#215cd6', 0], [120, '#4d2eb3', 0], [160, '#8f1f9e', 0], [200, '#d61a75', 0]], depthCss = d => d < 10 ? 'var(--fill)' : DEPTH.filter(c => d >= c[0]).at(-1)[1];
export class Freeride {
  constructor(T, ski, cond) { this.T = T; this.ski = ski; this.c = cond; this.cache = {}; try { this.own = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {} }
  /* bulletin: the official one while it is valid, or what the person copied from it */
  bulletin(now = Date.now()) {
    const o = this.own; if (o && now < o.to) return { ...o, own: 1, to: new Date(o.to) }; const b = this.c?.bulletin; if (b && now < Date.parse(b.to) && now > Date.parse(b.from)) return { ...b, to: new Date(b.to) }; return null;
  }
  save(b) { const d = new Date(Date.now()); if (d.getHours() >= 17) d.setDate(d.getDate() + 1); d.setHours(17, 0, 0, 0); this.own = { ...b, to: +d }; this.cache = {}; try { localStorage.setItem(KEY, JSON.stringify(this.own)); } catch {} }
  days(date) { if (this.own && Date.now() < this.own.to && this.own.fresh != null) return this.own.fresh; const l = this.c?.lastSnow; return l ? clamp(Math.round((date - new Date(l + 'T12:00')) / 864e5), 0, 6) : 3; }
  suns(date) { return [...Array(9)].map((_, i) => sunAt(date, 510 + i * 60)); }
  /* estimated snow depth in cm, or null when there are no measurements of the last two days */
  depth(x, z) {
    const D = this.D; if (!D) return null; const u = clamp((x - D.x0) / D.step, 0, D.nx - 1.001), w = clamp((z - D.z0) / D.step, 0, D.ny - 1.001), i = u | 0, j = w | 0, a = u - i, b = w - j, g = (m, n) => Math.max(0, D.v[n * D.nx + m]);
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  }
  setDepth(d) { this.D = d && d.v && Date.now() - Date.parse(d.date + 'T06:00:00Z') < 2.2 * 864e5 ? d : null; return this.D; }
  /* one spot */
  spot(x, z, date) {
    const n = this.T.normal(x, z), h = this.T.at(x, z), ang = Math.acos(clamp(n[1], 0, 1)) * 180 / Math.PI, k = ((Math.round(Math.atan2(n[0], -n[2]) / (Math.PI / 4)) % 8) + 8) % 8; let dose = 0, hrs = 0;
    for (const s of this.suns(date)) if (this.T.lit(x, z, s)) { dose += Math.max(0, n[0] * s.x + n[1] * s.y + n[2] * s.z); hrs++; }
    const q = clamp(1 - smooth(.4, 4.2, dose * (.7 + .15 * this.days(date))) - (1 - smooth(1300, 1900, h)) * .5, 0, 1); return { h, ang, dir: DIR[k], q, hrs };
  }
  inZone(s, b) { return !!b && s.h >= b.above && b.aspects.includes(s.dir); }
  above(x, z) {                                          // is there a steep slope uphill that could run down here?
    let worst = 0, d = 0; for (let i = 0; i < 16; i++) { const n = this.T.normal(x, z), l = Math.hypot(n[0], n[2]); if (l < .12) break; x -= n[0] / l * 25; z -= n[2] / l * 25; d += 25; const a = Math.acos(clamp(this.T.normal(x, z)[1], 0, 1)) * 180 / Math.PI; if (a < 18) break; if (d > 40) worst = Math.max(worst, a); } return worst;
  }
  route(i, date) {
    const id = i + '|' + date.toDateString() + '|' + this.days(date) + '|' + (this.bulletin() ? 1 : 0); if (this.cache[id]) return this.cache[id]; const p = this.ski.pistes[i], b = this.bulletin(), P = densify(p.main, 40).map(([x, z]) => ({ ...this.spot(x, z, date), up: this.above(x, z), cm: this.depth(x, z) })), N = P.length, frac = f => P.filter(f).length / N;
    const dirs = {}, cm = P.map(s => s.cm).sort((a, b) => a - b), r10 = v => Math.round(v / 10) * 10; for (const s of P) if (s.ang > 12) dirs[s.dir] = (dirs[s.dir] || 0) + 1; const main = Object.entries(dirs).sort((a, b) => b[1] - a[1])[0]?.[0] || p.asp, inf = INFO[p.n];
    return this.cache[id] = { cm: this.D ? P.reduce((a, s) => a + s.cm, 0) / N : null, cmA: r10(cm[N * .1 | 0]), cmB: r10(cm[N * .9 | 0]), q: P.reduce((a, s) => a + s.q, 0) / N, max: Math.max(...P.map(s => s.ang)), steep: frac(s => s.ang >= 30), zone: frac(s => this.inZone(s, b) && s.ang >= 25), under: frac(s => s.up >= 30), main, hrs: P.reduce((a, s) => a + s.hrs, 0) / N, P, lift: inf ? this.ski.lifts.findIndex(l => l.id === 'L' + inf[0]) : -1, say: inf?.[1] || '' };
  }
}
export const word = q => q > .60 ? 'Cold snow' : q > .36 ? 'Mixed snow' : 'Sun-hit snow';
