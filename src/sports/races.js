// Race-type events built on RaceSport.
import * as THREE from 'three';
import { RaceSport } from './race.js';
import { Track, makeDownhillPath, makeOval } from '../track.js';
import { clamp, rng, pick, rand, fmtTime } from '../util.js';
import { toon, makeSled, PLAYER_COLORS, PLAYER_CSS } from '../character.js';
import { addCrowd, addTrees, addMountains, addFlag, makeBanner, PALETTE } from '../world.js';
import { sfx } from '../audio.js';
import { chaseHint } from '../splitscreen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// closed hilly loop for nordic tracks
function hillyLoop(seed, R = 110, amp = 9, n = 26) {
  const r = rng(seed);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = R * (1 + 0.25 * Math.sin(a * 2 + 1) + r.range(-0.06, 0.06));
    pts.push(V(Math.cos(a) * rad * 1.3, amp * Math.sin(a * 2) + amp * 0.6 * Math.sin(a * 3 + 1), Math.sin(a) * rad));
  }
  return pts;
}

// ============================================================ ALPINE
export class Alpine extends RaceSport {
  static meta = {
    id: 'alpine',
    name: 'Alp Disiplini – İniş',
    icon: '⛷️',
    teams: false,
    desc: 'Dağdan aşağı ölümüne iniş! Kapılardan geç (kaçırırsan +3 sn ceza), atlamalarda havalan, rakiplerine dirsek at.',
    controls: { move: 'Sağ/Sol: dönüş · Aşağı: fren · Yukarı: rampada zıpla', action: 'Başta tekrar tekrar bas: it · Sonra basılı tut: tuck', hit: 'Yanındakine dirsek!' },
  };
  config() {
    return { model: 'gravity', gear: { feet: 'skis', poles: true }, gMul: 1, drag: 0.0034, steer: 8, startZone: 18, cam: { back: 6.5, height: 3.4, lookAhead: 10, spreadK: 0.3 } };
  }
  buildTrack() {
    const pts = makeDownhillPath({ seed: 21, length: 800, seg: 34, slope: 0.27, turn: 0.55, slopeFn: (k) => (k < 0.05 ? 0.12 : 0.22 + 0.1 * Math.sin(k * 9)) });
    const tr = new Track(pts, { width: 18 });
    this.kickers = [
      { s: 280, len: 9, h: 1.4 },
      { s: 560, len: 10, h: 1.8 },
    ];
    // gates
    this.gates = [];
    let side = 1;
    for (let s = 70; s < tr.length - 80; s += 38) {
      if (this.kickers.some((k) => Math.abs(k.s - s) < 18)) continue;
      const f = tr.frame(s);
      this.gates.push({ s, d: side * 3.2 + clamp(-f.curv * 120, -2.5, 2.5), w: 2.6, col: side > 0 ? 0xe63946 : 0x2f80ed });
      side = -side;
    }
    return tr;
  }
  decorate() {
    super.decorate();
    for (const g of this.gates) {
      for (const sd of [-1, 1]) {
        const P = this.track.place(g.s, g.d + sd * g.w, 0);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.9, 6), toon(g.col));
        pole.position.copy(P.p).add(V(0, 0.95, 0));
        this.scene.add(pole);
      }
      const P = this.track.place(g.s, g.d, 0);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(g.w * 2, 0.7, 0.04), new THREE.MeshLambertMaterial({ color: g.col, transparent: true, opacity: 0.8 }));
      panel.position.copy(P.p).add(V(0, 1.55, 0));
      panel.lookAt(panel.position.clone().add(P.tan.clone().setY(0)));
      this.scene.add(panel);
    }
  }
  onRacerStep(r, prevS) {
    if (r.finished) return;
    for (const g of this.gates) {
      if (prevS < g.s && r.s >= g.s) {
        if (Math.abs(r.d - g.d) <= g.w + 0.3) {
          r.gatesOk = (r.gatesOk || 0) + 1;
        } else {
          r.penalty += 3;
          this.popup('KAPI! +3', r.pos, '#ff6b6b', 28);
          sfx.miss();
        }
      }
    }
  }
  aiTargetD(r, f) {
    const g = this.gates.find((g) => g.s > r.s - 1);
    if (g && g.s - r.s < 30) return g.d + (r.aiLane > 0 ? 0.6 : -0.6);
    return clamp(-f.curv * 120, -5, 5) + r.aiLane;
  }
}

