// Procedural jelly-bean athletes: one seamless skinned body (see blobmesh.js) driven by a
// tiny skeleton, plus rigid face/hat/gear pieces on the bones. No external model files
// (see docs/ART_BIBLE.md).
import * as THREE from 'three';
import { clamp, damp, lerp } from './util.js';
import { RIG, bodyGeometry, surfaceZ, faceGeometry } from './blobmesh.js';

export const PLAYER_COLORS = [0xe63946, 0x2f80ed, 0x2bb673, 0xf4b400];
export const PLAYER_ACCENTS = [0xffffff, 0xfff3b0, 0xffffff, 0x3a2e7a];
export const PLAYER_CSS = ['#e63946', '#2f80ed', '#2bb673', '#f4b400'];
export const PLAYER_NAMES = ['Kartal', 'Mors', 'Yeti', 'Sincap'];
export const PLAYER_FULL = ['Kırmızı Kartal', 'Mavi Mors', 'Yeşil Yeti', 'Sarı Sincap'];
const SKIN = [0xffd6b0, 0xe0ac80, 0xc68642, 0xffe0c4];
const HATS = ['beanie', 'earflap', 'tall', 'viking'];

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshToonMaterial({ color, ...opts }));
  return matCache.get(key);
}

const G = {
  sphere: new THREE.SphereGeometry(1, 14, 10),
  sphereLo: new THREE.SphereGeometry(1, 8, 6),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
  torus: new THREE.TorusGeometry(1, 0.35, 8, 16),
  star: (() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.45 : 1;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false });
  })(),
  disc: new THREE.CircleGeometry(1, 20),
  hemi: new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2),
};

for (const k in G) G[k].userData.shared = true;

function mesh(geo, mat, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  return m;
}

const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1a2a40, transparent: true, opacity: 0.28, depthWrite: false });

export class Character {
  /**
   * @param {number} id player index 0..3 (drives colour, hat, skin)
   * @param {object} gear { feet: 'skis'|'board'|'skates'|'boots', poles, rifle, stick, broom }
   */
  constructor(id, gear = {}) {
    this.id = id;
    this.gear = { feet: 'boots', ...gear };
    const color = PLAYER_COLORS[id];
    const accent = PLAYER_ACCENTS[id];
    this.root = new THREE.Group();
    this.lifter = new THREE.Group(); // vertical offset for jumps
    this.root.add(this.lifter);
    this.yaw = 0; // extra body yaw (snowboard stance, spins)

    const acc = toon(accent);
    const pantsHex = new THREE.Color(color).lerp(new THREE.Color(0x1b2340), 0.65).getHex();
    const dark = toon(0x111111);

    // Skeleton: body (pelvis / tumble pivot) -> torso -> head, arms; legs on body.
    const bone = () => new THREE.Bone();
    this.body = bone();
    this.body.rotation.order = 'YXZ';
    this.lifter.add(this.body);
    this.torso = bone();
    this.torso.position.y = RIG.torsoY;
    this.body.add(this.torso);
    this.head = bone();
    this.head.position.y = RIG.headY;
    this.torso.add(this.head);
    this.arms = [];
    for (const sx of [-1, 1]) {
      const sh = bone();
      sh.position.set(sx * RIG.shoulder[0], RIG.shoulder[1], 0);
      sh.rotation.z = sx * RIG.armBind; // A-pose while binding
      sh.hand = new THREE.Group();
      sh.hand.position.y = -RIG.armLen;
      sh.add(sh.hand);
      this.torso.add(sh);
      this.arms.push(sh);
    }
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = bone();
      hip.position.set(sx * RIG.hip[0], RIG.hip[1], 0);
      hip.foot = new THREE.Group();
      hip.foot.position.y = -RIG.legLen;
      hip.add(hip.foot);
      this.body.add(hip);
      this.legs.push(hip);
    }
    // One seamless skinned body.
    const geo = bodyGeometry(id, { jacket: color, pants: pantsHex, boots: 0x22223b, mitten: accent, belt: accent });
    this.skin = new THREE.SkinnedMesh(geo, toon(0xffffff, { vertexColors: true }));
    this.skin.frustumCulled = false;
    this.lifter.add(this.skin);
    this.root.updateMatrixWorld(true);
    const bones = [this.body, this.torso, this.head, this.arms[0], this.arms[1], this.legs[0], this.legs[1]];
    this.skin.bind(new THREE.Skeleton(bones));
    for (const a of this.arms) a.rotation.z = 0;

