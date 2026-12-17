// Base class every sport extends: countdown → play → finish, hit logic, popups, commentary.
import * as THREE from 'three';
import { createScene, Particles, Snowfall } from '../world.js';
import { Character, PLAYER_NAMES, PLAYER_COLORS } from '../character.js';
import { sfx } from '../audio.js';
import { pick, rand, clamp } from '../util.js';
import { chaseHint } from '../splitscreen.js';

export const HIT_WORDS = ['PAT!', 'ÇAT!', 'BAM!', 'KÜT!', 'ŞLAK!', 'POF!', 'DAN!', 'TOSS!'];
const HIT_LINES = [
  (a, b) => `${b} yerde! Faili: ${a}`,
  (a, b) => `${a} centilmenliği bir kenara bıraktı! ${b} uçuyor!`,
  (a, b) => `Ohooo! ${b} ne olduğunu anlamadı bile!`,
  (a, b) => `${a} vs ${b}: Tek darbe!`,
  (a, b) => `Hakem görmedi! ${b} kar yiyor!`,
  (a, b) => `${b}: "Bunu unutmayacağım ${a}!"`,
];
const SELF_LINES = [
  (a) => `${a} boşa salladı ve kendi kendine düştü!`,
  (a) => `${a} havayı dövdü. Hava kazandı.`,
  (a) => `${a}: Fizik kurallarına yenik düştü!`,
];

export class Sport {
  static meta = { id: 'base', name: 'Spor', icon: '❄️', teams: false, desc: '', controls: {} };

  constructor(game, { players, teams = null, timeLimit = 120 }) {
    this.game = game;
    this.players = players; // [{id, name, human}]
    this.teams = teams; // [[ids],[ids]] or null
    this.timeLimit = timeLimit;
    this.scene = createScene(this.sceneOpts ? this.sceneOpts() : {});
    this.particles = new Particles(this.scene);
    this.snow = new Snowfall(this.scene);
    this.ents = [];
    this.state = 'countdown';
    this.cd = 3.6;
    this.lastBeep = 4;
    this.time = 0; // time since start of play
    this.done = false;
    this.finT = 0;
    this.popups = [];
    this.feed = [];
    this.banner = null; // big centre message {text, t}
    this.splitDist = 24;
    this.excite = 0;
  }

  get meta() {
    return this.constructor.meta;
  }
  name(id) {
    return PLAYER_NAMES[id];
  }
  teamOf(id) {
    if (!this.teams) return -1;
    return this.teams[0].includes(id) ? 0 : 1;
  }
  sameTeam(a, b) {
    return this.teams && this.teamOf(a.id) === this.teamOf(b.id);
  }

  makeEnt(id, gear, extra = {}) {
    const char = new Character(id, gear);
    this.scene.add(char.root);
    const e = {
      id,
      char,
      pos: new THREE.Vector3(),
      fwd: new THREE.Vector3(0, 0, 1),
      active: true,
      stun: 0,
      hitCd: 0,
      finished: false,
      finishTime: Infinity,
      score: 0,
      input: null,
      ...extra,
    };
    this.ents.push(e);
    return e;
  }

