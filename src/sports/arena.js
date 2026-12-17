// Arena (ice rink) sports: Figure Skating pairs, Ice Hockey 2v2, Curling 2v2.
import * as THREE from 'three';
import { Sport } from './base.js';
import { clamp, rand, pick, damp, wrapAngle, fmtTime } from '../util.js';
import { toon, PLAYER_COLORS, PLAYER_CSS, PLAYER_NAMES } from '../character.js';
import { addCrowd, addTrees, addMountains, makeBanner, snowGround, PALETTE } from '../world.js';
import { arenaHint } from '../splitscreen.js';
import { sfx } from '../audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Ice rink with boards and a crowd. hx/hz = half extents.
function buildRink(scene, hx, hz, { lines = 'hockey', crowd = true } = {}) {
  scene.add(snowGround(1500, -0.05));
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * hz) / hx);
  const x = c.getContext('2d');
  x.fillStyle = '#eaf6ff';
  x.fillRect(0, 0, c.width, c.height);
  const sx = c.width / (2 * hx), sz = c.height / (2 * hz);
  const X = (v) => (v + hx) * sx, Z = (v) => (v + hz) * sz;
  x.lineWidth = 6;
  if (lines === 'hockey') {
    x.strokeStyle = '#e63946';
    x.beginPath();
    x.moveTo(X(-hx), Z(0));
    x.lineTo(X(hx), Z(0));
    x.stroke();
    x.strokeStyle = '#2f80ed';
    for (const zz of [-hz * 0.33, hz * 0.33]) {
      x.beginPath();
      x.moveTo(X(-hx), Z(zz));
      x.lineTo(X(hx), Z(zz));
      x.stroke();
    }
    x.strokeStyle = '#e63946';
    x.lineWidth = 3;
    for (const zz of [-hz + 2, hz - 2]) {
      x.beginPath();
      x.moveTo(X(-hx), Z(zz));
      x.lineTo(X(hx), Z(zz));
      x.stroke();
      x.fillStyle = 'rgba(47,128,237,0.35)';
      x.beginPath();
      x.arc(X(0), Z(zz), 1.8 * sx, 0, Math.PI * 2);
      x.fill();
    }
    x.beginPath();
    x.arc(X(0), Z(0), 4 * sx, 0, Math.PI * 2);
    x.strokeStyle = '#2f80ed';
    x.stroke();
  } else if (lines === 'curling') {
    // house at z = -hz + 6
    const hzc = -hz + 6;
    const rings = [
      [2.2, '#2f80ed'],
      [1.5, '#ffffff'],
      [0.85, '#e63946'],
      [0.3, '#ffffff'],
    ];
    for (const [r, col] of rings) {
      x.fillStyle = col;
      x.beginPath();
      x.ellipse(X(0), Z(hzc), r * sx, r * sz, 0, 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = '#1b2340';
    x.lineWidth = 3;
    for (const zz of [hzc, hz - 3, -hz + 3]) {
      x.beginPath();
      x.moveTo(X(-hx), Z(zz));
      x.lineTo(X(hx), Z(zz));
      x.stroke();
    }
    x.beginPath();
    x.moveTo(X(0), Z(-hz));
    x.lineTo(X(0), Z(hz));
    x.stroke();
    x.strokeStyle = '#e63946';
    x.beginPath();
    x.moveTo(X(-hx), Z(hzc + 10));
    x.lineTo(X(hx), Z(hzc + 10));
    x.stroke();
  } else {
    // figure skating: decorative logo
    x.font = 'bold 120px Trebuchet MS';
    x.fillStyle = 'rgba(155,93,229,0.18)';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('❄ KIŞ OYUNLARI ❄', c.width / 2, c.height / 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const ice = new THREE.Mesh(new THREE.PlaneGeometry(2 * hx, 2 * hz), new THREE.MeshLambertMaterial({ map: tex }));
  ice.rotation.x = -Math.PI / 2;
  scene.add(ice);
  // boards
  const boardMat = toon(0xffffff);
  const capMat = toon(0x2f80ed);
  const mk = (w, d, px, pz) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, d), boardMat);
    b.position.set(px, 0.55, pz);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.12, d + 0.05), capMat);
    cap.position.set(px, 1.12, pz);
    scene.add(b, cap);
  };
  mk(2 * hx + 0.6, 0.3, 0, -hz - 0.15);
  mk(2 * hx + 0.6, 0.3, 0, hz + 0.15);
  mk(0.3, 2 * hz, -hx - 0.15, 0);
  mk(0.3, 2 * hz, hx + 0.15, 0);
  const crowds = [];
  if (crowd) {
    crowds.push(addCrowd(scene, V(0, 0, -hz - 3), V(-1, 0, 0), 2 * hx, 5, 1));
    crowds.push(addCrowd(scene, V(-hx - 3, 0, 0), V(0, 0, 1), 2 * hz, 4, 2));
    crowds.push(addCrowd(scene, V(hx + 3, 0, 0), V(0, 0, -1), 2 * hz, 4, 3));
  }
  addTrees(scene, Array.from({ length: 50 }, (_, i) => V(Math.cos(i * 0.9) * (hx + 30 + (i % 4) * 7), 0, -hz - 25 - (i % 6) * 6 + Math.sin(i) * 10)));
  addMountains(scene, V(0, 0, 0), 420, 21);
  return crowds;
}

// --------------------------------------------------------------- shared skater movement
function skaterStep(e, inp, dt, hx, hz, { acc = 16, max = 9, fric = 1.2, lock = false } = {}) {
  const stun = e.stun > 0 || lock;
  let ix = stun ? 0 : inp.x || 0;
  let iz = stun ? 0 : -(inp.y || 0);
  const l = Math.hypot(ix, iz);
  if (l > 1) (ix /= l), (iz /= l);
  e.vx += ix * acc * dt;
  e.vz += iz * acc * dt;
  const f = Math.exp(-fric * dt * (l > 0.1 ? 0.6 : 1.4));
  e.vx *= f;
  e.vz *= f;
  const sp = Math.hypot(e.vx, e.vz);
  if (sp > max) (e.vx *= max / sp), (e.vz *= max / sp);
  e.x += e.vx * dt;
  e.z += e.vz * dt;
  const r = 0.5;
  if (Math.abs(e.x) > hx - r) {
    e.x = Math.sign(e.x) * (hx - r);
    e.vx *= -0.4;
  }
  if (Math.abs(e.z) > hz - r) {
    e.z = Math.sign(e.z) * (hz - r);
    e.vz *= -0.4;
  }
  if (l > 0.1) e.face = Math.atan2(ix, iz);
  else if (sp > 1) e.face = Math.atan2(e.vx, e.vz);
  e.speed = Math.hypot(e.vx, e.vz);
}

