import { generateRound, mgrs, N, CELL, MAP0, MAP1 } from './terrain.js';
import { buildMapLayers, drawMap } from './maprender.js';
import { renderPOV, FOV } from './povrender.js';
import { FEATURES } from './features.js';

const GW = 1280, GH = 820;
const MAP = { x: 16, y: 64, w: 640, h: 640 };
const POV = { x: 672, y: 64, w: 592, h: 300 };
const ROUNDS = 10;
const LETTERS = ['A', 'B', 'C', 'D'];
const FONT = '"Barlow", "Arial Narrow", sans-serif';
const COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
const C = { bg: 0x1d2418, panel: 0x283222, line: 0x3d4a33, ink: '#eef0e4', dim: '#a9b29a', accent: 0xe8b23a, good: 0x5cc46a, bad: 0xe0533f, marker: 0xc2187a };
const DIFF = {
  basic: { label: 'Basic', compass: true, help: 'Azimuth shown. Candidates are different terrain features.' },
  advanced: { label: 'Advanced', compass: false, help: 'No azimuth. Candidates are different terrain features.' },
  expert: { label: 'Expert', compass: false, help: 'No azimuth. Candidates are the same kind of terrain feature where the ground allows.' },
};
const dirWord = s => (s > 0 ? 'rises' : s < 0 ? 'falls away' : 'is fairly level');
const azStr = a => String(((Math.round(a) % 360) + 360) % 360).padStart(3, '0') + '°';

class TrainerScene extends Phaser.Scene {
  constructor() { super('trainer'); }

  create() {
    this.diff = 'basic';
    this.session = { round: 0, score: 0, log: [] };
    this.cameras.main.setBackgroundColor(C.bg);

    // top bar
    this.statusText = this.add.text(16, 14, '', { fontFamily: COND, fontSize: '26px', fontStyle: '700', color: C.ink });
    this.diffBtns = {};
    let bx = 1264;
    for (const k of ['expert', 'advanced', 'basic']) {
      const w = 104; bx -= w;
      this.diffBtns[k] = this.button(bx, 12, w, 36, DIFF[k].label, () => this.setDifficulty(k), 15);
      bx -= 6;
    }
    this.add.text(bx - 8, 21, 'Level', { fontFamily: FONT, fontSize: '15px', color: C.dim }).setOrigin(1, 0);

    // map viewport (canvas texture redrawn on pan/zoom so lines stay crisp)
    this.mapTex = this.textures.createCanvas('mapview', MAP.w, MAP.h);
    this.add.image(MAP.x, MAP.y, 'mapview').setOrigin(0);
    this.overlay = this.add.graphics();
    this.markerGroup = this.add.container(0, 0);
    const mask = this.make.graphics({}).fillRect(MAP.x, MAP.y, MAP.w, MAP.h);
    this.overlay.setMask(mask.createGeometryMask());
    this.markerGroup.setMask(mask.createGeometryMask());
    const zone = this.add.zone(MAP.x, MAP.y, MAP.w, MAP.h).setOrigin(0).setInteractive({ draggable: false, cursor: 'grab' });
    zone.on('pointerdown', p => { this.drag = { x: p.x, y: p.y, cx: this.view.cx, cy: this.view.cy, moved: false }; });
    this.input.on('pointermove', p => {
      if (!this.drag || !p.isDown) return;
      const dx = p.x - this.drag.x, dy = p.y - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) this.drag.moved = true;
      this.view.cx = this.drag.cx - dx / this.view.s; this.view.cy = this.drag.cy - dy / this.view.s;
      this.clampView(); this.redrawMap();
    });
    this.input.on('pointerup', () => { this.drag = null; });
    zone.on('wheel', (p, dx, dy) => this.zoomAt(dy > 0 ? 1 / 1.25 : 1.25, p.x, p.y));
    this.button(MAP.x + MAP.w - 46, MAP.y + 10, 36, 36, '+', () => this.zoomAt(1.4), 22);
    this.button(MAP.x + MAP.w - 46, MAP.y + 52, 36, 36, '−', () => this.zoomAt(1 / 1.4), 22);
    this.button(MAP.x + MAP.w - 46, MAP.y + 94, 36, 36, '⤢', () => this.fitMap(), 18);
    this.add.text(MAP.x, MAP.y + MAP.h + 10,
      'SCALE 1:24,000   ·   CONTOUR INTERVAL 10 METERS (index every 50 m)   ·   1,000 m MGRS grid, principal digits shown\n' +
      'Woods green · Water blue · Contours brown · Hard-surface road red · Trail dashed · Buildings black · Elevations in meters',
      { fontFamily: FONT, fontSize: '13px', color: C.dim, lineSpacing: 4 });

