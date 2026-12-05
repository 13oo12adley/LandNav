// Trainer controller. Phaser drives the interactive map sheet (pan, pinch and
// wheel zoom, candidate markers, field-of-view wedge); the point-of-view image
// and the answer controls are plain HTML so the layout can reflow for phones.
import { generateRound, mgrs, CELL, MAP0, MAP1 } from './terrain.js';
import { buildMapLayers, drawMap } from './maprender.js';
import { renderPOV, FOV, EYE } from './povrender.js';
import { FEATURES } from './features.js';

const ROUNDS = 10;
const LETTERS = ['A', 'B', 'C', 'D'];
const DIFF = {
  basic: { label: 'Basic', compass: true, help: 'Azimuth shown. The four points are different terrain features.' },
  advanced: { label: 'Advanced', compass: false, help: 'No azimuth. The four points are different terrain features.' },
  expert: { label: 'Expert', compass: false, help: 'No azimuth. All four points are the same kind of terrain feature where the ground allows.' },
};
const COLORS = { marker: 0xc2187a, good: 0x2e9e45, bad: 0xd8432f, dim: 0x777777 };
const dirWord = s => (s > 0 ? 'rises' : s < 0 ? 'falls away' : 'is fairly level');
const azStr = a => String(((Math.round(a) % 360) + 360) % 360).padStart(3, '0') + '°';
const $ = id => document.getElementById(id);
const STACKED = '(max-width: 760px), (orientation: portrait) and (max-width: 1024px)';
const DPR = () => Math.min(window.devicePixelRatio || 1, 2.5);

// ---------------------------------------------------------------- Phaser map scene
class MapScene extends Phaser.Scene {
  constructor(ctrl) { super('map'); this.ctrl = ctrl; }

  create() {
    this.u = DPR();
    this.cameras.main.setBackgroundColor('#e4e0d3');
    this.makeTexture();
    this.overlay = this.add.graphics().setDepth(2);
    this.markers = this.add.container(0, 0).setDepth(3);
    this.input.addPointer(1);
    this.input.on('pointerdown', p => {
      this.drag = { x: p.x, y: p.y, cx: this.view?.cx, cy: this.view?.cy, moved: false };
    });
    this.input.on('pointermove', () => this.onMove());
    this.input.on('pointerup', () => { if (!this.input.pointer1.isDown && !this.input.pointer2.isDown) { this.drag = null; this.pinch = null; } });
    this.input.on('wheel', (p, objs, dx, dy) => this.zoomAt(dy > 0 ? 1 / 1.2 : 1.2, p.x, p.y));
    this.scale.on('resize', () => { this.makeTexture(); this.clampView(); this.redraw(); });
    this.ctrl.mapReady(this);
  }

  makeTexture() {
    const W = this.scale.width, H = this.scale.height;
    if (this.textures.exists('sheet')) { this.img?.destroy(); this.textures.remove('sheet'); }
    this.tex = this.textures.createCanvas('sheet', W, H);
    this.img = this.add.image(0, 0, 'sheet').setOrigin(0).setDepth(1);
    if (this.view) this.view.s = Math.max(this.view.s, this.fitScale());
  }