function separate(ents, minD = 1.0) {
  for (let i = 0; i < ents.length; i++)
    for (let j = i + 1; j < ents.length; j++) {
      const a = ents[i], b = ents[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < minD && d > 1e-4) {
        const p = (minD - d) / 2;
        a.x -= (dx / d) * p;
        a.z -= (dz / d) * p;
        b.x += (dx / d) * p;
        b.z += (dz / d) * p;
      }
    }
}

function placeSkater(e) {
  e.pos.set(e.x, 0, e.z);
  e.fwd.set(Math.sin(e.face || 0), 0, Math.cos(e.face || 0));
  e.char.place(e.pos, e.fwd);
}

function steerTo(raw, e, tx, tz, slow = 1.5) {
  const dx = tx - e.x, dz = tz - e.z;
  const d = Math.hypot(dx, dz);
  if (d < slow) return d;
  raw.right = dx / d > 0.3;
  raw.left = dx / d < -0.3;
  raw.down = dz / d > 0.3; // +z is towards camera = "down"
  raw.up = dz / d < -0.3;
  return d;
}

// ================================================================== FIGURE SKATING
export class FigureSkating extends Sport {
  static meta = {
    id: 'figure',
    name: 'Artistik Patinaj – Çiftler',
    icon: '💃',
    teams: true,
    desc: 'Takım arkadaşınla süzül! AKSİYON basılı tut → güç göstergesi dolar, yeşil bölgede bırak = temiz atlayış (fazlası düşürür). Arkadaşınla yakınken aynı anda atlarsanız SENKRON bonusu! Yavaşken AŞAĞI basılı = pirouette. Rakibe vur, puan kaybettir!',
    controls: { move: 'Serbest kay (4 yön)', action: 'Basılı tut & bırak: atlayış', hit: 'Rakibi düşür (-5 puan)', extra: 'Durunca AŞAĞI basılı: pirouette' },
  };
  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 60 });
    this.hx = 24;
    this.hz = 13;
    this.crowds = buildRink(this.scene, this.hx, this.hz, { lines: 'figure' });
    this.players.forEach((p, i) => {
      const t = this.teamOf(p.id);
      const k = this.teams[t].indexOf(p.id);
      const e = this.makeEnt(p.id, { feet: 'skates' });
      Object.assign(e, { x: (t ? 8 : -8) + k * 2, z: k ? 2 : -2, vx: 0, vz: 0, speed: 0, face: 0, charge: -1, jumpT: 0, jumpRot: 0, spinT: 0, lastClean: -9, aiT: rand(0, 6) });
    });
    this.teamScore = [0, 0];
    this.splitDist = 20;
    this.forceSingleView = false;
    this.lastOver = 0;
  }
  meter(e) {
    return 0.5 - 0.5 * Math.cos(e.charge * 3.4);
  }
  tick(dt, started) {
    for (const e of this.ents) {
      const inp = e.input || {};
      const inAir = e.jumpT > 0;
      if (started) skaterStep(e, inp, dt, this.hx, this.hz, { acc: 13, max: 8, fric: 0.6, lock: inAir || e.spinT > 0 });
      if (started && e.stun <= 0) this.elements(e, inp, dt);
      if (e.jumpT > 0) {
        e.jumpT -= dt;
        const k = 1 - e.jumpT / 0.75;
        e.char.lift = Math.sin(k * Math.PI) * 1.1;
        e.char.yaw = k * e.jumpRot * Math.PI * 2;
        if (e.jumpT <= 0) this.landJump(e);
      } else {
        e.char.lift = 0;
        if (e.spinT <= 0) e.char.yaw = damp(e.char.yaw % (Math.PI * 2), 0, 10, dt);
      }
      placeSkater(e);
      if (!e.char.fallen) {
        if (e.jumpT > 0) e.char.setPose('spin', 1);
        else if (e.spinT > 0) e.char.setPose('spin', 1);
        else if (e.charge >= 0) e.char.setPose('crouch', 1);
        else if (e.speed > 4 && Math.sin(this.time * 0.7 + e.id) > 0.7) e.char.setPose('arabesque', 1);
        else e.char.setPose(e.speed > 0.8 ? 'skate' : 'stand', e.speed * 0.2);
      }
    }
    if (started) {
      separate(this.ents, 0.9);
      for (const e of this.ents) if (e.input && e.input.hitP) this.tryHit(e, { reach: 2.2, filter: (a, t) => !this.sameTeam(a, t) });
    }
    for (const c of this.crowds) c.update(this.time, this.excite);
  }
  elements(e, inp, dt) {
    if (e.jumpT > 0) return;
    // pirouette
    if (inp.down && e.speed < 1.5 && e.charge < 0) {
      e.spinT = (e.spinT > 0 ? e.spinT : 0) + dt;
      e.char.yaw += dt * 14;
      if (e.spinT < 3) this.addScore(e, dt * 4);
      if (Math.floor(e.spinT * 2) !== Math.floor((e.spinT - dt) * 2) && e.spinT < 3) this.popup('+2', e.pos, '#cdb4ff', 18, 0.6);
      return;
    } else if (e.spinT > 0) {
      if (e.spinT > 1) this.popup('PİRUET!', e.pos, '#cdb4ff', 26);
      e.spinT = 0;
    }
    if (e.jumpCd > 0) e.jumpCd -= dt;
    if (inp.actionP && !(e.jumpCd > 0)) e.charge = 0;
    if (e.charge >= 0 && inp.action) e.charge += dt;
    if (e.charge >= 0 && !inp.action) {
      const q = this.meter(e);
      e.charge = -1;
      e.jumpQ = q;
      e.jumpRot = e.speed < 2.5 ? 1 : 1 + Math.floor(q * 3.99);
      e.jumpT = 0.75;
      sfx.whoosh();
    }
  }
  landJump(e) {
    const q = e.jumpQ;
    e.jumpCd = 1.0;
    const names = ['', 'Tek', 'İkili', 'Üçlü', 'Dörtlü'];
    if (q > 0.94 || e.airHit) {
      e.airHit = false;
      this.knockDown(e, 1.4);
      this.addScore(e, -5);
      this.popup('DÜŞTÜ -5', e.pos, '#ff6b6b', 30);
      this.say(pick([`${this.name(e.id)} fazla döndü, buzu öptü!`, `Jüri yüzünü buruşturdu... ${this.name(e.id)} yerde.`]));
      sfx.slip();
      return;
    }
    const clean = q > 0.7;
    let pts = e.jumpRot * 8 * (clean ? 1.5 : 0.8);
    e.lastClean = clean ? this.time : -9;
    let label = `${names[e.jumpRot]} Axel`;
    const mate = this.ents.find((o) => o !== e && this.sameTeam(o, e));
    if (clean && mate && this.time - mate.lastClean < 1.2 && mate.pos.distanceTo(e.pos) < 7 && mate.lastClean !== -9 && !mate.syncUsed) {
      pts += 20;
      this.addScore(mate, 10);
      mate.syncUsed = true;
      label = 'SENKRON! ' + label;
      this.excite = 1;
      sfx.cheer();
      this.say(`Takım ${this.teamOf(e.id) ? 'B' : 'A'} kusursuz senkron! Jüri ağlıyor!`);
    }
    e.syncUsed = false;
    this.addScore(e, pts);
    this.popup(`${label} +${Math.round(pts)}`, e.pos, clean ? '#ffe14d' : '#fff', clean ? 28 : 22, 1.4);
    sfx.land();
  }
  addScore(e, p) {
    e.score += p;
    this.teamScore[this.teamOf(e.id)] += p;
  }
  onHit(att, tgt) {
    if (tgt.jumpT > 0) {
      tgt.airHit = true;
      sfx.bonk();
      this.popup('DÜRT!', tgt.pos, '#ffe14d');
      return;
    }
    this.knockDown(tgt, 1.3, att);
    this.addScore(tgt, -5);
    tgt.charge = -1;
    tgt.spinT = 0;
  }
  ai(e) {
    const raw = {};
    const t = this.teamOf(e.id);
    const k = this.teams[t].indexOf(e.id);
    // glide around an ellipse, teammate slightly behind
    const a = this.time * 0.45 + (t ? Math.PI : 0) - k * 0.35;
    const tx = Math.cos(a) * (this.hx - 6), tz = Math.sin(a) * (this.hz - 4);
    if (e.charge < 0 && e.jumpT <= 0) steerTo(raw, e, tx, tz, 0.8);
    const mate = this.ents.find((o) => o !== e && this.sameTeam(o, e));
    const sk = e.aiSk ?? (e.aiSk = rand(0.55, 0.95));
    if (e.charge < 0 && e.jumpT <= 0 && e.speed > 3) {
      if ((mate && mate.charge >= 0 && mate.pos.distanceTo(e.pos) < 6 && Math.random() < 0.08) || Math.random() < 0.006) raw.action = true;
    } else if (e.charge >= 0) {
      const m = this.meter(e);
      const want = 0.78 + (Math.random() - 0.5) * (1 - sk) * 0.5;
      raw.action = !(m > want && m < 0.93) && e.charge < 1.8;
    }
    this.aiMaybeHit(e, raw, 0.015, 2);
    return raw;
  }
  cameraHint(ents) {
    return arenaHint(ents, { base: 10, spreadK: 0.75, center: V(0, 0, 0), dir: V(0, -0.8, -1) });
  }
  hudLine(e) {
    return `Takım ${this.teamOf(e.id) ? 'B' : 'A'}: ${Math.round(this.teamScore[this.teamOf(e.id)])} · Sen: ${Math.round(e.score)}`;
  }
  hudBar(e) {
    if (e.charge >= 0) {
      const m = this.meter(e);
      return { v: m, color: m > 0.94 ? '#e63946' : m > 0.7 ? '#2bb673' : '#f4b400' };
    }
    return null;
  }
  drawHUD(ctx, W, H, split, hud) {
    hud.roundRect(W / 2 - 150, 60, 300, 34, 12, 'rgba(255,255,255,0.9)');
    hud.text(`A ${Math.round(this.teamScore[0])}  —  ${Math.round(this.teamScore[1])} B`, W / 2, 78, { size: 22, color: '#1b2340', stroke: null });
    hud.text(`⏱ ${Math.max(0, Math.ceil(this.timeLimit - this.time))}`, W / 2 + 190, 78, { size: 20, color: '#fff' });
  }
  isOver() {
    return false;
  }
  onFinish() {
    const judges = ['Fransız jüri', 'Kanadalı jüri', 'Uykulu jüri', 'Penguen jüri', 'Babaanne jüri'];
    this.say(`${pick(judges)}: ${(5 + Math.random()).toFixed(1)}! ${pick(['Duygusal!', 'Kostümler harika!', 'Ne izledim ben?', 'Bravo!'])}`);
  }
  results() {
    return this.teamResults(Math.round(this.teamScore[0]), Math.round(this.teamScore[1]), (s) => `${s} puan`);
  }
}

