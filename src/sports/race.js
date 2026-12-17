// Generic racing engine used by alpine, cross-country, biathlon, snowboard cross, luge,
// skeleton, bobsleigh, speed skating, short track, ski mountaineering and nordic combined.
import * as THREE from 'three';
import { Sport } from './base.js';
import { clamp, damp, fmtTime, pick, rand } from '../util.js';
import { addTrees, addMountains, addCrowd, makeBanner, PALETTE } from '../world.js';
import { chaseHint } from '../splitscreen.js';
import { sfx } from '../audio.js';
import { toon, PLAYER_COLORS } from '../character.js';

const G = 9.8;
const tmp = {};

export class RaceSport extends Sport {
  constructor(game, opts) {
    super(game, opts);
    const c = (this.cfg = {
      model: 'gravity', // gravity | rhythm | sled | skate
      gear: { feet: 'skis', poles: true },
      laps: 1,
      gMul: 1,
      drag: 0.0032,
      fric: 0.05,
      steer: 7,
      startS: 12,
      overrun: 45,
      push: 1.25,
      pushTempo: 0.32,
      wallG: 22,
      crashTheta: 1.3,
      penguins: true,
      snowballs: true,
      startZone: 25,
      draft: false,
      lanes: null,
      pose: null,
      ...(this.config ? this.config() : {}),
    });
    this.timeLimit = c.timeLimit ?? 150;
    this.track = this.buildTrack();
    this.scene.add(this.track.buildMesh(this.meshOpts ? this.meshOpts() : {}));
    this.decorate();
    this.racers = this.makeRacers();
    this.finishDist = this.track.closed ? c.laps * this.track.length : this.track.length - c.overrun - c.startS;
    this.kickers = this.kickers || [];
    this.buildKickers();
    this.penguins = [];
    this.nextEvent = rand(10, 16);
    this.splitDist = c.splitDist ?? 20;
    this.finishOrder = 0;
    for (const r of this.racers) this.placeRacer(r, 0);
  }

  // ---- construction hooks -----------------------------------------------
  buildTrack() {
    throw new Error('buildTrack not implemented');
  }

  decorate() {
    const tr = this.track;
    addTrees(this.scene, tr.treeSpots(this.meta.id.length * 7, 8, tr.profile === 'channel' ? 14 : 12, 50));
    addMountains(this.scene, tr.pos[Math.floor(tr.count / 2)], 520, 3);
    // Finish arch + crowd
    if (!tr.closed) {
      const fs = this.cfg.startS + this.finishDistGuess();
      this.addArch(fs, 'FİNİŞ', '#e63946');
      this.addArch(this.cfg.startS - 3, 'START', '#2f80ed');
      const f = tr.frame(fs - 10);
      const side = tr.width / 2 + (tr.profile === 'channel' ? 9 : 6);
      for (const sd of [-1, 1]) {
        const o = tr.groundPoint(fs - 10, sd * side);
        const at = (a, row) => tr.groundPoint(fs - 10 + a, sd * (side + row * 1.1));
        const crowd = addCrowd(this.scene, o, f.tan.clone().setY(0).normalize(), 22, 3, 5 + sd, at);
        (this.crowds = this.crowds || []).push(crowd);
      }
    } else {
      this.addArch(this.cfg.startS, 'FİNİŞ', '#e63946');
    }
  }

  finishDistGuess() {
    return this.track.length - this.cfg.overrun - this.cfg.startS;
  }

