import { Scene, Terrain, sunAt, VE, VILLAGES, densify } from './scene.js';
import { Router } from './router.js';
import { Freeride, DIR, LEVEL, word, DEPTH, depthCss } from './freeride.js';
const $ = i => document.getElementById(i), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), km = m => (m / 1000).toFixed(1) + ' km', nf = n => Math.round(n).toLocaleString('en-CH');
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`, toMin = s => +s.slice(0, 2) * 60 + +s.slice(3), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const DN = ['Blue, easy', 'Red, intermediate', 'Black, advanced', 'Yellow, freeride', 'Colour not recorded'], SHORT = ['Blue', 'Red', 'Black', 'Yellow'], AS = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' };
const IC = { gondola: 'M3 5l18-2M12 4v4M6 8h12v9a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3zM6 13h12', cable_car: 'M3 5l18-2M12 4v4M3 8h18v10H3zM3 13h18M9 8v5M15 8v5', chair_lift: 'M3 5l18-2M13 4v9M13 13H6v5M6 9v4M13 9H9', drag: 'M3 5l18-2M14 4l-3 12M7 17h8M9 20h6' };
const FORK = '<svg viewBox="0 0 24 24"><path d="M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 21v-7h-2V8c0-3 1-5 2-5z"/></svg>';
const icon = t => `<svg viewBox="0 0 24 24"><path d="${IC[t] || IC.drag}"/></svg>`, TYPE = { gondola: 'Gondola', cable_car: 'Cable car', chair_lift: 'Chairlift', platter: 'Drag lift', 't-bar': 'T-bar', rope_tow: 'Rope tow' };
const PEAKS = [['Vorab', 3028, -7025, -3353], ['Piz Grisch', 2898, -3451, -4444], ['Tschingelhörner', 2849, -2169, -6172], ['Piz Segnas', 3099, -801, -7273], ['Piz Dolf', 3028, 1251, -6820], ['Fil de Cassons', 2675, 797, -4419], ['Ringelspitz', 3248, 7100, -6404]];
const STN = [['Flims', '1148032971', 0], ['Laax Murschetg', '174349172', 0], ['Falera', '29993418', 0], ['Crap Sogn Gion', '174349172', 1], ['Crap Masegn', '29992719', 1], ['Vorab', '29996790', 1], ['La Siala', '379062006', 1], ['Cassons', '1148032972', 1], ['Nagens', '29993406', 1], ['Plaun', '22775343', 1], ['Curnius', '29992709', 1], ['Segnes', '1148032973', 1], ['Startgels', '1316390496', 1], ['Foppa', '1148032971', 1], ['Mutta Rodunda', '29993407', 1], ['Fuorcla', '29996790', 0], ['Fuorcla da Sagogn', '209858438', 1], ['Lavadinas', '209858438', 0], ['Treis Palas', '313030681', 0], ['Crest la Siala', '29993409', 1], ['Alp Dado', '29993409', 0], ['Sogn Martin', '379062006', 0], ['Scansinas', '1316391792', 1], ['Larnags', '1316392659', 1], ['Nagens Sura', '1148032974', 1], ['Vorab Glacier top', '29996792', 1]];
let ski, T, S, R, F, cond = null, parks = [], view = 'explore', layer = 'all', det = 'peek', q = '', show = [true, true, true, true], sel = null, sun, date = new Date(), mins = 660, playing = 0, route = null, rf = { a: 'Laax Murschetg', b: 'Vorab', v: '', max: 1 }, field = 'b', tour = null, stations = [], labels = [], prof = null;

/* ---------- loading ---------- */
const sizes = { 'data/terrain.json': 755932, 'data/ski.json': 289563 }, got = {};
async function load(u) {
  const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got[u] = n += value.length; const p = Math.min(99, Math.round(Object.values(got).reduce((a, b) => a + b) / 1045495 * 100)); $('lpc').textContent = p + '%'; $('lbar').style.width = p + '%'; }
  return JSON.parse(await new Blob(parts).text());
}
async function boot(st) {
  try {
    const [tj, sj, cj, hj, dj] = await Promise.all([load('data/terrain.json'), load('data/ski.json'), ...['data/conditions.json', 'data/huts.json', 'data/depth.json'].map(u => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null))]); ski = sj; for (const h of ski.huts) Object.assign(h, hj?.huts.find(x => x.name === h.name)); cond = cj;
    const bin = Uint8Array.from(atob(tj.data), c => c.charCodeAt(0)), raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    T = new Terrain(tj, raw); R = new Router(T, ski); stations = STN.map(([n, id, e]) => { const l = ski.lifts.find(l => l.id === 'L' + id); return { n, p: e ? l.p.at(-1) : l.p[0] }; });
    F = new Freeride(T, ski, cond); F.setDepth(dj); for (const k of ski.parks) if (!parks.some(q => q.name === k.name)) parks.push({ name: k.name, at: k.p[k.p.length >> 1] });
    for (const h of ski.huts) stations.push({ n: h.name, p: h.p, hut: h });
    $('lmsg').textContent = 'Shaping snow, forest and lifts.'; await new Promise(r => setTimeout(r, 30));
    S = new Scene($('cv'), T, ski, frame);
  } catch (e) { console.error(e); $('lpc').textContent = ''; $('lbar').parentNode.hidden = true; if (ski) { $('app').classList.remove('off'); bind(); setLayer('all'); } $('lmsg').textContent = ski ? 'The 3D view needs WebGL 2, which this browser has turned off. The piste, lift and route lists still work.' : 'The map data did not load. Reload the page to try again.'; return; }
  const n = new Date(); mins = Math.min(1080, Math.max(480, n.getHours() * 60 + n.getMinutes())); mins = Math.round(mins / 5) * 5;
  if (st?.mins) { lightOn = st.lo; mins = st.mins; rf = st.rf; layer = st.layer || 'all'; if (st.date) date = new Date(st.date + 'T12:00'); }
  if (date.getMonth() > 3 && date.getMonth() < 10) date = new Date(date.getFullYear() + 1, 0, 15, 12);
  $('date').value = ymd(date); if (F.D) S.setDepth(F.D); makeLabels(); bind(); snowMap(); setTime(mins); $('app').classList.remove('off'); $('load').remove(); setLayer(layer, 0); S.resize(); S.home(true); S.start(); window.__S = S;
  if (!calm && !st?.mins) { const p = S.C.position.clone(), t = S.K.target.clone(); S.C.position.set(p.x + 7000, p.y + 1500, p.z + 2500); S.go(p, t, 2600); }
  window.claude?.hot?.snapshot(() => ({ mins, lo: lightOn, rf, layer, date: ymd(date) }));
}
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------- sun ---------- */
let lightOn = 0;                                        // until the clock is opened the map shows good daylight; lift and hut status always use the real time
function setTime(m, lists = true) {
  if (lists) for (const l of ski.lifts) l.out = !!season(l);
  mins = m; sun = sunAt(date, lightOn ? m : Math.min(845, Math.max(600, m))); S.setSun(sun, m); $('time').value = m; $('clock').textContent = hm(m); $('time').setAttribute('aria-valuetext', hm(m));
  if (lists) { dayBar(); live(); }
}
function dayBar() {
  const c = []; let up, dn; for (let i = 420; i <= 1140; i += 5) { const e = sunAt(date, i).el; if (e > 0 && !up) up = i; if (e > 0) dn = i; if (i % 30 === 0) c.push(e < -6 ? '#1c2a4d' : e < 0 ? '#5a5f93' : e < 6 ? '#f08a5d' : e < 14 ? '#f9c56a' : '#8fc3ee'); }
  $('grad').style.background = `linear-gradient(90deg,${c.join()})`; $('time').title = `Sunrise ${hm(up)}, sunset ${hm(dn)}`;
}
function live() {
  const put = (e, s) => { e.textContent = s[0]; e.className = s[1] ? '' : 'shut'; }; document.querySelectorAll('.now').forEach(e => e.textContent = hm(mins)); document.querySelectorAll('[data-hut]').forEach(e => put(e, hstat(ski.huts[e.dataset.hut]))); document.querySelectorAll('[data-run]').forEach(e => put(e, status(ski.lifts[e.dataset.run])));
  for (const l of labels) if (l.lift != null) l.e.classList.toggle('no', !status(ski.lifts[l.lift])[1]);
}
const MON = { Dec: 0, Jan: 100, Feb: 200, Mar: 300, Apr: 400 }, sk = d => (d.getMonth() === 11 ? 0 : (d.getMonth() + 1) * 100) + d.getDate(), ps = t => MON[t.split(' ')[1]] + +t.split(' ')[0];
const season = l => { if (!l.season) return null; const [a, b] = l.season.split(' – '), k = sk(date); return k > 500 ? 'Out of season' : k < ps(a) ? 'From ' + a : k > ps(b) ? 'Ended ' + b : null; };
const status = l => !l.on ? ['No timetable', 0] : season(l) ? [season(l), 0] : mins < toMin(l.on) ? ['Opens ' + l.on, 0] : mins > toMin(l.off) ? ['Closed ' + l.off, 0] : ['Until ' + l.off, 1];

/* ---------- huts ---------- */
function hours(h, d = date) {                           // [open, close] on that day, false = closed, null = not published
  const k = ymd(d).slice(2).replace(/-/g, ''), w = String(d.getDay() || 7), P = h.hrs.filter(([r]) => { const [a, b] = r.split('-'); return k >= a && k <= b; });
  if (!P.length) return h.hrs.length && k < h.hrs.at(-1)[0].split('-')[1] ? false : null; const q = P.find(([, days]) => days.includes(w)); return q ? q[2].split('-') : false;
}
const hstat = h => { const o = hours(h); return o === null ? ['Hours not listed', 2] : !o ? ['Closed that day', 0] : mins < toMin(o[0]) ? ['Opens ' + o[0], 0] : mins >= toMin(o[1]) ? ['Closed ' + o[1], 0] : ['Until ' + o[1], 1]; };

/* ---------- labels on the map ---------- */
const ICO = { x: 'M6 6l12 12M18 6L6 18', route: 'M5 20.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 7.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 18.500h8.500a3.250 3.250 0 0 0 0-6.500h-7a3.250 3.250 0 0 1 0-6.500H17', swap: 'M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4', ride: 'M7 4l13 8-13 8z', plus: 'M12 5v14M5 12h14' };
const svg = (n, f) => `<svg viewBox="0 0 24 24"${f ? ' class="fill"' : ''}><path d="${ICO[n]}"/></svg>`;
const measure = () => requestAnimationFrame(() => { for (const l of labels) { l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; } lt = 0; S?.touch(); });
function makeLabels() {
  const add = (cls, html, x, z, up, pr, far, on, click, o = {}) => { const e = document.createElement('div'); e.className = 'lb ' + cls; e.innerHTML = html; if (click) { e.onclick = click; e.dataset.tap = 1; } $('labels').append(e); labels.push({ e, v: o.v || S.pos(x, z, up), pr, far, cls, in: on, on: false, ...o }); };
  for (const [n, h, x, z] of PEAKS) add('pk', `${esc(n)}<b>${nf(h)} m</b>`, x, z, 60, 1, 1e9, 'all p l h r');
  ski.huts.forEach((h, i) => add('ht', FORK + esc(h.name) + (h.r ? `<b>${h.r.toFixed(1)}</b>` : ''), h.at[0], h.at[1], h.m ? 16 : 10, 3.5, h.m ? 7500 : 1700, 'all h r', () => tapPlace(h.name, 'h', i), { big: 'h' }));
  stations.forEach((s, i) => { if (!s.hut && !/top$/.test(s.n)) add('st', esc(s.n), s.p[0], s.p[1], 45, i < 8 ? 2 : 3, i < 8 ? 1e9 : 13500, i < 8 ? 'all p r f' : 'all r', () => tapPlace(s.n, 's', i)); });
  ski.lifts.forEach((l, i) => { const c = l.cable[l.cable.length >> 1]; add('ll', icon(l.t) + esc(l.name), 0, 0, 0, 2, 1e9, 'l', () => pick('l', i), { v: c.clone().setY(c.y + 6), lift: i }); });
  for (const v of VILLAGES) if (!/Murschetg|Falera/.test(v[0])) add('vl', esc(v[0]), v[1], v[2] + 120, 30, 4, 16000, 'all p l h r');
  for (const k of ski.parks) if (/Superpipe|Plauns/.test(k.name)) add('pk', esc(k.name), ...k.p[k.p.length >> 1], 25, 5, 5200, 'all p');
  parks.forEach((k, i) => add('ht pq', PIPE + esc(k.name), k.at[0], k.at[1], 12, 1.8, 12500, 'f', () => pick('k', i))); { const f = ski.lifts.find(l => l.id === 'L22775343').p.at(-1); add('ht at', BEACON + 'Avalanche training', f[0] + 70, f[1] + 60, 10, 2.5, 7000, 'f', () => danger()); }
  for (const k of F.D?.points || []) if (k.name !== cond?.station?.name && Math.abs(k.x) < 9300 && Math.abs(k.z) < 8300) add('st sw', `<b>${k.cm} cm</b> ${esc(k.name)}`, k.x, k.z, 30, 1.7, 1e9, 'f', () => { lens = 3; lensUi(); setLayer('f', false); });
  const w = cond?.station; if (w && Date.now() - Date.parse(w.time) < 864e5) add('st sw', `<b>${w.depth} cm</b> snow, ${String(w.temp).replace('-', '−')}°`, ...ski.cma2, 30, 1.6, 1e9, 'f', () => danger());
  ski.pistes.forEach((p, i) => { if (p.n) add('dc d' + p.d, p.n, ...p.main[Math.floor(p.main.length * .45)], 6, p.fr ? 1.5 : 6, 15500, p.fr ? 'all p f' : 'all p', () => pick('p', i), { d: p.d, big: p.fr ? 'f' : 0 }); });
  measure(); labels.sort((a, b) => a.pr - b.pr);
}
const KEEP = ['info', 'dng', 'hint', 'compass'].map($).concat($('sunb').parentElement);
let lt = 0, acc = 0, flat = null, north = null;
function frame(dt, last) {
  const now = performance.now(), cull = last || now - lt > 160; if (cull) lt = now; const box = cull ? KEEP.filter(e => !e.classList.contains('gone')).map(e => e.getBoundingClientRect()).filter(b => b.width).map(b => [b.x - 4, b.y - 4, b.width + 8, b.height + 8]) : [], cam = S.C.position, ride = !!S.rid, me = cull && S.me?.on && S.project(S.me.dot.position); if (me && me.z < 1) box.push([me.x - 15, me.y - 15, 30, 30]); const L = view === 'route' ? 'r' : layer;
  for (const l of labels) {
    const s = S.project(l.v), disc = l.cls[0] === 'd', x = s.x - l.w / 2, y = disc ? s.y - l.h / 2 : s.y - l.h - (l.cls === 'st' ? 9 : 0);
    if (cull) { let on = l.in.split(' ').includes(L) && s.z < 1 && s.x > -40 && s.y > 0 && s.x < S.vw + 40 && s.y < S.vh + 20 && cam.distanceTo(l.v) < (l.big === L ? 1e9 : l.far) && (l.d == null || l.d > 3 || show[l.d]) && !(ride && disc); if (on) { const g = disc ? 1 : 8; on = !box.some(b => x < b[0] + b[2] + g && x + l.w + g > b[0] && y < b[1] + b[3] + g && y + l.h + g > b[1]) && S.visible(l.v); if (on) box.push([x, y, l.w, l.h]); } if (on !== l.on) { l.on = on; l.e.classList.toggle('on', on); } l.e.style.pointerEvents = on && l.e.dataset.tap && !ride ? 'auto' : 'none'; }
    if (l.on) l.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }
  const h = S.heading(); $('ndl').style.transform = `rotate(${-h}rad)`; const n = Math.abs(Math.sin(h / 2)) < .05; if (n !== north) { north = n; $('compass').classList.toggle('gone', n); }
  const o = S.C.position.clone().sub(S.rid?.tgt || S.K.target), f = o.y / o.length() > .9; if (f !== flat) { flat = f; $('dim').textContent = f ? '3D' : '2D'; $('dim').setAttribute('aria-label', f ? 'Tilted view' : 'View from above'); }
  if (playing) { acc += dt; if (acc > .05) { let m = mins + acc * 45; acc = 0; if (m > 1110) m = 440; setTime(m, false); live(); } }
}

/* ---------- sheet: docked bar on wide screens, draggable on phones ---------- */
const small = () => $('app').clientWidth <= 860;
function heights() { const H = $('app').clientHeight, p = $('grip').offsetHeight + $('top').offsetHeight + 6; return { peek: Math.min(p, H * .6), half: Math.min(H - 70, Math.max(p + 190, H * .5)), full: H - 62 }; }
function setDet(d, quiet) {
  det = d; const P = $('panel'); P.classList.toggle('peek', d === 'peek'); P.classList.toggle('full', d === 'full'); layout(quiet);
}
function layout() {
  if (!S) return; const H = $('app').clientHeight, ride = $('app').classList.contains('ride');
  if (small()) { const h = Math.round(heights()[det]); $('app').style.setProperty('--sh', h + 'px'); S.setInset(0, ride ? 118 : Math.min(h, H * .52) + 8); }
  else { $('app').style.setProperty('--sh', '0px'); const open = det !== 'peek' && !ride; $('app').classList.toggle('side', open); S.setInset(open ? $('panel').offsetWidth + 14 : 0, 0); }
}
function dragSheet() {
  const P = $('panel'), B = $('body'); let g = null;
  const start = (y, t) => { if (small()) g = { y, h: P.offsetHeight, last: y, t: performance.now(), v: 0, body: B.contains(t), on: false }; };
  const move = (y, e) => {
    if (!g) return; const d = g.y - y; if (!g.on) { if (Math.abs(d) < 7) return; if (g.body && ((d < 0 && B.scrollTop > 0) || (d > 0 && det === 'full') || (d > 0 && B.scrollTop > 0))) { g = null; return; } g.on = true; g.y = y; P.classList.add('drag'); return; }
    if (e.cancelable) e.preventDefault(); const n = performance.now(); g.v = .6 * g.v + .4 * (g.last - y) / Math.max(1, n - g.t); g.last = y; g.t = n; const h = heights(); $('app').style.setProperty('--sh', Math.max(h.peek - 12, Math.min(h.full + 8, g.h + d)) + 'px'); P.classList.remove('peek');
  };
  const end = () => { if (!g) return; const on = g.on, v = g.v; g = null; P.classList.remove('drag'); if (!on) return; const h = heights(), y = P.offsetHeight + v * 120, k = ['peek', 'half', 'full'].sort((a, b) => Math.abs(h[a] - y) - Math.abs(h[b] - y))[0]; if (document.activeElement === $('q')) $('q').blur(); setDet(k); };
  P.addEventListener('touchstart', e => { if (e.touches.length === 1 && !/SELECT|INPUT/.test(e.target.tagName)) start(e.touches[0].clientY, e.target); }, { passive: true }); P.addEventListener('touchmove', e => move(e.touches[0].clientY, e), { passive: false }); P.addEventListener('touchend', end); P.addEventListener('touchcancel', end);
  $('grip').onclick = () => setDet(det === 'peek' ? 'half' : 'peek');
}

/* ---------- views ---------- */
const row = (cls, num, t, sub, r, k) => `<button class="row" data-k="${k}"><span class="num ${cls}">${num}</span><span><strong>${esc(t)}</strong><small>${sub}</small></span><em>${r}</em></button>`;
const prow = i => { const p = ski.pistes[i]; return row('d' + p.d, p.n || '', p.name, `${km(p.len)}, ${nf(p.drop)} m down`, '', 'p' + i); };
const lrow = i => { const l = ski.lifts[i]; return row('l', icon(l.t), l.name, `${TYPE[l.t]}, ${nf(l.up)} m up`, `<span data-run="${i}"></span>`, 'l' + i); };
let hsort = 'c';
const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.600l2.900 6 6.500.9-4.700 4.600 1.100 6.500L12 17.500l-5.800 3.100 1.100-6.500L2.600 9.500l6.500-.9z"/></svg>';
const price = h => h.lo ? `${h.kind === 'menu' ? '' : '~'}CHF ${h.lo}–${h.hi}` : '', rate = h => h.r ? `<span class="rate" aria-label="${h.r.toFixed(1)} of 5 on Google Maps">${STAR}${h.r.toFixed(1)}</span>` : '', hinfo = h => rate(h) + (price(h) || `${nf(h.alt)} m`) + (h.lo && !/^(mains|per person)/.test(h.what) ? ' ' + h.what.split(' ')[0].replace(/,$/, '') : '');
function hutList(U) {
  const later = h => { const o = hours(h); return o ? mins < toMin(o[1]) ? 0 : 1 : o === null ? 1 : 1; }, meal = h => /^(snacks|drinks)/.test(h.what || '') ? 1 : 0, nm = (a, b) => a.name.localeCompare(b.name);
  const by = { r: (a, b) => (b.r || 0) - (a.r || 0) || (b.n || 0) - (a.n || 0), c: (a, b) => meal(a) - meal(b) || (a.lo + a.hi || 999) - (b.lo + b.hi || 999) || nm(a, b), a: nm }[hsort];
  U.sort((a, b) => by(ski.huts[a], ski.huts[b])); const on = U.filter(i => !later(ski.huts[i])), off = U.filter(i => later(ski.huts[i]));
  return on.map(hrow).join('') + (off.length ? (on.length ? '<h3>Closed or no hours listed</h3>' : '') + off.map(hrow).join('') : '') + (U.length ? '<p class="note pad">Read on 23 December 2026. Prices are for a main course or a meal without drinks. ~ marks an estimate.</p>' : '');
}
const hrow = i => row('h', FORK, ski.huts[i].name, hinfo(ski.huts[i]), `<span data-hut="${i}"></span>`, 'h' + i);
const srow = i => { const s = stations[i]; return row('s', '', s.n, `Station, ${nf(T.at(...s.p))} m`, '', 's' + i); };
const X = `<button class="circ" data-a="close" aria-label="Close">${svg('x')}</button>`;
const when = () => { const n = new Date(); return '<p class="note hint">By published timetable, not live. <a href="https://www.laax.com/map?season=winter">What is open now</a></p>' + (Math.abs(n.getHours() * 60 + n.getMinutes() - mins) < 20 && ymd(n) === ymd(date) ? '' : `<p class="note hint">Shown for <span class="now"></span>, ${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</p>`); };
function notice(k, h, body, then, only) { let ok = 0; try { ok = localStorage.getItem(k); } catch {} if (ok) return then?.(); const n = $('ntc'); n.innerHTML = `<div><h2 id="nth">${h}</h2>${body}<button class="btn go">I understand</button>${then && !only ? '<button class="btn" id="ntx">Back</button>' : ''}</div>`; n.hidden = false; if (then && !only) $('ntx').onclick = () => { n.hidden = true; }; const b = n.querySelector('button'); b.focus(); b.onclick = () => { try { localStorage.setItem(k, '1'); } catch {} n.hidden = true; then?.(); }; }
const askFree = go => notice('ski-notice-free', 'This is not an avalanche assessment', '<p>The colours come from a coarse height model and a regional bulletin. Real slopes can be steeper and more dangerous than shown, and nothing here means that a slope is safe.</p><p>The map does not know whether a route is open. Ride yellow routes only when LAAX shows them as open, with transceiver, shovel, probe and the training to use them, and never alone.</p><p>Read the <a href="https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/">SLF bulletin</a> yourself and decide on the spot.</p>', go);
function setLayer(l, move = true) {
  if (l === 'f' && !loc.free) return askFree(() => { loc.free = 1; setLayer(l, move); });
  layer = l; document.querySelectorAll('#lay button').forEach(b => b.setAttribute('aria-selected', b.dataset.l === l)); $('flt').hidden = l !== 'p'; $('lensb').hidden = l !== 'f'; $('srt').hidden = l !== 'h'; $('app').classList.toggle('huts', l === 'h'); measure(); $('app').classList.toggle('free', l === 'f'); if (l === 'f') { lensUi(); pill(); } $('q').placeholder = { all: 'Piste, lift or hut', p: 'Piste number or name', l: 'Lift', h: 'Hut', f: 'Freeride route or park' }[l];
  paint(); explore(); if (move && !small()) setDet(l === 'all' && !q ? 'peek' : 'half'); else setDet(det);
}
function paint() {                                      // what stands out on the mountain
  if (!S) return; const L = view === 'route' && layer !== 'f' ? 'all' : layer; S.setLayer(L); S.uSel.value = sel?.k === 'p' ? sel.i : -1; S.uSelL.value = sel?.k === 'l' ? sel.i : -1;
  S.uDim.value = route?.steps ? .28 : sel?.k === 'p' ? .42 : L === 'l' ? .14 : L === 'h' ? .4 : L === 'f' ? .16 : 1; S.uDimF.value = L === 'f' && !route ? 1 : S.uDim.value; S.setLens(L === 'f' ? lens : 0, F?.bulletin()); lt = 0; S.touch();
}
function explore() {
  view = 'explore'; $('ex').hidden = false; $('tp').innerHTML = ''; const s = q.trim().toLowerCase(), ok = t => !s || t.toLowerCase().includes(s), idx = (a, f) => a.map((_, i) => i).filter(f), all = layer === 'all', sec = (h, r) => r.length ? `<h3>${h}</h3>${r.join('')}` : ''; let H = '';
  const P = idx(ski.pistes, i => { const p = ski.pistes[i]; return p.name !== 'Connector' && ok(p.n + ' ' + p.name) && (p.d > 3 || show[p.d]); }), L = idx(ski.lifts, i => ok(ski.lifts[i].name)), U = idx(ski.huts, i => ok(ski.huts[i].name)), Z = idx(stations, i => !stations[i].hut && ok(stations[i].n));
  if (all && !s) H = `<h3>Tours</h3>${IDEAS.map((x, i) => `<button class="row" data-id="${i}"><span class="num t">${svg('route')}</span><span><strong>${x[0]}</strong><small>${x[1]}</small></span><em></em></button>`).join('')}`;
  else if (all) H = sec('Pistes', P.map(prow)) + sec('Lifts', L.map(lrow)) + sec('Huts', U.map(hrow)) + sec('Stations', Z.map(srow)) + sec('Snowparks', parks.map((k, i) => i).filter(i => ok(parks[i].name)).map(krow));
  else if (layer === 'p') H = P.map(prow).join('');
  else if (layer === 'f') H = freeList(ok);
  else if (layer === 'l') H = when() + L.sort((a, b) => status(ski.lifts[b])[1] - status(ski.lifts[a])[1] || ski.lifts[a].name.localeCompare(ski.lifts[b].name)).map(lrow).join('');
  else H = when() + hutList(U);
  $('body').innerHTML = H || '<p class="note pad">Nothing found. Try a piste number such as 64.</p>'; live();
}
function open(html, body, d) { $('ex').hidden = true; $('tp').innerHTML = html; $('body').innerHTML = body; $('body').scrollTop = 0; live(); setDet(d ?? (small() ? 'peek' : 'half')); }
function close() { sel = null; clearRoute(); S?.mark(); view = 'explore'; paint(); explore(); setDet(small() || (layer === 'all' && !q) ? 'peek' : 'half'); }
function tapPlace(name, k, i) { if (view === 'route') { rf[field] = name; tour = null; if (field === 'a') field = 'b'; plan(); } else pick(k, i); }

/* ---------- one thing selected ---------- */
const chips = (P, L) => P.length || L.length ? `<div class="chips">${P.map(i => `<button class="num d${ski.pistes[i].d}" data-k="p${i}" aria-label="${esc(nm(ski.pistes[i]))}">${ski.pistes[i].n}</button>`).join('')}${L.map(i => `<button class="chip" data-k="l${i}">${icon(ski.lifts[i].t)}${esc(ski.lifts[i].name)}</button>`).join('')}</div>` : '';
const around = (p, r1, r2, starts) => { const D = q => Math.hypot(q[0] - p[0], q[1] - p[1]); return [ski.pistes.map((_, i) => i).filter(i => ski.pistes[i].n && ski.pistes[i].segs.some(s => (starts ? s.p.slice(0, -1) : densify(s.p, 40)).some(q => D(q) < r1))), ski.lifts.map((_, i) => i).filter(i => { const l = ski.lifts[i]; return l.on && (D(l.p[0]) < r2 || (!starts && D(l.p.at(-1)) < r2) || (/gondola|cable/.test(l.t) && D(l.p.at(-1)) < r2)); })]; };
const head = (num, t, sub) => `<div class="head">${num}<div><h2>${esc(t)}</h2><span class="sub">${sub}</span></div>${X}</div>`, figs = a => `<div class="fig">${a.map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;
const acts = ride => `<div class="act">${ride ? `<button class="btn go" data-a="ride">${svg('ride', 1)}Ride</button>` : ''}<button class="btn${ride ? '' : ' go'}" data-a="to">${svg('route')}Route here</button></div>`;
function pick(k, i, move = true) {
  if (S?.rid) S.stopRide(); clearRoute(); $('q').blur(); sel = { k, i }; view = 'item'; paint(); S?.mark();
  if (k === 'p' && ski.pistes[i].fr) freeCard(i);
  else if (k === 'k') {
    const p = parks[i], [, cn] = around(p.at, 1, 420); open(head(`<span class="num q">${PIPE}</span>`, p.name, `Snowpark, ${nf(T.at(...p.at))} m`) + acts(0), `<div class="pad"><h3 style="margin-top:6px">Lifts close by</h3>${chips([], cn)}<p class="note">Shaping, wind and events change what is open. LAAX lists the open parks and pipes on its <a href="https://www.laax.com/map?season=winter">live map</a>.</p></div>`);
  } else if (k === 'p') {
    const p = ski.pistes[i], mix = [0, 1, 2, 3].filter(d => p.segs.some(s => s.d === d));
    open(head(`<span class="num d${p.d}">${p.n || ''}</span>`, p.name, mix.length > 1 ? 'Parts ' + mix.map(d => SHORT[d].toLowerCase()).join(' and ') : ['Easy', 'Intermediate', 'Advanced', 'Freeride, not groomed', 'Difficulty not recorded'][p.d]) + figs([[km(p.len), 'length'], [nf(p.drop) + ' m', 'drop'], [p.max + '%', 'steepest 100 m']]) + acts(1),
      `<div class="pad"><svg id="prof" role="img" aria-label="Height profile from ${p.top} to ${p.bot} metres"></svg><div class="ax"><span>${nf(p.top)} m</span><span>${nf(p.bot)} m</span></div><h3>Sun on the piste</h3><div class="hrs" id="hrs"></div><div class="ax"><span>08:00</span><span>13:00</span><span>18:00</span></div><p class="note" id="snt"></p><p class="note">Faces ${AS[p.asp]}, average gradient ${p.avg}%.${p.d === 3 ? ' Check the avalanche bulletin before this run.' : ''}</p></div>`);
    profile(p); sunBars(p);
  } else if (k === 'l') {
    const l = ski.lifts[i], [rs, cn] = around(l.p.at(-1), 110, 170, 1);
    open(head(`<span class="num l">${icon(l.t)}</span>`, l.name, `${l.seats ? l.seats + (l.t === 'gondola' ? '-person gondola' : '-seat chairlift') : TYPE[l.t]}, <span data-run="${i}"></span>`) + figs([[nf(l.up) + ' m', 'climb'], [km(l.len), 'length'], [`~${Math.max(1, Math.round(l.len / (LV[l.t] || 3) / 60))} min`, 'ride']]) + acts(1),
      `<div class="pad"><svg id="lprof" role="img" aria-label="Side view from ${l.bot} to ${l.top} metres"></svg><div class="ax"><span>${nf(l.bot)} m</span><span>${nf(l.top)} m</span></div>${l.on ? `<h3>Runs ${l.on} to ${l.off}</h3><p class="note">${esc(l.season)}. ${l.note ? esc(l.note) + '. ' : ''}Fewer lifts run before and after. Wind and visibility can close it at any time.</p>` : `<p class="note">${esc(l.note)}. Routes leave it out.</p>`}${rs.length || cn.length ? '<h3>From the top</h3>' + chips(rs, cn.filter(j => j !== i)) : ''}</div>`);
    liftProfile(l);
  } else if (k === 'h') {
    const h = ski.huts[i], [rs, cn] = around(h.p, 130, 220);
    const week = [...Array(7)].map((_, j) => { const d = new Date(date); d.setDate(d.getDate() + j); const o = hours(h, d); return `<div class="wk"><span>${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>${o ? o.join(' – ') : o === null ? 'not listed' : 'closed'}</b></div>`; }).join('');
    open(head(`<span class="num h">${FORK}</span>`, h.name, `${nf(h.alt)} m, <span data-hut="${i}"></span>`) + `<p class="say">${esc(h.txt)}.</p>` + (h.lo ? figs([...(h.r ? [[STAR + h.r.toFixed(1), nf(h.n) + ' reviews']] : []), [`${h.kind === 'menu' ? '' : '~'}${h.lo}–${h.hi}`, 'CHF, ' + h.what.split(/,| and /)[0]], ...(h.soup ? [[h.soup, 'CHF, soup']] : [])]) : '') + acts(0),
      `<div class="pad">${h.ex?.length ? `<h3 style="margin-top:6px">What it costs, in CHF</h3>${h.ex.map(([a, b]) => `<div class="wk"><span>${esc(a)}</span><b>${b}</b></div>`).join('')}` : ''}${h.lo ? `<p class="note">${h.kind === 'menu' ? 'Prices: ' : h.kind === 'guests' ? 'Price: ' : 'Price estimate: '}${h.url ? `<a href="${h.url}">${esc(h.src)}</a>` : esc(h.src)}. ${h.pid ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.name + ' Laax')}&query_place_id=${h.pid}">Reviews on Google Maps</a>.` : ''}</p>` : ''}${h.hrs.length ? `<h3 style="margin-top:6px">Opening hours</h3>${week}` : '<p class="note">No opening hours published. It depends on weather and snow.</p>'}${h.tel ? `<p class="note">Table or question: +41 ${h.tel.slice(1)}</p>` : ''}${rs.length || cn.length ? '<h3>Right by</h3>' + chips(rs, cn) : ''}</div>`);
  } else {
    const s = stations[i], [rs, cn] = around(s.p, 110, 200, 1), hu = ski.huts.map((_, j) => j).filter(j => Math.hypot(ski.huts[j].p[0] - s.p[0], ski.huts[j].p[1] - s.p[1]) < 260);
    open(head('<span class="num s"></span>', s.n, `Station, ${nf(T.at(...s.p))} m`) + acts(0), `<div class="pad"><h3 style="margin-top:6px">From here</h3>${chips(rs, cn) || '<p class="note">No marked pistes start here.</p>'}</div>${hu.length ? `<h3>Huts</h3>${hu.map(hrow).join('')}` : ''}`); live();
  }
  if (move && S) show3(k, i);
}
function show3(k, i) {
  if (k === 'p') S.frame(ski.pistes[i].main, .62); else if (k === 'l') S.frame([ski.lifts[i].p.at(-1), ...ski.lifts[i].p], .62);
  else { const [x, z] = k === 'h' ? ski.huts[i].at : k === 'k' ? parks[i].at : stations[i].p, D = k === 'h' ? 150 : k === 'k' ? 420 : 520, n = T.normal(x, z), a = Math.atan2(n[0], n[2]), v = S.pos(x, z, 6); S.go(v.clone().set(x + Math.sin(a) * D, Math.max(v.y + D * .4, T.at(x + Math.sin(a) * D, z + Math.cos(a) * D) * VE + D * .3), z + Math.cos(a) * D), v); }
}
const LV = { cable_car: 9, gondola: 5.5, chair_lift: 4.5 };
function liftProfile(l) {
  const g = $('lprof'); if (!l.cable) { g.remove(); return; } const W = g.clientWidth || 300, H = 110, C = l.cable, D = [0]; C.forEach((c, i) => i && D.push(D[i - 1] + Math.hypot(c.x - C[i - 1].x, c.z - C[i - 1].z)));
  const L = D.at(-1), gr = C.map(c => T.at(c.x, c.z) * VE), lo = Math.min(...gr), hi = Math.max(...C.map(c => c.y)), X = d => 4 + d / L * (W - 8), Y = v => 6 + (hi - v) / (hi - lo) * (H - 14), pt = (a, f) => a.map((v, i) => `${X(D[i]).toFixed(1)},${Y(f(v)).toFixed(1)}`).join(' ');
  const py = l.sup.slice(1, -1).map(s => { let b = 0, m = 1e9; C.forEach((c, i) => { const d = c.distanceTo(s); if (d < m) { m = d; b = i; } }); return `<line x1="${X(D[b])}" x2="${X(D[b])}" y1="${Math.max(Y(gr[b]), Y(s.y) + 9)}" y2="${Y(s.y) - 1}"/>`; }).join('');
  g.setAttribute('viewBox', `0 0 ${W} ${H}`); g.innerHTML = `<polygon points="4,${H} ${pt(gr, v => v)} ${W - 4},${H}" fill="var(--fill)"/><polyline points="${pt(gr, v => v)}" fill="none" stroke="var(--soft)" stroke-width="1.5"/><g stroke="var(--ink)" stroke-width="2">${py}</g><polyline points="${pt(C, c => c.y)}" fill="none" stroke="var(--rose)" stroke-width="2.5"/>`;
}
function profile(p) {
  const g = $('prof'), W = g.clientWidth || 300, H = 120, h = p.main.map(([x, z]) => T.at(x, z)), D = [0]; p.main.forEach((c, i) => i && D.push(D[i - 1] + Math.hypot(c[0] - p.main[i - 1][0], c[1] - p.main[i - 1][1])));
  const L = D.at(-1), lo = Math.min(...h), hi = Math.max(...h), X = d => d / L * W, Y = v => 10 + (hi - v) / (hi - lo || 1) * (H - 26), pts = h.map((v, i) => `${X(D[i]).toFixed(1)},${Y(v).toFixed(1)}`);
  let b = [0, 0]; const st = Math.max(1, Math.round(100 / (L / (h.length - 1)))); for (let i = 0; i + st < h.length; i++) { const s = h[i] - h[i + st]; if (s > b[1]) b = [i, s]; } const seg = pts.slice(b[0], b[0] + st + 1), c = ['#0a5fd0', '#dc1f2e', 'var(--ink)', '#f2b705', '#8b9296'][p.d];
  g.setAttribute('viewBox', `0 0 ${W} ${H}`); const sx = X(D[b[0]]), an = sx > W * .55 ? 'end' : 'start';
  g.innerHTML = `<polygon points="0,${H} ${pts.join(' ')} ${W},${H}" fill="${c}" opacity=".18"/><polyline points="${pts.join(' ')}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><polyline points="${seg.join(' ')}" fill="none" stroke="var(--rose)" stroke-width="7" stroke-linecap="round"/><text x="${an === 'end' ? sx - 10 : sx + 14}" y="${an === 'end' ? Math.min(H - 6, Y(h[b[0]]) + 26) : Math.max(14, Y(h[b[0]]) - 2)}" text-anchor="${an}" font-size="14" font-weight="600" fill="var(--rose)">steepest</text><line id="pl" y1="0" y2="${H}" stroke="var(--ink)" stroke-width="1.5" visibility="hidden"/>`;
  g.onpointermove = e => { const r = g.getBoundingClientRect(), d = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * L; let i = D.findIndex(v => v >= d); if (i < 0) i = D.length - 1; S?.mark(...p.main[i]); S?.wake(60); const l = $('pl'); l.setAttribute('x1', X(D[i])); l.setAttribute('x2', X(D[i])); l.setAttribute('visibility', 'visible'); };
  g.onpointerleave = () => { S?.mark(); $('pl')?.setAttribute('visibility', 'hidden'); };
}
function sunBars(p) {
  const P = p.main.filter((_, i) => i % Math.ceil(p.main.length / 30) === 0), v = [...Array(20)].map((_, i) => { const s = sunAt(date, 495 + i * 30); return P.filter(c => T.lit(c[0], c[1], s)).length / P.length; });
  $('hrs').innerHTML = v.map((x, i) => `<i class="${x < .03 ? 'z' : ''}" style="height:${Math.max(6, x * 100)}%" title="${hm(480 + i * 30)}: ${Math.round(x * 100)}% in sun"></i>`).join('');
  const a = v.findIndex(x => x >= .5), b = v.findLastIndex(x => x >= .5); $('snt').textContent = a < 0 ? (Math.max(...v) < .03 ? 'No direct sun on this date.' : 'Never more than half in the sun on this date.') : `Mostly sunny from about ${hm(480 + a * 30)} to ${hm(510 + b * 30)}, if the sky is clear. Peaks beyond the map edge are not counted.`;
}


/* ---------- route: always up to date, nothing to submit ---------- */
const IDEAS = [['Lunch at the Segneshütte', 'FlemXpress up, long run home', [['Flims', 'Segneshütte', 1], ['Segneshütte', 'Flims', 1]]], ['Whole mountain', 'Flims, Vorab, down to Laax', [['Flims', 'Vorab', 1], ['Vorab', 'Laax Murschetg', 1]]], ['Easy first day', 'Crap Sogn Gion to Falera, only blue', [['Laax Murschetg', 'Crap Sogn Gion', 0], ['Crap Sogn Gion', 'Falera', 0]]], ['The long valley run', 'La Siala all the way to Flims', [['Plaun', 'La Siala', 1], ['La Siala', 'Flims', 1]]], ['Black downhill', 'Cable car up, FIS run back', [['Laax Murschetg', 'Crap Sogn Gion', 2], ['Crap Sogn Gion', 'Laax Murschetg', 2, 65]]]];
const extra = {}, P = n => extra[n] || stations.find(s => s.n === n).p;
function plan() {
  const legs = tour ? tour[2] : rf.v ? [[rf.a, rf.v, rf.max], [rf.v, rf.b, rf.max]] : [[rf.a, rf.b, rf.max]], steps = []; let t = 0, fail = null;
  for (const [a, b, m, via] of legs) {
    if (a === b) { fail = 'Choose two different places.'; break; } let r;
    if (via) { const pi = ski.pistes.find(p => p.n === via).main[4], r1 = R.find(P(a), pi, m), r2 = R.find(pi, P(b), m); r = r1 && r2 && { steps: [...r1.steps, ...r2.steps], t: r1.t + r2.t }; } else r = R.find(P(a), P(b), m);
    if (!r) { fail = `No way from ${a} to ${b} on ${['blue pistes only', 'blue and red pistes', 'blue, red and black pistes', 'any marked piste'][m]}.${m < 3 ? ' Allow the next colour.' : ''}`; break; }
    for (const s of r.steps) { const l = steps.at(-1); if (l && l.k === s.k) { l.pts.push(...s.pts); l.len += s.len; l.t += s.t; l.drop += s.drop; } else steps.push(s); } t += r.t; const hu = ski.huts.findIndex(h => h.name === b); if (hu >= 0 && legs.length > 1) steps.push({ k: 'h' + steps.length, h: hu });
  }
  const first = view !== 'route'; clearRoute(); sel = null; view = 'route'; route = fail ? { fail } : { steps, t };
  if (!fail && S) { const ps = steps.filter(s => s.h == null).map(s => ({ p: s.l != null ? liftPts(s) : clean(s.pts.map(i => [R.N[i].x, R.N[i].z])), raw: s.l != null })).filter(s => s.p.length > 1); S.setRoute(ps); route.pts = ps.flatMap(s => s.p.filter((_, i) => i % 6 === 0 || i === s.p.length - 1)); }
  S?.mark(); paint(); routeView(first); if (!fail && S) overview();
}
const overview = () => S.frame(route.pts, .68, 1);
const clean = p => p.filter((c, i) => !i || Math.hypot(c[0] - p[i - 1][0], c[1] - p[i - 1][1]) > 4), liftPts = s => { const c = ski.lifts[s.l].cable || ski.lifts[s.l].p.map(([x, z]) => ({ x, z, y: T.at(x, z) * VE })), a = c.map(v => [v.x, v.z, v.y]); return s.up ? a : a.reverse(); };
function clearRoute() { route = null; if (S) S.setRoute(null); }
function routeView(first) {
  const o = [...stations].sort((a, b) => a.n.localeCompare(b.n)), og = (f, v) => o.filter(f).map(s => `<option${s.n === v ? ' selected' : ''}>${esc(s.n)}</option>`).join(''), op = v => `${loc.on && v !== HERE ? `<option>${HERE}</option>` : ''}${extra[v] ? `<option selected>${esc(v)}</option>` : ''}<optgroup label="Stations">${og(s => !s.hut, v)}</optgroup><optgroup label="Huts">${og(s => s.hut, v)}</optgroup>`;
  const D = (route.steps || []).filter(s => s.p != null), U = (route.steps || []).filter(s => s.l != null), m = Math.round(route.t / 60), dur = m >= 60 ? `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, '0')}` : Math.round(m) + ' min', off = U.length ? U.map(s => ski.lifts[s.l]).reduce((a, l) => toMin(l.off) < toMin(a.off) ? l : a) : null;
  const leg = (f, l, v, body) => `<label class="leg${field === f ? ' on' : ''}"><i class="${f}"></i><span>${l}</span><select data-f="${f}" id="r${f}">${body}</select></label>`;
  open(`<div class="head"><h2>${esc(tour ? tour[0] : `${rf.a} to ${rf.b}`)}</h2>${X}</div>
  <div class="more"><div class="legs"><div>${leg('a', 'From', rf.a, op(rf.a))}${rf.v || field === 'v' ? leg('v', 'Stop', rf.v, `<option value="">No stop</option>${og(s => s.hut, rf.v)}${rf.v && !stations.find(s => s.n === rf.v)?.hut ? `<option selected>${esc(rf.v)}</option>` : ''}`) : ''}${leg('b', 'To', rf.b, op(rf.b))}</div><button class="circ" data-a="swap" aria-label="Swap start and finish">${svg('swap')}</button></div>
  <div class="opts"><div class="lim" role="radiogroup" aria-label="Hardest piste allowed">${SHORT.map((n, i) => `<button role="radio" aria-checked="${rf.max === i}" data-m="${i}" class="d${i}${i > rf.max ? ' off' : ''}" aria-label="Up to ${n.toLowerCase()}" title="Up to ${n.toLowerCase()}"></button>`).join('')}</div>${rf.v || field === 'v' ? '' : `<button class="txt" data-a="stop">${svg('plus')}Lunch stop</button>`}</div></div>
  ${route.fail ? `<p class="say">${esc(route.fail)}</p>` : `<div class="sum"><div><b>${dur}</b><span>${km(D.reduce((a, s) => a + s.len, 0))} on snow, ${U.length} lift${U.length === 1 ? '' : 's'}</span></div><button class="btn go" data-a="ride">${svg('ride', 1)}Ride</button></div>`}`,
  route.fail ? '' : `<div id="ro">${route.steps.map(s => s.h != null ? row('h', FORK, ski.huts[s.h].name, hinfo(ski.huts[s.h]), `<span data-hut="${s.h}"></span>`, 'h' + s.h) : s.l != null ? row('l', icon(ski.lifts[s.l].t), ski.lifts[s.l].name, s.up ? `Up ${nf(ski.lifts[s.l].up)} m` : 'Ride down', Math.round(s.t / 60) + ' min', 'l' + s.l) : row('d' + s.d, ski.pistes[s.p].n || '', ski.pistes[s.p].name, `${nf(Math.max(0, s.drop))} m down`, km(s.len), 'p' + s.p)).join('')}</div><p class="note pad">${off ? `First lift to close: ${esc(off.name)}, ${off.off}. ` : ''}${D.some(s => s.d === 3) ? `Includes yellow freeride routes: ${F.bulletin() ? 'avalanche danger today is level ' + F.bulletin().level + '. ' : 'check the avalanche bulletin first. '}Only when they are open. ` : ''}Time assumes relaxed skiing and short queues, without breaks.</p>`, small() ? (first ? 'half' : det) : 'half');
}
function about() {
  sel = null; clearRoute(); view = 'about'; paint();
  open(`<div class="head"><h2>About this map</h2>${X}</div>`, `<div class="pad txt"><p>A private, unofficial and non-commercial 3D map of the Flims, Laax and Falera ski area for winter 2026/27. Not made, checked or approved by LAAX, the Weisse Arena Group or the SLF. Use it at your own risk; signs, closures and patrol on site always win.</p><h3>Emergency</h3><p>Swiss air rescue Rega <b>1414</b>, ambulance <b>144</b>, European emergency number <b>112</b>.</p>
  <h3>Moving around</h3><p><b>Phone:</b> one finger moves, pinch zooms, twist to turn, slide two fingers up or down to tilt, double tap zooms in. <b>Mouse:</b> drag moves, scroll zooms, right-drag turns and tilts. On a ride, drag to look around and pinch or scroll to change the distance.</p>
  <h3>Before you go up</h3><p>The map does not know what is open today. Check the <a href="https://www.laax.com/map?season=winter">official live map</a>, and the <a href="https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/">SLF avalanche bulletin</a> before any yellow run. Those are neither groomed nor patrolled like a normal piste.</p>
  <h3>What is real, what is drawn</h3><p>The mountains are swisstopo's 25 m height model, stretched by 1.3 so the shape reads. It is an older survey, so the Vorab glacier is lower today. Pistes, colours, lifts and pylons come from OpenStreetMap; lengths, drops and gradients are measured from the two together. Expect small differences from the signs.</p><p>Lift times are the main-season times LAAX published, huts and their hours too, all read on 23 December 2026. Some huts only publish a few weeks ahead. The right-hand Vorab T-bar was taken down in 2026 and is left out.</p><p>Piste widths come from the mapped groomed areas. Banking, marker poles, trees, houses, cabin colours and buildings are illustration. The map opens in good daylight; the sun button shows the real sun and shadows for any date and time.</p>
  <h3>Freeride</h3><p>Steepness uses the same 25 m height model, so short steep steps are missing and real slopes can be steeper than shown. Hatching marks the directions and heights named in the avalanche bulletin. The snow colours are an estimate from sun, shade, height and days since snowfall; they know nothing about wind, crust or tracks. Only LAAX's marked yellow routes are listed.</p><p>The snow depth is worked out once a day. It takes this morning's measurements at SLF stations around the area, finds days in ten past winters that looked alike in the SLF's snow model, and corrects their average to the measurements. One value stands for 250 × 250 m, so wind drifts, bare ridges, avalanche runs and artificial snow on pistes are not in it. Nothing here says that a slope is safe.</p>
  <h3>Sources</h3><p>Terrain: © swisstopo, <a href="https://www.swisstopo.admin.ch/en/height-model-dhm25">DHM25</a>, cut to the area. Pistes and lifts: <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>, changed and extended; this data is available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a> as <a href="data/ski.json">ski.json</a>. Avalanche bulletin and snow data: <a href="https://www.slf.ch">WSL Institute for Snow and Avalanche Research SLF</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, shortened and shown on the terrain. Snow depth: own estimate from SLF station data and from <a href="https://doi.org/10.5281/zenodo.24088217">Oberrauch et al. (2025), A high-resolution snow dataset for Switzerland</a>, both CC BY 4.0, changed. Hut prices: the huts' own menus where they are online, otherwise an estimate, as marked. Software: three.js (MIT), typeface Inter (OFL). Times, huts and freeride routes: <a href="https://www.laax.com/oeffnungszeiten">laax.com</a>.</p><h3>Privacy</h3><p>No cookies, no tracking, no accounts. Your position and compass are used only on your phone and never sent anywhere. The page is hosted by GitHub, which sees your IP address when it loads (<a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub privacy statement</a>). The bulletin you enter and the notices you accept are kept in your browser.</p></div>`, 'half');
}

/* ---------- freeride ---------- */
let lens = 1;
const PIPE = '<svg viewBox="0 0 24 24"><path d="M3 6c0 8 4 11 9 11s9-3 9-11M3 20h18"/></svg>', BEACON = '<svg viewBox="0 0 24 24"><path d="M12 13v7M9 20h6M8.500 9.500a5 5 0 0 1 7 0M5.500 6.500a9.300 9.300 0 0 1 13 0"/></svg>';
const krow = i => row('q', PIPE, parks[i].name, `Snowpark, ${nf(T.at(...parks[i].at))} m`, '', 'k' + i), deg = v => Math.round(v) + '°', tm = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const snowMap = () => { if (!S || !F) return; S.U.uDays.value = F.days(date); S.setDose(F.suns(date)); };
const zoneText = b => { const a = b.aspects.length; return `above ${nf(b.above)} m${a && a < 8 ? ', ' + (a > 4 ? 'not ' + DIR.filter(d => !b.aspects.includes(d)).join(', ') : b.aspects.join(', ')) : ''}`; };
function lensUi() {
  document.querySelectorAll('#lensb [data-n]').forEach(b => b.setAttribute('aria-selected', +b.dataset.n === lens)); const b = F?.bulletin();
  $('leg').innerHTML = lens === 1 ? `<div class="scale"><i style="background:#f9cc05">30°</i><i style="background:#fa7a1e">35°</i><i style="background:#d9182c;color:#fff">40°</i><i style="background:#7a2a9c;color:#fff">45°</i></div><span>${b ? '<u></u>today\'s danger zone' : 'steepness only'}</span>` : lens === 3 ? (F?.D ? `<div class="scale">${DEPTH.map(([c, k, d]) => `<i style="background:${k};color:${d ? '#15181c' : '#fff'}">${c}</i>`).join('')}</div><span>cm or more, estimate</span>` : '<span>No snow measurements from the last two days</span>') : lens === 2 ? '<div class="grade"></div><span>soft and cold to sun-hit, estimate</span>' : '<span>Tap a yellow route</span>';
}
function pill() { const b = F?.bulletin(); $('dng').innerHTML = b ? `<i class="lv l${b.level}">${b.level}</i><span><b>${LEVEL[b.level]}</b><small>${b.level > 1 || b.aspects.length ? 'above ' + nf(b.above) + ' m' : 'avalanche danger'}</small></span>` : '<i class="lv">?</i><span><b>Avalanche danger</b><small>add today\'s level</small></span>'; $('dng').setAttribute('aria-label', b ? `Avalanche danger level ${b.level}, ${LEVEL[b.level]}. Details` : 'No valid avalanche bulletin. Add today\'s level'); }
const cmr = v => Math.round(v / 10) * 10;
function freeList(ok) {
  const dl = lens === 3 && F.D, b = F.bulletin(), A = ski.pistes.map((_, i) => i).filter(i => ski.pistes[i].fr && ok(ski.pistes[i].n + ' ' + ski.pistes[i].name)).map(i => { const r = F.route(i, date), l = ski.lifts[r.lift]; return { i, r, l, up: status(l)[1] }; });
  const line = a => { const p = ski.pistes[a.i]; return row('d3', p.n, p.name, `${km(p.len)}, faces ${a.r.main}, ${deg(a.r.max)}\u2060+`, `${dl ? `<b class="q1">~${cmr(a.r.cm)} cm</b>` : `<b class="q${a.r.q > .6 ? 2 : a.r.q > .36 ? 1 : 0}">${word(a.r.q)}</b>`}${b ? `<br>${pc(a.r.zone).replace('none', '0%')} in danger zone` : ''}`, 'p' + a.i); };
  const parkH = parks.map((_, i) => i).filter(i => ok(parks[i].name)).map(krow), P = parkH.length ? `<h3>Snowparks</h3>${parkH.join('')}` : '';
  if (b?.level >= 4) return `<div class="warn"><b>Level ${b.level}: no freeride suggestions</b><p>Stay on open pistes and away from the slopes beside them.</p></div>${P}`;
  const by = (x, y) => b ? (dl ? y.r.cm - x.r.cm : y.r.q - x.r.q) : ski.pistes[x.i].n - ski.pistes[y.i].n, on = A.filter(a => a.up).sort(by), off = A.filter(a => !a.up).sort(by);
  return `${b ? (b.level === 3 ? '<div class="warn"><b>Level 3: considerable</b><p>Most fatal accidents happen at this level. Only open marked routes, and only with experience or a guide.</p></div>' : '') : `<div class="warn"><b>No valid bulletin</b><p>The avalanche bulletin saved here has expired. Add today's level before you choose a route.</p><button class="btn go" data-a="danger">Add today's level</button></div>`}
  ${dl ? `<p class="note hint">Measured: ${F.D.points.map(k => `${esc(k.name)} ${k.cm} cm at ${nf(k.elev)} m`).join(', ')}. The rest is an estimate, on average about ${F.D.err} cm off at the stations. Wind can blow ridges bare and fill gullies. Deep snow does not mean a safe slope.</p>` : b ? '<p class="note hint">The coldest snow often lies on the very slopes the bulletin warns about, so look at both numbers.</p>' : ''}${on.length ? `<h3>${b ? dl ? 'Deeper snow first, an estimate' : 'Likely colder snow first, an estimate' : 'Marked routes'}</h3>${on.map(line).join('')}` : ''}${off.length ? `<h3>Lift not running ${on.length ? 'now' : 'at this time'}</h3>${off.map(line).join('')}` : ''}${P}<p class="note pad">Snow is an estimate. Whether a route is open is shown on site and on LAAX's <a href="https://www.laax.com/map?season=winter">live map</a>. Tap anywhere on the mountain to check a slope.</p>`;
}
const SC = a => a < 30 ? '' : a < 35 ? '#f9cc05' : a < 40 ? '#fa7a1e' : a < 45 ? '#d9182c' : '#7a2a9c', QC = q => q > .5 ? `color-mix(in srgb,#1f6fe5 ${Math.round((q - .5) * 200)}%,#dfe7ee)` : `color-mix(in srgb,#f59331 ${Math.round((.5 - q) * 200)}%,#dfe7ee)`, fact = (a, b) => `<div class="wk"><span>${a}</span><b>${b}</b></div>`, pc = v => v < .02 ? 'none' : Math.round(v * 100) + '%';
function freeCard(i) {
  const p = ski.pistes[i], r = F.route(i, date), b = F.bulletin(), l = ski.lifts[r.lift];
  open(head(`<span class="num d3">${p.n}</span>`, p.name, `${word(r.q)}. Lift: <span data-run="${r.lift}"></span>`) + figs([[km(p.len), 'length'], [nf(p.drop) + ' m', 'drop'], [deg(r.max) + '+', 'steepest']]) + acts(1),
    `<div class="pad"><p style="margin:6px 0 0;font-size:15px">${esc(r.say)}</p><svg id="prof" role="img" aria-label="Height profile from ${p.top} to ${p.bot} metres"></svg>
    <div class="strip" aria-hidden="true"><span>Steep</span><div>${r.P.map(s => `<i style="background:${SC(s.ang) || 'var(--fill)'}"></i>`).join('')}</div><span>Soft</span><div>${r.P.map(s => `<i style="background:${QC(s.q)}"></i>`).join('')}</div>${F.D ? `<span>Depth</span><div>${r.P.map(s => `<i style="background:${depthCss(s.cm)}"></i>`).join('')}</div>` : ''}</div>
    <div style="margin-top:8px">${F.D ? fact('Snow depth, estimate', r.cmA === r.cmB ? `about ${r.cmA} cm` : `${r.cmA}–${r.cmB} cm`) : ''}${fact('Faces mostly', AS[r.main])}${fact('Steeper than 30°', pc(r.steep))}${fact(b ? `In today's danger zone (level ${b.level})` : 'Danger zone', b ? pc(r.zone) : `<button class="lnk" data-a="danger">add bulletin</button>`)}${fact('Below steeper slopes', pc(r.under))}${fact('Sun on the route', r.hrs < .5 ? 'almost none' : `about ${Math.round(r.hrs)} h`)}</div>
    <h3>Up by</h3>${chips([], [r.lift])}
    <p class="note">LAAX marks this route and secures it with avalanche blasting, but does not groom it. Ride it only when it is shown as open, with transceiver, shovel and probe, and not alone. Ask the patrollers at the Freeride Base at Nagens.</p></div>`); profile(p);
}
function probe(x, z) {
  const s = F.spot(x, z, date), b = F.bulletin(), up = F.above(x, z), zone = F.inZone(s, b); sel = null; clearRoute(); view = 'item'; paint(); S.mark(x, z);
  const t = s.ang < 30 ? 'Below 30°' : s.ang < 35 ? 'Steep' : s.ang < 40 ? 'Very steep' : 'Extremely steep';
  const say = s.ang >= 30 && zone ? 'This is the kind of slope today\'s bulletin warns about.' : s.ang >= 30 ? 'Steep enough for avalanches.' : up >= 30 ? `Not steep itself, but the slope above reaches ${deg(up)} and could run down here.` : 'Not steep in the model. Slopes beside and above it still count.';
  open(head(`<span class="num" style="background:${SC(s.ang) || 'var(--pill)'};color:${s.ang >= 40 ? '#fff' : s.ang >= 30 ? '#15181c' : 'inherit'};font-size:16px">${deg(s.ang)}</span>`, t, `${nf(s.h)} m, faces ${AS[s.dir]}`) + `<p class="say">${say}</p>` + figs([F.D && lens === 3 ? ['~' + cmr(F.depth(x, z)) + ' cm', 'snow depth, estimate'] : [word(s.q).replace(' snow', ''), 'snow, estimate'], [s.hrs + ' h', 'sun that day'], [b ? (zone ? 'Yes' : 'No') : '–', 'in danger zone']]),
    '<div class="pad"><p class="note">Heights come every 25 m, so short steep steps and small gullies are missing and the real slope can be steeper. Off the marked routes nobody secures or checks the terrain. Respect the marked wildlife zones.</p></div>');
}
/* bulletin */
const rose = (on, edit) => `<svg class="rose" viewBox="-60 -60 120 120" role="group" aria-label="Directions">${DIR.map((d, k) => { const p = (a, r) => [Math.sin(a) * r, -Math.cos(a) * r].map(v => v.toFixed(1)).join(','), a = (k - .5) * Math.PI / 4 + .03, b = (k + .5) * Math.PI / 4 - .03, m = k * Math.PI / 4; return `<g ${edit ? `data-d="${d}" role="checkbox" tabindex="0" aria-label="${AS[d]}" aria-checked="${on.includes(d)}"` : ''} class="${on.includes(d) ? 'on' : ''}"><path d="M${p(a, 12)}L${p(a, 44)}A44,44 0 0 1 ${p(b, 44)}L${p(b, 12)}A12,12 0 0 0 ${p(a, 12)}Z"/><text x="${(Math.sin(m) * 53).toFixed(1)}" y="${(-Math.cos(m) * 53 + 4).toFixed(1)}" text-anchor="middle">${d}</text></g>`; }).join('')}</svg>`;
let form = null;
function danger(edit) {
  sel = null; clearRoute(); view = 'danger'; paint(); S?.mark(); const b = F.bulletin(), w = cond?.station, fresh = w && Date.now() - Date.parse(w.time) < 864e5; if (!b) edit = 1;
  if (edit) { form ||= b ? { level: b.level, above: b.above, aspects: [...b.aspects], fresh: F.days(new Date()) } : { level: 0, above: 2000, aspects: [...DIR], fresh: 2 };
    open(`<div class="head"><h2>Today's bulletin</h2>${X}</div><p class="say">Open the <a href="https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/">SLF bulletin</a>, find the Flims region and copy four things.</p>`,
      `<div class="pad"><h3>Danger level</h3><div class="lvs" role="radiogroup">${[1, 2, 3, 4, 5].map(n => `<button role="radio" aria-checked="${form.level === n}" data-v="${n}" class="lv l${n}">${n}</button>`).join('')}</div><h3>Above</h3><label class="hgt"><input id="fh" type="range" min="1000" max="3000" step="100" value="${form.above}" aria-label="Height above which the danger applies"><b id="fhv">${nf(form.above)} m</b></label><h3>Directions</h3><div class="mid">${rose(form.aspects, 1)}</div><h3>Last real snowfall</h3><div class="seg s3" id="fs">${[[0, 'Today'], [2, '1 to 2 days'], [5, 'Longer ago']].map(([n, t]) => `<button data-s="${n}" aria-selected="${n === 0 ? form.fresh < 1 : n === 2 ? form.fresh >= 1 && form.fresh < 3 : form.fresh >= 3}">${t}</button>`).join('')}</div><button class="btn go wide" data-a="save" ${form.level ? '' : 'disabled'}>${form.level ? 'Show on the mountain' : 'Choose a danger level'}</button><p class="note">Stays on this device until the bulletin ends at 17:00.</p></div>`, small() ? 'full' : 'half'); return; }
  open(`<div class="head"><span class="lv big l${b.level}">${b.level}</span><div><h2>${LEVEL[b.level]} avalanche danger</h2><span class="sub">Flims region, valid until ${tm(b.to)}${b.own ? ', entered by you' : ''}</span></div>${X}</div>`,
    `<div class="pad"><div class="where">${rose(b.aspects)}<div><b>Most dangerous</b><p>${b.aspects.length === 8 ? 'All directions' : 'Slopes facing ' + b.aspects.join(', ')}, above ${nf(b.above)} m. Hatched on the mountain.</p></div></div>
    ${b.own ? '' : `<h3>What the SLF writes</h3>${[b.text, b.deep, b.trend].filter(Boolean).map(t => `<p style="font-size:15px;margin:4px 0 8px">${esc(t)}</p>`).join('')}`}
    ${b.own ? '' : `<h3>Fresh snow at 2,500 m</h3>${cond.snow.map(([d, c]) => fact('To ' + d, c + ' cm')).join('')}`}${fresh ? `<h3>${esc(w.name)}, ${nf(w.elev)} m</h3>${fact('Snow depth', w.depth + ' cm')}${fact('Air', String(w.temp).replace('-', '−') + ' °C')}${fact('Measured', new Date(w.time).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}` : ''}
    <div class="act"><button class="btn" data-a="edit">Update by hand</button></div><p class="note">Read the full <a href="https://www.slf.ch/en/avalanche-bulletin-and-snow-situation/">SLF bulletin</a>. The level describes a whole region, not one slope. Source: SLF, CC BY 4.0.</p></div>`, 'half');
}
function bindDanger() {
  const P = $('panel'), turn = g => { const d = g.dataset.d, k = form.aspects.indexOf(d); k < 0 ? form.aspects.push(d) : form.aspects.splice(k, 1); g.classList.toggle('on', k < 0); g.setAttribute('aria-checked', k < 0); };
  P.addEventListener('click', e => { const v = e.target.closest('[data-v]'), d = e.target.closest('[data-d]'), s = e.target.closest('[data-s]'), a = e.target.closest('[data-a]')?.dataset.a;
    if (v) { form.level = +v.dataset.v; P.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', x === v)); const b = P.querySelector('[data-a=save]'); b.disabled = false; b.textContent = 'Show on the mountain'; } else if (d) turn(d); else if (s) { form.fresh = +s.dataset.s; P.querySelectorAll('[data-s]').forEach(x => x.setAttribute('aria-selected', x === s)); }
    else if (a === 'danger') danger(); else if (a === 'edit') { form = null; danger(1); } else if (a === 'save') { F.save({ level: form.level, above: form.above, aspects: DIR.filter(x => form.aspects.includes(x)), fresh: form.fresh }); form = null; lens = 1; snowMap(); setLayer('f'); if (small()) setDet('peek'); } });
  P.addEventListener('keydown', e => { const g = e.target.closest?.('[data-d]'); if (g && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); turn(g); } }); P.addEventListener('input', e => { if (e.target.id === 'fh') { form.above = +e.target.value; $('fhv').textContent = nf(form.above) + ' m'; } });
  setInterval(() => { if (layer === 'f' && !document.hidden) { const h = $('dng').innerHTML; pill(); if ($('dng').innerHTML !== h) { F.cache = {}; lensUi(); paint(); if (view === 'explore') explore(); } } }, 60000);
}

/* ---------- rides ---------- */
const dl = p => densify(p, 15).map(([x, z]) => ({ x, z, y: T.at(x, z) * VE }));
function smoothPath(a, n = 2) { return a.map((c, i) => { if (c.k.lift) return c; let x = 0, y = 0, z = 0, k = 0; for (let j = Math.max(0, i - n); j <= Math.min(a.length - 1, i + n); j++) { if (a[j].k.lift) continue; x += a[j].x; y += a[j].y; z += a[j].z; k++; } return { x: x / k, y: y / k, z: z / k, k: c.k }; }); }

function go(pts) {
  if (!S) return; pts = smoothPath(pts); $('hud').hidden = false; $('app').classList.add('ride'); sunBar(0); layout(); let g = 0, cur = -2, ut = 0; pausing(0); $('hk').hidden = new Set(pts.map(p => p.k)).size < 2;
  S.ride(pts, (n, f, si, left) => {
    if (!n) { $('hud').hidden = true; S.mark(); $('app').classList.remove('ride'); layout(); if (route?.steps) overview(); return; }
    const a = pts[Math.max(0, n.i - 2)], b = pts[Math.min(pts.length - 1, n.i + 3)], s = Math.abs(a.y - b.y) / VE / (Math.hypot(a.x - b.x, a.z - b.z) || 1) * 100; g += (s - g) * .08;
    const now = performance.now(); if (now - ut < 120 && f < 1) return; ut = now; if (cur !== si) { cur = si; $('hn').textContent = n.k.name; }
    $('hs').textContent = `${nf(n.y / VE - (n.k.lift ? 9 : 0))} m, ${small() ? '' : Math.round(g) + '%, '}${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left`; if (!drag) $('hp').value = f * 1000; $('hp').style.setProperty('--v', $('hp').value / 10 + '%');
  });
}
let drag = 0;
function pausing(v) { if (S.rid) S.rid.pause = v; $('hq').setAttribute('aria-label', v ? 'Continue' : 'Pause'); $('hq').innerHTML = `<svg class="fill" viewBox="0 0 24 24"><path d="${v ? 'M7 4l13 8-13 8z' : 'M6 4h4v16H6zM14 4h4v16h-4z'}"/></svg>`; S.touch(); }
const nm = p => (p.n ? p.n + '  ' : '') + p.name;
const ridePiste = p => { const k = { name: nm(p) }; go(dl(p.main).map(c => ({ ...c, k }))); };
const rideLift = l => { const k = { name: l.name, lift: l, up: 1 }; go(l.cable.map(v => ({ x: v.x, y: v.y, z: v.z, k }))); };
function rideRoute() { const a = []; route.steps.forEach((s, si) => { if (s.h != null) return; const k = s.l != null ? { up: s.up, si,  name: ski.lifts[s.l].name, lift: ski.lifts[s.l] } : { si, name: nm(ski.pistes[s.p]) }; a.push(...(s.l != null ? liftPts(s).map(([x, z, y]) => ({ x, y, z, k })) : dl(clean(s.pts.map(i => [R.N[i].x, R.N[i].z]))).map(c => ({ ...c, k })))); }); go(a); }


/* ---------- where am I ---------- */
// Real GPS and compass where the browser gives them to the page; claude.ai keeps GPS to itself, so there you tap your spot.
const loc = { on: 0, pick: 0, gps: 0, watch: null, ori: 0, tm: 0 }, HERE = 'My location', inC = !!window.claude; let perm = null, pst = null;
const permState = async () => { try { pst = await perm?.state?.('motion') ?? null; if (pst && typeof pst === 'object') pst = pst.state ?? pst.motion ?? null; } catch { pst = null; } };
if (inC) window.claude.use?.('permissions')?.then(p => { perm = p; if (!p) pst = 'unavailable'; return p && permState(); }).catch(() => {});
function world(la, lo) { const p = (la * 3600 - 169028.66) / 1e4, l = (lo * 3600 - 26782.5) / 1e4, E = 600072.37 + 211455.93 * l - 10938.51 * l * p - .36 * l * p * p - 44.54 * l ** 3, N = 200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3; return [E - 738000, 189500 - N]; }
function hint(t, acts = [], ms = 0) { clearTimeout(loc.tm); $('hint').hidden = !t; if (!t) return; $('hint').classList.toggle('one', !acts.length); $('hint').innerHTML = `<p>${t}</p><div>${acts.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('')}<button data-i="x" aria-label="Close">${svg('x')}</button></div>`; $('hint').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.i === 'x') { hint(); if (loc.pick) { loc.pick = 0; if (!loc.on) locOff(); } } else acts[+b.dataset.i][1](); }; if (ms) loc.tm = setTimeout(hint, ms); }
function locUi() { const f = S.me?.on ? S.me.follow : 0, b = $('loc'); b.setAttribute('aria-pressed', !!(loc.on && f)); b.classList.toggle('live', !!loc.on); b.classList.toggle('dir', f === 2); b.setAttribute('aria-label', !loc.on ? 'Show where I am' : f === 2 ? 'Stop showing where I am' : f ? S.me.h != null ? 'Turn the map with me' : 'Stop showing where I am' : 'Back to where I am'); }
function locOff() { loc.on = loc.pick = 0; if (loc.watch != null) navigator.geolocation.clearWatch(loc.watch); loc.watch = null; compassOff(); S.setMe(null); hint(); locUi(); try { sessionStorage.removeItem('laax-here'); } catch {} }
function place(x, z, acc, manual) {
  const first = !loc.on; loc.on = 1; loc.gps = !manual; loc.pick = 0; extra[HERE] = [x, z]; S.setMe(x, z, acc); if (first || manual) S.follow(1); locUi();
  if (manual) { try { sessionStorage.setItem('laax-here', JSON.stringify([x, z, Date.now()])); } catch {} afterPick(); }
}
function pickMode(why) { loc.pick = 1; if (small()) setDet('peek'); hint(`${why}<b>Tap where you are.</b> Zoom in first to be exact.`); }
function afterPick() {
  const mv = ['Move the dot', () => pickMode('')];
  if (loc.ori) hint('This is you. The beam shows where the phone points.', [mv], 7000);
  else if (inC && (pst === 'unavailable' || !window.DeviceOrientationEvent)) hint('This is you. The Claude app does not share the compass. For the direction, open this map in Safari or Chrome.', [mv], 14000);
  else hint('This is you. Turn on the compass to see where you are facing.', [['Turn on', compassAsk], mv]);
}
async function compassAsk() {
  if (inC && perm && pst !== 'granted') { try { await perm.request(['motion']); } catch {} await permState(); if (pst === 'unavailable') return afterPick(); if (pst !== 'granted') return hint('The compass was not allowed, so only your position shows.', [], 7000); }
  const r = await compassOn(); if (r === 'ok') hint('The beam shows where the phone points. Tap the arrow again to turn the map with you.', [], 7000);
  else hint(r === 'denied' ? 'The compass was not allowed, so only your position shows.' : inC && pst === 'granted' && r === 'tap' ? 'One more tap to start the compass.' : 'This phone gives the page no compass, so only your position shows.', r === 'tap' ? [['Turn on', compassAsk]] : [], r === 'tap' ? 0 : 9000);
}
const MAG = 2.3;                                         // compass north to map north around Laax, in degrees
function turnTo(e) {
  let h; const R = Math.PI / 180; if (e.webkitCompassHeading != null) { if (e.webkitCompassAccuracy < 0) return; h = e.webkitCompassHeading; }
  else if (e.absolute && e.alpha != null) { const a = e.alpha * R, b = e.beta * R, g = e.gamma * R, up = Math.min(1, Math.max(0, (Math.sin(b) - .6) / .3)); /* flat: top edge of the phone; upright: the way the back looks */ h = Math.atan2(-Math.sin(a) * Math.cos(b) - up * (Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g)), Math.cos(a) * Math.cos(b) - up * (Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g))) / R; }
  else return; const first = !loc.ori; loc.ori = 1; loc.got?.(); h = (h + (screen.orientation?.angle ?? window.orientation ?? 0) + MAG) * R; const m = S.me; if (!m?.on) return; if (m.hd == null || Math.abs(Math.atan2(Math.sin(h - m.hd), Math.cos(h - m.hd))) > .026) S.setFacing(Math.atan2(Math.sin(h), Math.cos(h))); if (first) locUi();
}
const OE = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
function compassOff() { removeEventListener(OE, turnTo); loc.ori = 0; loc.got = null; }
async function compassOn() {
  const D = window.DeviceOrientationEvent; if (!D) return 'none'; if (loc.ori) return 'ok';
  if (D.requestPermission) { let r; try { r = await D.requestPermission(); } catch (e) { return e?.name === 'NotAllowedError' && inC && pst === 'granted' && !loc.re ? (loc.re = 1, 'tap') : 'none'; } if (r !== 'granted') return 'denied'; }
  addEventListener(OE, turnTo); return new Promise(ok => { const t = setTimeout(() => { if (!loc.ori) compassOff(); ok(loc.ori ? 'ok' : 'none'); }, 2500); loc.got = () => { loc.got = null; clearTimeout(t); ok('ok'); }; });
}
function locate() {
  if (loc.pick) { loc.pick = 0; hint(); return loc.on ? locUi() : locOff(); }
  if (loc.on) { const f = S.me.follow; if (!f) S.follow(1); else if (f === 1 && S.me.h != null) S.follow(2); else return locOff(); return locUi(); }
  if (S.rid) return; const G = navigator.geolocation; let done = 0; if (!inC) compassOn();
  const fail = w => { if (done) return; done = 1; if (loc.watch != null) G.clearWatch(loc.watch); loc.watch = null; pickMode(w); };
  if (!G) return fail(''); if (!inC) hint('Finding you…'); const cut = inC ? setTimeout(() => fail('GPS is not available inside Claude. '), 2500) : 0;
  loc.watch = G.watchPosition(p => {
    if (loc.watch == null) return; clearTimeout(cut); done = 1; const { latitude: la, longitude: lo, accuracy: ac, heading: gh, speed: v } = p.coords, [x, z] = world(la, lo);
    if (Math.abs(x) > 9400 || Math.abs(z) > 8400) { const [u, w] = stations[1].p, d = Math.hypot(x - u, z - w) / 1000; locOff(); return hint(`You are about ${nf(d)} km from Laax. Your position shows here once you are in the ski area.`, [], 9000); }
    if (!loc.on) hint(ac > 150 ? 'Weak GPS signal. You are somewhere in the blue circle.' : '', [], 7000); place(x, z, ac); if (!loc.ori && v > 1.5 && gh != null && !isNaN(gh)) S.setFacing((gh - 1.3) * Math.PI / 180);
  }, e => { clearTimeout(cut); if (e.code === 1) { if (loc.on) return; fail(inC ? 'GPS is not available inside Claude. ' : 'Location is off for this page. '); } else if (!loc.on) hint('Still looking for a GPS signal…'); }, { enableHighAccuracy: true, maximumAge: 4000, timeout: 20000 });
}
function locBack() { let h = null; try { h = JSON.parse(sessionStorage.getItem('laax-here')); } catch {} if (h && Date.now() - h[2] < 18e5) place(h[0], h[1], 0, 1); }