// ================================================================== ICE HOCKEY
export class IceHockey extends Sport {
  static meta = {
    id: 'hockey',
    name: 'Buz Hokeyi 2v2',
    icon: '🏒',
    teams: true,
    desc: 'İkiye iki, kalecisiz kaos! Takım A yukarıdaki kaleye, Takım B aşağıdaki kaleye atar. Diske yaklaşınca kaparsın. AKSİYON = şut/pas. VUR = omuz şarjı (disk düşer!). 90 saniye.',
    controls: { move: 'Serbest kay (4 yön)', action: 'Şut (baktığın yöne, kaleye yardım var)', hit: 'Bodycheck – diski kap!' },
  };
  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 90 });
    this.hx = 12;
    this.hz = 22;
    this.goalZ = 19.5;
    this.goalW = 1.8;
    this.crowds = buildRink(this.scene, this.hx, this.hz, { lines: 'hockey' });
    // goals: team 0 attacks -z, team 1 attacks +z
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      const red = toon(0xe63946);
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), red);
        post.position.set(sx * this.goalW, 0.7, 0);
        g.add(post);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, this.goalW * 2, 8), red);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 1.4;
      g.add(bar);
      const net = new THREE.Mesh(new THREE.BoxGeometry(this.goalW * 2, 1.4, 1.2), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
      net.position.set(0, 0.7, sz * 0.6);
      g.add(net);
      g.position.set(0, 0, sz * this.goalZ);
      this.scene.add(g);
    }
    this.puck = { x: 0, z: 0, vx: 0, vz: 0, owner: null, cd: 0, mesh: new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 14), toon(0x111111)) };
    this.scene.add(this.puck.mesh);
    this.players.forEach((p) => {
      const e = this.makeEnt(p.id, { feet: 'skates', stick: true });
      Object.assign(e, { x: 0, z: 0, vx: 0, vz: 0, speed: 0, face: 0, shootCd: 0 });
    });
    this.score = [0, 0];
    this.faceoff();
    this.splitDist = 30;
    this.pause = 0;
  }
  attackDir(e) {
    return this.teamOf(e.id) === 0 ? -1 : 1;
  }
  faceoff() {
    const P = this.puck;
    Object.assign(P, { x: 0, z: 0, vx: 0, vz: 0, owner: null, cd: 0.6 });
    for (const e of this.ents) {
      const t = this.teamOf(e.id);
      const k = this.teams[t].indexOf(e.id);
      e.x = k ? (t ? 4 : -4) : 0;
      e.z = (t ? -1 : 1) * (k ? 7 : 2.5);
      e.vx = e.vz = 0;
      e.face = t ? 0 : Math.PI;
    }
  }
  tick(dt, started) {
    const P = this.puck;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) this.faceoff();
    }
    const live = started && this.pause <= 0;
    for (const e of this.ents) {
      const inp = e.input || {};
      if (live) skaterStep(e, inp, dt, this.hx, this.hz, { acc: 18, max: P.owner === e ? 7.5 : 9, fric: 1.0 });
      if (e.shootCd > 0) e.shootCd -= dt;
      if (live && inp.actionP && e.stun <= 0) this.shoot(e);
      placeSkater(e);
      if (!e.char.fallen) e.char.setPose(this.pause > 0 ? (this.lastScorer === this.teamOf(e.id) ? 'cheer' : 'sad') : 'stick', e.speed * 0.25);
    }
    if (live) {
      separate(this.ents, 1.0);
      for (const e of this.ents) if (e.input && e.input.hitP) this.tryHit(e, { reach: 2.4, filter: (a, t) => !this.sameTeam(a, t) });
      this.stepPuck(dt);
    }
    P.mesh.position.set(P.x, 0.06, P.z);
    for (const c of this.crowds) c.update(this.time, this.excite);
  }
  shoot(e) {
    const P = this.puck;
    if (P.owner !== e) {
      // poke check: if puck close, knock it
      const d = Math.hypot(P.x - e.x, P.z - e.z);
      if (d < 2 && !P.owner) {
        P.vx += Math.sin(e.face) * 6;
        P.vz += Math.cos(e.face) * 6;
      }
      e.char.swing();
      return;
    }
    let dx = Math.sin(e.face), dz = Math.cos(e.face);
    const gz = this.attackDir(e) * this.goalZ;
    const tx = 0 - e.x, tz = gz - e.z;
    const tl = Math.hypot(tx, tz);
    if (dx * (tx / tl) + dz * (tz / tl) > 0.35) {
      // aim assist toward goal
      dx = dx * 0.4 + (tx / tl) * 0.6;
      dz = dz * 0.4 + (tz / tl) * 0.6;
      const l = Math.hypot(dx, dz);
      dx /= l;
      dz /= l;
    }
    const pw = 16 + Math.random() * 4;
    P.vx = dx * pw;
    P.vz = dz * pw;
    P.owner = null;
    P.cd = 0.25;
    P.lastTouch = e;
    e.shootCd = 0.3;
    e.char.swing();
    sfx.shot();
  }
  stepPuck(dt) {
    const P = this.puck;
    if (P.cd > 0) P.cd -= dt;
    if (P.owner) {
      const o = P.owner;
      if (o.stun > 0) {
        P.owner = null;
        P.vx = o.vx + (Math.random() - 0.5) * 6;
        P.vz = o.vz + (Math.random() - 0.5) * 6;
        P.cd = 0.3;
      } else {
        P.x = o.x + Math.sin(o.face) * 1.0;
        P.z = o.z + Math.cos(o.face) * 1.0;
        P.vx = o.vx;
        P.vz = o.vz;
        return;
      }
    }
    const prevZ = P.z;
    P.x += P.vx * dt;
    P.z += P.vz * dt;
    const f = Math.exp(-0.5 * dt);
    P.vx *= f;
    P.vz *= f;
    // goals
    for (const sz of [-1, 1]) {
      const gz = sz * this.goalZ;
      if ((prevZ - gz) * (P.z - gz) <= 0 && Math.abs(P.x) < this.goalW && Math.sign(P.vz) === sz) {
        const team = sz === -1 ? 0 : 1; // team 0 scores at -z
        this.goal(team);
        return;
      }
      // goal frame back: block puck entering from behind
      if (Math.abs(P.z) > this.goalZ && Math.abs(P.z) < this.goalZ + 1.2 && Math.abs(P.x) < this.goalW + 0.1 && Math.sign(P.z) === sz && Math.sign(P.vz) === -sz) {
        P.vz = -P.vz * 0.5;
      }
    }
    if (Math.abs(P.x) > this.hx - 0.25) {
      P.x = Math.sign(P.x) * (this.hx - 0.25);
      P.vx *= -0.8;
      sfx.click();
    }
    if (Math.abs(P.z) > this.hz - 0.25) {
      P.z = Math.sign(P.z) * (this.hz - 0.25);
      P.vz *= -0.8;
      sfx.click();
    }
    if (P.cd <= 0) {
      let best = null, bd = 1.6;
      for (const e of this.ents) {
        if (e.stun > 0) continue;
        const d = Math.hypot(P.x - e.x, P.z - e.z);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best) {
        P.owner = best;
        P.lastTouch = best;
      }
    }
  }
  goal(team) {
    this.score[team]++;
    this.lastScorer = team;
    const P = this.puck;
    P.owner = null;
    P.vx = P.vz = 0;
    this.pause = 2.2;
    const who = P.lastTouch;
    const own = who && this.teamOf(who.id) !== team;
    this.showBanner(own ? 'KENDİ KALESİNE!' : 'GOOOL!', 2, '#ffe14d');
    if (who) {
      who.score += own ? 0 : 1;
      this.say(own ? `${this.name(who.id)} kendi kalesine attı! Takım ${team ? 'B' : 'A'} teşekkür ediyor.` : `${this.name(who.id)} atıyor! Skor ${this.score[0]}-${this.score[1]}`);
    }
    this.excite = 1;
    sfx.goal();
    this.particles.burst(V(P.x, 1, P.z), 50, PALETTE.banner, 8, 7);
  }
  onHit(att, tgt) {
    this.knockDown(tgt, 1.2, att);
    tgt.vx += Math.sin(att.face) * 6;
    tgt.vz += Math.cos(att.face) * 6;
  }
  ai(e) {
    const raw = {};
    const P = this.puck;
    const dir = this.attackDir(e);
    const mate = this.ents.find((o) => o !== e && this.sameTeam(o, e));
    const gz = dir * this.goalZ;
    if (P.owner === e) {
      const d = steerTo(raw, e, (Math.random() - 0.5) * 2, gz, 0.5);
      if (d < 10 && Math.random() < 0.06) raw.action = true;
      // pass if blocked
      const opp = this.ents.find((o) => !this.sameTeam(o, e) && Math.hypot(o.x - e.x, o.z - e.z) < 2.2);
      if (opp && mate && Math.random() < 0.05) {
        e.face = Math.atan2(mate.x - e.x, mate.z - e.z);
        raw.action = true;
        raw.left = raw.right = raw.up = raw.down = false;
      }
    } else if (P.owner && this.sameTeam(P.owner, e)) {
      steerTo(raw, e, (e.id % 2 ? 5 : -5), P.z + dir * 6, 1.5);
    } else {
      // chase puck, or defend if teammate is closer
      const myD = Math.hypot(P.x - e.x, P.z - e.z);
      const mateD = mate ? Math.hypot(P.x - mate.x, P.z - mate.z) : 99;
      if (myD <= mateD || !P.owner) steerTo(raw, e, P.x + P.vx * 0.2, P.z + P.vz * 0.2, 0.3);
      else steerTo(raw, e, P.x * 0.5, -dir * (this.goalZ - 4), 1.5);
      if (P.owner && !this.sameTeam(P.owner, e) && Math.hypot(P.owner.x - e.x, P.owner.z - e.z) < 2.3 && Math.random() < 0.08) raw.hit = true;
    }
    return raw;
  }
  cameraHint(ents) {
    return arenaHint(ents, { base: 12, spreadK: 0.8, center: V(this.puck.x, 0, this.puck.z), dir: V(0, -1.0, -0.9) });
  }
  hudLine(e) {
    return `${this.teamOf(e.id) ? 'B ⬇' : 'A ⬆'} · Gol: ${e.score}${this.puck.owner === e ? ' · 🏒 DİSK' : ''}`;
  }
  drawHUD(ctx, W, H, split, hud) {
    hud.roundRect(W / 2 - 120, 60, 240, 40, 12, 'rgba(255,255,255,0.92)');
    hud.text(`A  ${this.score[0]} – ${this.score[1]}  B`, W / 2, 81, { size: 26, color: '#1b2340', stroke: null });
    hud.text(`⏱ ${Math.max(0, Math.ceil(this.timeLimit - this.time))}`, W / 2 + 165, 81, { size: 20 });
  }
  results() {
    return this.teamResults(this.score[0], this.score[1], (s) => `${s} gol`);
  }
}