// ============================================================ SNOWBOARD CROSS
export class SnowboardCross extends RaceSport {
  static meta = {
    id: 'sbx',
    name: 'Snowboard Cross',
    icon: '🏂',
    teams: false,
    desc: 'Dört kişi aynı anda, rampalar ve dalgalar dolu pistte! Rampadan çıkarken YUKARI bas, havada vurulursan yere çakılırsın.',
    controls: { move: 'Sağ/Sol: dönüş · Yukarı: rampada zıpla · Aşağı: fren', action: 'Basılı tut: hızlan (çömel)', hit: 'Omuz at!' },
  };
  config() {
    return {
      model: 'gravity',
      gear: { feet: 'board' },
      gMul: 1,
      drag: 0.0038,
      steer: 7,
      startZone: 14,
      collD: 1.2,
      cam: { back: 7, height: 5.2, lookAhead: 11, spreadK: 0.3 },
      pose: (r) => (r.stun > 0 ? null : r.finished && r.v < 2 ? ['cheer', 1] : r.air ? ['grab', 1] : r.tuck ? ['crouch', 1] : ['board', 1]),
    };
  }
  buildTrack() {
    const pts = makeDownhillPath({ seed: 5, length: 700, seg: 26, slope: 0.2, turn: 0.75 });
    const tr = new Track(pts, { width: 13 });
    this.kickers = [];
    for (let s = 90; s < tr.length - 100; s += 95) this.kickers.push({ s, len: 8, h: s % 2 ? 1.6 : 2.2 });
    return tr;
  }
  ai(e) {
    const raw = super.ai(e);
    raw.action = raw.action && Math.random() < 0.8;
    return raw;
  }
}

// ============================================================ CROSS-COUNTRY
export class CrossCountry extends RaceSport {
  static meta = {
    id: 'xc',
    name: 'Kayaklı Koşu',
    icon: '🎿',
    teams: false,
    desc: 'Ritim her şeydir! AKSİYON tuşuna düzenli basarak kayak it. Çok hızlı basarsan güç biter, yokuşlarda zorlanırsın.',
    controls: { move: 'Sağ/Sol: şerit değiştir', action: 'Ritmik bas: itiş (~3 kez/sn ideal)', hit: 'Batonla dürt!' },
  };
  config() {
    return { model: 'rhythm', laps: 1, gear: { feet: 'skis', poles: true }, startS: 0, push: 1.6, gMul: 0.55, fric: 0.42, drag: 0.004, steer: 4, lanes: [-2.6, -0.9, 0.9, 2.6], collS: 1.6 };
  }
  buildTrack() {
    return new Track(hillyLoop(this.meta.id === 'biathlon' ? 77 : 33, this.meta.id === 'biathlon' ? 48 : 85, 7), { closed: true, width: 9 });
  }
  decorate() {
    super.decorate();
    const f = this.track.frame(0);
    for (const sd of [-1, 1]) {
      const tr = this.track;
      const o = tr.groundPoint(0, sd * 13);
      const at = (a, row) => tr.groundPoint(a, sd * (13 + row * 1.1));
      (this.crowds = this.crowds || []).push(addCrowd(this.scene, o, f.tan.clone().setY(0).normalize(), 24, 3, 3 + sd, at));
    }
  }
}