/* ---------- events ---------- */
function setPlay(v) { playing = v; if (S) { S.playing = v; S.touch(); } $('play').setAttribute('aria-label', v ? 'Pause' : 'Play the day'); $('play').innerHTML = `<svg class="fill" viewBox="0 0 24 24"><path d="${v ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'}"/></svg>`; if (!v) setTime(Math.round(mins / 5) * 5); }
function sunBar(v) { $('app').classList.toggle('sunny', !!v); $('sunb').setAttribute('aria-pressed', !!v); if (v && !lightOn) { lightOn = 1; setTime(mins); } if (!v && playing) setPlay(0); }
function choose(i) { tour = IDEAS[i]; const x = tour[2]; rf = { a: x[0][0], b: x.at(-1)[1], v: x.length > 1 && x[0][1] !== x.at(-1)[1] ? x[0][1] : '', max: Math.max(...x.map(l => l[2])) }; field = 'b'; $('q').blur(); plan(); }
function routeHere() {
  let n; if (sel.k === 'h') n = ski.huts[sel.i].name; else if (sel.k === 'k') { n = parks[sel.i].name; extra[n] = parks[sel.i].at; } else if (sel.k === 's') n = stations[sel.i].n; else if (sel.k === 'l') { n = 'Lift ' + ski.lifts[sel.i].name; extra[n] = ski.lifts[sel.i].p[0]; } else { const p = ski.pistes[sel.i]; n = p.n ? 'Piste ' + p.n : p.name; extra[n] = p.main[0]; }
  rf.b = n; rf.v = ''; tour = null; field = 'a'; if (loc.on) rf.a = HERE; else if (rf.a === n) rf.a = n === 'Flims' ? 'Laax Murschetg' : 'Flims'; plan();
}
function bind() {
  $('lay').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.l === layer) setDet(det === 'peek' ? 'half' : 'peek'); else setLayer(b.dataset.l); };
  $('flt').onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.f, only = show.filter(Boolean).length === 4; show = only ? show.map((_, j) => j === i) : show.map((v, j) => j === i ? !v : v); if (!show.some(Boolean)) show = [true, true, true, true]; $('flt').querySelectorAll('button').forEach((k, j) => k.setAttribute('aria-pressed', show[j])); if (S) { show.forEach((v, j) => { S.uShow.value[j] = +v; }); lt = 0; S.touch(); } explore(); };
  $('q').oninput = e => { q = e.target.value; $('qx').hidden = !q; explore(); if (det === 'peek') setDet(small() ? 'full' : 'half'); }; $('q').onfocus = () => setDet(small() ? 'full' : 'half'); $('q').onkeydown = e => { if (e.key === 'Enter') $('body').querySelector('.row')?.click(); };
  $('qx').onclick = () => { q = $('q').value = ''; $('qx').hidden = true; explore(); setDet(small() || layer === 'all' ? 'peek' : 'half'); }; $('rt').onclick = () => { tour = null; plan(); };
  $('panel').addEventListener('click', e => {
    const at = s => e.target.closest(s), a = at('[data-a]')?.dataset.a, r = at('[data-k]'), id = at('[data-id]'), m = at('[data-m]');
    if (r) pick(r.dataset.k[0], +r.dataset.k.slice(1)); else if (id) choose(+id.dataset.id); else if (m) { rf.max = +m.dataset.m; if (tour) tour = [tour[0], tour[1], tour[2].map(([x, y, , v]) => [x, y, rf.max, rf.max < 2 ? undefined : v])]; plan(); }
    else if (a === 'close') close(); else if (a === 'to') routeHere(); else if (a === 'ride') route ? rideRoute() : sel.k === 'p' ? ridePiste(ski.pistes[sel.i]) : rideLift(ski.lifts[sel.i]);
    else if (a === 'swap') { [rf.a, rf.b] = [rf.b, rf.a]; field = 'b'; tour = null; plan(); } else if (a === 'stop') { field = 'v'; rf.v = nearestHut(); tour = null; plan(); }
  });
  $('panel').addEventListener('change', e => { const f = e.target.dataset.f; if (f) { rf[f] = e.target.value; field = f === 'a' ? 'b' : f === 'v' && !rf.v ? 'b' : f; tour = null; plan(); } }); $('panel').addEventListener('focusin', e => { const f = e.target.dataset?.f; if (f && e.target.tagName === 'SELECT') { field = f; document.querySelectorAll('.leg').forEach(l => l.classList.toggle('on', l.contains(e.target))); } });
  $('info').onclick = about; $('dng').onclick = () => danger(); $('lensb').querySelector('.seg').onclick = e => { const b = e.target.closest('button'); if (b) { lens = +b.dataset.n; lensUi(); paint(); if (view === 'explore') explore(); } }; $('srt').onclick = e => { const b = e.target.closest('button'); if (b) { hsort = b.dataset.o; $('srt').querySelectorAll('button').forEach(x => x.setAttribute('aria-selected', x === b)); explore(); $('body').scrollTop = 0; } }; dragSheet(); bindDanger(); if (!S) return;
  $('time').oninput = e => { if (playing) setPlay(0); setTime(+e.target.value, false); live(); }; $('time').onchange = () => { if (view === 'explore') explore(); };
  $('date').onchange = e => { if (!e.target.value) return; date = new Date(e.target.value + 'T12:00'); setTime(mins); snowMap(); if (sel) { const d = det; pick(sel.k, sel.i, false); setDet(d); } else if (view === 'explore') explore(); };
  $('loc').onclick = locate; S.onFree = locUi; $('labels').addEventListener('click', e => { if (!loc.pick) return; const l = labels.find(l => l.e.contains(e.target)); if (l) { e.stopPropagation(); place(l.v.x, l.v.z, 0, 1); } }, true); setTimeout(locBack, 300); $('info').classList.add('full'); const quiet = () => setTimeout(() => $('info').classList.remove('full'), 9000); notice('ski-notice', 'A private, unofficial map', '<p>It is not made by LAAX and does not show what is open right now. Lift, hut and piste details come from public sources and can be wrong or out of date.</p><p>Always follow the signs, closures and patrol on the mountain, and check the <a href="https://www.laax.com/map?season=winter">official live map</a>.</p>', quiet, 1); if (!inC && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  $('play').onclick = () => setPlay(playing ? 0 : 1); $('sunb').onclick = () => sunBar(!$('app').classList.contains('sunny')); $('sx').onclick = () => sunBar(0); $('dim').onclick = () => S.tilt(); $('fit').onclick = () => S.home(); $('compass').onclick = () => S.rid ? (S.ra = 0, S.wake()) : S.north();
  $('hx').onclick = () => S.stopRide(); $('hq').onclick = () => pausing(S.rid?.pause ? 0 : 1); $('hk').onclick = () => S.skip(); $('rate').onclick = () => { const L = [1, 2, 4, .5]; S.rate = L[(L.indexOf(S.rate || 1) + 1) % 4]; $('rate').textContent = (S.rate === .5 ? '½' : S.rate) + '×'; $('rate').setAttribute('aria-label', `Speed ${S.rate}, tap to change`); };
  $('hp').onpointerdown = () => { drag = 1; }; $('hp').onpointerup = $('hp').onpointercancel = () => { drag = 0; }; $('hp').oninput = e => S.seek(e.target.value / 1000);
  for (const n of ['pointerdown', 'keydown', 'wheel', 'input']) document.addEventListener(n, () => S.touch(), { capture: true, passive: true }); document.addEventListener('visibilitychange', () => { if (!document.hidden) S.touch(); }); new ResizeObserver(() => layout()).observe($('app'));
  addEventListener('keydown', e => { const inp = /INPUT|SELECT/.test(e.target.tagName); if (S.rid && e.key === ' ' && !/BUTTON|INPUT|SELECT/.test(e.target.tagName)) { e.preventDefault(); pausing(S.rid.pause ? 0 : 1); } if (e.key === '/' && !inp && !S.rid) { e.preventDefault(); if (view !== 'explore') close(); $('q').focus(); } if (e.key === 'Escape') { if (S.rid) S.stopRide(); else if (view !== 'explore') close(); else { $('q').blur(); if (layer === 'all') { q = $('q').value = ''; $('qx').hidden = true; explore(); setDet('peek'); } } } });
  const cv = $('cv'), kinds = () => view === 'route' ? '' : { all: 'plh', p: 'p', l: 'l', h: 'h', f: 'f' }[layer]; let dn = null, hv = 0, tap = null, tapT = 0, fingers = 0, multi = 0;
  cv.addEventListener('pointerdown', e => { multi = ++fingers > 1 ? 1 : 0; clearTimeout(tapT); dn = [e.clientX, e.clientY, performance.now()]; $('tip').hidden = true; $('q').blur(); });
  cv.addEventListener('pointermove', e => { if (dn && small() && det !== 'peek' && !S.rid && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 12) setDet('peek'); if (dn && S.me?.follow && fingers < 2 && Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 12) { S.me.follow = 0; locUi(); } });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { fingers = Math.max(0, fingers - 1); });
  cv.addEventListener('pointerup', e => {
    if (!dn || S.rid || multi || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 6 || performance.now() - dn[2] > 500) { dn = null; return; } dn = null; const r = cv.getBoundingClientRect(), h = S.hit(e.clientX - r.left, e.clientY - r.top, e.pointerType !== 'mouse', kinds());
    const act = () => { if (loc.pick) { const p = S.K.hit(e.clientX, e.clientY); if (p && Math.abs(p.x) < 9400 && Math.abs(p.z) < 8400) place(p.x, p.z, 0, 1); } else if (h) pick(h.kind, h.i, false); else if (layer === 'f' && view !== 'route' && lens) { const p = S.K.hit(e.clientX, e.clientY); if (p && Math.abs(p.x) < 9400 && Math.abs(p.z) < 8400) probe(p.x, p.z); } else if (view === 'item' || view === 'about') close(); else if (small() && det !== 'peek') setDet('peek'); else if (!small() && view === 'explore' && layer === 'all' && !q) setDet('peek'); };
    if (e.pointerType === 'mouse') return act(); const now = performance.now(), x = e.clientX, y = e.clientY; if (tap && now - tap[0] < 320 && Math.hypot(x - tap[1], y - tap[2]) < 40) { tap = null; S.K.zoomBy(.42, x, y); return; } tap = [now, x, y]; tapT = setTimeout(act, 260);
  });
  cv.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || dn || S.rid || performance.now() - hv < 60) return; hv = performance.now(); const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, h = S.hit(x, y, 0, kinds()), t = $('tip'), u = h?.kind === 'p' ? h.i : -1; if (u !== S.uHover.value) { S.uHover.value = u; S.wake(60); } cv.style.cursor = h ? 'pointer' : 'grab'; t.hidden = !h; if (h) { t.textContent = h.kind === 'p' ? nm(ski.pistes[h.i]) : (h.kind === 'h' ? ski.huts : ski.lifts)[h.i].name; t.style.transform = `translate(${Math.min(x + 14, S.vw - t.offsetWidth - 8)}px,${y - 36}px)`; } });
  cv.addEventListener('pointerleave', () => { $('tip').hidden = true; S.uHover.value = -1; S.wake(60); }); cv.addEventListener('webglcontextlost', e => e.preventDefault());
  cv.addEventListener('keydown', e => { const k = { ArrowLeft: () => S.turn(-.25), ArrowRight: () => S.turn(.25), ArrowUp: () => S.zoom(.8), ArrowDown: () => S.zoom(1.25), '+': () => S.zoom(.7), '-': () => S.zoom(1.4) }[e.key]; if (k) { e.preventDefault(); k(); } });
}
const nearestHut = () => {                               // the open hut that costs the least extra time
  let best = null, bt = 1e9; for (const h of ski.huts) { if (!h.m || !hours(h) || h.name === rf.a || h.name === rf.b) continue; const x = R.find(P(rf.a), h.p, rf.max), y = x && R.find(h.p, P(rf.b), rf.max), t = y ? x.t + y.t : 1e9; if (t < bt) { bt = t; best = h.name; } } return best || 'Capalari'; };
const hot = window.claude?.hot; hot?.ready ? hot.ready(boot) : boot(hot?.data ?? {});