// ================================================================== CURLING
const AIM_MAX = 0.09, AIM_GREEN = 0.014, POW_GREEN = 0.05;

export class Curling extends Sport {
  static meta = {
    id: 'curling',
    name: 'Curling 2v2',
    icon: '🥌',
    teams: true,
    desc: 'Takımlar sırayla taş atar (takım başına 3). Atıcı iki kez basar: önce gidip gelen YÖN ibresini yeşilde durdur, sonra GÜÇ ibresini yeşilde durdur. Yukarı/Aşağı ile falso seçilir. Taşın yanında AKSİYON\'a hızlı bas = süpür (taş daha uzağa gider). Hedefe en yakın taşlar puan alır. Rakip süpürücüleri devirebilirsin!',
    controls: { move: 'Atıcı: Yukarı/Aşağı falso · Diğerleri: serbest hareket', action: '1. basış: yön · 2. basış: güç (ibreyi yeşilde durdur!) · Süpürme: hızlı bas', hit: 'Süpürücüyü devir!' },
  };
  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 150 });
    this.hx = 3;
    this.hz = 22;
    this.houseZ = -this.hz + 6;
    this.crowds = buildRink(this.scene, this.hx, this.hz, { lines: 'curling', crowd: true });
    this.stones = [];
    this.players.forEach((p) => {
      const e = this.makeEnt(p.id, { feet: 'boots', broom: true });
      Object.assign(e, { x: 0, z: 0, vx: 0, vz: 0, speed: 0, face: Math.PI, sweepT: 0 });
    });
    this.throwIdx = 0;
    this.order = [];
    for (let k = 0; k < 6; k++) {
      const team = k % 2;
      const member = this.teams[team][Math.floor(k / 2) % 2];
      this.order.push({ team, member });
    }
    this.phase = 'aim';
    this.splitDist = 24;
    this.setupThrow();
  }
  setupThrow() {
    const o = this.order[this.throwIdx];
    this.thrower = this.ents.find((e) => e.id === o.member);
    this.aim = 0;
    this.curl = Math.random() < 0.5 ? 1 : -1;
    this.power = -1; // locked power value (0..1), -1 = not chosen yet
    this.stage = 'dir'; // 'dir' -> 'power' -> release
    this.meterT = 0;
    this.aimT = 0;
    this.phase = 'aim';
    this.computeIdeal();
    const t = this.thrower;
    t.x = 0;
    t.z = this.hz - 3;
    t.vx = t.vz = 0;
    t.face = Math.PI;
    // teammates & opponents return to the sides if far
    for (const e of this.ents) {
      if (e === t) continue;
      if (e.z > this.hz - 5) {
        e.z = this.hz - 7;
        e.x = (e.id % 2 ? 1 : -1) * 1.8;
      }
    }
    const st = this.makeStone(o.team);
    st.x = 0;
    st.z = this.hz - 2.2;
    this.current = st;
  }
  makeStone(team) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.25, 16), toon(0x8a94a6));
    body.position.y = 0.13;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 16), toon(team ? 0xf4b400 : 0xe63946));
    top.position.y = 0.28;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.35), toon(team ? 0xf4b400 : 0xe63946));
    handle.position.y = 0.36;
    g.add(body, top, handle);
    this.scene.add(g);
    const s = { team, x: 0, z: 0, vx: 0, vz: 0, spin: 0, moving: false, out: false, g };
    this.stones.push(s);
    return s;
  }
  tick(dt, started) {
    const t = this.thrower;
    for (const e of this.ents) {
      const inp = e.input || {};
      const isAimer = e === t && this.phase === 'aim';
      if (started) skaterStep(e, inp, dt, this.hx + 1.5, this.hz, { acc: 14, max: 6, fric: 2.2, lock: isAimer });
      if (e.sweepT > 0) e.sweepT -= dt;
      if (started && !isAimer && inp.actionP && e.stun <= 0) {
        e.sweepT = 0.3;
        e.sweeping = true;
      }
      placeSkater(e);
      if (!e.char.fallen) e.char.setPose(isAimer ? 'aim' : e.sweepT > 0 ? 'sweep' : e.speed > 0.6 ? 'run' : 'stand', isAimer ? 1 : e.sweepT > 0 ? 3 : e.speed * 0.3);
    }
    if (started) {
      if (this.phase === 'aim') this.aimStep(t, t.input || {}, dt);
      else if (this.phase === 'roll') this.rollStep(dt);
      else if (this.phase === 'wait') {
        this.waitT -= dt;
        if (this.waitT <= 0) {
          this.throwIdx++;
          if (this.throwIdx < this.order.length) this.setupThrow();
          else this.phase = 'done';
        }
      }
      separate(this.ents, 0.9);
      for (const e of this.ents) if (e.input && e.input.hitP) this.tryHit(e, { reach: 2, filter: (a, x) => !this.sameTeam(a, x) && !(x === this.thrower && this.phase === 'aim') });
    }
    for (const s of this.stones) {
      s.g.position.set(s.x, 0, s.z);
      s.g.rotation.y += s.spin * dt;
      s.g.visible = !s.out;
    }
    for (const c of this.crowds) c.update(this.time, this.excite);
  }
  // Simulate an unswept throw and return where it stops.
  simThrow(aim, p, curl) {
    let x = Math.sin(aim) * 0.8, z = this.hz - 2.2;
    const v = 5.0 + p * 1.9;
    let vx = Math.sin(aim) * v, vz = -Math.cos(aim) * v;
    const dt = 1 / 60;
    for (let i = 0; i < 1200; i++) {
      const sp = Math.hypot(vx, vz);
      const nsp = Math.max(0, sp - 0.6 * dt);
      if (nsp <= 0.02) break;
      vx *= nsp / sp;
      vz *= nsp / sp;
      vx += curl * 0.08 * (1 - nsp / 7.5) * dt;
      x += vx * dt;
      z += vz * dt;
    }
    return { x, z };
  }
  // Ideal direction/power for the current curl: the centre of the green zones.
  computeIdeal() {
    let lo = 0, hi = 1;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (this.simThrow(0, m, this.curl).z > this.houseZ) lo = m;
      else hi = m;
    }
    this.idealP = clamp((lo + hi) / 2, 0.1, 0.9);
    lo = -0.09;
    hi = 0.09;
    for (let i = 0; i < 18; i++) {
      const m = (lo + hi) / 2;
      if (this.simThrow(m, this.idealP, this.curl).x < 0) lo = m;
      else hi = m;
    }
    this.idealAim = clamp((lo + hi) / 2, -0.07, 0.07);
  }
  // Oscillating needles (triangle waves).
  dirNeedle() {
    const u = (this.meterT / 1.7) % 2;
    return (u < 1 ? u : 2 - u) * 2 - 1; // -1..1
  }
  powNeedle() {
    const u = (this.meterT / 1.5) % 2;
    return u < 1 ? u : 2 - u; // 0..1
  }
  aimStep(t, inp, dt) {
    this.aimT += dt;
    this.meterT += dt;
    const st = this.current;
    if (this.stage === 'dir') {
      this.aim = this.dirNeedle() * AIM_MAX;
      if (t.stun <= 0 && (inp.upP || inp.downP)) {
        const c = inp.upP ? 1 : -1;
        if (c !== this.curl) {
          this.curl = c;
          this.computeIdeal();
        }
      }
    }
    st.x = Math.sin(this.aim) * 0.8;
    t.face = Math.PI - this.aim;
    if (t.stun <= 0 && inp.actionP) {
      if (this.stage === 'dir') this.lockDir();
      else return this.lockPower(this.powNeedle());
    }
    if (this.aimT > 14) {
      if (this.stage === 'dir') this.lockDir();
      this.lockPower(this.powNeedle());
    }
  }
  lockDir() {
    this.stage = 'power';
    this.meterT = 0;
    const good = Math.abs(this.aim - this.idealAim) < AIM_GREEN;
    sfx[good ? 'ding' : 'beep']();
    this.popup(good ? 'YÖN TAMAM!' : 'Yön kaçtı...', this.thrower.pos, good ? '#2bb673' : '#ff9f43', 24, 0.8);
  }
  lockPower(p) {
    this.power = p;
    this.release();
  }
  powerVal() {
    return this.power >= 0 ? this.power : this.powNeedle();
  }
  release() {
    const st = this.current;
    const p = this.powerVal();
    const v = 5.0 + p * 1.9;
    st.vx = Math.sin(this.aim) * v;
    st.vz = -Math.cos(this.aim) * v;
    st.spin = this.curl * 2;
    st.curl = this.curl;
    st.moving = true;
    this.phase = 'roll';
    this.thrower.char.swing();
    sfx.whoosh();
    const dp = p - this.idealP;
    this.say(`${this.name(this.thrower.id)} taşı bıraktı! ${Math.abs(dp) < POW_GREEN ? 'Mükemmel ağırlık!' : dp > 0 ? 'Çok sert!' : 'Çok yumuşak...'}`);
  }
  rollStep(dt) {
    let any = false;
    for (const s of this.stones) {
      if (!s.moving || s.out) continue;
      any = true;
      const sp = Math.hypot(s.vx, s.vz);
      // sweeping: anybody near the stone mashing action
      let swept = false;
      for (const e of this.ents) {
        if (e.sweepT > 0 && e.stun <= 0 && Math.hypot(e.x - s.x, e.z - s.z) < 2.3) {
          swept = true;
          if (Math.random() < 0.3) this.particles.burst(V(s.x, 0.1, s.z - 0.6), 2, 0xffffff, 1.5, 0.6);
        }
      }
      const dec = swept ? 0.32 : 0.6;
      const nsp = Math.max(0, sp - dec * dt);
      if (nsp <= 0.02) {
        s.vx = s.vz = 0;
        s.moving = false;
      } else {
        s.vx *= nsp / sp;
        s.vz *= nsp / sp;
        // curl grows as the stone slows
        const curlA = (s.curl || 0) * 0.08 * (1 - nsp / 7.5) * (swept ? 0.5 : 1);
        s.vx += curlA * dt;
      }
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      if (Math.abs(s.x) > this.hx - 0.3 || s.z < -this.hz + 0.6 || s.z > this.hz - 0.3) {
        s.out = true;
        s.moving = false;
        this.popup('DIŞARI!', V(s.x, 0, s.z), '#ff6b6b', 26);
        sfx.miss();
      }
      // stones vs players (fallen players are obstacles – comedy!)
      for (const e of this.ents) {
        const d = Math.hypot(e.x - s.x, e.z - s.z);
        if (d < 0.65 && sp > 0.5) {
          const nx = (s.x - e.x) / (d || 1), nz = (s.z - e.z) / (d || 1);
          const vn = s.vx * nx + s.vz * nz;
          if (!e.char.fallen) {
            // standing players hop out of the way
            e.x -= nx * (0.66 - d);
            e.z -= nz * (0.66 - d);
            e.vx -= nx * 2;
            e.vz -= nz * 2;
          } else if (vn < 0) {
            s.vx -= 1.6 * vn * nx;
            s.vz -= 1.6 * vn * nz;
            s.vx *= 0.6;
            s.vz *= 0.6;
            this.popup('TAŞ ÇARPTI!', e.pos, '#ffe14d', 26);
            this.say(`${this.name(e.id)} taşın önüne yattı! Curling'de böyle bir taktik yok!`);
          }
        }
      }
    }
    // stone-stone collisions
    for (let i = 0; i < this.stones.length; i++)
      for (let j = i + 1; j < this.stones.length; j++) {
        const a = this.stones[i], b = this.stones[j];
        if (a.out || b.out) continue;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.66 && d > 1e-4) {
          const nx = dx / d, nz = dz / d;
          const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          if (rel > 0) {
            a.vx -= rel * nx * 0.95;
            a.vz -= rel * nz * 0.95;
            b.vx += rel * nx * 0.95;
            b.vz += rel * nz * 0.95;
            a.moving = b.moving = true;
            any = true;
            sfx.click();
            this.popup('TAK!', V(b.x, 0, b.z), '#fff', 24, 0.6);
          }
          const p = (0.66 - d) / 2;
          a.x -= nx * p;
          a.z -= nz * p;
          b.x += nx * p;
          b.z += nz * p;
        }
      }
    if (!any) {
      this.phase = 'wait';
      this.waitT = 1.2;
      const st = this.current;
      const d = Math.hypot(st.x, st.z - this.houseZ);
      if (!st.out) this.popup(d < 0.4 ? 'TAM MERKEZ!' : d < 2.2 ? 'EVDE!' : 'KISA', V(st.x, 0, st.z), d < 2.2 ? '#2bb673' : '#fff', 30);
      if (d < 0.4) sfx.cheer();
    }
  }
  scoreNow() {
    const inHouse = this.stones.filter((s) => !s.out).map((s) => ({ team: s.team, d: Math.hypot(s.x, s.z - this.houseZ) })).filter((s) => s.d < 2.2 + 0.3);
    inHouse.sort((a, b) => a.d - b.d);
    if (!inHouse.length) return [0, 0];
    const best = inHouse[0].team;
    let n = 0;
    for (const s of inHouse) {
      if (s.team !== best) break;
      n++;
    }
    const r = [0, 0];
    r[best] = n;
    return r;
  }
  isOver() {
    return this.phase === 'done';
  }
  ai(e) {
    const raw = {};
    const t = this.thrower;
    const myTeam = this.teamOf(e.id);
    if (e === t && this.phase === 'aim') {
      // AI aims for the green zone with a skill-based error, pressing when the needle passes
      if (!e.aiPlan) {
        const sk = rand(0.4, 1);
        e.aiPlan = { wait: rand(0.6, 1.4), aimErr: rand(-1, 1) * AIM_GREEN * (2.2 - sk), powErr: rand(-1, 1) * POW_GREEN * (2.4 - sk) };
      }
      if (this.aimT > e.aiPlan.wait) {
        if (this.stage === 'dir') {
          if (Math.abs(this.aim - (this.idealAim + e.aiPlan.aimErr)) < 0.006) raw.action = true;
        } else if (this.meterT > 0.3 && Math.abs(this.powNeedle() - (this.idealP + e.aiPlan.powErr)) < 0.03) {
          raw.action = true;
          e.aiPlan = null;
        }
      }
      return raw;
    }
    const st = this.current;
    if (this.phase === 'roll' && st && st.moving) {
      const sp = Math.hypot(st.vx, st.vz);
      const stopZ = st.z - (sp * sp) / (2 * 0.6) * (st.vz < 0 ? 1 : -1);
      const ownStone = st.team === myTeam;
      // own team: sweep if it will stop short. Opponents: sweep past the tee line to push it out
      const shouldSweep = ownStone ? stopZ > this.houseZ + 0.3 : st.z < this.houseZ + 1 && stopZ > this.houseZ - 2.4;
      const side = e.id % 2 ? 1 : -1;
      if (shouldSweep || ownStone) {
        steerTo(raw, e, st.x + side * 1.0, st.z - 0.3, 0.4);
        if (shouldSweep && Math.hypot(e.x - st.x, e.z - st.z) < 2.2 && this.time - (e.aiSw || 0) > 0.12) {
          raw.action = true;
          e.aiSw = this.time;
        }
      } else steerTo(raw, e, side * 2.2, this.houseZ - 3, 0.8);
      // opponents harass sweepers
      for (const o of this.ents) {
        if (!this.sameTeam(o, e) && o.sweepT > 0 && Math.hypot(o.x - e.x, o.z - e.z) < 1.8 && Math.random() < 0.04) raw.hit = true;
      }
    } else {
      // idle positions near the house / hack
      const side = e.id % 2 ? 1 : -1;
      const tz = this.teamOf(e.id) === this.order[this.throwIdx]?.team ? this.hz - 6 : this.houseZ + 4;
      steerTo(raw, e, side * 2, tz, 1);
    }
    return raw;
  }
  cameraHint(ents) {
    // look down the sheet from behind the hack side
    const h = arenaHint(ents, { base: 9, spreadK: 0.9, dir: V(0, -0.9, -1.2), fov: 55 });
    return h;
  }
  viewOrder(e) {
    return e.z < 0 ? 0 : 1;
  }
  hudLine(e) {
    const t = this.teamOf(e.id);
    const left = this.order.slice(this.throwIdx + (this.phase === 'aim' ? 0 : 1)).filter((o) => o.team === t).length;
    const role = e === this.thrower && this.phase === 'aim' ? '🎯 ATICI' : e.sweepT > 0 ? '🧹 süpürüyor' : '';
    return `Takım ${t ? 'B (sarı)' : 'A (kırmızı)'} · taş: ${left} ${role}`;
  }
  hudBar(e) {
    return null;
  }
  drawHUD(ctx, W, H, split, hud) {
    const sc = this.scoreNow();
    hud.roundRect(W / 2 - 170, 60, 340, 40, 12, 'rgba(255,255,255,0.92)');
    hud.text(`A (kırmızı) ${sc[0]} – ${sc[1]} B (sarı)`, W / 2, 81, { size: 20, color: '#1b2340', stroke: null });
    if (this.phase === 'aim' && this.thrower) {
      const step = this.stage === 'dir' ? '1) YÖN: AKSİYON ile yeşilde durdur · Yukarı/Aşağı falso' : '2) GÜÇ: AKSİYON ile yeşilde durdur';
      hud.text(`${PLAYER_NAMES[this.thrower.id]} atıyor · Falso: ${this.curl > 0 ? '↻ sağa' : '↺ sola'}`, W / 2, 124, { size: 18, color: PLAYER_CSS[this.thrower.id] });
      hud.text(step, W / 2, 148, { size: 15, color: '#fff' });
      const bw = Math.min(360, W * 0.6), bh = 22, x0 = W / 2 - bw / 2;
      const meter = (y, label, val, green, width, active) => {
        ctx.save();
        ctx.globalAlpha = active ? 1 : 0.55;
        hud.roundRect(x0 - 70, y - 6, bw + 80, bh + 12, 10, 'rgba(20,30,60,0.75)');
        hud.text(label, x0 - 36, y + bh / 2 + 1, { size: 14, color: '#fff', stroke: null });
        ctx.fillStyle = '#e63946';
        ctx.fillRect(x0, y, bw, bh);
        // yellow "close" band then green bullseye
        ctx.fillStyle = '#f4b400';
        ctx.fillRect(x0 + (green - width * 2.2) * bw, y, width * 4.4 * bw, bh);
        ctx.fillStyle = '#2bb673';
        ctx.fillRect(x0 + (green - width) * bw, y, width * 2 * bw, bh);
        ctx.fillStyle = '#fff';
        const nx = x0 + clamp(val, 0, 1) * bw;
        ctx.fillRect(nx - 2.5, y - 5, 5, bh + 10);
        ctx.restore();
      };
      const toU = (a) => (a / AIM_MAX + 1) / 2;
      meter(166, 'YÖN', toU(this.aim), toU(this.idealAim), AIM_GREEN / AIM_MAX / 2, this.stage === 'dir');
      meter(204, 'GÜÇ', this.stage === 'dir' ? 0 : this.powNeedle(), this.idealP, POW_GREEN, this.stage === 'power');
    }
  }
  results() {
    const s = this.scoreNow();
    return this.teamResults(s[0], s[1], (x) => `${x} sayı`);
  }
}
