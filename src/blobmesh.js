// One-piece "jelly bean" body mesh, generated procedurally and skinned to a small skeleton.
//
// The body is a signed distance field (bean torso+head, stubby arms/legs, round hands/feet)
// whose limbs are smoothly welded onto the bean, polygonised with surface nets into a single
// seamless surface – like a sphere sculpted and rigged in Blender, but built at load time so
// there are no model files. Skin weights come from which SDF part each vertex belongs to.
import * as THREE from 'three';

// ---- rig layout (body-local bind pose) -------------------------------------
export const RIG = {
  torsoY: 0.95, // torso bone (in body)
  headY: 0.55, // head bone (in torso) -> world 1.5
  shoulder: [0.4, 0.5], // arm bones (in torso): x = ±0.40, y -> world 1.45
  armBind: 0.45, // A-pose spread used while binding (rad)
  armLen: 0.62, // shoulder -> hand
  hip: [0.2, 0.82], // leg bones (in body)
  legLen: 0.8, // hip -> foot
  hatY: 0.22, // hat centre (in head) -> world 1.72
};
// bone order used by skinIndex
export const BONES = ['body', 'torso', 'head', 'armL', 'armR', 'legL', 'legR'];

// ---- SDF helpers ------------------------------------------------------------
function segDist(px, py, pz, a, b) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const L2 = bax * bax + bay * bay + baz * baz;
  const h = L2 > 1e-9 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / L2)) : 0;
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return [Math.sqrt(dx * dx + dy * dy + dz * dz), h];
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

// Parts: segment a->b with radius ra->rb, the bone it drives, and its colour region.
function makeParts() {
  const W = RIG.torsoY + RIG.shoulder[1];
  const parts = [
    { a: [0, 0.95, 0], b: [0, 1.6, 0], ra: 0.47, rb: 0.42, zs: 0.9, kind: 'bean' },
  ];
  for (const sx of [-1, 1]) {
    const s = [sx * RIG.shoulder[0], W, 0];
    const d = [sx * Math.sin(RIG.armBind), -Math.cos(RIG.armBind), 0];
    const at = (t) => [s[0] + d[0] * t, s[1] + d[1] * t, s[2] + d[2] * t];
    const arm = sx < 0 ? 'armL' : 'armR';
    const leg = sx < 0 ? 'legL' : 'legR';
    parts.push({ a: at(0), b: at(0.5), ra: 0.12, rb: 0.125, bone: arm, kind: 'arm' });
    parts.push({ a: at(RIG.armLen), b: at(RIG.armLen), ra: 0.155, rb: 0.155, bone: arm, kind: 'hand' });
    const hx = sx * RIG.hip[0];
    parts.push({ a: [hx, 0.75, 0], b: [hx, 0.2, 0], ra: 0.17, rb: 0.16, bone: leg, kind: 'leg' });
    parts.push({ a: [hx, 0.13, -0.03], b: [hx, 0.13, 0.13], ra: 0.13, rb: 0.13, bone: leg, kind: 'foot' });
  }
  return parts;
}

function partDist(p, x, y, z) {
  const zz = p.zs ? z / p.zs : z; // bean is slightly flattened front-to-back
  const [d, h] = segDist(x, y, zz, p.a, p.b);
  return d - (p.ra + (p.rb - p.ra) * h);
}

// Whole-body SDF: each limb is welded onto the bean, limbs don't weld to each other.
function sdf(parts, x, y, z) {
  const bean = partDist(parts[0], x, y, z);
  let f = Infinity;
  for (let i = 1; i < parts.length; i++) {
    const k = parts[i].kind === 'foot' ? 0.06 : parts[i].kind === 'hand' ? 0.07 : 0.12;
    const kind = parts[i].kind;
    // hands/feet weld to their own limb, limbs weld to the bean
    const base = kind === 'hand' || kind === 'foot' ? smin(bean, partDist(parts[i - 1], x, y, z), 0.12) : bean;
    f = Math.min(f, smin(base, partDist(parts[i], x, y, z), k));
  }
  return f;
}

