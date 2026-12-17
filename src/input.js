// Input: 4 player slots. Each slot can be driven by keyboard, gamepad or AI.
// Every frame a "raw" held-state is produced and edges (pressed this frame) are derived,
// so sports read the same InputState no matter who controls the player.

export const KEYMAPS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', action: 'KeyE', hit: 'KeyQ' },
  { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL', action: 'KeyO', hit: 'KeyU' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', action: 'Slash', hit: 'Period' },
  { up: 'Numpad8', down: 'Numpad5', left: 'Numpad4', right: 'Numpad6', action: 'Numpad9', hit: 'Numpad7' },
];

export const KEY_LABELS = [
  { move: 'W A S D', action: 'E', hit: 'Q' },
  { move: 'I J K L', action: 'O', hit: 'U' },
  { move: 'Ok Tuşları', action: '/ (TR: .) veya Sağ Shift', hit: '. (TR: Ç) veya Sağ Ctrl' },
  { move: 'Numpad 8 4 5 6', action: 'Num 9', hit: 'Num 7' },
];

const BUTTONS = ['up', 'down', 'left', 'right', 'action', 'hit'];

export function blankRaw() {
  return { up: false, down: false, left: false, right: false, action: false, hit: false };
}

export class InputState {
  constructor() {
    for (const b of BUTTONS) {
      this[b] = false;
      this[b + 'P'] = false; // pressed this frame
      this[b + 'R'] = false; // released this frame
    }
    this.x = 0; // -1 left .. 1 right
    this.y = 0; // -1 down .. 1 up
  }
  apply(raw) {
    for (const b of BUTTONS) {
      const now = !!raw[b];
      this[b + 'P'] = now && !this[b];
      this[b + 'R'] = !now && this[b];
      this[b] = now;
    }
    this.x = raw.ax !== undefined ? raw.ax : (this.right ? 1 : 0) - (this.left ? 1 : 0);
    this.y = raw.ay !== undefined ? raw.ay : (this.up ? 1 : 0) - (this.down ? 1 : 0);
  }
}

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.anyPressedQueue = [];
    window.addEventListener('keydown', (e) => {
      if (!this.keys.has(e.code)) this.anyPressedQueue.push(e.code);
      this.keys.add(e.code);
      // Stop arrows/space scrolling the page.
      if (e.code.startsWith('Arrow') || e.code === 'Space' || e.code === 'Slash') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.padPrev = [];
  }

  // Raw held-state for a human player slot (keyboard + gamepad of same index).
  readHuman(slot) {
    const km = KEYMAPS[slot];
    const raw = blankRaw();
    for (const b of BUTTONS) raw[b] = this.keys.has(km[b]);
    // Alternate keys for P3 on keyboards that lack Slash/Period in convenient spots.
    if (slot === 2) {
      raw.action = raw.action || this.keys.has('ShiftRight');
      raw.hit = raw.hit || this.keys.has('ControlRight');
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[slot];
    if (pad && pad.connected) {
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      const btn = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      raw.left = raw.left || ax < -0.4 || btn(14);
      raw.right = raw.right || ax > 0.4 || btn(15);
      raw.up = raw.up || ay < -0.4 || btn(12);
      raw.down = raw.down || ay > 0.4 || btn(13);
      raw.action = raw.action || btn(0) || btn(7);
      raw.hit = raw.hit || btn(2) || btn(1) || btn(6);
      if (Math.abs(ax) > 0.15 || Math.abs(ay) > 0.15) {
        raw.ax = ax;
        raw.ay = -ay;
      }
    }
    return raw;
  }

  // Menu helper: was any confirm-like key pressed since last call?
  consumeAny() {
    const q = this.anyPressedQueue;
    this.anyPressedQueue = [];
    return q;
  }
}
