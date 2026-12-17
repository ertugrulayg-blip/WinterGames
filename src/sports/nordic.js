// Nordic Combined: a ski jump, then a Gundersen-start cross-country race.
// Implemented as a thin wrapper that delegates to the active phase.
import { SkiJump } from './skijump.js';
import { CrossCountry } from './races.js';
import { Sport } from './base.js';

class NordicJump extends SkiJump {
  static meta = { ...SkiJump.meta, id: 'nordic-jump' };
}
class NordicRace extends CrossCountry {
  static meta = { ...CrossCountry.meta, id: 'nordic-race' };
  config() {
    return { ...super.config(), laps: 1 };
  }
}

export class NordicCombined {
  static meta = {
    id: 'nordic',
    name: 'Kuzey Kombine',
    icon: '🧭',
    teams: false,
    desc: '1. bölüm: Kayakla atlama. 2. bölüm: Kayaklı koşu – atlamada önde olan önden başlar (Gundersen)! Çizgiyi ilk geçen kazanır.',
    controls: { move: 'Atlama: Yukarı sıçra / denge · Koşu: şerit', action: 'Atlama: tuck · Koşu: ritmik itiş', hit: 'Her zaman serbest 😈' },
  };
  constructor(game, opts) {
    this.game = game;
    this.opts = opts;
    this.phaseNo = 1;
    this.sub = new NordicJump(game, opts);
    this.teams = null;
    const self = this;
    return new Proxy(this, {
      get(t, k) {
        if (k in t) return t[k];
        const v = t.sub[k];
        return typeof v === 'function' ? v.bind(t.sub) : v;
      },
      set(t, k, v) {
        if (k in t) t[k] = v;
        else t.sub[k] = v;
        return true;
      },
    });
  }
  get meta() {
    return NordicCombined.meta;
  }
  get done() {
    return this.phaseNo === 2 && this.sub.done;
  }
  update(dt) {
    this.sub.update(dt);
    if (this.phaseNo === 1 && this.sub.done) {
      const jumps = this.sub.ents.map((e) => ({ id: e.id, score: e.score }));
      const best = Math.max(...jumps.map((j) => j.score));
      this.sub.dispose();
      this.game.renderer.renderLists.dispose();
      this.sub = new NordicRace(this.game, this.opts);
      this.phaseNo = 2;
      this.game.split.reset();
      for (const r of this.sub.racers) {
        const j = jumps.find((x) => x.id === r.id);
        r.startDelay = Math.min(15, (best - j.score) * 0.12);
        r.jumpScore = j.score;
      }
      this.sub.say('Gundersen başlangıcı: atlamada en iyi olan önden çıkıyor!');
    }
  }
  results() {
    return this.sub.results();
  }
  dispose() {
    this.sub.dispose();
  }
}