    // point of view
    this.povTex = this.textures.createCanvas('pov', POV.w, POV.h);
    this.add.image(POV.x, POV.y, 'pov').setOrigin(0);
    this.add.rectangle(POV.x, POV.y, POV.w, POV.h).setOrigin(0).setStrokeStyle(1, C.line);
    this.povCaption = this.add.text(POV.x, POV.y + POV.h + 8, '', { fontFamily: FONT, fontSize: '15px', color: C.dim });

    this.prompt = this.add.text(POV.x, 410, 'Which point on the map are you standing on?', { fontFamily: COND, fontSize: '24px', fontStyle: '600', color: C.ink });
    this.choiceBtns = LETTERS.map((L, k) => this.button(POV.x + k * 152, 444, 136, 54, L, () => this.choose(k), 26));
    this.feedback = this.add.text(POV.x, 512, '', { fontFamily: FONT, fontSize: '14px', color: C.ink, wordWrap: { width: POV.w }, lineSpacing: 3 });
    this.nextBtn = this.button(POV.x + POV.w - 176, 402, 176, 40, 'Next round  ▸', () => this.next(), 18);
    this.nextBtn.setVisible(false);

    this.loading = this.add.text(GW / 2, GH / 2, 'Generating terrain…', { fontFamily: COND, fontSize: '28px', color: C.ink, backgroundColor: '#1d2418', padding: { x: 18, y: 10 } }).setOrigin(0.5).setDepth(10);