// ---- surface nets --------------------------------------------------------------
function polygonise(f, box, step) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / step) + 1, ny = Math.ceil((y1 - y0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1;
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[idx(i, j, k)] = f(x0 + i * step, y0 + j * step, z0 + k * step);
  const vmap = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const corners = [];
  for (let c = 0; c < 8; c++) corners.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edges = [];
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) {
    const d = (a ^ b);
    if (d === 1 || d === 2 || d === 4) edges.push([a, b]);
  }
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        const v = [];
        for (let c = 0; c < 8; c++) {
          const [ci, cj, ck] = corners[c];
          const s = val[idx(i + ci, j + cj, k + ck)];
          v.push(s);
          if (s < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of edges) {
          if ((v[a] < 0) === (v[b] < 0)) continue;
          const t = v[a] / (v[a] - v[b]);
          const A = corners[a], B = corners[b];
          sx += A[0] + (B[0] - A[0]) * t;
          sy += A[1] + (B[1] - A[1]) * t;
          sz += A[2] + (B[2] - A[2]) * t;
          n++;
        }
        vmap[idx(i, j, k)] = pos.length / 3;
        pos.push(x0 + (i + sx / n) * step, y0 + (j + sy / n) * step, z0 + (k + sz / n) * step);
      }
  // quads across every sign-changing grid edge
  const tri = [];
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    tri.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s0 = val[idx(i, j, k)] < 0;
        if (s0 !== val[idx(i + 1, j, k)] < 0) quad(vmap[idx(i, j - 1, k - 1)], vmap[idx(i, j, k - 1)], vmap[idx(i, j, k)], vmap[idx(i, j - 1, k)]);
        if (s0 !== val[idx(i, j + 1, k)] < 0) quad(vmap[idx(i - 1, j, k - 1)], vmap[idx(i, j, k - 1)], vmap[idx(i, j, k)], vmap[idx(i - 1, j, k)]);
        if (s0 !== val[idx(i, j, k + 1)] < 0) quad(vmap[idx(i - 1, j - 1, k)], vmap[idx(i, j - 1, k)], vmap[idx(i, j, k)], vmap[idx(i - 1, j, k)]);
      }
  return { pos, tri };
}

// ---- build ---------------------------------------------------------------------
let base = null;
function buildBase() {
  const parts = makeParts();
  const f = (x, y, z) => sdf(parts, x, y, z);
  const { pos, tri } = polygonise(f, [-1.0, -0.1, -0.6, 1.0, 2.15, 0.6], 0.032);
  const nV = pos.length / 3;
  const normals = new Float32Array(nV * 3);
  const e = 0.004;
  for (let v = 0; v < nV; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    normals[v * 3] = gx / l;
    normals[v * 3 + 1] = gy / l;
    normals[v * 3 + 2] = gz / l;
  }
  // make every triangle face outwards (along the SDF gradient)
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * normals[a * 3] + cy * normals[a * 3 + 1] + cz * normals[a * 3 + 2] < 0) {
      tri[t + 1] = c;
      tri[t + 2] = b;
    }
  }
  // skin weights + colour region per vertex
  const skinIndex = new Uint16Array(nV * 4);
  const skinWeight = new Float32Array(nV * 4);
  const region = new Uint8Array(nV); // 0 jacket, 1 pants, 2 boots, 3 mitten (dominant part)
  const mix = new Float32Array(nV * 2); // soft masks on the bean: [pants, belt]
  const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
  const ss = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let v = 0; v < nV; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const w = new Float32Array(BONES.length);
    const d = parts.map((p) => partDist(p, x, y, z));
    const dmin = Math.min(...d);
    let best = 0;
    parts.forEach((p, i) => {
      const k = Math.exp(-(d[i] - dmin) / 0.035);
      if (d[i] === dmin) best = i;
      if (p.kind === 'bean') {
        const tH = ss(1.15, 1.35, y), tT = ss(0.78, 1.08, y);
        w[B.head] += k * tH;
        w[B.torso] += k * tT * (1 - tH);
        w[B.body] += k * (1 - tT);
      } else w[B[p.bone]] += k;
    });
    const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4);
    const sum = order.reduce((s, i) => s + w[i], 0) || 1;
    order.forEach((bi, j) => {
      skinIndex[v * 4 + j] = bi;
      skinWeight[v * 4 + j] = w[bi] / sum;
    });
    const kind = parts[best].kind;
    let r = 0;
    if (kind === 'leg') r = 1;
    else if (kind === 'foot') r = 2;
    else if (kind === 'hand') r = 3;
    else if (kind === 'bean') {
      mix[v * 2] = 1 - ss(0.74, 0.8, y);
      mix[v * 2 + 1] = ss(0.83, 0.86, y) * (1 - ss(0.93, 0.96, y));
    }
    region[v] = r;
  }
  base = { pos: new Float32Array(pos), normals, tri, skinIndex, skinWeight, region, mix, f };
  return base;
}

