// 2D overlay HUD drawn on a canvas above the WebGL views.
import * as THREE from 'three';
import { PLAYER_CSS, PLAYER_NAMES } from './character.js';
import { clamp, fmtTime } from './util.js';

const tmpV = new THREE.Vector3();

export class HUD {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
  }

  resize(w, h, dpr) {
    this.dpr = dpr;
    this.c.width = Math.floor(w * dpr);
    this.c.height = Math.floor(h * dpr);
    this.c.style.width = w + 'px';
    this.c.style.height = h + 'px';
    this.W = w;
    this.H = h;
  }

  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.c.width, this.c.height);
  }

  text(t, x, y, { size = 20, color = '#fff', align = 'center', stroke = '#1b2340', lw = 5, font = 'Baloo', base = 'middle', alpha = 1 } = {}) {
    const ctx = this.ctx;
    ctx.globalAlpha = alpha;
    ctx.font = `900 ${size}px "Trebuchet MS", "Arial Rounded MT Bold", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = base;
    if (stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = lw;
      ctx.strokeStyle = stroke;
      ctx.strokeText(t, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(t, x, y);
    ctx.globalAlpha = 1;
  }

  roundRect(x, y, w, h, r, fill, stroke) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  draw(game, sport, split) {
    this.clear();
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const W = this.W, H = this.H;
    if (!sport) return;

    // Name tags + popups per view
    for (const v of split.views) {
      const [vx, vy, vw, vh] = v.rect;
      ctx.save();
      ctx.beginPath();
      ctx.rect(vx * W, vy * H, vw * W, vh * H);
      ctx.clip();
      for (const e of sport.ents) {
        if (e.active === false || e.hideTag) continue;
        tmpV.copy(e.pos);
        tmpV.y += 2.9 + (e.char ? e.char.lift : 0);
        const p = split.project(v, tmpV, W, H);
        if (!p) continue;
        const dist = v.cam.position.distanceTo(e.pos);
        const sz = clamp(26 - dist * 0.25, 11, 20);
        const human = game.players[e.id].human;
        this.text((human ? `P${e.id + 1} ` : '') + PLAYER_NAMES[e.id], p.x, p.y, { size: sz, color: PLAYER_CSS[e.id], lw: 4 });
        ctx.fillStyle = PLAYER_CSS[e.id];
        ctx.beginPath();
        ctx.moveTo(p.x - 6, p.y + sz * 0.6);
        ctx.lineTo(p.x + 6, p.y + sz * 0.6);
        ctx.lineTo(p.x, p.y + sz * 0.6 + 8);
        ctx.fill();
      }
      for (const pu of sport.popups) {
        tmpV.copy(pu.pos);
        tmpV.y += pu.t * 1.5;
        const p = split.project(v, tmpV, W, H);
        if (!p) continue;
        const k = pu.t / pu.life;
        const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.6 : 1.2 - Math.min(0.2, (k - 0.15) * 0.5);
        this.text(pu.text, p.x, p.y, { size: pu.size * pop, color: pu.color, lw: 7, alpha: 1 - Math.max(0, k - 0.7) / 0.3 });
      }
      ctx.restore();
    }
    // View borders
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    for (const v of split.views) {
      const [vx, vy, vw, vh] = v.rect;
      ctx.strokeRect(vx * W, vy * H, vw * W, vh * H);
    }

    sport.drawHUD(ctx, W, H, split, this);

    // Top bar: event + time
    ctx.font = '900 19px "Trebuchet MS", Arial, sans-serif';
    const title = `${sport.meta.icon} ${sport.meta.name}`;
    const counter = game.tour ? `  ·  ${game.tour.index + 1}/${game.tour.events.length}` : '';
    const bw = ctx.measureText(title).width + 130 + (counter ? 60 : 0);
    this.roundRect(W / 2 - bw / 2, 8, bw, 44, 14, 'rgba(20,30,60,0.72)');
    this.text(title, W / 2 - bw / 2 + 12, 30, { size: 19, align: 'left', stroke: null });
    if (counter) this.text(counter.trim(), W / 2 + bw / 2 - 100, 31, { size: 13, align: 'right', stroke: null, color: '#9fb4cc' });
    this.text(fmtTime(sport.time), W / 2 + bw / 2 - 12, 30, { size: 19, align: 'right', stroke: null, color: '#bde0fe' });

    // Commentary feed
    let fy = 74;
    for (const f of sport.feed) {
      const a = clamp(5 - f.t, 0, 1);
      ctx.globalAlpha = a;
      ctx.font = '700 15px "Trebuchet MS", Arial, sans-serif';
      const tw = ctx.measureText(f.text).width;
      this.roundRect(12, fy - 13, tw + 44, 26, 13, 'rgba(255,255,255,0.88)');
      ctx.globalAlpha = a;
      this.text('🎙️', 26, fy, { size: 15, stroke: null });
      this.text(f.text, 40, fy + 1, { size: 15, align: 'left', color: '#1b2340', stroke: null, alpha: a });
      ctx.globalAlpha = 1;
      fy += 30;
    }

    // Player panels along the bottom
    const pw = Math.min(260, (W - 50) / 4);
    const total = pw * 4 + 30;
    let px = (W - total) / 2;
    const py = H - 64;
    for (const e of sport.ents) {
      const id = e.id;
      this.roundRect(px, py, pw, 56, 12, split.views.length > 1 ? 'rgba(20,30,60,0.55)' : 'rgba(20,30,60,0.78)', PLAYER_CSS[id]);
      ctx.fillStyle = PLAYER_CSS[id];
      ctx.beginPath();
      ctx.arc(px + 18, py + 18, 9, 0, Math.PI * 2);
      ctx.fill();
      const human = game.players[id].human;
      const team = sport.teams ? (sport.teamOf(id) === 0 ? ' · A' : ' · B') : '';
      this.text(`${PLAYER_NAMES[id]}${human ? ` (P${id + 1})` : ' (CPU)'}${team}`, px + 32, py + 18, { size: 14, align: 'left', stroke: null });
      this.text(sport.hudLine(e) || '', px + 10, py + 37, { size: 13, align: 'left', stroke: null, color: '#dce8ff' });
      const bar = sport.hudBar ? sport.hudBar(e) : null;
      if (bar) {
        this.roundRect(px + 10, py + 46, pw - 20, 6, 3, 'rgba(255,255,255,0.18)');
        this.roundRect(px + 10, py + 46, Math.max(4, (pw - 20) * clamp(bar.v, 0, 1)), 6, 3, bar.color);
      }
      px += pw + 10;
    }

    // Countdown / banner
    if (sport.state === 'countdown') {
      const n = Math.ceil(sport.cd - 0.6);
      const frac = sport.cd - 0.6 - (n - 1);
      if (n >= 1 && n <= 3) this.text(String(n), W / 2, H * 0.28, { size: 110 + (1 - frac) * 40, color: '#ffe14d', lw: 10 });
      else if (sport.cd > 3.6 - 0.6) this.text('HAZIR...', W / 2, H * 0.28, { size: 70, color: '#fff', lw: 9 });
    } else if (sport.time < 1.2) {
      this.text('BAŞLA!', W / 2, H * 0.28, { size: 110, color: '#2bb673', lw: 10, alpha: clamp(1.2 - sport.time, 0, 1) * 1.4 });
    }
    if (sport.banner) {
      const b = sport.banner;
      const s = Math.min(1, b.t * 5);
      this.text(b.text, W / 2, H * 0.3, { size: 64 * (0.6 + 0.4 * s), color: b.color || '#fff', lw: 9, alpha: clamp((b.life - b.t) * 2, 0, 1) });
    }
  }
}