    // Face (rigid on the head bone, stuck to the bean's front surface)
    const H = RIG.torsoY + RIG.headY; // head bone height in body space
    const onFace = (x, y, out = 0) => new THREE.Vector3(x, y - H, surfaceZ(x, y) + out);
    const face = new THREE.Mesh(faceGeometry(), toon(SKIN[id], { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    face.position.y = -H;
    this.head.add(face);
    this.eyes = new THREE.Group();
    this.dizzyEyes = new THREE.Group();
    for (const sx of [-1, 1]) {
      const white = mesh(G.sphereLo, toon(0xffffff), 0.085, 0.105, 0.05);
      white.position.copy(onFace(sx * 0.11, 1.56, 0.0));
      const pupil = mesh(G.sphereLo, dark, 0.045, 0.06, 0.03);
      pupil.position.copy(onFace(sx * 0.11, 1.55, 0.04));
      this.eyes.add(white, pupil);
      for (const r of [0.78, -0.78]) {
        const bar = mesh(G.box, dark, 0.13, 0.028, 0.02);
        bar.position.copy(onFace(sx * 0.11, 1.56, 0.03));
        bar.rotation.z = r;
        this.dizzyEyes.add(bar);
      }
      const cheek = mesh(G.sphereLo, toon(0xff8fa3), 0.055, 0.035, 0.02);
      cheek.position.copy(onFace(sx * 0.19, 1.45, 0.0));
      this.head.add(cheek);
    }
    this.dizzyEyes.visible = false;
    this.head.add(this.eyes, this.dizzyEyes);
    this.mouth = mesh(G.torus, dark, 0.06, 0.06, 0.06);
    this.mouth.position.copy(onFace(0, 1.4, 0.0));
    this.head.add(this.mouth);
    this.buildHat(HATS[id], color, accent);
    // Scarf tail flapping from the back of the neck
    this.scarfTail = new THREE.Group();
    this.scarfTail.position.set(0.12, 0.42, -0.38);
    const tail = mesh(G.box, acc, 0.13, 0.05, 0.42);
    tail.position.z = -0.19;
    this.scarfTail.add(tail);
    this.torso.add(this.scarfTail);

    this.buildGear();

    // Dizzy stars
    this.stars = new THREE.Group();
    this.stars.position.y = 2.4;
    for (let i = 0; i < 3; i++) {
      const s = mesh(G.star, toon(0xffe14d), 0.1, 0.1, 0.1);
      const a = (i / 3) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
      this.stars.add(s);
    }
    this.stars.visible = false;
    this.body.add(this.stars);

    // Blob shadow (stays on ground, does not lift)
    this.shadow = mesh(G.disc, shadowMat, 0.55, 0.55, 1);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.03;
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow);

    // Animation state
    this.pose = 'stand';
    this.phase = 0;
    this.speedAnim = 1;
    this.lean = 0; // left/right lean (rad)
    this.lift = 0;
    this.fallT = 0;
    this.fallDur = 1;
    this.swingT = 0;
    this.squash = 0;
    this.t = Math.random() * 10;
    this.cur = { bodyX: 0, bodyZ: 0, bodyY: 0, torsoX: 0, armX: [0, 0], armZ: [0, 0], legX: [0, 0], legZ: [0, 0], headX: 0 };
  }

  buildHat(type, color, accent) {
    const c = toon(color), a = toon(accent), w = toon(0xffffff);
    const R = 0.44; // just wider than the top of the bean
    const hat = new THREE.Group();
    hat.position.y = RIG.hatY;
    this.head.add(hat);
    if (type === 'beanie' || type === 'tall') {
      const tall = type === 'tall';
      const dome = mesh(G.hemi, c, R, R * (tall ? 1.55 : 1.0), R);
      const rim = mesh(G.cyl, a, R + 0.025, 0.12, R + 0.025);
      const pom = mesh(G.sphere, w, 0.13, 0.13, 0.13);
      pom.position.y = R * (tall ? 1.55 : 1.0) + 0.08;
      hat.add(dome, rim, pom);
      if (tall) {
        const stripe = mesh(G.cyl, a, R * 0.8, 0.07, R * 0.8);
        stripe.position.y = R * 0.85;
        hat.add(stripe);
      }
    } else if (type === 'earflap') {
      const dome = mesh(G.hemi, c, R, R * 1.0, R);
      hat.add(dome);
      for (const sx of [-1, 1]) {
        const flap = mesh(G.sphereLo, a, 0.1, 0.19, 0.15);
        flap.position.set(sx * (R - 0.02), -0.14, 0);
        hat.add(flap);
      }
      const fur = mesh(G.cyl, a, R + 0.03, 0.09, R + 0.03);
      hat.add(fur);
    } else if (type === 'viking') {
      const helm = mesh(G.hemi, toon(0xb8c4d0), R, R * 0.95, R);
      hat.add(helm);
      for (const sx of [-1, 1]) {
        const horn = mesh(G.cone, toon(0xfff8e7), 0.07, 0.34, 0.07);
        horn.position.set(sx * (R - 0.02), 0.22, 0);
        horn.rotation.z = -sx * 0.9;
        hat.add(horn);
      }
      const band = mesh(G.cyl, c, R + 0.02, 0.08, R + 0.02);
      hat.add(band);
    }
  }

  buildGear() {
    const g = this.gear;
    const gearMat = toon(PLAYER_COLORS[this.id]);
    if (g.feet === 'skis') {
      for (const hip of this.legs) {
        const ski = mesh(G.box, gearMat, 0.12, 0.04, 1.9);
        ski.position.set(0, -0.04, 0.2);
        const tip = mesh(G.box, gearMat, 0.12, 0.04, 0.25);
        tip.position.set(0, 0.04, 1.15);
        tip.rotation.x = -0.5;
        hip.foot.add(ski, tip);
      }
    } else if (g.feet === 'skates') {
      for (const hip of this.legs) {
        const blade = mesh(G.box, toon(0xdfe7ee), 0.03, 0.08, 0.5);
        blade.position.set(0, -0.04, 0.05);
        hip.foot.add(blade);
      }
    } else if (g.feet === 'board') {
      this.board = mesh(G.box, gearMat, 0.38, 0.06, 1.6);
      // child inherits board scale, so these are relative factors
      const stripe = mesh(G.box, toon(PLAYER_ACCENTS[this.id]), 0.3, 1.1, 0.8);
      this.board.add(stripe);
      this.board.position.set(0, 0.04, 0);
      this.lifter.add(this.board);
    }
    if (g.poles) {
      for (const sh of this.arms) {
        const pole = mesh(G.cyl, toon(0x444b5a), 0.025, 1.0, 0.025);
        pole.position.y = -0.42;
        const basket = mesh(G.cyl, toon(0x222222), 0.08, 0.02, 0.08);
        basket.position.y = -0.8;
        sh.hand.add(pole, basket);
      }
    }
    if (g.rifle) {
      const rifle = mesh(G.box, toon(0x5a3b22), 0.08, 0.9, 0.08);
      rifle.position.set(0.1, 0.35, -0.5);
      rifle.rotation.z = 0.5;
      this.torso.add(rifle);
    }
    if (g.stick) {
      const st = new THREE.Group();
      const shaft = mesh(G.box, toon(0x8a5a2b), 0.05, 1.3, 0.05);
      shaft.position.y = -0.55;
      const blade = mesh(G.box, toon(0x222222), 0.08, 0.08, 0.4);
      blade.position.set(0, -1.18, 0.15);
      st.add(shaft, blade);
      st.rotation.x = 0.5;
      this.arms[1].hand.add(st);
    }
    if (g.broom) {
      const br = new THREE.Group();
      const shaft = mesh(G.cyl, toon(0xc0c0c0), 0.03, 1.4, 0.03);
      shaft.position.y = -0.5;
      const head = mesh(G.box, toon(PLAYER_COLORS[this.id]), 0.5, 0.1, 0.15);
      head.position.y = -1.2;
      br.add(shaft, head);
      br.rotation.x = 0.7;
      this.arms[1].hand.add(br);
    }
  }

  // --- Actions ---------------------------------------------------------
  knock(dur = 1.3) {
    if (this.fallT > 0) return;
    this.fallT = dur;
    this.fallDur = dur;
    this.fallDir = Math.random() < 0.5 ? -1 : 1;
  }
  get fallen() {
    return this.fallT > 0;
  }
  swing() {
    this.swingT = 0.35;
  }
  bounce(a = 0.3) {
    this.squash = a;
  }

  setPose(pose, speedAnim = 1) {
    this.pose = pose;
    this.speedAnim = Number.isFinite(speedAnim) ? speedAnim : 1;
  }

  update(dt) {
    this.t += dt;
    this.phase += dt * this.speedAnim * 6;
    if (!Number.isFinite(this.phase)) this.phase = 0;
    const p = this.phase;
    const s = Math.sin(p), c = Math.cos(p);
    // Target pose angles
    const T = { bodyX: 0, bodyZ: 0, bodyY: 0, torsoX: 0, armX: [0.1, 0.1], armZ: [0.15, -0.15], legX: [0, 0], legZ: [0, 0], headX: 0 };
    switch (this.pose) {
      case 'stand':
        T.armX = [0.05 + Math.sin(this.t * 2) * 0.05, 0.05 - Math.sin(this.t * 2) * 0.05];
        break;
      case 'cheer':
        T.armX = [-2.8 + s * 0.3, -2.8 - s * 0.3];
        T.armZ = [0.4, -0.4];
        T.bodyY = Math.abs(s) * 0.25;
        break;
      case 'sad':
        T.torsoX = 0.5;
        T.headX = 0.5;
        T.armX = [0.1, 0.1];
        break;
      case 'run':
        T.legX = [s * 0.9, -s * 0.9];
        T.armX = [-s * 0.9, s * 0.9];
        T.torsoX = 0.25;
        T.bodyY = Math.abs(c) * 0.1;
        break;
      case 'skate':
        T.torsoX = 0.55;
        T.legZ = [Math.max(0, s) * 0.5 + 0.05, -Math.max(0, -s) * 0.5 - 0.05];
        T.legX = [-0.3 + Math.max(0, -s) * 0.4, -0.3 + Math.max(0, s) * 0.4];
        T.armX = [s * 1.0, -s * 1.0];
        T.armZ = [0.25, -0.25];
        T.bodyZ = s * 0.12;
        break;
      case 'xc': // cross-country diagonal stride with poles
        T.legX = [s * 0.6, -s * 0.6];
        T.armX = [-s * 1.0 - 0.2, s * 1.0 - 0.2];
        T.torsoX = 0.35;
        break;
      case 'pole': // double-pole push
        T.armX = [-1.2 + (s + 1) * 0.9, -1.2 + (s + 1) * 0.9];
        T.torsoX = 0.3 + (s + 1) * 0.3;
        T.legX = [-0.2, -0.2];
        break;
      case 'ski':
        T.torsoX = 0.35;
        T.legX = [-0.35, -0.35];
        T.armX = [-0.5, -0.5];
        T.armZ = [0.35, -0.35];
        T.bodyY = -0.1;
        break;
      case 'tuck':
        T.torsoX = 1.0;
        T.legX = [-0.7, -0.7];
        T.armX = [-1.2, -1.2];
        T.armZ = [0.1, -0.1];
        T.headX = -0.7;
        T.bodyY = -0.3;
        break;
      case 'board':
        T.bodyY = -0.15;
        T.torsoX = 0.25;
        T.legX = [-0.4, -0.4];
        T.armZ = [1.2, -1.2];
        T.armX = [0, 0];
        break;
      case 'luge':
        T.bodyX = -1.45;
        T.headX = 1.1;
        T.armX = [0.2, 0.2];
        T.bodyY = 0.25;
        break;
      case 'skeleton':
        T.bodyX = 1.5;
        T.headX = -1.2;
        T.armX = [0, 0];
        T.bodyY = 0.3;
        break;
      case 'sit':
        T.legX = [-1.5, -1.5];
        T.armX = [-0.8, -0.8];
        T.bodyY = -0.55;
        T.torsoX = 0.2;
        break;
      case 'crouch':
        T.legX = [-1.3, -1.3];
        T.armX = [-1, -1];
        T.bodyY = -0.5;
        T.torsoX = 0.8;
        T.headX = -0.6;
        break;
      case 'air':
        T.armX = [-2.4 + s * 0.8, -2.4 - s * 0.8];
        T.armZ = [0.7, -0.7];
        T.legX = [s * 0.5, -s * 0.5];
        break;
      case 'flyV': // ski jumping V-style
        T.bodyX = 1.1;
        T.armX = [0.25, 0.25];
        T.armZ = [0.25, -0.25];
        T.headX = -0.8;
        break;
      case 'grab':
        T.legX = [-1.2, -1.2];
        T.armX = [-0.6, 0.6];
        T.bodyY = -0.2;
        T.torsoX = 0.6;
        break;
      case 'sweep':
        T.torsoX = 0.6;
        T.armX = [-0.6 + s * 0.4, -0.6 - s * 0.4];
        T.armZ = [0.4 + s * 0.3, -0.4 + s * 0.3];
        T.legX = [s * 0.3, -s * 0.3];
        break;
      case 'aim':
        T.legX = [-1.4, 0.2];
        T.torsoX = 0.6;
        T.armX = [-1.2, -1.2];
        T.bodyY = -0.5;
        break;
      case 'shoot':
        T.armX = [-1.5, -1.4];
        T.armZ = [-0.3, 0.3];
        T.torsoX = 0.1;
        break;
      case 'stick':
        T.torsoX = 0.6;
        T.legX = [-0.4 + s * 0.3, -0.4 - s * 0.3];
        T.armX = [-0.6, -0.6];
        break;
      case 'spin':
        T.armX = [-1.4, -1.4];
        T.armZ = [0.9, -0.9];
        T.legX = [0, -0.6];
        break;
      case 'arabesque':
        T.bodyX = 0.9;
        T.legX = [0, 1.9];
        T.armZ = [1.5, -1.5];
        T.headX = -0.8;
        break;
    }
    // Hit swing overrides right arm
    if (this.swingT > 0) {
      this.swingT -= dt;
      const k = 1 - this.swingT / 0.35;
      T.armX[1] = lerp(-2.6, 0.6, k);
      T.armZ[1] = -0.9;
      T.bodyZ -= 0.3 * Math.sin(k * Math.PI);
    }
    const L = 14;
    const C = this.cur;
    for (const k of ['bodyX', 'bodyZ', 'bodyY', 'torsoX', 'headX']) C[k] = damp(C[k], T[k], L, dt);
    for (const k of ['armX', 'armZ', 'legX', 'legZ']) for (let i = 0; i < 2; i++) C[k][i] = damp(C[k][i], T[k][i], L, dt);

    // Apply
    // snowboarders keep their sideways stance in every riding pose (tuck/crouch, grabs, air)
    const stance = this.pose === 'board' || (this.gear.feet === 'board' && !['cheer', 'stand', 'knocked'].includes(this.pose)) ? Math.PI / 2 : 0;
    this.body.rotation.set(C.bodyX, stance + this.yaw, C.bodyZ + this.lean);
    this.body.position.y = C.bodyY;
    this.torso.rotation.x = C.torsoX;
    this.head.rotation.x = C.headX;
    for (let i = 0; i < 2; i++) {
      // bean bodies are wide: keep arms hanging slightly away from the sides
      this.arms[i].rotation.set(C.armX[i], 0, C.armZ[i] + (i ? 0.28 : -0.28));
      this.legs[i].rotation.set(C.legX[i], 0, C.legZ[i]);
    }
    this.scarfTail.rotation.x = -0.3 + Math.sin(this.t * 12) * 0.25 * clamp(this.speedAnim, 0.2, 2);
    this.scarfTail.rotation.y = Math.sin(this.t * 7) * 0.3;

    // Squash & stretch
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt * 2);
    const sq = Math.sin(this.squash * 12) * this.squash * 0.5;
    this.body.scale.set(1 + sq, 1 - sq, 1 + sq);
    // jelly wobble: a little idle breathing and speed-driven jiggle in the bean
    const jig = Math.sin(this.t * 9) * 0.012 * clamp(this.speedAnim, 0, 2) + Math.sin(this.t * 2.2) * 0.008;
    this.torso.scale.set(1 + jig, 1 - jig, 1 + jig);

    // Falling tumble
    if (this.fallT > 0) {
      this.fallT -= dt;
      const k = 1 - this.fallT / this.fallDur;
      if (k < 0.35) {
        const a = k / 0.35;
        this.body.rotation.x += a * Math.PI * 2.2;
        this.body.rotation.z += this.fallDir * a * 1.5;
        this.body.position.y += Math.sin(a * Math.PI) * 0.8;
      } else {
        this.body.rotation.x = -Math.PI / 2 + 0.1;
        this.body.rotation.z = this.fallDir * 0.3;
        this.body.position.y = 0.3;
        this.arms[0].rotation.z = 1.4;
        this.arms[1].rotation.z = -1.4;
        this.legs[0].rotation.z = 0.4;
        this.legs[1].rotation.z = -0.4;
      }
      this.stars.visible = true;
      this.stars.rotation.y += dt * 6;
      this.eyes.visible = false;
      this.dizzyEyes.visible = true;
      this.mouth.scale.set(0.06, 0.09, 0.06);
    } else {
      this.stars.visible = false;
      this.eyes.visible = true;
      this.dizzyEyes.visible = false;
      const o = this.pose === 'air' || this.pose === 'cheer';
      this.mouth.scale.set(o ? 0.07 : 0.06, o ? 0.08 : 0.03, 0.06);
    }

    this.lifter.position.y = this.lift;
    const sh = clamp(1 - this.lift / 12, 0.2, 1);
    this.shadow.scale.set(0.55 * sh, 0.55 * sh, 1);
    this.shadow.visible = true;
  }

