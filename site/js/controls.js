// Map gestures: every move is anchored to the point of the mountain under the fingers or the cursor.
import * as THREE from 'three';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), UP = new THREE.Vector3(0, 1, 0);
export class Controls {
  constructor(cam, el, terrain, VE, box, onStart, wake) {
    Object.assign(this, { cam, el, T: terrain, VE, box, onStart, wake }); this.target = new THREE.Vector3(); this.enabled = true; this.minDistance = 40; this.maxDistance = 21000;
    this.P = new Map(); this.v = new THREE.Vector3(); this.zoomLeft = 0; this.changed = true; this.ray = new THREE.Ray();
    const on = (n, f, o) => el.addEventListener(n, f, o);
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.move(e)); on('pointerup', e => this.up(e)); on('pointercancel', e => this.up(e)); on('wheel', e => this.wheel(e), { passive: false }); on('contextmenu', e => e.preventDefault());
    for (const n of ['touchstart', 'touchmove', 'gesturestart', 'gesturechange']) on(n, e => e.cancelable && e.preventDefault(), { passive: false });
  }
  /* what is under this pixel? */
  cast(x, y) {
    const r = this.el.getBoundingClientRect(), n = new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); this.cam.updateMatrixWorld();
    const o = this.cam.position, d = new THREE.Vector3(n.x, n.y, .5).unproject(this.cam).sub(o).normalize(); return this.ray.set(o, d);
  }
  hit(x, y) { const r = this.cast(x, y); return this.march(r.origin, r.direction); }
  march(o, d) {
    let t = 0, a = 0; const g = t => o.y + d.y * t - this.T.at(o.x + d.x * t, o.z + d.z * t) * this.VE;
    for (let i = 0; i < 260; i++) { const h = g(t); if (h < 0) { let lo = a, hi = t; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; g(m) < 0 ? hi = m : lo = m; } return new THREE.Vector3().copy(d).multiplyScalar(hi).add(o); } a = t; t += Math.max(6, h * .55 + t * .004); if (t > 45000 || (d.y > 0 && o.y + d.y * t > 4400)) break; } return null;
  }
  /* anchor: the terrain point, or a sensible stand-in when the finger is on the sky or near the horizon */
  anchor(x, y) {
    const d = this.dist(), p = this.hit(x, y); if (p && p.distanceTo(this.cam.position) < d * 3 + 400) return p;
    const r = this.cast(x, y), q = r.direction.clone().multiplyScalar(d * 1.2).add(this.cam.position); q.y = this.target.y; return q;
  }
  dist() { return this.cam.position.distanceTo(this.target); }
  settle() {                                            // the centre of the view becomes the new target, direction unchanged
    const d = this.target.clone().sub(this.cam.position).normalize(), p = this.march(this.cam.position, d); if (p && p.distanceTo(this.cam.position) < 24000) this.target.copy(p);
  }
  shift(dx, dz) { this.cam.position.x += dx; this.cam.position.z += dz; this.target.x += dx; this.target.z += dz; this.changed = true; }
  panTo(P, x, y) {                                      // slide so that P sits under the pixel again
    const r = this.cast(x, y), o = r.origin, d = r.direction, h = o.y - P.y; let q; const lim = this.dist() * 3 + 400;
    if (d.y < -.03 && h > 0 && h / -d.y < lim * 1.6) q = d.clone().multiplyScalar(h / -d.y).add(o); else return false;
    const m = Math.hypot(P.x - q.x, P.z - q.z), k = Math.min(1, lim * .5 / (m || 1)); this.shift((P.x - q.x) * k, (P.z - q.z) * k); this.cam.updateMatrixWorld(); return true;
  }
  zoomAt(P, s) {
    const p = this.cam.position, d = p.distanceTo(P); s = clamp(s, this.minDistance / d, this.maxDistance / d); if (s > 1 && this.dist() * s > this.maxDistance) s = Math.max(1, this.maxDistance / this.dist());
    const np = p.clone().sub(P).multiplyScalar(s).add(P); if (s < 1 && np.y < this.T.at(np.x, np.z) * this.VE + 12) return; p.copy(np); this.target.sub(P).multiplyScalar(s).add(P); this.changed = true;
  }
  turnAt(P, a) { for (const v of [this.cam.position, this.target]) v.sub(P).applyAxisAngle(UP, a).add(P); this.cam.lookAt(this.target); this.changed = true; }
  tiltAt(P, a) {                                        // a > 0 looks more from above
    const d = this.target.clone().sub(this.cam.position), e = Math.atan2(-d.y, Math.hypot(d.x, d.z)), n = clamp(e + a, .07, 1.5) - e; if (!n) return; const ax = new THREE.Vector3().crossVectors(d, UP).normalize();
    const np = this.cam.position.clone().sub(P).applyAxisAngle(ax, -n).add(P); if (n < 0 && np.y < this.T.at(np.x, np.z) * this.VE + 12) return; this.cam.position.copy(np); this.target.sub(P).applyAxisAngle(ax, -n).add(P); this.cam.lookAt(this.target); this.changed = true;
  }
  down(e) {
    if (!this.enabled) { this.P.clear(); return; } this.onStart(); this.v.set(0, 0, 0); this.zoomLeft = 0; try { this.el.setPointerCapture(e.pointerId); } catch {}
    this.P.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.settle(); this.begin(e);
  }
  begin(e) {
    const L = [...this.P.values()]; this.g = null; if (L.length === 1) { const turn = e && e.pointerType === 'mouse' && (e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey || e.metaKey); this.g = { n: 1, turn, x: L[0].x, y: L[0].y, A: this.anchor(L[0].x, L[0].y), t: performance.now() }; }
    else if (L.length >= 2) { const [a, b] = L, m = [(a.x + b.x) / 2, (a.y + b.y) / 2]; this.g = { n: 2, mode: null, m, m0: m, a0: { ...a }, b0: { ...b }, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1, ang: Math.atan2(b.y - a.y, b.x - a.x), sum: 0, spin: false, A: this.anchor(...m) }; this.g.gap0 = this.g.gap; }
  }
  move(e) {
    const p = this.P.get(e.pointerId); if (!this.enabled || !p || !this.g) return; p.x = e.clientX; p.y = e.clientY; const g = this.g; this.wake();
    if (g.n === 1) {
      const dx = p.x - g.x, dy = p.y - g.y, t = performance.now(), dt = Math.max(8, t - g.t); g.x = p.x; g.y = p.y; g.t = t;
      if (g.turn) { this.turnAt(g.A, -dx * .0055); this.tiltAt(g.A, dy * .004); return; }
      const o = this.cam.position.clone(); if (!this.panTo(g.A, p.x, p.y)) { const k = this.dist() / this.el.clientHeight * 1.1, f = this.target.clone().sub(this.cam.position); f.y = 0; f.normalize(); this.shift(f.z * dx * k + f.x * dy * k, -f.x * dx * k + f.z * dy * k); g.A = this.anchor(p.x, p.y); }
      const w = this.cam.position.clone().sub(o).divideScalar(dt); this.v.lerp(w, .45); return;
    }
    const [a, b] = [...this.P.values()], m = [(a.x + b.x) / 2, (a.y + b.y) / 2], gap = Math.hypot(a.x - b.x, a.y - b.y) || 1, ang = Math.atan2(b.y - a.y, b.x - a.x); let da = ang - g.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (!g.mode) {                                      // both fingers up or down together = tilt, anything else = move, zoom, turn
      const ya = a.y - g.a0.y, yb = b.y - g.b0.y, xa = a.x - g.a0.x, xb = b.x - g.b0.x, far = Math.max(Math.hypot(xa, ya), Math.hypot(xb, yb)); if (far < 9) return;
      const same = ya * yb > 0 && Math.min(Math.abs(ya), Math.abs(yb)) > 3 && Math.abs(ya) > Math.abs(xa) * 1.3 && Math.abs(yb) > Math.abs(xb) * 1.3 && Math.abs(gap / g.gap0 - 1) < .12;
      if (!same && far < 16 && ya * yb > 0) return; g.mode = same ? 'tilt' : 'free';
    }
    if (g.mode === 'tilt') this.tiltAt(g.A, (m[1] - g.m[1]) * .0052);
    else {
      this.panTo(g.A, ...m); this.zoomAt(g.A, g.gap / gap); g.sum += da;
      if (!g.spin && Math.abs(g.sum) > (Math.abs(gap / g.gap0 - 1) > .3 ? .24 : .11)) g.spin = true; if (g.spin) this.turnAt(g.A, da);
    }
    g.m = m; g.gap = gap; g.ang = ang;
  }
  up(e) {
    if (!this.P.delete(e.pointerId) || !this.enabled) return; const g = this.g, n = this.P.size; if (g?.n === 1 && !g.turn && performance.now() - g.t > 60) this.v.set(0, 0, 0); if (g?.n === 2 || g?.turn) this.v.set(0, 0, 0);
    this.settle(); if (n) this.begin(); else this.g = null; this.changed = true; this.wake();
  }
  wheel(e) { e.preventDefault(); if (!this.enabled) return; this.onStart(); this.v.set(0, 0, 0); const k = e.ctrlKey ? .011 : e.deltaMode ? .05 : .0016; this.zoomLeft = clamp(this.zoomLeft + e.deltaY * k, -1.6, 1.6); this.zA = this.anchor(e.clientX, e.clientY); this.wake(); }
  zoomBy(f, x, y) { this.onStart(); this.zA = this.anchor(x, y); this.zoomLeft = Math.log(f); this.wake(); }
  update(dt = .016) {
    if (!this.enabled) return false; let c = this.changed; this.changed = false;
    if (this.zoomLeft) { const s = Math.abs(this.zoomLeft) < .004 ? this.zoomLeft : this.zoomLeft * (1 - Math.exp(-dt * 13)); this.zoomLeft -= s; this.zoomAt(this.zA, Math.exp(s)); if (!this.zoomLeft) this.settle(); c = true; }
    if (!this.P.size && this.v.lengthSq() > 0) { this.shift(this.v.x * dt * 1000, this.v.z * dt * 1000); this.v.multiplyScalar(Math.exp(-dt * 5.2)); if (this.v.length() * 1000 < this.dist() * .012) { this.v.set(0, 0, 0); this.settle(); } c = true; }
    const t = this.target, b = this.box, cx = clamp(t.x, b[0], b[1]) - t.x, cz = clamp(t.z, b[2], b[3]) - t.z; if (cx || cz) { this.shift(cx, cz); this.v.set(0, 0, 0); c = true; }
    const p = this.cam.position, f = this.T.at(p.x, p.z) * this.VE + 10; if (Math.abs(p.x) < 9500 && Math.abs(p.z) < 8500 && p.y < f) { t.y += f - p.y; p.y = f; c = true; }
    this.cam.lookAt(t); return c;
  }
}
