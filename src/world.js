// Shared scenery: sky, lights, mountains, trees, crowds, snowfall, flags and spray particles.
import * as THREE from 'three';
import { rng } from './util.js';
import { toon } from './character.js';

export const PALETTE = {
  skyTop: 0x5aa9e6,
  skyBottom: 0xdff3ff,
  snow: 0xf4f8ff,
  snowShade: 0xcfe0f2,
  ice: 0xbfe6ff,
  iceDeep: 0x8fcfff,
  pine: 0x2f6b4f,
  pineDark: 0x1f4d3a,
  trunk: 0x6b4226,
  rock: 0x8a94a6,
  orange: 0xff7a1a,
  banner: [0xe63946, 0x2f80ed, 0x2bb673, 0xf4b400, 0x9b5de5, 0xff7a1a],
};

export function createScene({ fogNear = 80, fogFar = 420, night = false } = {}) {
  const scene = new THREE.Scene();
  const top = new THREE.Color(night ? 0x1b2a4a : PALETTE.skyTop);
  const bottom = new THREE.Color(night ? 0x4a5f8a : PALETTE.skyBottom);
  scene.fog = new THREE.Fog(bottom, fogNear, fogFar);
  scene.background = bottom.clone();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: top }, bottom: { value: bottom } },
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
      fragmentShader:
        'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = normalize(vP - cameraPosition).y; gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.5, h)), 1.); }',
    })
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.onBeforeRender = (r, s, cam) => sky.position.copy(cam.position);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xe8f4ff, 0x9fb4cc, night ? 1.2 : 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, night ? 0.9 : 1.8);
  sun.position.set(-60, 120, 40);
  scene.add(sun);
  return scene;
}

// Ring of low-poly snowy mountains around a centre point.
export function addMountains(scene, center = new THREE.Vector3(), radius = 500, seed = 7) {
  const r = rng(seed);
  const rock = new THREE.MeshLambertMaterial({ color: PALETTE.rock, flatShading: true, fog: true });
  const snow = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const g = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.2;
    const h = r.range(90, 220);
    const w = r.range(70, 140);
    const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 6 + Math.floor(r() * 3)), rock);
    const d = radius + r.range(-40, 60);
    m.position.set(center.x + Math.cos(a) * d, center.y + h / 2 - 40, center.z + Math.sin(a) * d);
    m.rotation.y = r() * 3;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(w * 0.42, h * 0.42, 6), snow);
    cap.position.y = h * 0.29;
    m.add(cap);
    g.add(m);
  }
  scene.add(g);
  return g;
}

// Instanced pine trees at the given positions (array of Vector3).
export function addTrees(scene, positions, seed = 3) {
  if (!positions.length) return;
  const r = rng(seed);
  const n = positions.length;
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.3, 1, 6);
  const layers = [
    { mat: new THREE.MeshLambertMaterial({ color: PALETTE.pine, flatShading: true }), y: 0.45, s: 1.0, h: 0.55 },
    { mat: new THREE.MeshLambertMaterial({ color: PALETTE.pineDark, flatShading: true }), y: 0.75, s: 0.72, h: 0.45 },
    { mat: new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), y: 1.0, s: 0.38, h: 0.25 },
  ];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  const trunk = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: PALETTE.trunk }), n);
  const meshes = layers.map((l) => new THREE.InstancedMesh(coneGeo, l.mat, n));
  for (let i = 0; i < n; i++) {
    const H = r.range(6, 13);
    const W = H * r.range(0.3, 0.4);
    const base = positions[i];
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
    p.set(base.x, base.y + H * 0.08, base.z);
    sc.set(1, H * 0.16, 1);
    m4.compose(p, q, sc);
    trunk.setMatrixAt(i, m4);
    layers.forEach((l, k) => {
      p.set(base.x, base.y + H * l.y, base.z);
      sc.set(W * l.s, H * l.h, W * l.s);
      m4.compose(p, q, sc);
      meshes[k].setMatrixAt(i, m4);
    });
  }
  scene.add(trunk, ...meshes);
}

