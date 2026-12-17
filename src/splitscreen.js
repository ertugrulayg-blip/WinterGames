// Dynamic split-screen.
// Players that are close together share one camera; a player who drifts away gets their own
// view. 1..4 views, with hysteresis so the screen doesn't flicker, and smooth rect/camera blending.
import * as THREE from 'three';
import { damp, lerp, clamp } from './util.js';

const LAYOUTS = {
  1: [[0, 0, 1, 1]],
  2: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]],
  3: [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  4: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
}; // [x, y, w, h] in top-left normalized space

export class SplitScreen {
  constructor(renderer) {
    this.renderer = renderer;
    this.views = []; // {key, members:[ids], cam, rect:[x,y,w,h], target:[...], look:Vector3}
    this.groupsOf = new Map(); // id -> group key (previous frame)
    this.changedT = 0;
  }

  reset() {
    this.views = [];
    this.groupsOf.clear();
  }

  // ents: array of {id, pos:Vector3, fwd:Vector3, active?}
  // sport: provides splitDist, cameraHint(ents, view), viewOrder(ent)
  update(dt, ents, sport) {
    const T = sport.splitDist ?? 22;
    const act = ents.filter((e) => e.active !== false);
    if (!act.length) return;
    // union-find with hysteresis
    const parent = new Map(act.map((e) => [e.id, e.id]));
    const find = (x) => (parent.get(x) === x ? x : find(parent.get(x)));
    const forceOne = sport.forceSingleView;
    for (let i = 0; i < act.length; i++) {
      for (let j = i + 1; j < act.length; j++) {
        const a = act[i], b = act[j];
        const same = this.groupsOf.get(a.id) !== undefined && this.groupsOf.get(a.id) === this.groupsOf.get(b.id);
        const lim = same ? T * 1.15 : T * 0.85;
        const linked = forceOne || a.pos.distanceTo(b.pos) < lim || (sport.linked && sport.linked(a, b));
        if (linked) parent.set(find(a.id), find(b.id));
      }
    }
    const groups = new Map();
    for (const e of act) {
      const r = find(e.id);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r).push(e);
    }
    let list = [...groups.values()];
    const order = (e) => (sport.viewOrder ? sport.viewOrder(e) : e.id);
    list.forEach((g) => g.sort((a, b) => a.id - b.id));
    list.sort((g1, g2) => Math.min(...g1.map(order)) - Math.min(...g2.map(order)));
    // keys
    let keyed = list.map((g) => ({ key: g.map((e) => e.id).join(','), members: g }));
    const byId = new Map(act.map((e) => [e.id, e]));
    const oldKeys = this.views.map((v) => v.key);
    const sameSet = keyed.length === oldKeys.length && keyed.every((g) => oldKeys.includes(g.key));
    this.holdT = Math.max(0, (this.holdT || 0) - dt);
    const oldValid = this.views.length && this.views.every((v) => v.members.every((id) => byId.has(id)));
    if (sameSet || (this.holdT > 0 && oldValid)) {
      // keep the current arrangement: same groups keep their screen slot; changes wait out the hold time
      keyed = this.views.map((v) => ({ key: v.key, members: v.members.map((id) => byId.get(id)) }));
    } else if (this.views.length) this.holdT = 1.2;
    const layout = LAYOUTS[keyed.length];
    const newViews = [];
    keyed.forEach((g, i) => {
      let v = this.views.find((x) => x.key === g.key);
      if (!v) {
        // inherit from the view containing our first member, so it splits/merges smoothly
        const prev = this.views.find((x) => x.members.includes(g.members[0].id)) || this.views[0];
        v = {
          key: g.key,
          cam: new THREE.PerspectiveCamera(60, 1, 0.3, 2000),
          rect: prev ? prev.rect.slice() : layout[i].slice(),
          look: new THREE.Vector3(),
          fresh: !prev,
        };
        if (prev) {
          v.cam.position.copy(prev.cam.position);
          v.look.copy(prev.look);
        }
        this.changedT = 0.6;
      }
      v.members = g.members.map((e) => e.id);
      v.ents = g.members;
      v.target = layout[i];
      newViews.push(v);
    });
    this.views = newViews;
    this.groupsOf.clear();
    for (const v of this.views) for (const id of v.members) this.groupsOf.set(id, v.key);
    if (this.changedT > 0) this.changedT -= dt;

