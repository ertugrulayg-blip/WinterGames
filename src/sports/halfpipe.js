// Freestyle Skiing – Halfpipe. Four riders share one pipe: fly, spin, flip, grab… and collide.
import * as THREE from 'three';
import { Sport } from './base.js';
import { clamp, rand, pick, damp, wrapAngle } from '../util.js';
import { toon, PLAYER_COLORS } from '../character.js';
import { addTrees, addMountains, addCrowd, makeBanner, PALETTE } from '../world.js';
import { sfx } from '../audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const G = 9.8;
const F = 3.5; // half flat width
const R = 6; // transition radius
const Q = F + (Math.PI * R) / 2; // half cross-section arc length
const SLOPE = 0.3;
const LEN = 380;

function cross(q) {
  const a = Math.abs(q), s = Math.sign(q) || 1;
  if (a <= F) return { x: q, y: 0, phi: 0 };
  const phi = Math.min((a - F) / R, Math.PI / 2);
  return { x: s * (F + R * Math.sin(phi)), y: R * (1 - Math.cos(phi)), phi: s * phi };
}

export class Halfpipe extends Sport {
  static meta = {
    id: 'halfpipe',
    name: 'Serbest Stil – Halfpipe',
    icon: '🤸',
    teams: false,
    desc: 'Dört kişi aynı halfpipe\'ta! Duvardan uçarken: Sağ/Sol = dönüş (spin), Yukarı/Aşağı = takla, AKSİYON = grab. Dudağa yaklaşırken AKSİYON = daha yüksek pop. Düz inmezsen düşersin!',
    controls: { move: 'Havada: Sağ/Sol spin · Yukarı/Aşağı takla', action: 'Duvar tepesinde: pop · Havada: grab', hit: 'Yanından geçene çelme!' },
  };

  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 70 });
    this.buildPipe();
    this.players.forEach((p, i) => {
      const e = this.makeEnt(p.id, { feet: 'skis', poles: true });
      Object.assign(e, { z: 4 + i * 2.5, q: (i % 2 ? 1 : -1) * (1 + i), vq: (i % 2 ? -1 : 1) * 12, vz: 6, air: false, ay: 0, avy: 0, side: 1, spin: 0, flip: 0, spinV: 0, flipV: 0, grab: 0, score: 0, tricks: 0, done: false, aiPlan: null });
    });
    this.splitDist = 26;
  }

  baseY(z) {
    return -SLOPE * z;
  }

  buildPipe() {
    const pos = [], col = [], idx = [];
    const cols = [];
    cols.push(-Q - 14, -Q - 1.2);
    for (let k = 0; k <= 24; k++) cols.push(-Q + (k / 24) * 2 * Q);
    cols.push(Q + 1.2, Q + 14);
    const rows = [];
    for (let z = -10; z <= LEN + 30; z += 2) rows.push(z);
    const c = new THREE.Color();
    rows.forEach((z, i) => {
      cols.forEach((q, j) => {
        let x, y, hex;
        if (Math.abs(q) > Q) {
          const s = Math.sign(q);
          x = s * (F + R + (Math.abs(q) - Q));
          y = R + (Math.abs(q) - Q > 1.3 ? 0.3 : 0);
          hex = Math.abs(q) - Q < 1.3 ? 0x2f80ed : PALETTE.snow;
        } else {
          const cr = cross(q);
          x = cr.x;
          y = cr.y;
          hex = Math.abs(q) < F ? (Math.floor(z / 10) % 2 ? 0xe9f1fb : 0xdde9f7) : 0xf4f8ff;
        }
        pos.push(x, y + this.baseY(z), z);
        c.setHex(hex);
        col.push(c.r, c.g, c.b);
        if (i < rows.length - 1 && j < cols.length - 1) {
          const a = i * cols.length + j;
          idx.push(a, a + cols.length, a + 1, a + 1, a + cols.length, a + cols.length + 1);
        }
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    // crowds and decor along the deck
    for (let z = 40; z < LEN; z += 70) {
      for (const sd of [-1, 1]) {
        const at = (a, row) => V(sd * (F + R + 9 + row * 1.1), R + 0.3 + this.baseY(z + a), z + a);
        const cr = addCrowd(this.scene, at(0, 0), V(0, 0, 1), 26, 3, z + sd, at);
        (this.crowds = this.crowds || []).push(cr);
      }
    }
    const trees = [];
    for (let z = -20; z < LEN + 40; z += 6) for (const sd of [-1, 1]) if (Math.random() < 0.5) trees.push(V(sd * rand(F + R + 16, 70), R + this.baseY(z), z));
    addTrees(this.scene, trees);
    addMountains(this.scene, V(0, -60, LEN / 2), 480, 5);
    const fin = makeBanner('FİNİŞ', 2 * (F + R) + 2, 1.6, '#e63946');
    fin.position.set(0, this.baseY(LEN) + R + 3, LEN);
    this.scene.add(fin);
  }

  tick(dt, started) {
    for (const e of this.ents) {
      if (started && !e.done) this.stepRider(e, e.input || {}, dt);
      this.placeRider(e);
    }
    if (started) {
      // collisions: riders bumping into each other
      for (let i = 0; i < this.ents.length; i++)
        for (let j = i + 1; j < this.ents.length; j++) {
          const a = this.ents[i], b = this.ents[j];
          if (a.air || b.air || a.done || b.done) continue;
          if (Math.abs(a.z - b.z) < 1.2 && Math.abs(a.q - b.q) < 1.0) {
            const s = a.q < b.q ? -1 : 1;
            a.vq += s * 3;
            b.vq -= s * 3;
            sfx.boing();
          }
        }
      for (const e of this.ents) if (e.input && e.input.hitP && !e.done) this.tryHit(e, { reach: 2.6, filter: (a, t) => !t.done });
    }
    if (this.crowds) for (const c of this.crowds) c.update(this.time, this.excite);
  }

  stepRider(e, inp, dt) {
    const stun = e.stun > 0;
    e.vz = clamp(e.vz + (G * SLOPE * 0.25 - 0.08 * e.vz) * dt, 4, 11);
    e.z += e.vz * dt;
    if (e.z >= LEN) {
      e.done = true;
      this.popup(`${Math.round(e.score)} PUAN`, e.pos, '#ffe14d', 34, 2);
      sfx.ding();
      return;
    }
    if (!e.air) {
      const cr = cross(e.q);
      // gravity along the transition
      e.vq += -G * Math.sin(cr.phi) * dt;
      // automatic pumping keeps amplitude alive; pop near the lip adds energy
      const goingUp = Math.sign(e.vq) === Math.sign(e.q) && Math.abs(e.q) > F;
      if (Math.abs(e.q) < F) e.vq = (Math.sign(e.vq) || 1) * damp(Math.abs(e.vq), stun ? 9 : 12.6, 2.5, dt);
      if (!stun && inp.actionP && goingUp && Math.abs(e.q) > Q - 4) {
        e.pop = 1;
        this.popup('POP!', e.pos, '#bde0fe', 22, 0.5);
      }
      e.q += e.vq * dt;
      if (Math.abs(e.q) >= Q) {
        // launch!
        e.air = true;
        e.side = Math.sign(e.q);
        e.q = e.side * Q;
        e.avy = Math.abs(e.vq) * 0.9 + (e.pop ? 3.5 : 0);
        e.ay = 0;
        e.pop = 0;
        e.spin = 0;
        e.flip = 0;
        e.grab = 0;
        e.vq = 0;
        sfx.whoosh();
      }
      // steering a little on the flat lets you avoid others
      if (!stun) e.vq += (inp.x || 0) * 1.2 * dt;
    } else {
      e.avy -= G * dt;
      e.ay += e.avy * dt;
      if (!stun) {
        e.spinV = damp(e.spinV, (inp.x || 0) * 9, 10, dt);
        e.flipV = damp(e.flipV, (inp.y || 0) * 7, 10, dt);
        if (inp.action) e.grab += dt;
      } else {
        e.spinV = damp(e.spinV, 0, 4, dt);
        e.flipV = damp(e.flipV, 0, 4, dt);
      }
      e.spin += e.spinV * dt;
      e.flip += e.flipV * dt;
      if (e.ay <= 0 && e.avy < 0) this.landRider(e);
    }
  }

  landRider(e) {
    e.air = false;
    e.vq = -e.side * Math.max(5, Math.abs(e.avy) * 0.95);
    e.q = e.side * (Q - 0.05);
    const spinErr = Math.abs(wrapAngle(e.spin * 2) / 2); // multiples of 180° are fine
    const flipErr = Math.abs(wrapAngle(e.flip));
    const halfTurns = Math.round(Math.abs(e.spin) / Math.PI);
    const flips = Math.round(Math.abs(e.flip) / (Math.PI * 2));
    if (spinErr > 0.55 || flipErr > 0.7 || e.airHit) {
      e.airHit = false;
      this.knockDown(e, 1.4);
      e.vq *= 0.4;
      this.popup(pick(['DÜŞTÜ!', 'ÇAKILDI!', 'AYYY!']), e.pos, '#ff6b6b', 34);
      if (Math.random() < 0.6) this.say(pick([`${this.name(e.id)} dönmeyi biliyor, durmayı bilmiyor!`, `${this.name(e.id)} halfpipe'ın dibinde dinleniyor.`, `${this.name(e.id)}: "Planladığım buydu!"`]));
      sfx.slip();
      e.combo = 0;
      return;
    }
    let pts = 2 + halfTurns * 6 + flips * 15 + Math.min(e.grab, 1.5) * 8;
    e.combo = (e.combo || 0) + 1;
    if (halfTurns + flips > 0) pts *= 1 + Math.min(e.combo, 5) * 0.1;
    e.score += pts;
    e.tricks++;
    const names = [];
    if (halfTurns) names.push(String(halfTurns * 180));
    if (flips) names.push(flips > 1 ? `${flips}x TAKLA` : 'TAKLA');
    if (e.grab > 0.3) names.push('GRAB');
    const label = names.length ? names.join(' + ') : 'düz iniş';
    this.popup(`${label} +${Math.round(pts)}`, e.pos, pts > 40 ? '#ffe14d' : '#fff', pts > 40 ? 34 : 24, 1.4);
    if (pts > 50) {
      this.excite = 1;
      sfx.cheer();
      this.say(`${this.name(e.id)}: ${label}! Muhteşem!`);
    } else sfx.land();
    e.spin = 0;
    e.flip = 0;
  }

  placeRider(e) {
    const ch = e.char;
    let x, y;
    if (e.air) {
      x = e.side * (F + R - 0.4);
      y = R + e.ay;
    } else {
      const cr = cross(e.q);
      x = cr.x;
      y = cr.y;
    }
    const base = this.baseY(e.z);
    const p = V(x, base + y, e.z);
    e.pos.copy(p);
    e.fwd.set(0, -SLOPE, 1).normalize();
    // orientation: surface normal on the wall
    if (!e.air) {
      const cr = cross(e.q);
      const n = V(-Math.sin(cr.phi), Math.cos(cr.phi), 0);
      ch.place(p, V(0, 0, 1), n);
      ch.lift = 0;
      ch.yaw = 0;
      ch.body.rotation.x = 0;
      if (!ch.fallen) ch.setPose(e.done ? 'cheer' : 'ski', 1);
      ch.shadow.visible = true;
    } else {
      ch.place(p, V(0, 0, 1), V(-e.side * 0.2, 1, 0).normalize());
      ch.lift = 0;
      if (!ch.fallen) {
        ch.setPose(e.grab > 0 && e.input && e.input.action ? 'grab' : 'air', 1);
        ch.yaw = e.spin;
      }
    }
  }

  // ensure flips are visible: apply after character update via root tilt
  update(dt) {
    super.update(dt);
    for (const e of this.ents) {
      if (e.air && !e.char.fallen) e.char.lifter.rotation.x = e.flip;
      else e.char.lifter.rotation.x = 0;
    }
  }

  onHit(att, tgt) {
    if (tgt.air) {
      tgt.airHit = true;
      this.popup('ÇELME!', tgt.pos, '#ffe14d', 30);
      sfx.bonk();
      return;
    }
    this.knockDown(tgt, 1.2, att);
    tgt.vq *= 0.3;
  }

  ai(e) {
    const raw = {};
    if (!e.air) {
      if (Math.abs(e.q) > Q - 4 && Math.sign(e.vq) === Math.sign(e.q) && Math.random() < 0.15) raw.action = true;
      e.aiPlan = null;
      this.aiMaybeHit(e, raw, 0.01, 2.2);
      return raw;
    }
    if (!e.aiPlan) {
      // time in air ≈ 2*avy/G
      const T = (2 * e.avy) / G;
      const sk = e.aiSk ?? (e.aiSk = rand(0.6, 1));
      const halfTurns = Math.max(0, Math.floor((T - 0.35) * 9 * 0.8 / Math.PI));
      const pick2 = Math.random();
      e.aiPlan = { spin: pick2 < 0.6 ? Math.min(halfTurns, 4) * Math.PI * (Math.random() < 0.5 ? 1 : -1) : 0, flip: pick2 > 0.75 && T > 1.3 ? Math.PI * 2 : 0, grab: Math.random() < 0.6, err: (1 - sk) * 1.2 * (Math.random() - 0.5) };
    }
    const pl = e.aiPlan;
    const rs = pl.spin + pl.err - e.spin;
    if (Math.abs(rs) > 0.25) raw[rs > 0 ? 'right' : 'left'] = true;
    const rf = pl.flip - e.flip;
    if (Math.abs(rf) > 0.3) raw[rf > 0 ? 'up' : 'down'] = true;
    raw.action = pl.grab && e.ay > 1.5;
    return raw;
  }

  isOver() {
    return this.ents.every((e) => e.done);
  }

  cameraHint(ents) {
    const c = new THREE.Vector3();
    for (const e of ents) c.add(e.pos);
    c.multiplyScalar(1 / ents.length);
    let spread = 0;
    for (const e of ents) spread = Math.max(spread, e.pos.distanceTo(c));
    c.x *= 0.3;
    const pos = c.clone().add(V(0, 9 + spread * 0.5, -16 - spread * 1.1));
    return { pos, look: c.clone().add(V(0, 1, 4)), fov: 62 };
  }
  viewOrder(e) {
    return -e.z;
  }
  hudLine(e) {
    return `${Math.round(e.score)} puan · ${e.tricks} hareket${e.air ? ' · HAVADA' : ''}`;
  }
  hudBar(e) {
    return { v: e.z / LEN, color: '#9b5de5' };
  }
  results() {
    return this.rank(this.ents.map((e) => ({ ids: [e.id], value: -Math.round(e.score), text: `${Math.round(e.score)} puan (${e.tricks} hareket)` })));
  }
}