// A block of cheering spectators (instanced, colourful). Bobbing is animated via update().
// Spectators on stepped stands. `at(a, row)` (optional) returns the ground point for a spectator
// `a` metres along the stand in row `row` (0 = front); default is a flat line from `origin`.
// Every spectator gets its own stand block resting on that ground, so slopes and banks
// never swallow the crowd.
export function addCrowd(scene, origin, dir, length = 20, rows = 3, seed = 11, at = null) {
  const r = rng(seed);
  const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
  const flatDir = dir.clone().setY(0).normalize();
  const perRow = Math.floor(length / 0.9);
  const count = perRow * rows;
  const ground = at || ((a, row) => origin.clone().addScaledVector(flatDir, a).addScaledVector(right, row * 1.1));
  const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.38, 2, 6);
  const headGeo = new THREE.SphereGeometry(0.17, 6, 5);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), count);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xffd6b0 }), count);
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xcfe0f2 }), count);
  const base = [];
  const col = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), flatDir);
  const STEP = 0.6, SINK = 1.6;
  let i = 0;
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < perRow; k++) {
      const a = k * 0.9 - length / 2 + 0.45;
      const g = ground(a, row);
      const top = g.y + 0.25 + row * STEP;
      // stand block under this seat (from below the snow up to the seat)
      const h = top - (g.y - SINK);
      m4.compose(new THREE.Vector3(g.x, top - h / 2, g.z), q, new THREE.Vector3(1.0, h, 1.15));
      steps.setMatrixAt(i, m4);
      const p = new THREE.Vector3(g.x, top + 0.41, g.z).addScaledVector(flatDir, r.range(-0.15, 0.15));
      base.push({ p, ph: r() * 6 });
      col.setHex(r.pick(PALETTE.banner));
      bodies.setColorAt(i, col);
      i++;
    }
  }
  steps.instanceMatrix.needsUpdate = true;
  scene.add(steps);
  const update = (t, excite = 0) => {
    for (let j = 0; j < base.length; j++) {
      const b = base[j];
      const jump = Math.max(0, Math.sin(t * (4 + excite * 6) + b.ph)) * (0.08 + excite * 0.35);
      m4.makeTranslation(b.p.x, b.p.y + jump, b.p.z);
      bodies.setMatrixAt(j, m4);
      m4.makeTranslation(b.p.x, b.p.y + jump + 0.47, b.p.z);
      heads.setMatrixAt(j, m4);
    }
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
  update(0);
  bodies.instanceColor.needsUpdate = true;
  scene.add(bodies, heads);
  return { update };
}

export function addFlag(scene, pos, color, h = 2.2) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h, 6), toon(0x333333));
  pole.position.y = h / 2;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.03), toon(color));
  flag.position.set(0.45, h - 0.35, 0);
  g.add(pole, flag);
  g.position.copy(pos);
  scene.add(g);
  return g;
}

// Banner with text (canvas texture)
export function makeBanner(text, w = 8, h = 1.4, bg = '#e63946', fg = '#fff') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 96);
  x.fillStyle = fg;
  x.font = 'bold 54px "Trebuchet MS", sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // two front-facing planes back to back so the text reads correctly from both sides
  const m = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const geo = new THREE.PlaneGeometry(w, h);
  const a = new THREE.Mesh(geo, mat);
  const b = new THREE.Mesh(geo, mat);
  b.rotation.y = Math.PI;
  m.add(a, b);
  return m;
}

let dotTex = null;
function dotTexture() {
  if (dotTex) return dotTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.9)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

// Falling snow that follows a moving centre.
export class Snowfall {
  constructor(scene, count = 1500, size = 120) {
    this.size = size;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * size;
      pos[i * 3 + 1] = Math.random() * 60;
      pos[i * 3 + 2] = (Math.random() - 0.5) * size;
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.points = new THREE.Points(
      this.geo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.3, map: dotTexture(), transparent: true, opacity: 0.9, depthWrite: false })
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.center = new THREE.Vector3();
  }
  update(dt, center) {
    this.center.lerp(center, 0.05);
    this.points.position.set(this.center.x, this.center.y - 10, this.center.z);
    const a = this.geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] -= dt * 4;
      a[i] += Math.sin(a[i + 1] * 0.3 + i) * dt * 0.5;
      if (a[i + 1] < 0) a[i + 1] += 60;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

// Small burst particles (snow spray, ice shards, confetti).
export class Particles {
  constructor(scene, max = 600) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      this.geo,
      new THREE.PointsMaterial({ size: 0.3, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false })
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.i = 0;
    for (let k = 0; k < max; k++) this.pos[k * 3 + 1] = -9999;
  }
  burst(p, n = 12, color = 0xffffff, speed = 4, up = 3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.i;
      this.i = (this.i + 1) % this.max;
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      this.vel[i * 3] = (Math.random() - 0.5) * speed;
      this.vel[i * 3 + 1] = Math.random() * up;
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * speed;
      this.life[i] = 0.5 + Math.random() * 0.6;
      const v = Array.isArray(color) ? new THREE.Color(color[k % color.length]) : c;
      this.col[i * 3] = v.r;
      this.col[i * 3 + 1] = v.g;
      this.col[i * 3 + 2] = v.b;
    }
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 9 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -9999;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

export function snowGround(size = 2000, y = 0, color = PALETTE.snow) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 1, 1), new THREE.MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}