// ============================================================ BIATHLON
export class Biathlon extends CrossCountry {
  static meta = {
    id: 'biathlon',
    name: 'Biatlon',
    icon: '🎯',
    teams: false,
    desc: 'Kayak + atış! Atış alanında durursun: imleç ortadaki yeşil bölgedeyken AKSİYON ile ateş et. Her ıska = ceza turu! Atış yapan rakibe vurursan nişanı bozulur.',
    controls: { move: 'Sağ/Sol: şerit', action: 'Kayarken ritmik bas · Atışta: ateş', hit: 'Dürt / nişanı boz' },
  };
  config() {
    return { ...super.config(), laps: 2, timeLimit: 180, gear: { feet: 'skis', poles: true, rifle: true } };
  }
  buildTrack() {
    const tr = super.buildTrack();
    this.rangeS = tr.length * 0.5;
    this.rangeDists = [this.rangeS, this.rangeS + tr.length];
    return tr;
  }
  decorate() {
    super.decorate();
    const f = this.track.frame(this.rangeS + 2);
    // shooting mat + target board on the right side
    const mat = new THREE.Mesh(new THREE.BoxGeometry(this.track.width, 0.05, 4), toon(0x7a5c3a));
    mat.position.copy(f.pos).add(V(0, 0.03, 0));
    mat.lookAt(mat.position.clone().add(f.tan.clone().setY(0)));
    this.scene.add(mat);
    const boardPos = f.pos.clone().addScaledVector(f.tan.clone().setY(0).normalize(), 30).add(V(0, 1.5, 0));
    const board = new THREE.Mesh(new THREE.BoxGeometry(12, 3, 0.3), toon(0xffffff));
    board.position.copy(boardPos);
    board.lookAt(f.pos.clone().setY(boardPos.y));
    this.scene.add(board);
    this.targets = [];
    for (let p = 0; p < 4; p++) {
      const row = [];
      for (let k = 0; k < 5; k++) {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.22, 14), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        disc.position.set(-4.5 + p * 3 + (k - 2) * 0.5 - 0.0, 0.5, 0.16);
        board.add(disc);
        row.push(disc);
      }
      const tag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.3), new THREE.MeshBasicMaterial({ color: PLAYER_COLORS[p] }));
      tag.position.set(-4.5 + p * 3, -0.4, 0.16);
      board.add(tag);
      this.targets.push(row);
    }
    // penalty loop marker
    const lf = this.track.frame(this.rangeS + 12);
    this.loopCenter = lf.pos.clone().addScaledVector(lf.right, -this.track.width / 2 - 9);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5, 7, 32), toon(0xe9f1fb));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(this.loopCenter).add(V(0, 0.05, 0));
    this.scene.add(ring);
    const b = makeBanner('CEZA TURU', 5, 0.9, '#e63946');
    b.position.copy(this.loopCenter).add(V(0, 2.5, 0));
    this.scene.add(b);
  }
  onRacerStep(r, prevS) {
    if (r.loopLeft > 0) {
      const moved = r.s - prevS;
      r.s = prevS;
      r.dist -= moved;
      r.loopLeft -= Math.max(0, moved);
      r.loopA = (r.loopA || 0) + moved / 6;
      if (r.loopLeft <= 0) {
        r.loopLeft = 0;
        this.popup('Tura devam!', r.pos, '#bde0fe', 26);
      }
      return;
    }
    if (r.finished || r.paused) return;
    const shotIdx = r.shotsDone || 0;
    if (shotIdx < this.rangeDists.length && r.dist >= this.rangeDists[shotIdx]) {
      r.paused = true;
      r.v = 0;
      r.shoot = { shots: 0, hits: 0, cur: Math.random() * 2 - 1, dir: 1, cool: 0.4 };
      this.targets[r.id].forEach((d) => d.material.color.setHex(0x111111));
      this.popup('ATIŞ!', r.pos, '#ffe14d', 30);
    }
  }
  pausedStep(r, dt) {
    const sh = r.shoot;
    if (!sh) return;
    const speed = 1.7 + sh.shots * 0.15;
    sh.cur += sh.dir * speed * dt + (Math.random() - 0.5) * dt * 0.8;
    if (sh.cur > 1) (sh.cur = 1), (sh.dir = -1);
    if (sh.cur < -1) (sh.cur = -1), (sh.dir = 1);
    sh.cool -= dt;
    if (r.input && r.input.actionP && sh.cool <= 0 && r.stun <= 0) {
      sh.cool = 0.25;
      sfx.shot();
      const hit = Math.abs(sh.cur) < 0.22;
      if (hit) {
        sh.hits++;
        this.targets[r.id][sh.shots].material.color.setHex(0xffffff);
        sfx.ding();
      } else sfx.miss();
      sh.shots++;
      if (sh.shots >= 5) {
        const miss = 5 - sh.hits;
        r.paused = false;
        r.shotsDone = (r.shotsDone || 0) + 1;
        r.loopLeft = miss * 28;
        r.shoot = null;
        if (miss === 0) {
          this.popup('TEMİZ ATIŞ!', r.pos, '#2bb673', 34);
          this.say(`${this.name(r.id)} 5'te 5! Tribünler ayakta!`);
          sfx.cheer();
        } else {
          this.popup(`${miss} ıska → ceza turu`, r.pos, '#ff6b6b', 26);
          if (miss >= 3) this.say(`${this.name(r.id)} hedefleri değil, kuşları vurdu sanki...`);
        }
      }
    }
  }
  placeRacer(r, dt) {
    super.placeRacer(r, dt);
    if (r.loopLeft > 0) {
      const a = r.loopA || 0;
      const p = this.loopCenter.clone().add(V(Math.cos(a) * 6, 0, Math.sin(a) * 6));
      r.pos.copy(p);
      r.fwd.set(-Math.sin(a), 0, Math.cos(a));
      r.char.place(p, r.fwd);
    }
    if (r.paused && r.stun <= 0) r.char.setPose('aim', 1);
  }
  onHit(att, tgt) {
    if (tgt.paused && tgt.shoot) {
      tgt.shoot.cur += (Math.random() < 0.5 ? -1 : 1) * 0.9;
      tgt.char.bounce(0.6);
      this.popup('NİŞAN BOZULDU!', tgt.pos, '#ffe14d', 26);
      this.say(`${this.name(att.id)}, ${this.name(tgt.id)} nişan alırken dürttü! Çok ayıp!`);
      sfx.bonk();
      return;
    }
    super.onHit(att, tgt);
  }
  ai(e) {
    if (e.paused && e.shoot) {
      const tol = 0.1 + (1 - e.aiSkill) * 0.4;
      return { action: Math.abs(e.shoot.cur) < tol && e.shoot.cool <= 0 && Math.random() < 0.35 };
    }
    return super.ai(e);
  }
  hudLine(e) {
    const base = super.hudLine(e);
    if (e.shoot) return `ATIŞ ${e.shoot.shots}/5 · İsabet ${e.shoot.hits}`;
    if (e.loopLeft > 0) return `CEZA TURU ${Math.ceil(e.loopLeft)} m`;
    return base;
  }
  drawHUD(ctx, W, H, split, hud) {
    const pw = Math.min(260, (W - 50) / 4);
    const total = pw * 4 + 30;
    for (const e of this.ents) {
      if (!e.shoot) continue;
      const px = (W - total) / 2 + e.id * (pw + 10);
      const y = H - 64 - 58;
      hud.roundRect(px, y, pw, 50, 10, 'rgba(255,255,255,0.92)', PLAYER_CSS[e.id]);
      // targets
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(px + 20 + k * 20, y + 14, 7, 0, Math.PI * 2);
        ctx.fillStyle = k < e.shoot.shots ? (this.targets[e.id][k].material.color.getHex() === 0xffffff ? '#2bb673' : '#e63946') : '#222';
        ctx.fill();
      }
      const bx = px + 12, bw = pw - 24, by = y + 30;
      hud.roundRect(bx, by, bw, 12, 6, '#dfe7ee');
      hud.roundRect(bx + bw / 2 - bw * 0.11, by, bw * 0.22, 12, 6, '#2bb673');
      const cx = bx + ((e.shoot.cur + 1) / 2) * bw;
      ctx.fillStyle = '#e63946';
      ctx.fillRect(cx - 2, by - 4, 4, 20);
    }
  }
}