    // update rects and cameras
    const W = this.renderer.domElement.clientWidth || window.innerWidth;
    const H = this.renderer.domElement.clientHeight || window.innerHeight;
    for (const v of this.views) {
      for (let k = 0; k < 4; k++) v.rect[k] = damp(v.rect[k], v.target[k], 9, dt);
      const aspect = (v.rect[2] * W) / Math.max(1, v.rect[3] * H);
      v.cam.aspect = aspect;
      const hint = sport.cameraHint(v.ents, v);
      const fov = hint.fov ?? 60;
      v.cam.fov = damp(v.cam.fov, aspect < 1.1 ? fov + 10 : fov, 4, dt);
      v.cam.updateProjectionMatrix();
      const k = v.fresh ? 1 : 1 - Math.exp(-(hint.stiff ?? 5) * dt);
      v.fresh = false;
      v.cam.position.lerp(hint.pos, k);
      v.look.lerp(hint.look, Math.min(1, k * 1.5));
      v.cam.lookAt(v.look);
    }
  }

  render(scene) {
    const r = this.renderer;
    const W = r.domElement.clientWidth, H = r.domElement.clientHeight;
    r.setScissorTest(true);
    r.setClearColor(0xffffff);
    r.setViewport(0, 0, W, H);
    r.setScissor(0, 0, W, H);
    r.clear();
    for (const v of this.views) {
      const [x, y, w, h] = v.rect;
      const px = Math.round(x * W), py = Math.round((1 - y - h) * H);
      const pw = Math.round(w * W), ph = Math.round(h * H);
      r.setViewport(px, py, pw, ph);
      r.setScissor(px, py, pw, ph);
      r.render(scene, v.cam);
    }
    r.setScissorTest(false);
  }

  // Project world point into screen pixel coords for a view (null if behind camera / off view).
  project(v, p, W, H, tmp = new THREE.Vector3()) {
    tmp.copy(p).project(v.cam);
    if (tmp.z > 1 || tmp.z < -1) return null;
    const [x, y, w, h] = v.rect;
    if (tmp.x < -1.1 || tmp.x > 1.1 || tmp.y < -1.1 || tmp.y > 1.1) return null;
    return { x: (x + ((tmp.x + 1) / 2) * w) * W, y: (y + ((1 - tmp.y) / 2) * h) * H };
  }
}

// Default chase-camera hint used by most sports: behind the group's average heading,
// pulled back by how spread out the group is.
const _c = new THREE.Vector3(), _f = new THREE.Vector3(), _t = new THREE.Vector3();
export function chaseHint(ents, { back = 8, height = 4, lookAhead = 6, spreadK = 0.35, fov = 62, minBack = 0 } = {}) {
  _c.set(0, 0, 0);
  _f.set(0, 0, 0);
  for (const e of ents) {
    _c.add(e.pos);
    _f.add(e.fwd);
  }
  _c.multiplyScalar(1 / ents.length);
  _f.y = 0;
  if (_f.lengthSq() < 1e-4) _f.set(0, 0, 1);
  _f.normalize();
  let spread = 0, rear = 0;
  for (const e of ents) {
    spread = Math.max(spread, e.pos.distanceTo(_c));
    rear = Math.min(rear, _t.copy(e.pos).sub(_c).dot(_f));
  }
  // anchor behind the rear-most member so nobody ends up behind the camera
  const dist = Math.max(minBack, back - rear + spread * spreadK);
  const pos = _c.clone().addScaledVector(_f, -dist).add(new THREE.Vector3(0, height + spread * 0.2, 0));
  // keep the camera above the ground of the group (downhill slopes)
  let minY = Infinity;
  for (const e of ents) minY = Math.min(minY, e.pos.y);
  pos.y = Math.max(pos.y, minY + 2.5);
  const look = _c.clone().addScaledVector(_f, lookAhead).add(new THREE.Vector3(0, 0.6, 0));
  return { pos, look, fov };
}

// Fixed-direction camera for arena sports (controls stay screen-relative).
export function arenaHint(ents, { dir = new THREE.Vector3(0, -0.85, -1), base = 14, spreadK = 1.1, center = null, fov = 55 } = {}) {
  _c.set(0, 0, 0);
  for (const e of ents) _c.add(e.pos);
  _c.multiplyScalar(1 / ents.length);
  if (center) _c.lerp(center, 0.3);
  let spread = 0;
  for (const e of ents) spread = Math.max(spread, e.pos.distanceTo(_c));
  const d = dir.clone().normalize();
  const pos = _c.clone().addScaledVector(d, -(base + spread * spreadK));
  return { pos, look: _c.clone(), fov };
}

export { clamp, lerp };
