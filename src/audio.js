// Tiny synthesized sound kit (WebAudio) – no asset files needed.
let ctx = null;
let master = null;
let noiseBuf = null;
export let muted = false;

function ensure() {
  if (ctx) return ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume();
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.35;
  return muted;
}

function tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
  const c = ensure();
  if (!c || muted) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, vol = 0.3, freq = 1200, q = 1, type = 'bandpass', delay = 0) {
  const c = ensure();
  if (!c || muted) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

const last = {};
function throttle(name, ms) {
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now;
  return true;
}

export const sfx = {
  bonk() {
    if (!throttle('bonk', 60)) return;
    tone(420, 0.25, 'square', 0.18, 90);
    noise(0.12, 0.25, 800, 2);
  },
  whoosh() {
    if (!throttle('whoosh', 120)) return;
    noise(0.35, 0.15, 600, 0.7);
  },
  swing() {
    if (!throttle('swing', 80)) return;
    noise(0.15, 0.1, 2500, 1.5, 'highpass');
  },
  beep(high = false) {
    tone(high ? 1046 : 523, high ? 0.5 : 0.22, 'square', 0.15);
  },
  shot() {
    noise(0.18, 0.5, 400, 0.5, 'lowpass');
    tone(160, 0.12, 'sawtooth', 0.15, 50);
  },
  ding() {
    tone(1318, 0.3, 'triangle', 0.2);
  },
  miss() {
    tone(220, 0.3, 'sawtooth', 0.12, 110);
  },
  cheer() {
    if (!throttle('cheer', 800)) return;
    for (let i = 0; i < 6; i++) noise(0.9, 0.06, 900 + i * 300, 0.8, 'bandpass', i * 0.05);
  },
  boo() {
    tone(140, 0.7, 'sawtooth', 0.08, 90);
  },
  land() {
    if (!throttle('land', 100)) return;
    noise(0.2, 0.2, 300, 0.8, 'lowpass');
  },
  goal() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'square', 0.12, null, i * 0.1));
    this.cheer();
  },
  fanfare() {
    [392, 523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.15, null, i * 0.14));
  },
  slip() {
    if (!throttle('slip', 150)) return;
    tone(900, 0.4, 'sine', 0.12, 200);
  },
  boing() {
    if (!throttle('boing', 120)) return;
    tone(200, 0.35, 'sine', 0.2, 600);
  },
  click() {
    tone(800, 0.05, 'square', 0.08);
  },
};