  addArch(s, text, color) {
    const tr = this.track;
    const f = tr.frame(s);
    const w = tr.width + (tr.profile === 'channel' ? 3 : 2);
    const g = new THREE.Group();
    const postMat = toon(0x333a4a);
    for (const sd of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), postMat);
      post.position.set((sd * w) / 2, 3, 0);
      g.add(post);
    }
    const b = makeBanner(text, w, 1.5, color);
    b.position.y = 5.5;
    g.add(b);
    g.position.copy(f.pos);
    g.lookAt(f.pos.clone().add(f.tan.clone().setY(0)));
    this.scene.add(g);
  }

  makeRacers() {
    const lanes = this.cfg.lanes || [-4.5, -1.5, 1.5, 4.5];
    return this.players.map((p, i) => {
      const e = this.makeEnt(p.id, this.cfg.gear);
      Object.assign(e, {
        s: this.cfg.startS - (this.startOffset ? this.startOffset(i) : 0),
        d: lanes[i % lanes.length],
        v: 0,
        vd: 0,
        h: 0,
        vh: 0,
        air: false,
        dist: 0,
        lastPush: -1,
        stamina: 1,
        penalty: 0,
        startDelay: 0,
        members: [e],
        aiSkill: rand(0.8, 1.0),
        aiLane: lanes[i % lanes.length] * 0.5,
        aiPushT: 0,
      });
      return e;
    });
  }

  buildKickers() {
    const tr = this.track;
    for (const k of this.kickers) {
      const f = tr.frame(k.s + k.len / 2);
      const geo = new THREE.BoxGeometry(tr.width - 1, 1, k.len);
      // wedge: drop vertices at the start end
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) < 0) pos.setY(i, -0.5);
        else pos.setY(i, pos.getY(i) > 0 ? -0.5 + k.h : -0.5);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xd6e6f7, flatShading: true }));
      m.position.copy(f.pos).addScaledVector(f.up, 0.5);
      m.lookAt(m.position.clone().add(f.tan));
      this.scene.add(m);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(tr.width - 1, 0.1, 0.4), toon(0xff7a1a));
      const lf = tr.frame(k.s + k.len);
      lip.position.copy(lf.pos).addScaledVector(lf.up, k.h + 0.02);
      lip.lookAt(lip.position.clone().add(lf.tan));
      this.scene.add(lip);
    }
  }

  // ---- per-frame -----------------------------------------------------------
  inputFor(r) {
    return r.input;
  }
  pushInputs(r) {
    return [r.input];
  }

  tick(dt, started) {
    const c = this.cfg;
    for (const r of this.racers) {
      const prevS = r.s;
      if (started && r.startDelay > 0) r.startDelay -= dt;
      const go = started && r.startDelay <= 0 && !r.paused;
      if (go) this.stepRacer(r, dt);
      else if (r.paused) this.pausedStep && this.pausedStep(r, dt);
      this.onRacerStep && this.onRacerStep(r, prevS, dt);
      this.placeRacer(r, dt);
    }
    if (started) {
      this.collide(dt);
      this.handleHits();
      this.updateEvents(dt);
    }
    if (this.crowds) for (const cr of this.crowds) cr.update(this.time + performance.now() / 1000, this.excite);
  }

  stepRacer(r, dt) {
    const c = this.cfg;
    const tr = this.track;
    const inp = this.inputFor(r) || {};
    const f = tr.frame(r.s, tmp);
    const stunned = r.members.some((m) => m.stun > 0) || r.crashT > 0;
    if (r.crashT > 0) r.crashT -= dt;
    let a = 0;
    const model = r.model || c.model;
    const slopeAcc = -G * f.slope * (r.gMul ?? c.gMul);
    const steerIn = stunned ? 0 : clamp(inp.x || 0, -1, 1);
    r.tuck = !stunned && !r.air && inp.action && (model === 'gravity');

    if (r.finished) {
      // coast & brake after the line
      a = -Math.max(2.5, r.v * 0.8);
    } else if (model === 'gravity') {
      a = slopeAcc - c.drag * r.v * r.v * (r.tuck ? 0.5 : 1) - c.fric * r.v - Math.abs(steerIn) * r.v * 0.12;
      if (inp.down && !stunned) a -= 6;
      // skating start: push in the start zone
      if (r.dist < c.startZone && !stunned) this.applyPush(r, 0.8);
      // skating steps when (almost) stopped on flat ground
      if (r.v < 4 && !stunned) a += 2.5;
    } else if (model === 'rhythm' || model === 'skate') {
      a = slopeAcc * 0.8 - c.drag * r.v * r.v - c.fric * r.v - Math.abs(steerIn) * r.v * 0.05;
      if (!stunned) this.applyPush(r, c.push);
      if (inp.down && !stunned) a -= 3;
      r.stamina = clamp(r.stamina + dt * 0.11, 0, 1);
    } else if (model === 'sled') {
      a = slopeAcc - c.drag * r.v * r.v - c.fric * r.v;
      if (r.dist < c.startZone && !stunned) this.applyPush(r, c.push);
    }
    if (stunned) a -= r.v * 1.2;
    if (c.draft && !r.finished) a += this.draftBonus(r);
    r.v = Math.max(0, r.v + a * dt);
    if (c.maxV) r.v = Math.min(r.v, c.maxV);

    // lateral
    const hw = tr.width / 2;
    if (model === 'sled') {
      const th = r.d / tr.radius;
      const ad = r.v * r.v * f.curv - c.wallG * Math.sin(th) + steerIn * 7 - 2.2 * r.vd;
      r.vd += ad * dt;
      r.d += r.vd * dt;
      if (Math.abs(r.d / tr.radius) > c.crashTheta) this.sledCrash(r);
    } else {
      const grip = r.air ? 0.25 : r.tuck ? 0.5 : 1;
      let steerLat = steerIn;
      // on skates, pushing toward the inside of a corner means "lean", not "change lane"
      if (model === 'skate' && Math.abs(f.curv) > 0.01 && Math.sign(steerIn) === (f.curv > 0 ? -1 : 1)) steerLat = 0;
      const targetVd = steerLat * c.steer * grip * clamp(0.4 + r.v / 15, 0.4, 1.4);
      r.vd = damp(r.vd, targetVd, 6, dt);
      if (model === 'skate') this.cornerGrip(r, f, steerIn, dt);
      r.d += r.vd * dt;
      const lim = hw + 1.5;
      if (model === 'skate' && Math.abs(r.d) > hw - 0.4) {
        r.d = Math.sign(r.d) * (hw - 0.4);
        r.vd = 0;
      } else if (Math.abs(r.d) > hw) {
        r.v *= 1 - dt * 1.2; // deep snow slows you
        if (Math.abs(r.d) > lim) {
          r.d = Math.sign(r.d) * lim;
          r.vd = 0;
        }
      }
    }

    // vertical / kickers
    this.verticalStep(r, dt, inp, f);

    r.s += r.v * dt;
    r.dist += r.v * dt;
    if (!r.finished && r.dist >= this.finishDist) this.finishRacer(r);
  }

  applyPush(r, power) {
    const pushes = this.pushInputs(r);
    for (const inp of pushes) {
      if (!inp || !inp.actionP) continue;
      const since = this.time - r.lastPush;
      const tempo = this.cfg.pushTempo;
      const q = clamp(since / tempo, 0.2, 1) * (r.stamina > 0.05 ? 1 : 0.35);
      r.v += power * q;
      r.lastPush = this.time;
      if ((r.model || this.cfg.model) !== 'gravity') r.stamina = clamp(r.stamina - 0.035, 0, 1);
      r.pushAnim = 1;
    }
  }

  cornerGrip(r, f, steerIn, dt) {
    // short track / speed skating: too fast in a corner without leaning in -> slide out
    const inside = f.curv > 0 ? -1 : 1;
    const lat = r.v * r.v * Math.abs(f.curv);
    const leaning = Math.sign(steerIn) === inside && Math.abs(steerIn) > 0.3;
    const grip = (this.cfg.grip || 9) + (leaning ? 6 : 0);
    r.char && (r.char.lean = damp(r.char.lean || 0, -inside * clamp(lat / 15, 0, 0.6), 8, dt));
    if (lat > grip && !r.air) {
      r.vd += -inside * (lat - grip) * 0.8 * dt;
      if (lat > grip + 7 && r.stun <= 0) {
        this.knockDown(r, 1.2);
        r.v *= 0.5;
        this.popup('KAYDI!', r.pos, '#8fd3ff');
        this.say(`${this.name(r.id)} virajı alamadı!`);
        sfx.slip();
      }
    }
  }

  verticalStep(r, dt, inp, f) {
    if (r.air) {
      r.vh -= G * 1.05 * dt;
      r.h += r.vh * dt;
      if (r.h <= 0) {
        r.h = 0;
        r.air = false;
        r.vh = 0;
        sfx.land();
        r.members[0].char.bounce(0.35);
        this.particles.burst(r.pos, 14, 0xffffff, 5, 3);
        if (r.airHit) {
          r.airHit = false;
          this.knockDown(r, 1.2);
          r.v *= 0.6;
          this.popup('ÇAKILDI!', r.pos, '#ff8fa3');
        }
      }
      return;
    }
    // ramp riding
    let onRamp = false;
    for (const k of this.kickers) {
      const ds = this.track.wrap(r.s) - k.s;
      if (ds >= 0 && ds <= k.len) {
        r.h = (ds / k.len) * k.h;
        onRamp = true;
        if (inp.upP) r.preJump = this.time;
        if (ds + r.v * dt > k.len) {
          // launch
          const pop = r.preJump && this.time - r.preJump < 0.5 ? 3 : 0;
          r.air = true;
          r.vh = r.v * (k.h / k.len) * 1.15 + pop + 2;
          r.h = k.h;
          if (pop) this.popup('HOP!', r.pos, '#bff', 26, 0.6);
          sfx.whoosh();
        }
      }
    }
    if (!onRamp) r.h = 0;
  }

  sledCrash(r) {
    const tr = this.track;
    r.d = Math.sign(r.d) * tr.radius * 0.7;
    r.vd = -Math.sign(r.d) * 2;
    r.v *= 0.55;
    r.crashT = 1.0;
    for (const m of r.members) this.knockDown(m, 1.0);
    this.popup('DUVAR!', r.pos, '#ff8fa3', 40);
    this.say(pick([`${this.racerName(r)} duvara tırmandı!`, `${this.racerName(r)} buz pistinde akrobasi yapıyor!`, `Ayyy! ${this.racerName(r)} viraja fazla hızlı girdi!`]));
    sfx.slip();
  }

  racerName(r) {
    return r.members.map((m) => this.name(m.id)).join(' & ');
  }

  draftBonus(r) {
    for (const o of this.racers) {
      if (o === r) continue;
      const ds = o.dist - r.dist;
      if (ds > 1 && ds < 6 && Math.abs(o.d - r.d) < 1.4) return r.v * r.v * this.cfg.drag * 0.45 + 0.4;
    }
    return 0;
  }

  finishRacer(r) {
    r.finished = true;
    r.finishTime = this.time - (r.startOffsetTime || 0) + r.penalty;
    for (const m of r.members) {
      m.finished = true;
      m.finishTime = r.finishTime;
    }
    this.finishOrder++;
    const txt = this.finishOrder === 1 ? 'KAZANDI!' : `${this.finishOrder}.`;
    this.popup(txt, r.pos, '#ffe14d', 44, 2);
    if (this.finishOrder === 1) {
      this.say(`${this.racerName(r)} çizgiyi ilk geçti!`);
      sfx.fanfare();
    } else sfx.ding();
    this.excite = 1;
    this.particles.burst(r.pos.clone().add(new THREE.Vector3(0, 2, 0)), 40, PALETTE.banner, 8, 7);
  }

  placeRacer(r, dt) {
    const tr = this.track;
    const P = tr.place(r.s, r.d, 0, (r._pl = r._pl || {}));
    r.pos.copy(P.p);
    r.fwd.copy(P.tan);
    const ch = r.char;
    ch.place(P.p, P.tan, tr.profile === 'channel' ? P.n : null);
    ch.lift = r.h;
    // pose
    const stunned = r.stun > 0;
    if (!stunned) ch.setPose(...this.poseFor(r));
    if (r.pushAnim) r.pushAnim = Math.max(0, r.pushAnim - (dt || 0) * 3);
  }

  poseFor(r) {
    const c = this.cfg;
    const model = r.model || c.model;
    if (c.pose) {
      const p = c.pose(r);
      if (p) return p;
    }
    if (r.finished && r.v < 2) return ['cheer', 1];
    if (r.air) return ['air', 1.5];
    if (model === 'gravity') {
      if (r.dist < c.startZone && r.v < 12) return ['pole', 1 + r.v * 0.1];
      return [r.tuck ? 'tuck' : 'ski', 1];
    }
    if (model === 'rhythm') return [r.v > 0.5 ? 'xc' : 'stand', r.v * 0.25];
    if (model === 'skate') return [r.v > 0.5 ? 'skate' : 'stand', r.v * 0.18];
    return ['stand', 1];
  }

  collide(dt) {
    const rs = this.racers;
    for (let i = 0; i < rs.length; i++) {
      for (let j = i + 1; j < rs.length; j++) {
        const a = rs[i], b = rs[j];
        if (a.air !== b.air) continue;
        let ds = b.s - a.s;
        if (this.track.closed) {
          const L = this.track.length;
          if (ds > L / 2) ds -= L;
          if (ds < -L / 2) ds += L;
        }
        const dd = b.d - a.d;
        const minS = this.cfg.collS || 1.4, minD = this.cfg.collD || 1.0;
        if (Math.abs(ds) < minS && Math.abs(dd) < minD) {
          const push = (minD - Math.abs(dd)) * 0.5 * (dd >= 0 ? 1 : -1);
          a.d -= push;
          b.d += push;
          a.vd -= push * 3;
          b.vd += push * 3;
          // rear one loses a bit of speed, front gets a nudge
          const rear = ds > 0 ? a : b;
          rear.v *= 1 - 0.6 * dt;
          if (Math.random() < 0.02) sfx.boing();
        }
      }
    }
  }

  handleHits() {
    for (const e of this.ents) {
      if (!e.input || !e.input.hitP) continue;
      const att = this.racerOf(e);
      if (att.finished) continue;
      this.tryHit(e, {
        reach: this.cfg.hitReach || 2.7,
        filter: (a, t) => this.racerOf(t) !== att && !this.racerOf(t).finished,
      });
    }
  }

  racerOf(e) {
    return this.racers.find((r) => r.members.includes(e)) || e;
  }

  onHit(att, tgt) {
    const r = this.racerOf(tgt);
    const ar = this.racerOf(att);
    if ((ar.model || this.cfg.model) === 'sled') {
      // bump sideways into the wall
      r.vd += (r.d >= ar.d ? 1 : -1) * 9;
      r.v *= 0.92;
      this.popup(pick(['TOSS!', 'BONK!', 'DAN!']), tgt.pos, '#ffe14d');
      sfx.bonk();
      this.excite = 1;
      return;
    }
    if (r.air) r.airHit = true;
    this.knockDown(tgt, 1.2, att);
    r.v *= 0.45;
    r.vd += (r.d >= ar.d ? 1 : -1) * 5;
    ar.v *= 1.05; // tiny reward
  }

  // ---- random comedic events -----------------------------------------------
  updateEvents(dt) {
    this.nextEvent -= dt;
    if (this.nextEvent <= 0) {
      this.nextEvent = rand(9, 16);
      const live = this.racers.filter((r) => !r.finished);
      if (live.length) {
        const roll = Math.random();
        if (this.cfg.penguins && roll < 0.55) this.spawnPenguin(live);
        else if (this.cfg.snowballs) this.snowball(pick(live));
      }
    }
    for (const p of this.penguins) this.updatePenguin(p, dt);
    this.penguins = this.penguins.filter((p) => !p.dead);
  }

  spawnPenguin(live) {
    const lead = live.reduce((a, b) => (a.dist > b.dist ? a : b));
    const s = lead.s + rand(45, 70);
    if (!this.track.closed && s > this.track.length - this.cfg.overrun) return;
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.5, 4, 8), toon(0x1b1b2f));
    body.position.y = 0.6;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), toon(0xffffff));
    belly.position.set(0, 0.55, 0.15);
    belly.scale.set(1, 1.3, 0.6);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.25, 6), toon(0xff9f1c));
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.95, 0.35);
    g.add(body, belly, beak);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), toon(0xffffff));
      eye.position.set(sx * 0.12, 1.05, 0.28);
      g.add(eye);
    }
    this.scene.add(g);
    const hw = this.track.width / 2;
    const dir = Math.random() < 0.5 ? 1 : -1;
    this.penguins.push({ g, s, d: -dir * (hw + 2), dir, t: 0, fly: 0, vy: 0, h: 0 });
    this.say(pick(['Pistte penguen var!!', 'Bir penguen yolu karşıdan karşıya geçiyor!', 'Penguen alarmı!']));
  }

  updatePenguin(p, dt) {
    p.t += dt;
    const hw = this.track.width / 2;
    if (p.fly > 0) {
      p.fly -= dt;
      p.vy -= 12 * dt;
      p.h += p.vy * dt;
      p.s += 14 * dt;
      p.g.rotation.x += dt * 12;
      if (p.fly <= 0) p.dead = true;
    } else {
      p.d += p.dir * 2.2 * dt;
      p.g.rotation.z = Math.sin(p.t * 10) * 0.25; // waddle
      if (Math.abs(p.d) > hw + 3 && p.t > 2) p.dead = true;
      for (const r of this.racers) {
        let ds = r.s - p.s;
        if (this.track.closed) ds = ((ds % this.track.length) + this.track.length) % this.track.length;
        if (Math.abs(ds) < 1.3 && Math.abs(r.d - p.d) < 1.1 && !r.air) {
          p.fly = 1.4;
          p.vy = 9;
          if (r.members.every((m) => m.stun <= 0)) {
            for (const m of r.members) this.knockDown(m, 1.1);
            r.v *= 0.5;
            this.popup('PENGUEN!', r.pos, '#bde0fe', 40);
            this.say(`${this.racerName(r)} penguene çarptı! Penguen iyi, merak etmeyin.`);
          }
          sfx.boing();
          break;
        }
      }
    }
    if (p.dead) {
      this.scene.remove(p.g);
      return;
    }
    const P = this.track.place(p.s, p.d, p.h);
    p.g.position.copy(P.p);
    p.g.lookAt(P.p.clone().addScaledVector(P.right, p.dir));
  }

  snowball(r) {
    if (r.members.some((m) => m.stun > 0)) return;
    const m = r.members[0];
    m.stun = 0.5;
    m.char.bounce(0.5);
    r.v *= 0.85;
    this.particles.burst(m.pos.clone().add(new THREE.Vector3(0, 1.8, 0)), 20, 0xffffff, 4, 2);
    this.popup('KARTOPU!', m.pos, '#ffffff', 34);
    this.say(pick([`Seyirciden ${this.name(m.id)} kafasına kartopu!`, `Tribünler ${this.name(m.id)} sevmiyor galiba...`, `Kartopu isabet! ${this.name(m.id)} sersemledi.`]));
    sfx.bonk();
  }

  // ---- AI -------------------------------------------------------------------
  ai(e) {
    const r = this.racerOf(e);
    const raw = {};
    if (r.members[0] !== e && !this.aiSecondary) return this.aiPushOnly(e, r, raw);
    const c = this.cfg;
    const model = r.model || c.model;
    const tr = this.track;
    const f = tr.frame(r.s + 8 + r.v * 0.4, tmp);
    let target = this.aiTargetD ? this.aiTargetD(r, f) : clamp(-f.curv * 120, -tr.width * 0.3, tr.width * 0.3) + r.aiLane;
    // avoid racer ahead
    for (const o of this.racers) {
      if (o === r) continue;
      const ds = o.dist - r.dist;
      if (ds > 0 && ds < 7 && Math.abs(o.d - r.d) < 1.4) target = o.d + (r.d > o.d ? 2 : -2);
    }
    if (model === 'sled') {
      const th = r.d / tr.radius;
      const eq = Math.asin(clamp((r.v * r.v * f.curv) / c.wallG, -0.95, 0.95));
      const want = eq * 0.55;
      const steer = clamp((th - want) * -3 - (r.vd / tr.radius) * 1.2, -1, 1);
      raw.right = steer > 0.25;
      raw.left = steer < -0.25;
    } else {
      const err = target - r.d;
      raw.right = err > 0.5;
      raw.left = err < -0.5;
    }
    if (model === 'gravity') raw.action = Math.abs(f.curv) < 0.006 && r.dist > c.startZone;
    // rhythmic pushing
    const needsPush = model === 'rhythm' || model === 'skate' || r.dist < c.startZone;
    if (needsPush) this.aiPush(e, r, raw);
    // kickers: prejump
    for (const k of this.kickers) {
      const ds = tr.wrap(r.s) - k.s;
      if (ds > k.len - 3 && ds < k.len && Math.random() < 0.3) raw.up = true;
    }
    this.aiMaybeHit(e, raw, 0.03);
    if (this.aiExtra) this.aiExtra(e, r, raw);
    return raw;
  }

  aiPush(e, r, raw) {
    const tempo = this.cfg.pushTempo * (1.05 + (1 - r.aiSkill) * 0.6);
    if (r.stamina < 0.15 && Math.random() < 0.5) return;
    if (this.time - (e.aiPushAt || 0) > tempo + rand(-0.03, 0.05)) {
      raw.action = true;
      e.aiPushAt = this.time;
    }
  }

  aiPushOnly(e, r, raw) {
    if (r.dist < this.cfg.startZone) this.aiPush(e, r, raw);
    this.aiMaybeHit(e, raw, 0.03);
    return raw;
  }

  // ---- presentation --------------------------------------------------------
  viewOrder(e) {
    return -this.racerOf(e).dist;
  }

  cameraHint(ents, view) {
    const cam = this.cfg.cam || { back: 7, height: 3.6, lookAhead: 8, spreadK: 0.35 };
    const h = chaseHint(ents, cam);
    // Re-anchor the camera on the track itself, behind the rear-most racer, so it can never
    // sink into the slope (downhill: the ground behind a racer is higher) or hide behind kickers.
    const tr = this.track;
    const rs = ents.map((e) => this.racerOf(e)).filter(Boolean);
    if (!rs.length) return h;
    let rear = rs[0], front = rs[0], dSum = 0;
    for (const r of rs) {
      if (r.dist < rear.dist) rear = r;
      if (r.dist > front.dist) front = r;
      dSum += r.d;
    }
    const spread = front.dist - rear.dist;
    const back = cam.back + spread * (cam.spreadK ?? 0.35);
    const sCam = rear.s - back;
    const fr = {};
    let pos;
    if (!tr.closed && sCam < 0) {
      // before the start gate: extrapolate up the start slope
      tr.frame(0, fr);
      pos = fr.pos.clone().addScaledVector(fr.tan, sCam);
    } else {
      tr.place(sCam, clamp(dSum / rs.length, -tr.width * 0.3, tr.width * 0.3) * 0.6, 0, fr);
      pos = fr.p.clone();
    }
    pos.y += cam.height + spread * 0.2;
    // clear any kicker between the camera and the racers
    for (const k of this.kickers || []) {
      if (k.s + k.len < sCam - 2 || k.s > rear.s + 1) continue;
      const kf = tr.frame(k.s + k.len);
      pos.y = Math.max(pos.y, kf.pos.y + k.h + 3);
    }
    // never below the racers themselves
    let minY = Infinity;
    for (const e of ents) minY = Math.min(minY, e.pos.y);
    pos.y = Math.max(pos.y, minY + 2.2);
    h.pos = pos;
    return h;
  }

  placing() {
    const list = this.racers.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.dist - a.dist;
    });
    return list;
  }

  hudLine(e) {
    const r = this.racerOf(e);
    const pl = this.placing().indexOf(r) + 1;
    const kmh = Math.round(r.v * 3.6);
    let t = `${pl}. sıra · ${kmh} km/s`;
    if (r.finished) t = `${pl}. · ${fmtTime(r.finishTime)}`;
    else if (this.track.closed && this.cfg.laps > 1) t += ` · Tur ${Math.min(this.cfg.laps, Math.floor(r.dist / this.track.length) + 1)}/${this.cfg.laps}`;
    if (r.penalty > 0) t += ` (+${r.penalty.toFixed(0)}s)`;
    return t;
  }

  hudBar(e) {
    const r = this.racerOf(e);
    const model = r.model || this.cfg.model;
    if (model === 'rhythm' || model === 'skate') return { v: r.stamina, label: 'Güç', color: '#2bb673' };
    return { v: clamp(r.dist / this.finishDist, 0, 1), label: 'Mesafe', color: '#2f80ed' };
  }

  isOver() {
    return this.racers.every((r) => r.finished);
  }

  results() {
    const rows = this.placing().map((r) => ({
      ids: r.members.map((m) => m.id),
      value: r.finished ? r.finishTime : 10000 - r.dist,
      text: r.finished ? fmtTime(r.finishTime) + (r.penalty ? ` (+${r.penalty.toFixed(0)}s ceza)` : '') : `DNF (${Math.round(r.dist)} m)`,
    }));
    return this.rank(rows);
  }
}