// ============================================================ SKI MOUNTAINEERING
export class SkiMountaineering extends RaceSport {
  static meta = {
    id: 'skimo',
    name: 'Dağ Kayağı (Skimo)',
    icon: '🏔️',
    teams: false,
    desc: 'Önce zirveye tırman (ritmik AKSİYON), zirvede ekranda çıkan ok sırasını hızla gir (fokları sök!), sonra aşağı uç!',
    controls: { move: 'Zirvede: ok sırası · İnişte: Sağ/Sol', action: 'Tırmanış: ritmik bas · İniş: basılı tut (tuck)', hit: 'Rakibi it!' },
  };
  config() {
    return { model: 'rhythm', gear: { feet: 'skis', poles: true }, gMul: 0.35, fric: 0.35, push: 1.4, drag: 0.0035, startZone: 0, steer: 6, lanes: [-2.4, -0.8, 0.8, 2.4] };
  }
  buildTrack() {
    const r = rng(8);
    const pts = [];
    let p = V(0, 0, 0), h = 0;
    // climb: zig-zag uphill
    for (let i = 0; i < 7; i++) {
      h = (i % 2 ? 0.7 : -0.7) + r.range(-0.1, 0.1);
      p = p.clone().add(V(Math.sin(h) * 28, 7.5, Math.cos(h) * 28));
      pts.push(p);
    }
    this.topS = null;
    // summit flat
    p = p.clone().add(V(0, 0.5, 20));
    pts.push(p);
    // descent
    h = 0;
    for (let i = 0; i < 10; i++) {
      h = clamp(h + r.range(-0.6, 0.6), -1, 1);
      p = p.clone().add(V(Math.sin(h) * 32, -9, Math.cos(h) * 32));
      pts.push(p);
    }
    pts.unshift(V(0, -1, -20));
    const tr = new Track(pts, { width: 10 });
    // find summit (max y)
    let best = 0;
    for (let i = 0; i < tr.count; i++) if (tr.pos[i].y > tr.pos[best].y) best = i;
    this.topS = best * tr.step - 6;
    return tr;
  }
  decorate() {
    super.decorate();
    const f = this.track.frame(this.topS);
    for (const sd of [-1, 1]) addFlag(this.scene, f.pos.clone().addScaledVector(f.right, sd * 6), 0xff7a1a, 3);
    const b = makeBanner('ZİRVE – GEÇİŞ', 10, 1.2, '#ff7a1a');
    b.position.copy(f.pos).add(V(0, 5, 0));
    b.lookAt(b.position.clone().add(f.tan.clone().setY(0)));
    this.scene.add(b);
  }
  onRacerStep(r) {
    if (r.finished || r.descending || r.paused) return;
    if (r.s >= this.topS) {
      r.paused = true;
      r.v = 0;
      const dirs = ['up', 'down', 'left', 'right'];
      r.trans = { seq: Array.from({ length: 5 }, () => pick(dirs)), i: 0, lock: 0 };
      this.popup('GEÇİŞ!', r.pos, '#ff7a1a', 30);
    }
  }
  pausedStep(r, dt) {
    const t = r.trans;
    if (!t) return;
    t.lock -= dt;
    const inp = r.input;
    if (!inp || t.lock > 0 || r.stun > 0) return;
    for (const d of ['up', 'down', 'left', 'right']) {
      if (inp[d + 'P']) {
        if (d === t.seq[t.i]) {
          t.i++;
          sfx.click();
          if (t.i >= t.seq.length) {
            r.paused = false;
            r.descending = true;
            r.model = 'gravity';
            r.gMul = 1;
            r.trans = null;
            r.v = 4;
            this.popup('FOKLAR SÖKÜLDÜ!', r.pos, '#2bb673', 26);
            sfx.whoosh();
          }
        } else {
          t.lock = 0.5;
          r.char.bounce(0.5);
          this.popup('YANLIŞ!', r.pos, '#ff6b6b', 24, 0.6);
          sfx.miss();
        }
        break;
      }
    }
  }
  placeRacer(r, dt) {
    super.placeRacer(r, dt);
    if (r.paused && r.stun <= 0) r.char.setPose('crouch', 1);
  }
  ai(e) {
    if (e.trans) {
      const raw = {};
      if (this.time - (e.aiKeyAt || 0) > rand(0.3, 0.6)) {
        e.aiKeyAt = this.time;
        const d = Math.random() < 0.9 ? e.trans.seq[e.trans.i] : pick(['up', 'down', 'left', 'right']);
        raw[d] = true;
      }
      return raw;
    }
    return super.ai(e);
  }
  hudLine(e) {
    if (e.trans) return 'Geçiş: oku gir!';
    return super.hudLine(e) + (e.descending ? ' · İNİŞ' : ' · TIRMANIŞ');
  }
  drawHUD(ctx, W, H, split, hud) {
    const pw = Math.min(260, (W - 50) / 4);
    const total = pw * 4 + 30;
    const ARR = { up: '⬆', down: '⬇', left: '⬅', right: '➡' };
    for (const e of this.ents) {
      if (!e.trans) continue;
      const px = (W - total) / 2 + e.id * (pw + 10);
      const y = H - 64 - 50;
      hud.roundRect(px, y, pw, 42, 10, 'rgba(255,255,255,0.94)', PLAYER_CSS[e.id]);
      e.trans.seq.forEach((d, k) => {
        hud.text(ARR[d], px + 26 + k * ((pw - 40) / 5), y + 21, { size: 24, color: k < e.trans.i ? '#2bb673' : k === e.trans.i ? '#1b2340' : '#9fb4cc', stroke: null });
      });
    }
  }
}

