// Track: a centre-line spline with arc-length sampling. Racers live in track space
// (s = distance along, d = lateral offset), which keeps physics simple and robust.
import * as THREE from 'three';
import { clamp, rng } from './util.js';
import { PALETTE } from './world.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Track {
  /**
   * @param {THREE.Vector3[]} pts control points
   * @param {object} o { closed, width, profile: 'snow'|'channel'|'ice', radius (channel), shoulder }
   */
  constructor(pts, o = {}) {
    this.closed = !!o.closed;
    this.width = o.width || 14;
    this.profile = o.profile || 'snow';
    this.radius = o.radius || 4; // channel radius
    this.shoulder = o.shoulder ?? 40;
    this.curve = new THREE.CatmullRomCurve3(pts, this.closed, 'centripetal');
    this.length = this.curve.getLength();
    this.step = 1;
    this.n = Math.max(8, Math.ceil(this.length / this.step));
    this.step = this.length / this.n;
    const sp = this.curve.getSpacedPoints(this.n);
    if (this.closed) sp.pop();
    const n = sp.length;
    this.pos = sp;
    this.tan = [];
    this.right = [];
    this.up = [];
    this.curv = [];
    this.heading = [];
    for (let i = 0; i < n; i++) {
      const a = sp[this.closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      const b = sp[this.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const t = b.clone().sub(a).normalize();
      this.tan.push(t);
      const r = new THREE.Vector3().crossVectors(t, UP).normalize();
      this.right.push(r);
      this.up.push(new THREE.Vector3().crossVectors(r, t).normalize());
      this.heading.push(Math.atan2(t.x, t.z));
    }
    for (let i = 0; i < n; i++) {
      const i0 = this.closed ? (i - 2 + n) % n : Math.max(0, i - 2);
      const i1 = this.closed ? (i + 2) % n : Math.min(n - 1, i + 2);
      let dh = this.heading[i1] - this.heading[i0];
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const ds = (this.closed ? 4 : i1 - i0) * this.step || 1;
      this.curv.push(dh / ds);
    }
    // smooth curvature
    const c2 = this.curv.slice();
    for (let i = 0; i < n; i++) {
      let s = 0, k = 0;
      for (let j = -3; j <= 3; j++) {
        const idx = this.closed ? (i + j + n) % n : clamp(i + j, 0, n - 1);
        s += c2[idx];
        k++;
      }
      this.curv[i] = s / k;
    }
    this.count = n;
    this._v = new THREE.Vector3();
  }

  wrap(s) {
    if (!this.closed) return clamp(s, 0, this.length - 0.001);
    s %= this.length;
    return s < 0 ? s + this.length : s;
  }

  // Interpolated frame at distance s.
  frame(s, out = {}) {
    s = this.wrap(s);
    const f = s / this.step;
    const n = this.count;
    let i = Math.floor(f);
    const t = f - i;
    i = Math.min(i, n - 1);
    const j = this.closed ? (i + 1) % n : Math.min(i + 1, n - 1);
    out.pos = (out.pos || new THREE.Vector3()).lerpVectors(this.pos[i], this.pos[j], t);
    out.tan = (out.tan || new THREE.Vector3()).lerpVectors(this.tan[i], this.tan[j], t).normalize();
    out.right = (out.right || new THREE.Vector3()).lerpVectors(this.right[i], this.right[j], t).normalize();
    out.up = (out.up || new THREE.Vector3()).lerpVectors(this.up[i], this.up[j], t).normalize();
    out.curv = this.curv[i] * (1 - t) + this.curv[j] * t;
    out.slope = out.tan.y; // negative = downhill
    return out;
  }

  // Surface height offset and normal tilt for lateral position d.
  lateral(d) {
    if (this.profile === 'channel') {
      const th = d / this.radius;
      return { x: this.radius * Math.sin(th), y: this.radius * (1 - Math.cos(th)), th };
    }
    const hw = this.width / 2;
    const over = Math.abs(d) - hw;
    return { x: d, y: over > 0 ? over * 0.25 : 0, th: 0 };
  }

  // World position for (s, d, h above surface). Returns {p, up, tan, right}
  place(s, d, h = 0, out = {}) {
    const fr = this.frame(s, out);
    const L = this.lateral(d);
    const p = (out.p || new THREE.Vector3()).copy(fr.pos).addScaledVector(fr.right, L.x).addScaledVector(fr.up, L.y);
    // surface normal (channel walls tilt the rider)
    const n = (out.n || new THREE.Vector3()).copy(fr.up).multiplyScalar(Math.cos(L.th)).addScaledVector(fr.right, -Math.sin(L.th));
    p.addScaledVector(n, h);
    out.p = p;
    out.n = n;
    out.th = L.th;
    return out;
  }

  // World point on the visible ground (racing surface, banks or channel walls) at (s, d).
  groundPoint(s, d) {
    const fr = this.frame(s);
    const hw = this.width / 2;
    let x, y;
    if (this.profile === 'channel' && Math.abs(d) > hw) {
      const R0 = this.radius, th = Math.sign(d) * (hw / R0);
      const o = Math.abs(d) - hw;
      const sh = this.shoulder;
      // same wall profile as buildMesh: 0.6 at the lip, 1.5 at +6 m, 4 at the shoulder
      const extra = o < 0.5 ? 0.6 * (o / 0.5) : o < 6 ? 0.6 + (0.9 * (o - 0.5)) / 5.5 : 1.5 + (2.5 * Math.min(o - 6, sh - 6)) / Math.max(1, sh - 6);
      x = R0 * Math.sin(th) + o * Math.sign(d) * 0.9;
      y = R0 * (1 - Math.cos(th)) + extra;
    } else {
      const L = this.lateral(d);
      x = L.x;
      y = L.y;
    }
    return fr.pos.clone().addScaledVector(fr.right, x).addScaledVector(fr.up, y);
  }

  // Build the visual mesh.
  buildMesh(opts = {}) {
    const group = new THREE.Group();
    const cols = [];
    const hw = this.width / 2;
    const sh = opts.shoulder ?? this.shoulder;
    const surf = new THREE.Color(this.profile === 'snow' ? 0xe9f1fb : PALETTE.ice);
    const surf2 = new THREE.Color(this.profile === 'snow' ? 0xdde9f7 : 0xa8dcff);
    const snow = new THREE.Color(PALETTE.snow);
    const edge = new THREE.Color(opts.edgeColor ?? 0x2f80ed);
    // column definition: [lateral d, extra y, color]
    if (this.profile === 'channel') {
      const R = this.radius, thMax = hw / R;
      cols.push([-hw - sh, 4, snow, true]);
      cols.push([-hw - 6, 1.5, snow, true]);
      cols.push([-hw - 0.5, 0.6, edge, true, -thMax]);
      for (let k = 0; k <= 16; k++) {
        const d = -hw + (k / 16) * 2 * hw;
        cols.push([d, 0, k % 2 ? surf : surf2]);
      }
      cols.push([hw + 0.5, 0.6, edge, true, thMax]);
      cols.push([hw + 6, 1.5, snow, true]);
      cols.push([hw + sh, 4, snow, true]);
    } else {
      cols.push([-hw - sh, 0, snow]);
      cols.push([-hw - 3, 0, snow]);
      cols.push([-hw, 0, edge]);
      cols.push([-hw + 0.3, 0, surf]);
      cols.push([0, 0, surf2]);
      cols.push([hw - 0.3, 0, surf]);
      cols.push([hw, 0, edge]);
      cols.push([hw + 3, 0, snow]);
      cols.push([hw + sh, 0, snow]);
    }
    const n = this.count;
    const rows = this.closed ? n + 1 : n;
    const M = cols.length;
    const positions = new Float32Array(rows * M * 3);
    const colors = new Float32Array(rows * M * 3);
    const v = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const i = r % n;
      const P = this.pos[i], R = this.right[i], U = this.up[i];
      const k = Math.abs(this.curv[i]);
      const maxSide = k > 0.001 ? 0.85 / k : 1e9;
      const inner = this.curv[i] > 0 ? -1 : 1; // turning left => inner side is left (-d)
      for (let c = 0; c < M; c++) {
        let [d, extra, col, wall, thFix] = cols[c];
        // stop shoulders folding on tight inside corners
        if (Math.sign(d) === inner && Math.abs(d) > hw) d = Math.sign(d) * Math.min(Math.abs(d), Math.max(hw + 1, maxSide));
        let x, y;
        if (this.profile === 'channel') {
          if (wall) {
            const R0 = this.radius;
            const th = thFix ?? Math.sign(d) * (hw / R0);
            x = R0 * Math.sin(th) + (Math.abs(d) - hw) * Math.sign(d) * 0.9;
            y = R0 * (1 - Math.cos(th)) + extra;
          } else {
            const L = this.lateral(d);
            x = L.x;
            y = L.y;
          }
        } else {
          const L = this.lateral(d);
          x = L.x;
          y = L.y + extra;
        }
        v.copy(P).addScaledVector(R, x).addScaledVector(U, y);
        const o = (r * M + c) * 3;
        positions[o] = v.x;
        positions[o + 1] = v.y;
        positions[o + 2] = v.z;
        // stripes every 10m on the racing surface for speed feeling
        let cc = col;
        if (!wall && Math.abs(d) < hw - 0.2 && Math.floor((i * this.step) / 10) % 2 === 0) cc = surf2;
        colors[o] = cc.r;
        colors[o + 1] = cc.g;
        colors[o + 2] = cc.b;
      }
    }
    const idx = [];
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < M - 1; c++) {
        const a = r * M + c, b = a + 1, cI = a + M, dI = cI + 1;
        idx.push(a, cI, b, b, cI, dI);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);

    if (this.profile === 'snow' && opts.nets !== false) group.add(this.buildNets());
    return group;
  }

  // Orange safety nets along both edges.
  buildNets() {
    const hw = this.width / 2 + 2.5;
    const pts = [];
    const n = this.count;
    const rows = this.closed ? n + 1 : n;
    for (const side of [-1, 1]) {
      for (let r = 0; r < rows; r++) {
        const i = r % n;
        const base = this.pos[i].clone().addScaledVector(this.right[i], side * hw).addScaledVector(this.up[i], 0.5);
        pts.push(base);
      }
    }
    const positions = new Float32Array(rows * 2 * 2 * 3);
    let o = 0;
    const idx = [];
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      for (let r = 0; r < rows; r++) {
        const b = pts[sIdx * rows + r];
        positions.set([b.x, b.y, b.z, b.x, b.y + 1.3, b.z], o);
        o += 6;
        if (r < rows - 1) {
          const a = (sIdx * rows + r) * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ color: PALETTE.orange, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    );
    return m;
  }

  // Positions for trees beside the track.
  treeSpots(seed = 5, every = 9, minOff = 14, maxOff = 45) {
    const r = rng(seed);
    const out = [];
    const hw = this.width / 2;
    for (let s = 0; s < this.length; s += every) {
      for (const side of [-1, 1]) {
        if (r() < 0.35) continue;
        const f = this.frame(s);
        const off = hw + r.range(minOff, maxOff);
        if (Math.abs(f.curv) > 0.001 && off > 0.8 / Math.abs(f.curv) && Math.sign(f.curv) === -side) continue;
        const L = this.lateral(side * off);
        const extra = this.profile === 'channel' ? 3 : 0;
        out.push(f.pos.clone().addScaledVector(f.right, side * off).addScaledVector(f.up, (this.profile === 'channel' ? (off - hw) * 0.12 + 1.5 : L.y) + extra * 0));
      }
    }
    return out;
  }
}