  // ---- lifecycle -------------------------------------------------------
  update(dt) {
    if (this.state === 'countdown') {
      this.cd -= dt;
      const n = Math.ceil(this.cd - 0.6);
      if (n < this.lastBeep && n >= 1 && n <= 3) {
        sfx.beep(false);
        this.lastBeep = n;
      }
      if (this.cd <= 0.6 && this.lastBeep > 0) {
        sfx.beep(true);
        this.lastBeep = 0;
        this.state = 'play';
        this.onStart && this.onStart();
      }
    }
    const playing = this.state === 'play' || this.state === 'finish';
    if (playing) this.time += dt;
    for (const e of this.ents) {
      if (e.stun > 0) e.stun -= dt;
      if (e.hitCd > 0) e.hitCd -= dt;
    }
    this.tick(dt, this.state !== 'countdown');
    for (const e of this.ents) e.char.update(dt);
    this.particles.update(dt);
    const c = this.focusPoint();
    this.snow.update(dt, c);
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < p.life);
    for (const f of this.feed) f.t += dt;
    this.feed = this.feed.filter((f) => f.t < 5);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > (this.banner.life || 2)) this.banner = null;
    }
    this.excite = Math.max(0, this.excite - dt * 0.5);
    if (this.state === 'play' && (this.isOver() || this.time > this.timeLimit)) {
      if (this.time > this.timeLimit && !this.isOver()) this.say('Süre doldu!');
      this.state = 'finish';
      this.finT = 3;
      this.showBanner(this.finishText || 'BİTTİ!', 3);
      sfx.cheer();
      this.onFinish && this.onFinish();
    }
    if (this.state === 'finish') {
      this.finT -= dt;
      if (this.finT <= 0) this.done = true;
    }
  }

  focusPoint() {
    const c = new THREE.Vector3();
    for (const e of this.ents) c.add(e.pos);
    return c.multiplyScalar(1 / Math.max(1, this.ents.length));
  }

  // ---- overridables ----------------------------------------------------
  tick(dt, started) {}
  isOver() {
    return false;
  }
  ai(e) {
    return {};
  }
  results() {
    return [];
  }
  hudLine(e) {
    return '';
  }
  cameraHint(ents, view) {
    return chaseHint(ents);
  }
  drawHUD(ctx, W, H, split) {}

  // ---- helpers ---------------------------------------------------------
  popup(text, pos, color = '#fff', size = 34, life = 1.2) {
    const p = pos.clone().add(new THREE.Vector3(0, 2.6, 0));
    // stack popups that spawn close together so they don't overlap
    const near = this.popups.filter((o) => o.t < 0.8 && o.pos.distanceTo(p) < 3).length;
    p.y += near * 1.1;
    this.popups.push({ text, pos: p, color, size, t: 0, life });
  }
  say(text) {
    this.feed.push({ text, t: 0 });
    if (this.feed.length > 4) this.feed.shift();
  }
  showBanner(text, life = 2, color = '#fff') {
    this.banner = { text, t: 0, life, color };
  }

  // Generic hit: attacker swings, nearest valid target in reach gets knocked.
  // Returns the target hit (or null).
  tryHit(att, { reach = 2.8, filter = null, selfSlip = 0.05 } = {}) {
    if (att.hitCd > 0 || att.stun > 0 || att.char.fallen) return null;
    att.hitCd = 1.1;
    att.char.swing();
    sfx.swing();
    let best = null, bd = reach;
    for (const t of this.ents) {
      if (t === att || !t.active || t.char.fallen || t.finished) continue;
      if (filter && !filter(att, t)) continue;
      const d = t.pos.distanceTo(att.pos);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    if (best) {
      this.onHit(att, best);
      return best;
    }
    if (Math.random() < selfSlip) {
      this.knockDown(att, 0.9);
      this.say(pick(SELF_LINES)(this.name(att.id)));
      this.popup('HOP!', att.pos, '#ffe14d');
      sfx.slip();
    }
    return null;
  }

  onHit(att, tgt) {
    this.knockDown(tgt, 1.3, att);
  }

  knockDown(tgt, dur = 1.3, att = null) {
    tgt.char.knock(dur);
    tgt.stun = dur;
    sfx.bonk();
    this.particles.burst(tgt.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 16, [0xffffff, 0xffe14d, PLAYER_COLORS[tgt.id]], 6, 5);
    this.excite = Math.min(1, this.excite + 0.6);
    if (att) {
      this.popup(pick(HIT_WORDS), tgt.pos, '#ffe14d', 40);
      if (Math.random() < 0.7) this.say(pick(HIT_LINES)(this.name(att.id), this.name(tgt.id)));
      att.stats = att.stats || {};
      att.stats.hits = (att.stats.hits || 0) + 1;
    }
    tgt.stats = tgt.stats || {};
    tgt.stats.falls = (tgt.stats.falls || 0) + 1;
  }

  // AI helper: random attack when an opponent is near.
  aiMaybeHit(e, raw, chance = 0.02, reach = 2.4) {
    if (e.hitCd > 0) return;
    for (const t of this.ents) {
      if (t === e || t.char.fallen || (this.teams && this.sameTeam(e, t))) continue;
      if (t.pos.distanceTo(e.pos) < reach && Math.random() < chance * 0.3) {
        raw.hit = true;
        return;
      }
    }
  }

  // ranking helper: sort ents by key (lower better unless desc), produce result rows w/ ties
  rank(rows) {
    // rows: [{ids, value, text}] where lower value = better
    rows.sort((a, b) => a.value - b.value);
    let place = 0;
    rows.forEach((r, i) => {
      if (i === 0 || r.value !== rows[i - 1].value) place = i;
      r.place = place;
    });
    return rows;
  }

  teamResults(scoreA, scoreB, textFn, higherBetter = true) {
    const rows = [
      { ids: this.teams[0], value: higherBetter ? -scoreA : scoreA, text: textFn(scoreA) },
      { ids: this.teams[1], value: higherBetter ? -scoreB : scoreB, text: textFn(scoreB) },
    ];
    return this.rank(rows);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose?.();
    });
  }
}

export { clamp, rand, pick };