// ============================================================ ICE CHANNEL (luge, skeleton, bobsleigh)
function iceChannelPath(seed) {
  const r = rng(seed);
  const pts = [V(0, 0, -10)];
  let p = V(0, 0, 0), h = 0, dir = 1;
  pts.push(p.clone());
  for (let i = 0; i < 24; i++) {
    // alternate sweeping curves with straights, like a real sliding track
    if (i % 3 === 2) dir = -dir;
    h += i % 3 === 0 ? 0 : dir * r.range(0.35, 0.6);
    p = p.clone().add(V(Math.sin(h) * 34, -34 * r.range(0.09, 0.13), Math.cos(h) * 34));
    pts.push(p);
  }
  return pts;
}

class ChannelRace extends RaceSport {
  config() {
    return {
      model: 'sled',
      gear: { feet: 'boots' },
      gMul: 1,
      drag: 0.0028,
      fric: 0.03,
      push: 1.6,
      pushTempo: 0.28,
      startZone: 22,
      wallG: 24,
      crashTheta: 1.28,
      penguins: false,
      lanes: [-1.6, -0.5, 0.5, 1.6],
      collS: 2.2,
      collD: 1.0,
      cam: { back: 5.5, height: 2.6, lookAhead: 12, spreadK: 0.3 },
    };
  }
  buildTrack() {
    return new Track(iceChannelPath(this.seed || 4), { width: 10, profile: 'channel', radius: 4.2 });
  }
  makeRacers() {
    const rs = super.makeRacers();
    for (const r of rs) {
      r.sled = makeSled(this.sledType, PLAYER_COLORS[r.id]);
      r.char.lifter.add(r.sled);
      if (this.sledType === 'skeleton') r.sled.position.z = 0.1;
    }
    return rs;
  }
  ai(e) {
    const raw = super.ai(e);
    if (e.dist < this.cfg.startZone) raw.left = raw.right = false;
    return raw;
  }
}

