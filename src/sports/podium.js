// Title-screen / final ceremony scene: athletes on a podium.
import * as THREE from 'three';
import { Sport } from './base.js';
import { addTrees, addMountains, snowGround, makeBanner, PALETTE } from '../world.js';
import { toon } from '../character.js';

export class Podium extends Sport {
  static meta = { id: 'podium', name: 'Tören', icon: '🏆' };
  constructor(game, opts) {
    super(game, { ...opts, timeLimit: 1e9 });
    this.mode = opts.mode;
    this.order = opts.order || [0, 1, 2, 3];
    this.showHUD = false;
    this.forceSingleView = true;
    this.isTournamentSport = false;
    this.state = 'play';
    this.scene.add(snowGround());
    const heights = [3, 2, 1.4, 0.4];
    const xs = [0, -3.2, 3.2, 6.6];
    const labels = ['1', '2', '3', '4'];
    this.order.forEach((id, place) => {
      const h = this.mode === 'final' ? heights[place] : 0.4;
      const x = this.mode === 'final' ? xs[place] : -4.8 + id * 3.2;
      const block = new THREE.Mesh(new THREE.BoxGeometry(3, h, 3), toon(place === 0 ? 0xffd166 : place === 1 ? 0xdfe7ee : place === 2 ? 0xe0a370 : 0x9fb4cc));
      block.position.set(x, h / 2, 0);
      this.scene.add(block);
      if (this.mode === 'final' && place < 3) {
        const b = makeBanner(labels[place], 1.4, 1, '#1b2340');
        b.position.set(x, h / 2, 1.51);
        this.scene.add(b);
      }
      const gear = [{ feet: 'skis', poles: true }, { feet: 'skates', stick: true }, { feet: 'board' }, { feet: 'skis', broom: true }][id];
      const e = this.makeEnt(id, gear);
      e.pos.set(x, h, 0);
      e.fwd.set(0, 0, 1);
      e.place = place;
      e.char.place(e.pos, new THREE.Vector3(0, 0, 1));
    });
    addTrees(this.scene, Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.sin(i * 2.4) * (25 + (i % 5) * 6), 0, -15 - (i % 7) * 6 + Math.cos(i) * 4)));
    addMountains(this.scene, new THREE.Vector3(), 400, 9);
    const title = makeBanner(this.mode === 'final' ? 'ŞAMPİYONLAR' : 'KIŞ OYUNLARI', 14, 2.4, '#2f80ed');
    title.position.set(0, 8.5, -3);
    this.scene.add(title);
  }
  tick(dt) {
    for (const e of this.ents) {
      if (this.mode === 'final') e.char.setPose(e.place === 0 ? 'cheer' : e.place === 3 ? 'sad' : e.place === 1 ? 'cheer' : 'stand', 1);
      else {
        const k = Math.floor((this.time * 0.4 + e.id * 0.7) % 4);
        e.char.setPose(['cheer', 'skate', 'stand', 'air'][k], 1);
      }
      if (Math.random() < 0.004) e.char.bounce(0.4);
    }
    if (Math.random() < 0.15) this.particles.burst(new THREE.Vector3((Math.random() - 0.5) * 14, 9, (Math.random() - 0.5) * 4), 3, PALETTE.banner, 2, 1);
  }
  cameraHint() {
    const a = this.time * 0.15;
    return { pos: new THREE.Vector3(Math.sin(a) * 4, 4.5, 13 + Math.cos(a) * 1.5), look: new THREE.Vector3(0, 3, 0), fov: 55, stiff: 3 };
  }
}
