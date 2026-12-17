// Winter Games – entry point: renderer, game loop, tournament flow and menus.
import * as THREE from 'three';
import { InputManager, InputState, KEY_LABELS } from './input.js';
import { SplitScreen } from './splitscreen.js';
import { HUD } from './hud.js';
import { SPORTS, TEAM_PAIRINGS } from './sports/index.js';
import { Podium } from './sports/podium.js';
import { PLAYER_CSS, PLAYER_NAMES, PLAYER_FULL } from './character.js';
import { sfx, unlockAudio, toggleMute } from './audio.js';
import { shuffle } from './util.js';

const params = new URLSearchParams(location.search);
const AUTO = params.has('auto');
const STEP = 1 / 60;

const qa = (window.__qa = { errors: [], log: [], state: 'boot', sport: null, results: [], done: false, frames: 0, simTime: 0, views: 0, maxViews: 0 });
window.addEventListener('error', (e) => qa.errors.push(String(e.message) + ' @' + (e.filename || '') + ':' + (e.lineno || '')));
window.addEventListener('unhandledrejection', (e) => qa.errors.push('promise: ' + String(e.reason && e.reason.stack ? e.reason.stack : e.reason)));

class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = true;
    this.hud = new HUD(document.getElementById('hud'));
    this.input = new InputManager();
    this.split = new SplitScreen(this.renderer);
    this.timeScale = parseFloat(params.get('ts') || '1');
    this.players = [0, 1, 2, 3].map((id) => ({ id, name: PLAYER_NAMES[id], human: false, points: 0, medals: { g: 0, s: 0, b: 0 } }));
    this.sport = null;
    this.tour = null;
    this.paused = false;
    this.acc = 0;
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.ui = document.getElementById('ui');
    requestAnimationFrame((t) => this.frame(t));
    if (AUTO) {
      const humans = parseInt(params.get('humans') || '0', 10);
      const only = params.get('sport');
      const list = only ? SPORTS.filter((S) => only.split(',').includes(S.meta.id)) : params.get('quick') ? shuffle(SPORTS).slice(0, 5) : SPORTS;
      this.startTournament(humans, list);
    } else this.showTitle();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.hud.resize(w, h, dpr);
  }

  onKey(e) {
    unlockAudio();
    if (e.code === 'KeyM') toggleMute();
    if (e.code === 'Escape' && this.sport && !this.ui.dataset.screen) this.togglePause();
    if (this.onConfirm && !e.repeat && performance.now() > (this.confirmAt || 0) && (e.code === 'Enter' || e.code === 'Space' || ['KeyE', 'KeyO', 'Slash', 'Numpad9'].includes(e.code))) {
      const f = this.onConfirm;
      this.onConfirm = null;
      e.preventDefault();
      f();
    }
  }

  // ---------------------------------------------------------------- screens
  setUI(html, screen = 'menu') {
    this.ui.innerHTML = html;
    this.ui.dataset.screen = screen;
    this.ui.style.display = html ? 'flex' : 'none';
    if (!html) delete this.ui.dataset.screen;
  }

  showTitle() {
    qa.state = 'title';
    this.disposeSport();
    this.sport = new Podium(this, { players: this.players.map((p) => ({ id: p.id })), mode: 'title' });
    this.split.reset();
    this.setUI(`
      <div class="card title">
        <div class="logo">❄️ KIŞ OYUNLARI ❄️</div>
        <div class="sub">4 kişilik kaotik kış olimpiyatları</div>
        <div class="row">
          ${[1, 2, 3, 4].map((n) => `<button data-h="${n}" class="big">${n} Oyuncu</button>`).join('')}
        </div>
        <div class="row">
          <label><input type="radio" name="mode" value="full" checked> Tam Olimpiyat (16 branş)</label>
          <label><input type="radio" name="mode" value="quick"> Hızlı Turnuva (5 rastgele)</label>
          <label><input type="radio" name="mode" value="one"> Tek Branş:</label>
          <select id="one">${SPORTS.map((S) => `<option value="${S.meta.id}">${S.meta.icon} ${S.meta.name}</option>`).join('')}</select>
        </div>
        <div class="keys">${KEY_LABELS.map(
          (k, i) => `<div style="border-color:${PLAYER_CSS[i]}"><b style="color:${PLAYER_CSS[i]}">P${i + 1} ${PLAYER_FULL[i]}</b><br>Hareket: ${k.move}<br>Aksiyon: <kbd>${k.action}</kbd> · Vur: <kbd>${k.hit}</kbd></div>`
        ).join('')}</div>
        <div class="hint">🎮 Gamepad desteklenir (A = Aksiyon, X/B = Vur). Boş kalan oyuncuları bilgisayar oynar. <kbd>M</kbd> ses · <kbd>Esc</kbd> duraklat</div>
      </div>`);
    this.ui.querySelectorAll('button[data-h]').forEach((b) =>
      b.addEventListener('click', () => {
        unlockAudio();
        sfx.click();
        const n = parseInt(b.dataset.h, 10);
        const mode = this.ui.querySelector('input[name=mode]:checked').value;
        let list = SPORTS;
        if (mode === 'quick') list = shuffle(SPORTS).slice(0, 5);
        if (mode === 'one') list = SPORTS.filter((S) => S.meta.id === this.ui.querySelector('#one').value);
        this.startTournament(n, list);
      })
    );
  }

  startTournament(humans, events) {
    this.players.forEach((p, i) => {
      p.human = i < humans;
      p.points = 0;
      p.medals = { g: 0, s: 0, b: 0 };
    });
    this.tour = { events, index: 0, teamEvents: 0, history: [] };
    qa.log.push(`tournament: ${events.map((e) => e.meta.id).join(',')}`);
    this.showIntro();
  }

  showIntro() {
    const S = this.tour.events[this.tour.index];
    let teams = null;
    if (S.meta.teams) {
      teams = TEAM_PAIRINGS[this.tour.teamEvents % TEAM_PAIRINGS.length];
      this.tour.teamEvents++;
    }
    this.pendingTeams = teams;
    qa.state = 'intro';
    qa.sport = S.meta.id;
    this.disposeSport();
    this.sport = null;
    const c = S.meta.controls || {};
    const teamHtml = teams
      ? `<div class="teams">${teams
          .map(
            (t, i) =>
              `<div class="team"><b>Takım ${i ? 'B' : 'A'}</b><br>${t.map((id) => `<span style="color:${PLAYER_CSS[id]}">${PLAYER_FULL[id]}</span>`).join(' & ')}</div>`
          )
          .join('<div class="vs">VS</div>')}</div>`
      : `<div class="teams"><div class="team">Herkes kendi için! 🥊</div></div>`;
    this.setUI(
      `<div class="card intro">
        <div class="counter">Branş ${this.tour.index + 1} / ${this.tour.events.length}</div>
        <div class="icon">${S.meta.icon}</div>
        <h1>${S.meta.name}</h1>
        <p class="desc">${S.meta.desc}</p>
        ${teamHtml}
        <table class="ctl">
          ${c.move ? `<tr><td>⬅️➡️ Yön</td><td>${c.move}</td></tr>` : ''}
          ${c.action ? `<tr><td>🅰️ Aksiyon</td><td>${c.action}</td></tr>` : ''}
          ${c.hit ? `<tr><td>👊 Vur</td><td>${c.hit}</td></tr>` : ''}
          ${c.extra ? `<tr><td>💡 İpucu</td><td>${c.extra}</td></tr>` : ''}
        </table>
        <button class="big" id="go">BAŞLA (Enter / Aksiyon)</button>
      </div>`,
      'intro'
    );
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      if (this.onConfirm === go) this.onConfirm = null;
      sfx.click();
      this.startSport(S, teams);
    };
    this.ui.querySelector('#go').addEventListener('click', go);
    this.onConfirm = go;
    this.confirmAt = performance.now() + 900;
    if (AUTO) setTimeout(() => this.onConfirm === go && (this.onConfirm = null, go()), 300);
  }

  startSport(S, teams) {
    this.setUI('');
    this.disposeSport();
    const players = this.players.map((p) => ({ id: p.id, human: p.human }));
    try {
      this.sport = new S(this, { players, teams });
    } catch (err) {
      qa.errors.push(`init ${S.meta.id}: ${err.stack || err}`);
      console.error(err);
      this.sport = null;
      this.tour.history.push({ id: S.meta.id, results: [] });
      return this.nextEvent();
    }
    this.split.reset();
    qa.state = 'play';
    qa.sport = S.meta.id;
    qa.sportStart = qa.simTime;
    qa.maxViews = 0;
  }

  disposeSport() {
    if (this.sport) {
      try {
        this.sport.dispose();
      } catch (e) {}
    }
    this.renderer.renderLists.dispose();
  }

  togglePause() {
    this.paused = !this.paused;
    if (this.paused) {
      this.setUI(
        `<div class="card"><h1>⏸ Duraklatıldı</h1>
          <button class="big" id="res">Devam</button>
          <button id="skip">Branşı Bitir</button>
          <button id="menu">Ana Menü</button></div>`,
        ''
      );
      delete this.ui.dataset.screen;
      this.ui.querySelector('#res').onclick = () => this.togglePause();
      this.ui.querySelector('#skip').onclick = () => {
        this.togglePause();
        if (this.sport && this.sport.state !== 'finish') {
          this.sport.state = 'play';
          this.sport.time = Math.max(this.sport.time, this.sport.timeLimit + 0.01);
        }
      };
      this.ui.querySelector('#menu').onclick = () => {
        this.paused = false;
        this.tour = null;
        this.showTitle();
      };
    } else this.setUI('');
  }

  // ---------------------------------------------------------------- results
  finishSport() {
    const s = this.sport;
    let rows = [];
    try {
      rows = s.results();
    } catch (err) {
      qa.errors.push(`results ${s.meta.id}: ${err.stack || err}`);
    }
    const team = !!s.teams;
    const SOLO_PTS = [5, 3, 2, 1];
    const medals = ['🥇', '🥈', '🥉', '4.'];
    for (const r of rows) {
      let pts;
      if (team) pts = rows.length > 1 && rows[0].value === rows[1].value ? 2 : r.place === 0 ? 4 : 1;
      else pts = SOLO_PTS[r.place] ?? 0;
      r.pts = pts;
      for (const id of r.ids) {
        const p = this.players[id];
        p.points += pts;
        if (r.place === 0) p.medals.g++;
        else if (r.place === 1 && !team) p.medals.s++;
        else if (r.place === 2 && !team) p.medals.b++;
      }
    }
    this.tour.history.push({ id: s.meta.id, results: rows });
    qa.results.push({ sport: s.meta.id, rows: rows.map((r) => ({ ids: r.ids, place: r.place, text: r.text })), simTime: qa.simTime - qa.sportStart, maxViews: qa.maxViews });
    qa.state = 'results';
    const fun = this.funFacts(s);
    this.setUI(
      `<div class="card results">
        <div class="icon">${s.meta.icon}</div><h1>${s.meta.name} – Sonuçlar</h1>
        <table class="res">${rows
          .map(
            (r) =>
              `<tr><td class="m">${medals[r.place] || ''}</td><td>${r.ids
                .map((id) => `<span style="color:${PLAYER_CSS[id]}">${PLAYER_FULL[id]}</span>`)
                .join(' & ')}</td><td>${r.text}</td><td class="pts">+${r.pts}</td></tr>`
          )
          .join('')}</table>
        ${fun ? `<div class="fun">${fun}</div>` : ''}
        ${this.standingsHtml()}
        <button class="big" id="next">Devam (Enter)</button>
      </div>`,
      'results'
    );
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      if (this.onConfirm === go) this.onConfirm = null;
      sfx.click();
      this.nextEvent();
    };
    this.ui.querySelector('#next').onclick = go;
    this.onConfirm = go;
    this.confirmAt = performance.now() + 900;
    if (AUTO) setTimeout(() => this.onConfirm === go && (this.onConfirm = null, go()), 300);
  }

  funFacts(s) {
    let mostHits = null, mostFalls = null;
    for (const e of s.ents) {
      const st = e.stats || {};
      if ((st.hits || 0) > 0 && (!mostHits || st.hits > mostHits.n)) mostHits = { id: e.id, n: st.hits };
      if ((st.falls || 0) > 0 && (!mostFalls || st.falls > mostFalls.n)) mostFalls = { id: e.id, n: st.falls };
    }
    const out = [];
    if (mostHits) out.push(`👊 En kavgacı: <b style="color:${PLAYER_CSS[mostHits.id]}">${PLAYER_NAMES[mostHits.id]}</b> (${mostHits.n} darbe)`);
    if (mostFalls) out.push(`🤕 En çok yere düşen: <b style="color:${PLAYER_CSS[mostFalls.id]}">${PLAYER_NAMES[mostFalls.id]}</b> (${mostFalls.n} kez)`);
    return out.join('<br>');
  }

  standingsHtml() {
    const sorted = this.players.slice().sort((a, b) => b.points - a.points || b.medals.g - a.medals.g);
    return `<table class="stand"><tr><th></th><th>Genel Sıralama</th><th>🥇</th><th>🥈</th><th>🥉</th><th>Puan</th></tr>${sorted
      .map(
        (p, i) =>
          `<tr><td>${i + 1}.</td><td style="color:${PLAYER_CSS[p.id]}">${PLAYER_FULL[p.id]}${p.human ? ` (P${p.id + 1})` : ''}</td><td>${p.medals.g}</td><td>${p.medals.s}</td><td>${p.medals.b}</td><td><b>${p.points}</b></td></tr>`
      )
      .join('')}</table>`;
  }

  nextEvent() {
    this.tour.index++;
    if (this.tour.index >= this.tour.events.length) return this.showFinal();
    this.showIntro();
  }

  showFinal() {
    qa.state = 'final';
    qa.done = true;
    this.disposeSport();
    const sorted = this.players.slice().sort((a, b) => b.points - a.points || b.medals.g - a.medals.g);
    this.sport = new Podium(this, { players: this.players.map((p) => ({ id: p.id })), mode: 'final', order: sorted.map((p) => p.id) });
    this.split.reset();
    sfx.fanfare();
    this.setUI(
      `<div class="card final">
        <h1>🏆 Kış Oyunları Şampiyonu 🏆</h1>
        <div class="champ" style="color:${PLAYER_CSS[sorted[0].id]}">${PLAYER_FULL[sorted[0].id]}</div>
        ${this.standingsHtml()}
        <button class="big" id="again">Ana Menü</button>
      </div>`,
      'final'
    );
    this.ui.querySelector('#again').onclick = () => {
      this.tour = null;
      this.showTitle();
    };
  }

  // ---------------------------------------------------------------- loop
  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    let dt = (t - this.last) / 1000;
    this.last = t;
    if (!(dt > 0)) dt = STEP;
    dt = Math.min(dt, 0.1);
    qa.frames++;
    const s = this.sport;
    if (!s) {
      this.hud.clear();
      this.renderer.setClearColor(0xdff3ff);
      this.renderer.clear();
      return;
    }
    if (!this.paused) {
      this.acc += dt * this.timeScale;
      let steps = 0;
      try {
        while (this.acc >= STEP && steps < 60) {
          this.step(s, STEP);
          this.acc -= STEP;
          steps++;
          qa.simTime += STEP;
        }
      } catch (err) {
        qa.errors.push(`update ${s.meta.id}: ${err.stack || err}`);
        console.error(err);
        this.acc = 0;
        if (s.isTournamentSport !== false && this.tour && s === this.sport && !s.done) s.done = true;
      }
      if (this.acc > STEP * 4) this.acc = 0;
    }
    try {
      this.split.update(this.paused ? dt : Math.min(dt * this.timeScale, 0.25), s.ents, s);
      qa.views = this.split.views.length;
      qa.maxViews = Math.max(qa.maxViews, qa.views);
      this.split.render(s.scene);
      if (s.showHUD !== false) this.hud.draw(this, s, this.split);
      else this.hud.clear();
    } catch (err) {
      qa.errors.push(`render ${s.meta.id}: ${err.stack || err}`);
      console.error(err);
    }
    if (s.done && s === this.sport && this.tour && qa.state === 'play') this.finishSport();
  }

  step(s, dt) {
    for (const e of s.ents) {
      if (!e.input) e.input = new InputState();
      const p = this.players[e.id];
      const raw = p.human && s.state !== 'countdown' ? this.input.readHuman(e.id) : p.human ? {} : s.state === 'countdown' ? {} : s.ai(e) || {};
      e.input.apply(raw);
    }
    s.update(dt);
  }
}

window.game = new Game();