    this.input.keyboard.on('keydown', e => {
      const k = 'abcd'.indexOf(e.key.toLowerCase()), n = '1234'.indexOf(e.key);
      if (k >= 0 || n >= 0) this.choose(Math.max(k, n));
      if ((e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'n') && this.nextBtn.visible) this.next();
    });
    this.setDifficulty('basic', true);
    this.newRound();
  }

  button(x, y, w, h, label, cb, size = 16) {
    const c = this.add.container(x, y);
    const bg = this.add.rectangle(0, 0, w, h, C.panel).setOrigin(0).setStrokeStyle(1.5, C.line);
    const t = this.add.text(w / 2, h / 2, label, { fontFamily: COND, fontSize: size + 'px', fontStyle: '700', color: C.ink }).setOrigin(0.5);
    c.add([bg, t]); c.bg = bg; c.t = t; c.enabled = true;
    bg.setInteractive({ useHandCursor: true });
    bg.on('pointerover', () => { if (c.enabled && !c.locked) bg.setFillStyle(0x34412c); });
    bg.on('pointerout', () => { if (!c.locked) bg.setFillStyle(c.fill || C.panel); });
    bg.on('pointerdown', () => { if (c.enabled) cb(); });
    c.paint = (fill, stroke) => { c.fill = fill; bg.setFillStyle(fill); bg.setStrokeStyle(1.5, stroke ?? C.line); };
    return c;
  }

  setDifficulty(k, silent) {
    this.diff = k;
    for (const [kk, b] of Object.entries(this.diffBtns)) b.paint(kk === k ? 0x4b5a3a : C.panel, kk === k ? C.accent : C.line);
    if (!silent) {
      this.session = { round: 0, score: 0, log: [] };
      this.newRound();
    }
  }

  // ------------------------------------------------------------------ rounds
  newRound() {
    this.loading.setVisible(true);
    this.nextBtn.setVisible(false);
    this.answered = true;
    this.time.delayedCall(30, () => {
      const seed = (Math.random() * 1e9) | 0;
      this.R = generateRound(seed, this.diff);
      this.layers = buildMapLayers(this.R.world);
      this.session.round++;
      this.answered = false;
      this.prompt.setText('Which point on the map are you standing on?');
      this.fitMap();
      this.drawPOV();
      this.choiceBtns.forEach(b => { b.enabled = true; b.locked = false; b.paint(C.panel); b.t.setText(b.t.text[0]); });
      this.feedback.setText(DIFF[this.diff].help + '\n\nCompare what you see with the contour pattern around each point. ' +
        'Identify the terrain feature you are standing on first, then confirm with the features in view (TC 3-25.26, ch. 11: terrain association).');
      this.updateStatus();
      this.loading.setVisible(false);
    });
  }

  updateStatus() {
    const s = this.session;
    this.statusText.setText(`Round ${Math.min(s.round, ROUNDS)} of ${ROUNDS}   ·   Score ${s.score}`);
  }

  drawPOV() {
    const { world, cands, correct, az } = this.R;
    const ctx = this.povTex.getContext();
    const p = cands[correct];
    renderPOV(ctx, POV.w, POV.h, world, p.x, p.y, az, DIFF[this.diff].compass);
    this.povTex.refresh();
    this.povCaption.setText(DIFF[this.diff].compass
      ? `Your view, facing ${azStr(az)} grid azimuth · ${FOV}° field of view · eye height 1.8 m`
      : `Your view · ${FOV}° field of view · direction unknown: orient yourself using the terrain`);
  }

  // ------------------------------------------------------------------ map view
  fitMap() { this.view = { cx: (MAP0 + MAP1) / 2, cy: (MAP0 + MAP1) / 2, s: MAP.w / (MAP1 - MAP0) }; this.redrawMap(); }
  clampView() {
    const v = this.view, half = MAP.w / 2 / v.s;
    v.cx = Math.max(MAP0 + half - 20, Math.min(MAP1 - half + 20, v.cx));
    v.cy = Math.max(MAP0 + half - 20, Math.min(MAP1 - half + 20, v.cy));
    if (half * 2 >= MAP1 - MAP0) v.cx = v.cy = (MAP0 + MAP1) / 2;
  }
  zoomAt(f, px = MAP.x + MAP.w / 2, py = MAP.y + MAP.h / 2) {
    const v = this.view, s0 = v.s, s1 = Math.max(MAP.w / (MAP1 - MAP0), Math.min(10, s0 * f));
    const wx = v.cx + (px - MAP.x - MAP.w / 2) / s0, wy = v.cy + (py - MAP.y - MAP.h / 2) / s0;
    v.s = s1; v.cx = wx - (px - MAP.x - MAP.w / 2) / s1; v.cy = wy - (py - MAP.y - MAP.h / 2) / s1;
    this.clampView(); this.redrawMap();
  }
  toScreen(i, j) { const v = this.view; return [MAP.x + MAP.w / 2 + (i - v.cx) * v.s, MAP.y + MAP.h / 2 + (j - v.cy) * v.s]; }

  redrawMap() {
    if (!this.R) return;
    const ctx = this.mapTex.getContext();
    drawMap(ctx, MAP.w, MAP.h, this.view, this.R.world, this.layers);
    this.mapTex.refresh();
    this.drawOverlay();
  }

  drawOverlay() {
    const g = this.overlay; g.clear();
    this.markerGroup.removeAll(true);
    const { cands, correct, az } = this.R;
    if (this.answered && this.reveal) {
      // field of view wedge from the true position
      const [sx, sy] = this.toScreen(cands[correct].x, cands[correct].y);
      const len = 2000 / CELL * this.view.s;
      const a0 = (az - FOV / 2) * Math.PI / 180, a1 = (az + FOV / 2) * Math.PI / 180;
      g.fillStyle(0xffd34d, 0.22); g.lineStyle(2, 0xb8860b, 0.9);
      g.beginPath(); g.moveTo(sx, sy);
      for (let a = a0; a <= a1 + 1e-6; a += (a1 - a0) / 16) g.lineTo(sx + Math.sin(a) * len, sy - Math.cos(a) * len);
      g.closePath(); g.fillPath(); g.strokePath();
    }
    cands.forEach((p, k) => {
      const [x, y] = this.toScreen(p.x, p.y);
      let color = C.marker;
      if (this.answered && this.reveal) color = k === correct ? C.good : (k === this.reveal.pick ? C.bad : 0x777777);
      const ring = this.add.circle(x, y, 9).setStrokeStyle(3, color);
      const dot = this.add.circle(x, y, 2, color);
      const lbl = this.add.text(x + 10, y - 26, LETTERS[k], { fontFamily: COND, fontSize: '22px', fontStyle: '700', color: '#' + color.toString(16).padStart(6, '0'), stroke: '#fbf9f1', strokeThickness: 4 });
      const hit = this.add.circle(x, y, 18, 0, 0.001).setInteractive({ useHandCursor: true });
      hit.on('pointerup', () => { if (!this.drag?.moved) this.choose(k); });
      this.markerGroup.add([ring, dot, lbl, hit]);
    });
  }

  // ------------------------------------------------------------------ answer + feedback
  choose(k) {
    if (this.answered || !this.R) return;
    this.answered = true;
    const { world, cands, correct, az } = this.R;
    const ok = k === correct;
    this.reveal = { pick: k };
    if (ok) this.session.score++;
    this.session.log.push({ type: cands[correct].type, ok });
    this.choiceBtns.forEach((b, i) => {
      b.enabled = false; b.locked = true;
      b.paint(i === correct ? 0x2f5a34 : i === k ? 0x6a2a22 : C.panel, i === correct ? C.good : i === k ? C.bad : C.line);
      b.t.setText(`${LETTERS[i]} · ${FEATURES[cands[i].type].name}`).setFontSize(i === correct || i === k ? 20 : 18);
    });
    // show the true position on the map with the field of view
    this.drawPOV();
    if (!DIFF[this.diff].compass) this.povCaption.setText(`You were facing ${azStr(az)} grid azimuth · ${FOV}° field of view`);
    this.redrawMap();

    const p = cands[correct], F = FEATURES[p.type];
    const rel = o => p.sg.reduce((b, s) => (Math.abs(((s.az - (az + o)) % 360 + 540) % 360 - 180) < Math.abs(((b.az - (az + o)) % 360 + 540) % 360 - 180) ? s : b));
    const clue = `Ahead the ground ${dirWord(rel(0).s)}; to your left it ${dirWord(rel(-90).s)}; to your right it ${dirWord(rel(90).s)}; behind you it ${dirWord(rel(180).s)}.`;
    let txt = (ok ? '' : `You picked ${LETTERS[k]}. `) +
      `You were standing at ${LETTERS[correct]}, ${mgrs(world, p.x, p.y)}, elevation ${p.elev} m, facing ${azStr(az)}.\n\n` +
      `${F.name.toUpperCase()} (${F.group.toLowerCase()} terrain feature). ${F.def}\n` +
      `On the map: ${F.map}\n` +
      `On the ground: ${clue}\n`;
    if (!ok) {
      const q = cands[k], G = FEATURES[q.type];
      txt += `\nWhy not ${LETTERS[k]}: it is a ${G.name.toLowerCase()} (${mgrs(world, q.x, q.y)}). ${G.view}`;
    }
    this.feedback.setText(txt);
    this.updateStatus();
    this.nextBtn.t.setText(this.session.round >= ROUNDS ? 'See results  ▸' : 'Next round  ▸');
    this.nextBtn.setVisible(true);
    this.prompt.setText(ok ? 'Correct.' : 'Not quite.');
  }

  next() {
    this.reveal = null;
    if (this.session.round >= ROUNDS) return this.summary();
    this.newRound();
  }

  summary() {
    const s = this.session;
    const by = {};
    for (const e of s.log) { by[e.type] = by[e.type] || [0, 0]; by[e.type][1]++; if (e.ok) by[e.type][0]++; }
    const lines = Object.entries(by).map(([t, [a, n]]) => `${FEATURES[t].name.padEnd(12)} ${a} of ${n}`).join('\n');
    const pct = Math.round(100 * s.score / ROUNDS);
    const verdict = pct >= 80 ? 'Strong terrain association.' : pct >= 60 ? 'Solid. Review the features you missed.' : 'Keep practising: name the feature you are standing on before you compare points.';
    const box = this.add.container(0, 0).setDepth(20);
    box.add(this.add.rectangle(0, 0, GW, GH, 0x000000, 0.6).setOrigin(0).setInteractive());
    box.add(this.add.rectangle(GW / 2, GH / 2, 560, 420, C.panel).setStrokeStyle(2, C.accent));
    box.add(this.add.text(GW / 2, GH / 2 - 170, `${s.score} of ${ROUNDS} correct`, { fontFamily: COND, fontSize: '44px', fontStyle: '700', color: C.ink }).setOrigin(0.5));
    box.add(this.add.text(GW / 2, GH / 2 - 120, `${DIFF[this.diff].label} level · ${verdict}`, { fontFamily: FONT, fontSize: '16px', color: C.dim, wordWrap: { width: 500 }, align: 'center' }).setOrigin(0.5, 0));
    box.add(this.add.text(GW / 2 - 150, GH / 2 - 60, 'By terrain feature you stood on\n\n' + lines, { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '16px', color: C.ink, lineSpacing: 4 }));
    const again = this.button(GW / 2 - 90, GH / 2 + 140, 180, 48, 'Train again', () => {
      box.destroy(); this.session = { round: 0, score: 0, log: [] }; this.newRound();
    }, 20);
    box.add(again);
  }
}

export function start(parent) {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent, width: GW, height: GH, backgroundColor: '#1d2418',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_HORIZONTALLY },
    scene: [TrainerScene],
  });
}