// Procedural downhill path: random heading walk with a slope profile.
export function makeDownhillPath({ seed = 1, length = 900, seg = 30, slope = 0.25, turn = 0.6, start = new THREE.Vector3(), slopeFn = null }) {
  const r = rng(seed);
  const pts = [start.clone()];
  let h = 0, p = start.clone();
  const n = Math.ceil(length / seg);
  for (let i = 0; i < n; i++) {
    h += r.range(-turn, turn);
    h = clamp(h, -1.1, 1.1); // keep roughly heading +Z
    const sl = slopeFn ? slopeFn(i / n, r) : slope;
    p = p.clone().add(new THREE.Vector3(Math.sin(h) * seg, -sl * seg, Math.cos(h) * seg));
    pts.push(p);
  }
  return pts;
}

// Stadium oval (two straights + two semicircles) in XZ plane.
export function makeOval(straight = 60, radius = 25, y = 0) {
  const pts = [];
  const N = 16;
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector3(radius, y, -straight / 2 + (straight * i) / N));
  for (let i = 1; i < N; i++) {
    const a = (i / N) * Math.PI;
    pts.push(new THREE.Vector3(radius * Math.cos(a), y, straight / 2 + radius * Math.sin(a)));
  }
  for (let i = 0; i <= N; i++) pts.push(new THREE.Vector3(-radius, y, straight / 2 - (straight * i) / N));
  for (let i = 1; i < N; i++) {
    const a = (i / N) * Math.PI;
    pts.push(new THREE.Vector3(-radius * Math.cos(a), y, -straight / 2 - radius * Math.sin(a)));
  }
  return pts;
}