  onMove() {
    const p1 = this.input.pointer1, p2 = this.input.pointer2, mouse = this.input.mousePointer;
    if (p1.isDown && p2.isDown) { // pinch zoom
      const d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      if (this.pinch) this.zoomAt(d / this.pinch.d, mx, my);
      this.pinch = { d };
      if (this.drag) this.drag.moved = true;
      return;
    }
    const p = p1.isDown ? p1 : mouse.isDown ? mouse : null;
    if (!p || !this.drag || this.pinch || !this.view) return;
    const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4 * this.u) this.drag.moved = true;
    this.view.cx = this.drag.cx - dx / this.view.s; this.view.cy = this.drag.cy - dy / this.view.s;
    this.clampView(); this.redraw();
  }

  fitScale() { return Math.min(this.scale.width, this.scale.height) / (MAP1 - MAP0); }
  fit() { this.view = { cx: (MAP0 + MAP1) / 2, cy: (MAP0 + MAP1) / 2, s: this.fitScale() }; this.redraw(); }
  clampView() {
    const v = this.view; if (!v) return;
    const hx = this.scale.width / 2 / v.s, hy = this.scale.height / 2 / v.s, m = 20;
    v.cx = hx * 2 >= MAP1 - MAP0 ? (MAP0 + MAP1) / 2 : Math.max(MAP0 + hx - m, Math.min(MAP1 - hx + m, v.cx));
    v.cy = hy * 2 >= MAP1 - MAP0 ? (MAP0 + MAP1) / 2 : Math.max(MAP0 + hy - m, Math.min(MAP1 - hy + m, v.cy));
  }
  zoomAt(f, px = this.scale.width / 2, py = this.scale.height / 2) {
    const v = this.view; if (!v) return;
    const s0 = v.s, s1 = Math.max(this.fitScale(), Math.min(10 * this.u, s0 * f));
    const W2 = this.scale.width / 2, H2 = this.scale.height / 2;
    const wx = v.cx + (px - W2) / s0, wy = v.cy + (py - H2) / s0;
    v.s = s1; v.cx = wx - (px - W2) / s1; v.cy = wy - (py - H2) / s1;
    this.clampView(); this.redraw();
  }
  toScreen(i, j) { const v = this.view; return [this.scale.width / 2 + (i - v.cx) * v.s, this.scale.height / 2 + (j - v.cy) * v.s]; }

  redraw() {
    const c = this.ctrl;
    if (!c.R || !this.view) return;
    drawMap(this.tex.getContext(), this.scale.width, this.scale.height, this.view, c.R.world, c.layers, this.u);
    this.tex.refresh();
    this.drawOverlay();
  }

  drawOverlay() {
    const { R, reveal } = this.ctrl, u = this.u, g = this.overlay;
    g.clear(); this.markers.removeAll(true);
    const { cands, correct, az } = R;
    if (reveal) {
      const [sx, sy] = this.toScreen(cands[correct].x, cands[correct].y);
      const len = 2500 / CELL * this.view.s;
      const a0 = (az - FOV / 2) * Math.PI / 180, a1 = (az + FOV / 2) * Math.PI / 180;
      g.fillStyle(0xffd34d, 0.22); g.lineStyle(2 * u, 0xb8860b, 0.9);
      g.beginPath(); g.moveTo(sx, sy);
      for (let a = a0; a <= a1 + 1e-6; a += (a1 - a0) / 16) g.lineTo(sx + Math.sin(a) * len, sy - Math.cos(a) * len);
      g.closePath(); g.fillPath(); g.strokePath();
    }
    cands.forEach((p, k) => {
      const [x, y] = this.toScreen(p.x, p.y);
      let color = COLORS.marker;
      if (reveal) color = k === correct ? COLORS.good : k === reveal.pick ? COLORS.bad : COLORS.dim;
      const ring = this.add.circle(x, y, 9 * u).setStrokeStyle(3 * u, color);
      const dot = this.add.circle(x, y, 2 * u, color);
      const lbl = this.add.text(x + 10 * u, y - 27 * u, LETTERS[k], {
        fontFamily: '"Barlow Condensed", "Arial Narrow", sans-serif', fontSize: Math.round(22 * u) + 'px', fontStyle: '700',
        color: '#' + color.toString(16).padStart(6, '0'), stroke: '#fbf9f1', strokeThickness: 4 * u,
      });
      const hit = this.add.circle(x, y, 22 * u, 0, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => { if (!this.drag?.moved) this.ctrl.choose(k); });
      this.markers.add([ring, dot, lbl, hit]);
    });
  }
}