export class Luge extends ChannelRace {
  static meta = {
    id: 'luge',
    name: 'Kızak (Luge)',
    icon: '🛷',
    teams: false,
    desc: 'Ayaklar önde, buz kanalında! Başta AKSİYON ile kürek çek. Virajlarda duvara fazla tırmanırsan devrilirsin – Sağ/Sol ile çizgini koru.',
    controls: { move: 'Sağ/Sol: duvardaki yüksekliği ayarla', action: 'Başlangıçta hızlı bas: kürek', hit: 'Yandakini duvara it!' },
  };
  get sledType() {
    return 'luge';
  }
  config() {
    return { ...super.config(), pose: (r) => (r.stun > 0 ? null : r.finished && r.v < 2 ? ['cheer', 1] : r.dist < 8 ? ['sit', 1] : ['luge', 1]) };
  }
}

export class Skeleton extends ChannelRace {
  static meta = {
    id: 'skeleton',
    name: 'Skeleton',
    icon: '🥶',
    teams: false,
    desc: 'Kafa önde, yüzün buza 5 cm! Başta AKSİYON ile koş ve kızağa atla. Duvara fazla çıkarsan takla atarsın.',
    controls: { move: 'Sağ/Sol: çizgi', action: 'Başlangıçta hızlı bas: koşu', hit: 'Omuzla!' },
  };
  get sledType() {
    return 'skeleton';
  }
  get seed() {
    return 9;
  }
  config() {
    return { ...super.config(), pose: (r) => (r.stun > 0 ? null : r.finished && r.v < 2 ? ['cheer', 1] : r.dist < this.cfg.startZone - 4 ? ['run', 0.6 + r.v * 0.2] : ['skeleton', 1]) };
  }
  placeRacer(r, dt) {
    super.placeRacer(r, dt);
    if (r.sled) r.sled.visible = !(r.dist < this.cfg.startZone - 4);
  }
}