  // Place on the ground at pos, facing dir (Vector3, horizontal)
  place(pos, dir, up = null) {
    this.root.position.copy(pos);
    if (dir) this.root.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    if (up) {
      // tilt root so it sits on banked / sloped surfaces
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z));
      this.root.quaternion.copy(q.multiply(yaw));
    }
  }
}

// Sleds for luge / skeleton / bobsleigh.
export function makeSled(type, color) {
  const g = new THREE.Group();
  const c = toon(color);
  const steel = toon(0xcfd8e3);
  if (type === 'bob') {
    const hull = mesh(G.capsule, c, 0.7, 2.2, 0.6);
    hull.rotation.x = Math.PI / 2;
    hull.position.y = 0.55;
    hull.scale.set(0.7, 1.6, 0.55);
    const cockpit = mesh(G.box, toon(0x1b1b2f), 0.9, 0.3, 2.2);
    cockpit.position.set(0, 0.95, -0.2);
    const nose = mesh(G.sphere, toon(0xffffff), 0.55, 0.42, 0.7);
    nose.position.set(0, 0.6, 1.7);
    g.add(hull, cockpit, nose);
    for (const sx of [-0.5, 0.5]) {
      const r = mesh(G.box, steel, 0.06, 0.08, 3.6);
      r.position.set(sx, 0.05, 0);
      g.add(r);
    }
  } else {
    const deck = mesh(G.box, c, 0.6, 0.1, type === 'luge' ? 1.3 : 1.1);
    deck.position.y = 0.2;
    g.add(deck);
    for (const sx of [-0.25, 0.25]) {
      const r = mesh(G.box, steel, 0.05, 0.06, 1.5);
      r.position.set(sx, 0.07, 0);
      g.add(r);
    }
  }
  return g;
}

export { G as GEOS };