// ---------------------------------------------------------------- controller
class Trainer {
  constructor() {
    this.diff = 'basic';
    this.session = { round: 0, score: 0, log: [] };
    this.reveal = null;
    const box = $('map');
    const size = () => [Math.round(Math.max(200, box.clientWidth) * DPR()), Math.round(Math.max(200, box.clientHeight) * DPR())];
    const [w, h] = size();
    this.game = new Phaser.Game({
      type: Phaser.AUTO, parent: box, width: w, height: h, backgroundColor: '#e4e0d3',
      scale: { mode: Phaser.Scale.NONE }, scene: [new MapScene(this)], banner: false,
    });
    this.game.canvas.style.width = '100%'; this.game.canvas.style.height = '100%';
    let t;
    this.resizeObs = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => {
        const [nw, nh] = size();
        if (Math.abs(nw - this.game.scale.width) > 2 || Math.abs(nh - this.game.scale.height) > 2) this.game.scale.resize(nw, nh);
        this.drawPOV();
      }, 120);
    });
    this.resizeObs.observe(box); this.resizeObs.observe($('pov').parentElement);

    document.querySelectorAll('[data-level]').forEach(b => b.addEventListener('click', () => this.setDifficulty(b.dataset.level)));
    document.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => this.choose(+b.dataset.pick)));
    $('next').addEventListener('click', () => this.next());
    $('zin').addEventListener('click', () => this.scene?.zoomAt(1.4));
    $('zout').addEventListener('click', () => this.scene?.zoomAt(1 / 1.4));
    $('zfit').addEventListener('click', () => this.scene?.fit());
    $('again').addEventListener('click', () => { $('summary').hidden = true; this.session = { round: 0, score: 0, log: [] }; this.newRound(); });
    document.addEventListener('keydown', e => {
      const k = 'abcd'.indexOf(e.key.toLowerCase()), n = '1234'.indexOf(e.key);
      if (k >= 0 || n >= 0) this.choose(Math.max(k, n));
      if ((e.key === 'Enter' || e.key.toLowerCase() === 'n') && !$('next').hidden && e.target.tagName !== 'BUTTON') { e.preventDefault(); this.next(); }
    });
    this.paintLevels();
  }

  mapReady(scene) { this.scene = scene; this.newRound(); }

  paintLevels() {
    document.querySelectorAll('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.level === this.diff)));
  }

  setDifficulty(k) {
    if (k === this.diff) return;
    this.diff = k; this.paintLevels();
    this.session = { round: 0, score: 0, log: [] };
    this.newRound();
  }

  newRound() {
    $('loading').hidden = false;
    $('next').hidden = true;
    this.answered = true; this.reveal = null;
    setTimeout(() => {
      this.R = generateRound((Math.random() * 1e9) | 0, this.diff);
      this.layers = buildMapLayers(this.R.world);
      this.session.round++;
      this.answered = false;
      $('prompt').textContent = 'Which point are you standing on?';
      document.querySelectorAll('[data-pick]').forEach((b, i) => { b.className = 'pick'; b.disabled = false; b.innerHTML = `<b>${LETTERS[i]}</b>`; });
      $('feedback').innerHTML = `<p>${DIFF[this.diff].help}</p><p class="tip">Name the terrain feature you are standing on first, then confirm it with the summits, woods lines, road and drainage in view (TC 3-25.26, ch. 11: terrain association).</p>`;
      this.scene.fit();
      this.drawPOV();
      this.status();
      $('loading').hidden = true;
    }, 30);
  }

  status() {
    const s = this.session;
    $('round').textContent = `Round ${Math.min(s.round, ROUNDS)} of ${ROUNDS}`;
    $('score').textContent = `Score ${s.score}`;
  }

  drawPOV() {
    if (!this.R) return;
    const cv = $('pov'), r = Math.min(DPR(), 2);
    const W = Math.round(cv.parentElement.clientWidth * r), H = Math.round(W / 2);
    if (W < 50) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const { world, cands, correct, az } = this.R, p = cands[correct];
    const show = DIFF[this.diff].compass || !!this.reveal;
    renderPOV(cv.getContext('2d'), W, H, world, p.x, p.y, az, show);
    $('povcap').textContent = show
      ? `Facing ${azStr(az)} grid · ${FOV}° field of view · eye height ${EYE} m`
      : `${FOV}° field of view · direction unknown: orient yourself by the terrain`;
  }

  choose(k) {
    if (this.answered || !this.R) return;
    this.answered = true;
    const { world, cands, correct, az } = this.R;
    const ok = k === correct;
    this.reveal = { pick: k };
    if (ok) this.session.score++;
    this.session.log.push({ type: cands[correct].type, ok });
    document.querySelectorAll('[data-pick]').forEach((b, i) => {
      b.disabled = true;
      b.className = 'pick' + (i === correct ? ' good' : i === k ? ' bad' : '');
      b.innerHTML = `<b>${LETTERS[i]}</b><span>${FEATURES[cands[i].type].name}</span>`;
    });
    this.drawPOV();
    this.scene.redraw();

    const p = cands[correct], F = FEATURES[p.type];
    const angDiff = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
    const rel = o => p.sg.reduce((b, s) => (angDiff(s.az, az + o) < angDiff(b.az, az + o) ? s : b));
    const clue = `Ahead the ground ${dirWord(rel(0).s)}; to your left it ${dirWord(rel(-90).s)}; to your right it ${dirWord(rel(90).s)}; behind you it ${dirWord(rel(180).s)}.`;
    $('prompt').textContent = ok ? 'Correct.' : `Not quite. You were at ${LETTERS[correct]}.`;
    let html = `<p class="grid">${LETTERS[correct]} · ${mgrs(world, p.x, p.y)} · elevation ${p.elev} m · facing ${azStr(az)}</p>
      <h3>${F.name} <small>${F.group.toLowerCase()} terrain feature</small></h3>
      <p>${F.def}</p><p><b>On the map:</b> ${F.map}</p><p><b>On the ground:</b> ${clue}</p>`;
    if (!ok) {
      const q = cands[k], G = FEATURES[q.type];
      html += `<p class="why"><b>Why not ${LETTERS[k]}:</b> it is a ${G.name.toLowerCase()} (${mgrs(world, q.x, q.y)}). ${G.view}</p>`;
    }
    html += `<p class="tip">The yellow wedge on the map shows what the view covered.</p>`;
    $('feedback').innerHTML = html;
    this.status();
    $('next').textContent = this.session.round >= ROUNDS ? 'See results' : 'Next round';
    $('next').hidden = false;
    if (window.matchMedia(STACKED).matches) $('answer').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  next() {
    if (this.session.round >= ROUNDS) return this.summary();
    this.newRound();
    if (window.matchMedia(STACKED).matches) $('top').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  summary() {
    const s = this.session, by = {};
    for (const e of s.log) { by[e.type] = by[e.type] || [0, 0]; by[e.type][1]++; if (e.ok) by[e.type][0]++; }
    const pct = Math.round(100 * s.score / ROUNDS);
    $('sumscore').textContent = `${s.score} of ${ROUNDS} correct`;
    $('sumnote').textContent = `${DIFF[this.diff].label} level. ` + (pct >= 80 ? 'Strong terrain association.' : pct >= 60 ? 'Solid. Review the features you missed.' : 'Keep practising: name the feature you are standing on before you compare points.');
    $('sumrows').innerHTML = Object.entries(by).map(([t, [a, n]]) =>
      `<tr><td>${FEATURES[t].name}</td><td>${a} of ${n}</td><td><span class="bar" style="width:${Math.round(100 * a / n)}%"></span></td></tr>`).join('');
    $('summary').hidden = false;
    $('again').focus();
  }
}

export function start() { return new Trainer(); }