export class Bobsleigh extends ChannelRace {
  static meta = {
    id: 'bobsleigh',
    name: 'Bobsleigh (2 kişilik)',
    icon: '🚀',
    teams: true,
    desc: 'İki takım, iki bob! Başlangıçta iki takım arkadaşı birlikte AKSİYON\'a basarak iter. Pilot (ilk oyuncu) direksiyonu çevirir, frenci yandaki boba VURUR!',
    controls: { move: 'Pilot: Sağ/Sol', action: 'İtiş: ikiniz de hızlı basın', hit: 'Frenci: rakip bobu duvara it' },
  };
  get sledType() {
    return 'bob';
  }
  get seed() {
    return 13;
  }
  config() {
    return { ...super.config(), lanes: [-1.2, 1.2], collS: 3.6, collD: 1.6, push: 1.15, hitReach: 4 };
  }
  makeRacers() {
    const rs = [];
    this.teams.forEach((t, k) => {
      const [pilotId, brakeId] = t;
      const pilot = this.makeEnt(pilotId, { feet: 'boots' });
      const brake = this.makeEnt(brakeId, { feet: 'boots' });
      const sled = makeSled('bob', PLAYER_COLORS[pilotId]);
      this.scene.add(sled);
      rs.push({
        id: pilotId,
        members: [pilot, brake],
        pilot,
        brake,
        sledMesh: sled,
        s: this.cfg.startS,
        d: this.cfg.lanes[k],
        v: 0,
        vd: 0,
        h: 0,
        vh: 0,
        dist: 0,
        lastPush: -1,
        stamina: 1,
        penalty: 0,
        startDelay: 0,
        pos: new THREE.Vector3(),
        fwd: new THREE.Vector3(),
        aiSkill: rand(0.85, 1),
        aiLane: 0,
        get stun() {
          return Math.max(pilot.stun, brake.stun);
        },
        get char() {
          return pilot.char;
        },
      });
    });
    return rs;
  }
  inputFor(r) {
    return r.pilot.input;
  }
  pushInputs(r) {
    return [r.pilot.input, r.brake.input];
  }
  racerName(r) {
    return `Takım ${this.teamOf(r.pilot.id) === 0 ? 'A' : 'B'}`;
  }
  placeRacer(r, dt) {
    const tr = this.track;
    const P = tr.place(r.s, r.d, 0);
    r.pos.copy(P.p);
    r.fwd.copy(P.tan);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), P.n);
    const yaw = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(P.tan.x, P.tan.z));
    r.sledMesh.position.copy(P.p);
    r.sledMesh.quaternion.copy(q.multiply(yaw));
    const pushing = r.dist < this.cfg.startZone - 3;
    r.members.forEach((m, i) => {
      const off = pushing ? -2.4 - i * 1.0 : 0.3 - i * 1.3;
      const Q = tr.place(r.s + off, r.d + (pushing ? (i ? 0.5 : -0.5) : 0), 0);
      m.pos.copy(Q.p);
      m.fwd.copy(Q.tan);
      m.char.place(Q.p, Q.tan, Q.n);
      m.char.lift = pushing ? 0 : 0.35;
      if (m.stun <= 0) m.char.setPose(r.finished && r.v < 2 ? 'cheer' : pushing ? 'run' : 'sit', pushing ? 0.5 + r.v * 0.2 : 1);
      m.hideTag = !pushing && i === 1;
    });
  }
  ai(e) {
    const r = this.racerOf(e);
    if (e === r.pilot) return super.ai(e);
    const raw = {};
    if (r.dist < this.cfg.startZone) this.aiPush(e, r, raw);
    const other = this.racers.find((o) => o !== r);
    if (other && Math.abs(other.s - r.s) < 3 && Math.random() < 0.05) raw.hit = true;
    return raw;
  }
  linked(a, b) {
    return this.racerOf(a) === this.racerOf(b);
  }
  results() {
    const rows = super.results();
    return rows;
  }
}

// ============================================================ OVAL SKATING
class OvalRace extends RaceSport {
  decorate() {
    const tr = this.track;
    // inner snow field + ice rink floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: PALETTE.snow }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.05;
    this.scene.add(floor);
    addMountains(this.scene, V(0, 0, 0), 420, 6);
    // crowd stands along straights
    const half = this.ovalDims;
    for (const sd of [-1, 1]) {
      const o = V(sd * (half.r + tr.width / 2 + 6), 0.3, 0);
      (this.crowds = this.crowds || []).push(addCrowd(this.scene, o, V(0, 0, -sd), half.straight + 20, 4, 9 + sd));
    }
    addTrees(this.scene, Array.from({ length: 60 }, (_, i) => {
      const a = (i / 60) * Math.PI * 2;
      return V(Math.cos(a) * (half.r + 45 + (i % 3) * 8), 0, Math.sin(a) * (half.straight / 2 + half.r + 45 + (i % 4) * 6));
    }));
    this.addArch(this.cfg.startS, 'FİNİŞ', '#e63946');
  }
  config() {
    return { model: 'skate', gear: { feet: 'skates' }, startS: 0, push: 1.35, pushTempo: 0.3, fric: 0.32, drag: 0.0032, gMul: 0, steer: 4, penguins: true, grip: 10 };
  }
}