// Front surface depth of the body at (x, y) in bind pose – used to stick the face on.
export function surfaceZ(x, y) {
  const b = base || buildBase();
  let z = 0.7;
  while (z > 0 && b.f(x, y, z) > 0) z -= 0.01;
  let lo = z, hi = z + 0.01; // refine: f(lo) <= 0 < f(hi)
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (b.f(x, y, m) > 0) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

const geoCache = new Map();
// Per-player geometry (same shape, player's colours baked into vertex colours).
export function bodyGeometry(id, colors) {
  if (geoCache.has(id)) return geoCache.get(id);
  const b = base || buildBase();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.normals, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(b.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(b.skinWeight, 4));
  const col = new Float32Array(b.region.length * 3);
  const pal = [colors.jacket, colors.pants, colors.boots, colors.mitten].map((c) => new THREE.Color(c));
  const belt = new THREE.Color(colors.belt);
  const c = new THREE.Color();
  for (let v = 0; v < b.region.length; v++) {
    c.copy(pal[b.region[v]]);
    if (b.region[v] === 0) c.lerp(pal[1], b.mix[v * 2]).lerp(belt, b.mix[v * 2 + 1]);
    col[v * 3] = c.r;
    col[v * 3 + 1] = c.g;
    col[v * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(b.tri);
  g.userData.shared = true;
  geoCache.set(id, g);
  return g;
}

// Face opening of the onesie: a smooth-edged skin plate hugging the bean's front.
// Coordinates are body-space bind pose; caller offsets by the head bone height.
let faceGeo = null;
export function faceGeometry() {
  if (faceGeo) return faceGeo;
  const RINGS = 10, SEG = 36, AX = 0.27, AY = 0.21, CY = 1.47;
  const pos = [0, CY, surfaceZ(0, CY) + 0.006];
  const idx = [];
  for (let r = 1; r <= RINGS; r++) {
    const t = r / RINGS;
    for (let k = 0; k < SEG; k++) {
      const a = (k / SEG) * Math.PI * 2;
      const x = Math.cos(a) * AX * t, y = CY + Math.sin(a) * AY * t;
      pos.push(x, y, surfaceZ(x, y) + 0.006);
    }
  }
  const ring = (r, k) => 1 + (r - 1) * SEG + (k % SEG);
  for (let k = 0; k < SEG; k++) idx.push(0, ring(1, k), ring(1, k + 1));
  for (let r = 1; r < RINGS; r++)
    for (let k = 0; k < SEG; k++) idx.push(ring(r, k), ring(r + 1, k), ring(r + 1, k + 1), ring(r, k), ring(r + 1, k + 1), ring(r, k + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.shared = true;
  faceGeo = g;
  return g;
}
