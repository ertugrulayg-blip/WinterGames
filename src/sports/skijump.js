// Ski Jumping: four jumpers side-by-side on one wide hill.
import * as THREE from 'three';
import { Sport } from './base.js';
import { clamp, rand, pick, damp } from '../util.js';
import { toon, PLAYER_CSS } from '../character.js';
import { addTrees, addMountains, addCrowd, makeBanner, PALETTE } from '../world.js';
import { sfx } from '../audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const G = 9.8;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class SkiJump extends Sport {
  static meta = {
    id: 'skijump',
    name: 'Kayakla Atlama',
    icon: '🦅',
    teams: false,
    desc: 'Dördünüz aynı anda, yan yana atlıyorsunuz! İniş rampasında AKSİYON basılı = hız. Masanın ucunda YUKARI bas (zamanlama!). Havada Sağ/Sol ile dengede kal, yere inerken AŞAĞI bas (telemark).',
    controls: { move: 'Yukarı: sıçra · Sağ/Sol: denge · Aşağı: telemark iniş', action: 'Basılı tut: tuck (hız)', hit: 'Yandakinin dengesini boz!' },
  };

  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 60 });
    this.K = 100;
    this.inrunLen = 95;
    this.inrunAngle = 0.62; // rad
    this.liftK = 0.0007;
    this.buildHill();
    const lanes = [-6, -2, 2, 6];
    this.players.forEach((p, i) => {
      const e = this.makeEnt(p.id, { feet: 'skis' });
      Object.assign(e, { x: lanes[i], u: 0, v: 0, phase: 'inrun', z: 0, y: 0, vz: 0, vy: 0, bal: 0, balV: 0, jumpQ: 0, dist: 0, style: 0, tele: -9, crashed: false, landed: false, aiJumpAt: rand(1.2, 3.5) * 0 });
      this.placeJumper(e);
    });
    this.splitDist = 30;
    this.startStagger = this.ents.map((_, i) => i * 0);
  }

  // inrun: straight line ending at table (z=0,y=0)
  inrunPos(u) {
    // u = distance travelled along inrun (0..inrunLen). Curved transition near the end.
    const L = this.inrunLen;
    const rem = L - u;
    const ang = this.inrunAngle * smooth(0, 22, rem) + 0.18 * (1 - smooth(0, 22, rem));
    // integrate approximate position: precomputed table
    const i = clamp(Math.floor(u), 0, this.inrunTable.length - 1);
    const p = this.inrunTable[i];
    return { z: p.z, y: p.y, ang };
  }

  landY(z) {
    if (z < 0) return -3;
    const i = clamp(Math.floor(z), 0, this.landTable.length - 2);
    const t = z - i;
    return this.landTable[i] * (1 - t) + this.landTable[i + 1] * t;
  }
  landSlope(z) {
    return 0.12 + 0.62 * smooth(0, 30, z) - 0.72 * smooth(105, 150, z);
  }

  buildHill() {
    // inrun table (from top to table edge)
    const L = this.inrunLen;
    this.inrunTable = [];
    let z = 0, y = 0;
    const pts = [];
    for (let rem = 0; rem <= L; rem += 1) {
      const ang = this.inrunAngle * smooth(0, 22, rem) + 0.18 * (1 - smooth(0, 22, rem));
      pts.push({ z, y, ang });
      z -= Math.cos(ang);
      y += Math.sin(ang);
    }
    pts.reverse(); // now index 0 = top
    this.inrunTable = pts.map((p) => ({ z: p.z, y: p.y }));
    // landing hill
    this.landTable = [];
    let ly = -3;
    for (let zz = 0; zz <= 260; zz++) {
      this.landTable.push(ly);
      ly -= this.landSlope(zz);
    }
    const W = 22;
    // inrun mesh
    const mk = (rows, colsX, fn, colorFn) => {
      const pos = [], col = [], idx = [];
      const c = new THREE.Color();
      rows.forEach((r, i) => {
        colsX.forEach((x, j) => {
          const p = fn(r, x);
          pos.push(p.x, p.y, p.z);
          c.setHex(colorFn(r, x));
          col.push(c.r, c.g, c.b);
          if (i < rows.length - 1 && j < colsX.length - 1) {
            const a = i * colsX.length + j;
            idx.push(a, a + colsX.length, a + 1, a + 1, a + colsX.length, a + colsX.length + 1);
          }
        });
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    };
    const inrunRows = this.inrunTable.filter((_, i) => i % 2 === 0 || i === this.inrunTable.length - 1);
    const xs = [-W / 2 - 1, -W / 2, -8, -4, 0, 4, 8, W / 2, W / 2 + 1];
    const inrun = mk(inrunRows, xs, (r, x) => V(x, r.y + (Math.abs(x) > W / 2 ? 1 : 0), r.z), (r, x) => (Math.abs(x) >= W / 2 ? 0x2f80ed : [-4, 4, -8, 8].includes(x) || x === 0 ? 0xbfe6ff : 0xe9f1fb));
    this.scene.add(inrun);
    // support tower under inrun
    const top = this.inrunTable[0];
    const tower = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 1, Math.abs(top.z) * 0.9), new THREE.MeshLambertMaterial({ color: 0xe8d9c0 }));
    tower.scale.y = 1;
    const towerH = top.y + 40;
    tower.geometry = new THREE.BoxGeometry(W - 2, towerH, 8);
    tower.position.set(0, top.y - towerH / 2 - 0.5, top.z - 3.5); // start platform behind the gate
    this.scene.add(tower);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 30, 6), new THREE.MeshLambertMaterial({ color: 0xe8d9c0 }));
    legs.position.set(0, -18, -30);
    this.scene.add(legs);
    // landing hill
    const landRows = [];
    for (let zz = -2; zz <= 255; zz += 2) landRows.push(zz);
    const lx = [-70, -W / 2 - 4, -W / 2, -4, 0, 4, W / 2, W / 2 + 4, 70];
    const land = mk(
      landRows,
      lx,
      (zz, x) => V(x, (zz < 0 ? this.landY(0) : this.landY(zz)) + (Math.abs(x) > W / 2 ? (Math.abs(x) - W / 2) * 0.12 + 0.3 : 0), zz),
      (zz, x) => {
        if (Math.abs(x) > W / 2 + 3) return PALETTE.snow;
        if (Math.abs(x) > W / 2) return 0x2f80ed;
        if (Math.abs(zz - this.K) < 1.1) return 0xe63946;
        if (zz > 60 && zz < 150 && Math.round(zz) % 10 === 0) return 0x9fd0ff;
        return 0xf4f8ff;
      }
    );
    this.scene.add(land);
    // distance boards
    for (let m = 60; m <= 150; m += 10) {
      for (const sd of [-1, 1]) {
        const b = makeBanner(String(m), 2.2, 1, m === this.K - 5 ? '#e63946' : '#1b2340');
        b.position.set(sd * (W / 2 + 2), this.landY(m) + 1.2, m);
        b.rotation.y = -sd * Math.PI / 2;
        this.scene.add(b);
      }
    }
    const kline = makeBanner('K', 1.2, 1, '#e63946');
    kline.position.set(W / 2 + 4, this.landY(this.K) + 2.5, this.K);
    kline.rotation.y = -Math.PI / 2;
    this.scene.add(kline);
    // crowd at outrun
    for (const sd of [-1, 1]) {
      const at = (a, row) => {
        const ax = W / 2 + 10 + row * 1.1;
        return V(sd * ax, this.landY(200 + a) + (ax - W / 2) * 0.12 + 0.3, 200 + a);
      };
      const cr = addCrowd(this.scene, at(0, 0), V(0, 0, 1), 40, 4, 4 + sd, at);
      (this.crowds = this.crowds || []).push(cr);
    }
    // trees
    const trees = [];
    for (let zz = -80; zz < 250; zz += 7) for (const sd of [-1, 1]) if (Math.random() < 0.6) trees.push(V(sd * rand(W / 2 + 14, 60), zz < 0 ? -40 + Math.random() * 10 : this.landY(zz) + (rand(W / 2 + 14, 60) - W / 2) * 0.12, zz));
    addTrees(this.scene, trees);
    addMountains(this.scene, V(0, -80, 100), 500, 12);
    // table lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, 0.6), toon(0xe63946));
    lip.position.set(0, -0.1, 0);
    this.scene.add(lip);
  }

  placeJumper(e) {
    let p, dir = V(0, 0, 1), up = null;
    if (e.phase === 'inrun') {
      const ip = this.inrunPos(e.u);
      p = V(e.x, ip.y, ip.z);
      dir = V(0, -Math.sin(ip.ang), Math.cos(ip.ang));
      e.char.place(p, V(0, 0, 1));
      e.char.body.rotation.x += 0; // keep upright
      e.char.root.rotation.x = ip.ang * 0.6;
      e.char.lift = 0;
    } else if (e.phase === 'air') {
      p = V(e.x, this.landY(e.z), e.z);
      e.char.place(p, V(0, 0, 1));
      e.char.root.rotation.x = 0;
      e.char.lift = e.y - this.landY(e.z);
    } else {
      p = V(e.x, this.landY(e.z), e.z);
      e.char.place(p, V(0, 0, 1));
      e.char.root.rotation.x = Math.atan(this.landSlope(e.z)) * 0.8;
      e.char.lift = 0;
    }
    e.pos.copy(p);
    if (e.phase === 'air') e.pos.y = e.y;
    e.fwd.set(0, 0, 1);
  }

  tick(dt, started) {
    for (const e of this.ents) {
      const inp = e.input || {};
      if (started) this.stepJumper(e, inp, dt);
      this.placeJumper(e);
      this.poseJumper(e);
    }
    if (started) {
      for (const e of this.ents) {
        if (e.input && e.input.hitP && e.phase !== 'out') this.tryHit(e, { reach: 4.6, filter: (a, t) => t.phase !== 'out' && !t.crashed });
      }
    }
    if (this.crowds) for (const c of this.crowds) c.update(this.time, this.excite);
  }

  stepJumper(e, inp, dt) {
    const stun = e.stun > 0;
    if (e.phase === 'inrun') {
      const ip = this.inrunPos(e.u);
      const tuck = inp.action && !stun;
      e.tuck = tuck;
      const a = G * Math.sin(ip.ang) * 0.85 - (tuck ? 0.0016 : 0.0045) * e.v * e.v - 0.05 * e.v;
      e.v += a * dt;
      if (inp.upP && !e.jumpPressed) {
        e.jumpPressed = true;
        const rem = this.inrunLen - e.u;
        e.jumpQ = rem < 0 ? 0 : clamp(1 - Math.abs(rem - 1.5) / 7, 0, 1);
        if (rem > 10) e.jumpQ = 0.1;
      }
      e.u += e.v * dt;
      if (e.u >= this.inrunLen) {
        // takeoff
        e.phase = 'air';
        const q = e.jumpPressed ? e.jumpQ : 0.15;
        e.z = 0;
        e.y = 0;
        e.vz = e.v * Math.cos(0.18);
        e.vy = -e.v * Math.sin(0.18) + 1 + q * 4.2;
        e.bal = rand(-0.15, 0.15);
        this.popup(q > 0.85 ? 'MÜKEMMEL!' : q > 0.5 ? 'İYİ' : q > 0.2 ? 'GEÇ/ERKEN' : 'ZIPLAMADI!', e.pos, q > 0.85 ? '#2bb673' : q > 0.5 ? '#bde0fe' : '#ff6b6b', 30);
        sfx.whoosh();
      }
    } else if (e.phase === 'air') {
      // balance wobble
      e.balV += (Math.random() - 0.5) * 6 * dt + e.bal * 1.2 * dt;
      if (!stun) e.balV -= (inp.x || 0) * 3.2 * dt;
      e.balV *= 1 - 1.2 * dt;
      e.bal += e.balV * dt;
      const lift = this.liftK * e.vz * e.vz * (1 - clamp(Math.abs(e.bal), 0, 1) * 0.7);
      e.vy += (-G + lift * G) * dt;
      e.vz -= 0.0009 * e.vz * e.vz * dt;
      e.x += e.bal * 2.5 * dt;
      e.x = clamp(e.x, -10, 10);
      e.z += e.vz * dt;
      e.y += e.vy * dt;
      if (inp.downP) e.tele = this.time;
      const ground = this.landY(e.z);
      if (e.y <= ground) this.land(e);
    } else if (e.phase === 'out') {
      const slope = this.landSlope(e.z);
      e.v = Math.max(0, e.v + (G * slope * 0.5 - 0.6 - e.v * 0.12) * dt);
      if (e.z > 215) e.v = Math.max(0, e.v - 8 * dt);
      e.z += e.v * dt;
      e.x = damp(e.x, e.lane0 ?? e.x, 1, dt);
    }
  }

  land(e) {
    e.phase = 'out';
    e.dist = Math.round(e.z * 2) / 2;
    e.v = Math.hypot(e.vz, e.vy) * 0.75;
    const bad = Math.abs(e.bal) > 0.85 || e.airHit;
    const tele = this.time - e.tele < 0.9;
    if (bad) {
      e.crashed = true;
      this.knockDown(e, 2.5);
      e.style = 2;
      this.popup(`${e.dist} m – DÜŞTÜ!`, e.pos, '#ff6b6b', 30, 2);
      this.say(pick([`${this.name(e.id)} inişi yüzüyle yaptı!`, `${this.name(e.id)} karla bütünleşti!`, `Ayyy! ${this.name(e.id)} yuvarlanarak ilerliyor!`]));
      sfx.slip();
    } else {
      e.style = Math.round((tele ? 17 : 13) + (1 - Math.abs(e.bal)) * 3);
      this.popup(`${e.dist} m${tele ? ' TELEMARK!' : ''}`, e.pos, e.dist >= this.K ? '#ffe14d' : '#fff', 34, 2);
      sfx.land();
      e.char.bounce(0.4);
      if (e.dist >= this.K + 10) {
        this.say(`${this.name(e.id)} ${e.dist} metre! Tepe rekoru!`);
        sfx.cheer();
        this.excite = 1;
      }
    }
    e.score = e.dist * 1.2 + e.style * 3;
    this.particles.burst(e.pos, 20, 0xffffff, 6, 3);
  }

  onHit(att, tgt) {
    if (tgt.phase === 'air') {
      tgt.balV += (tgt.x > att.x ? 1 : -1) * 2.5;
      tgt.airHit = Math.random() < 0.35;
      tgt.char.bounce(0.5);
      this.popup(pick(['PAT!', 'DÜRT!', 'HOOP!']), tgt.pos, '#ffe14d', 34);
      this.say(`${this.name(att.id)} havada ${this.name(tgt.id)} ile kapıştı!`);
      sfx.bonk();
      return;
    }
    if (tgt.phase === 'inrun') {
      tgt.v *= 0.85;
      tgt.char.bounce(0.6);
      tgt.stun = 0.6;
      this.popup('DÜRT!', tgt.pos, '#ffe14d', 30);
      sfx.bonk();
    }
  }

  poseJumper(e) {
    const ch = e.char;
    if (ch.fallen) return;
    if (e.phase === 'inrun') ch.setPose(e.tuck ? 'tuck' : 'ski', 1);
    else if (e.phase === 'air') {
      ch.setPose(this.time - e.tele < 0.9 ? 'ski' : 'flyV', 1);
      ch.lean = -e.bal * 0.6;
    } else {
      ch.lean = 0;
      ch.setPose(e.v < 1 ? (e.crashed ? 'sad' : 'cheer') : 'ski', 1);
    }
  }

  ai(e) {
    const raw = {};
    if (e.phase === 'inrun') {
      raw.action = e.u < this.inrunLen - 20 || Math.random() < 0.9;
      const rem = this.inrunLen - e.u;
      const target = 1.5 + (Math.random() - 0.5) * 6 * (1 - (e.aiSk ?? (e.aiSk = rand(0.6, 1))));
      if (!e.jumpPressed && rem < target + e.v * 0.02) raw.up = true;
    } else if (e.phase === 'air') {
      const want = clamp(e.bal * 2 + e.balV * 0.8, -1, 1);
      raw.right = want > 0.2 && Math.random() < 0.85;
      raw.left = want < -0.2 && Math.random() < 0.85;
      const ground = this.landY(e.z + e.vz * 0.5);
      if (e.y - ground < 4 && Math.random() < 0.3) raw.down = true;
      this.aiMaybeHit(e, raw, 0.01, 4);
    }
    return raw;
  }

  isOver() {
    return this.ents.every((e) => e.phase === 'out' && e.v < 0.5);
  }

  // Surface height under world z (inrun behind the table, landing hill after it).
  groundAt(z) {
    if (z >= 0) return this.landY(z);
    const t = this.inrunTable; // index 0 = top (most negative z), last = table edge (z=0)
    if (z <= t[0].z) return t[0].y;
    for (let i = t.length - 1; i > 0; i--) {
      if (z >= t[i - 1].z) {
        const k = (z - t[i - 1].z) / (t[i].z - t[i - 1].z || 1);
        return t[i - 1].y + (t[i].y - t[i - 1].y) * k;
      }
    }
    return t[0].y;
  }

  // Chase camera behind the jumpers (they all travel towards +z).
  cameraHint(ents) {
    const c = new THREE.Vector3();
    for (const e of ents) c.add(e.pos);
    c.multiplyScalar(1 / ents.length);
    let spread = 0;
    for (const e of ents) spread = Math.max(spread, Math.abs(e.pos.x - c.x) * 0.6 + Math.abs(e.pos.z - c.z));
    let rearZ = Infinity;
    for (const e of ents) rearZ = Math.min(rearZ, e.pos.z);
    const air = ents.some((e) => e.phase === 'air');
    const back = (air ? 11 : 9) + spread * 0.6;
    // on the inrun, back off *along the slope* so the lip never blocks the view
    let ang = 0.1;
    if (!air) {
      let rearU = Infinity;
      for (const e of ents) if (e.phase === 'inrun') rearU = Math.min(rearU, e.u);
      if (rearU < Infinity) ang = this.inrunPos(rearU).ang;
    }
    const pos = V(c.x * 0.5, c.y + Math.sin(ang) * back + (air ? 4.5 : 3.5) + spread * 0.25, rearZ - Math.cos(ang) * back);
    // keep clear of the inrun / hill surface behind the jumpers
    let g = -Infinity;
    for (let dz = 0; dz <= back + 2; dz += 2) g = Math.max(g, this.groundAt(pos.z + dz));
    pos.y = Math.max(pos.y, g + 2.5);
    const look = air ? c.clone().add(V(0, -2.5, 14)) : c.clone().add(V(0, -Math.sin(ang) * 8 - 0.5, Math.cos(ang) * 8));
    return { pos, look, fov: 64 };
  }

  viewOrder(e) {
    return -e.z - e.u;
  }

  hudLine(e) {
    if (e.phase === 'inrun') return `Hız ${Math.round(e.v * 3.6)} km/s${e.jumpPressed ? ' · Sıçradı' : ''}`;
    if (e.phase === 'air') return `UÇUŞ ${Math.round(e.z)} m · Denge ${e.bal > 0.4 ? '⟹' : e.bal < -0.4 ? '⟸' : '✓'}`;
    return `${e.dist} m · Stil ${e.style} · ${e.score.toFixed(1)} p`;
  }
  hudBar(e) {
    if (e.phase === 'air') return { v: 1 - clamp(Math.abs(e.bal), 0, 1), color: Math.abs(e.bal) > 0.6 ? '#e63946' : '#2bb673' };
    return null;
  }

  results() {
    return this.rank(this.ents.map((e) => ({ ids: [e.id], value: -e.score, text: `${e.dist} m · ${e.score.toFixed(1)} puan${e.crashed ? ' (düştü)' : ''}` })));
  }
}