export class ShortTrack extends OvalRace {
  static meta = {
    id: 'shorttrack',
    name: 'Short Track',
    icon: '⛸️',
    teams: false,
    desc: 'Küçük pist, dar virajlar, bol itiş-kakış! Ritmik AKSİYON ile hızlan, virajda İÇERİ doğru yönü basılı tutarak yatış yap yoksa kayıp gidersin. 3 tur.',
    controls: { move: 'Virajda içeri yön: yatış · Sağ/Sol: şerit', action: 'Ritmik bas: patenle it', hit: 'Rakibi it (kural yok!)' },
  };
  get ovalDims() {
    return { straight: 34, r: 15 };
  }
  config() {
    return { ...super.config(), laps: 3, grip: 8.5, lanes: [-1.8, -0.6, 0.6, 1.8], collS: 1.3, collD: 0.9 };
  }
  buildTrack() {
    return new Track(makeOval(34, 15), { closed: true, width: 7, profile: 'ice', shoulder: 6 });
  }
  aiExtra(e, r, raw) {
    const f = this.track.frame(r.s + 6);
    if (Math.abs(f.curv) > 0.01) {
      const inside = f.curv > 0 ? 'left' : 'right';
      raw.left = inside === 'left';
      raw.right = inside === 'right';
    }
  }
}

export class SpeedSkating extends OvalRace {
  static meta = {
    id: 'speedskating',
    name: 'Sürat Pateni – Takım Takibi',
    icon: '💨',
    teams: true,
    desc: 'İki takım pistin karşı uçlarından başlar. Takım arkadaşının hemen arkasında kalırsan rüzgârdan korunursun (draft). Takım zamanı = yavaş olan arkadaşın zamanı! 2 tur.',
    controls: { move: 'Virajda içeri yön: yatış · Sağ/Sol: şerit', action: 'Ritmik bas: patenle it', hit: 'Rakibi (yakalarsan) it' },
  };
  get ovalDims() {
    return { straight: 90, r: 30 };
  }
  config() {
    return { ...super.config(), laps: 2, grip: 13, draft: true, lanes: [-1, -1, 1, 1], collS: 1.4, collD: 0.9, penguins: false };
  }
  buildTrack() {
    return new Track(makeOval(90, 30), { closed: true, width: 8, profile: 'ice', shoulder: 6 });
  }
  makeRacers() {
    const rs = super.makeRacers();
    const L = this.track.length;
    for (const r of rs) {
      const t = this.teamOf(r.id);
      const k = this.teams[t].indexOf(r.id);
      r.s = t * (L / 2) - k * 2.2;
      r.d = k === 0 ? 0.5 : 0.5;
      r.dist = -k * 2.2; // trailing teammate starts slightly behind
    }
    return rs;
  }
  decorate() {
    super.decorate();
    this.addArch(this.track.length / 2, 'FİNİŞ B', '#2f80ed');
  }
  isOver() {
    return this.racers.every((r) => r.finished) || this.teams.some((t) => t.every((id) => this.ents[this.ents.findIndex((e) => e.id === id)].finished));
  }
  onFinish() {}
  results() {
    const team = (t) => {
      const ms = this.ents.filter((e) => t.includes(e.id));
      const done = ms.every((m) => m.finished);
      const time = Math.max(...ms.map((m) => m.finishTime));
      const dist = Math.min(...ms.map((m) => m.dist));
      return { ids: t, value: done ? time : 10000 - dist, text: done ? fmtTime(time) : `${Math.round((dist / this.finishDist) * 100)}% tamamlandı` };
    };
    return this.rank(this.teams.map(team));
  }
  aiExtra(e, r, raw) {
    const f = this.track.frame(r.s + 8);
    if (Math.abs(f.curv) > 0.008) {
      raw.left = f.curv > 0;
      raw.right = f.curv < 0;
    } else {
      // tuck in behind teammate
      const mate = this.ents.find((o) => o !== e && this.sameTeam(o, e));
      if (mate && mate.dist > e.dist && mate.dist - e.dist < 8) {
        raw.left = mate.d < e.d - 0.3;
        raw.right = mate.d > e.d + 0.3;
      }
    }
  }
  viewOrder(e) {
    return this.teamOf(e.id);
  }
}
