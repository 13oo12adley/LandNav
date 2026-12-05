// 1:24,000-style topographic map rendering.
// Colours follow the TC 3-25.26 (ch. 3) convention: black = cultural features
// and grid, blue = hydrography, green = vegetation, brown = relief (contours),
// red = main roads.
import { N, CELL, MAP0, MAP1, CI, INDEX, TH_INT, TH_PER, eastingAt, northingAt } from './terrain.js';

export const MAPC = {
  paper: '#fbf9f1', margin: '#e4e0d3', woods: '#c9e3b0', contour: '#b9773f', index: '#94531f',
  water: '#2f86c9', grid: '#1d1d1d', road: '#d2382c', black: '#151515',
};

// Marching squares over the blurred height field inside the sheet.
function buildContours(world) {
  const { Hs } = world;
  const segs = [], lvls = [];
  const lo = MAP0 - 1, hi = MAP1 + 1;
  for (let j = lo; j < hi; j++) for (let i = lo; i < hi; i++) {
    const k = j * N + i;
    const a = Hs[k], b = Hs[k + 1], c = Hs[k + N + 1], d = Hs[k + N]; // tl tr br bl
    const mn = Math.min(a, b, c, d), mx = Math.max(a, b, c, d);
    for (let L = Math.ceil(mn / CI) * CI; L <= mx; L += CI) {
      if (L === mn) continue;
      const pts = [];
      const edge = (h0, h1, x0, y0, x1, y1) => {
        if ((h0 < L) !== (h1 < L)) { const t = (L - h0) / (h1 - h0); pts.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); }
      };
      edge(a, b, i, j, i + 1, j); edge(b, c, i + 1, j, i + 1, j + 1); edge(c, d, i + 1, j + 1, i, j + 1); edge(d, a, i, j + 1, i, j);
      if (pts.length === 4) { segs.push(...pts); lvls.push(L); }
      else if (pts.length === 8) {
        const center = (a + b + c + d) / 4;
        // pts are on edges top,right,bottom,left; pair according to the centre value
        if ((center < L) === (a < L)) { segs.push(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]); }
        else { segs.push(pts[0], pts[1], pts[6], pts[7], pts[2], pts[3], pts[4], pts[5]); }
        lvls.push(L, L);
      }
    }
  }
  return { segs: new Float32Array(segs), lvls: new Int16Array(lvls) };
}

// Closed contours around generated depressions get hachure (tick) marks.
function markDepressions(world, C) {
  const { Hs } = world;
  const dep = new Uint8Array(C.lvls.length);
  const inside = new Map(); // level -> Set of cells
  for (const d of world.deps) {
    let ci = Math.round(d.x / CELL), cj = Math.round(d.y / CELL);
    for (let s = 0; s < 12; s++) { // walk to the local minimum
      let bi = ci, bj = cj;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (Hs[(cj + dj) * N + ci + di] < Hs[bj * N + bi]) { bi = ci + di; bj = cj + dj; }
      if (bi === ci && bj === cj) break; ci = bi; cj = bj;
    }
    const h0 = Hs[cj * N + ci];
    for (let L = Math.ceil(h0 / CI) * CI; L < h0 + 40; L += CI) {
      const seen = new Set([cj * N + ci]), stack = [cj * N + ci];
      let open = false;
      while (stack.length && !open) {
        const k = stack.pop(), i = k % N, j = (k / N) | 0;
        if (Math.abs(i - ci) > 30 || Math.abs(j - cj) > 30) { open = true; break; }
        for (const kk of [k - 1, k + 1, k - N, k + N]) if (!seen.has(kk) && Hs[kk] < L) { seen.add(kk); stack.push(kk); }
      }
      if (open) break;
      inside.set(L + ':' + d.x, { L, seen });
    }
  }
  for (const { L, seen } of inside.values()) {
    for (let s = 0; s < C.lvls.length; s++) {
      if (C.lvls[s] !== L) continue;
      const mx = (C.segs[s * 4] + C.segs[s * 4 + 2]) / 2, my = (C.segs[s * 4 + 1] + C.segs[s * 4 + 3]) / 2;
      const k = Math.floor(my) * N + Math.floor(mx);
      if (seen.has(k) || seen.has(k + 1) || seen.has(k + N) || seen.has(k + N + 1)) dep[s] = 1;
    }
  }
  return dep;
}

function pickLabels(world, C) {
  const out = [];
  const R = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(world.seed % 2147483646 + 1);
  for (let s = 0; s < C.lvls.length; s++) {
    if (C.lvls[s] % INDEX || R() > 0.04) continue;
    const x0 = C.segs[s * 4], y0 = C.segs[s * 4 + 1], x1 = C.segs[s * 4 + 2], y1 = C.segs[s * 4 + 3];
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    if (x < MAP0 + 8 || x > MAP1 - 8 || y < MAP0 + 8 || y > MAP1 - 8) continue;
    if (out.some(o => Math.hypot(o.x - x, o.y - y) < 55)) continue;
    let ang = Math.atan2(y1 - y0, x1 - x0);
    if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    out.push({ x, y, ang, t: String(C.lvls[s]) });
  }
  return out;
}

export function buildMapLayers(world) {
  const C = buildContours(world);
  const dep = markDepressions(world, C);
  const labels = pickLabels(world, C);
  const span = MAP1 - MAP0;
  const wc = document.createElement('canvas'); wc.width = span; wc.height = span;
  const wx = wc.getContext('2d'), im = wx.createImageData(span, span);
  const [r, g, b] = [0xc9, 0xe3, 0xb0];
  for (let j = 0; j < span; j++) for (let i = 0; i < span; i++) {
    if (!world.woods[(j + MAP0) * N + i + MAP0]) continue;
    const p = (j * span + i) * 4; im.data[p] = r; im.data[p + 1] = g; im.data[p + 2] = b; im.data[p + 3] = 255;
  }
  wx.putImageData(im, 0, 0);
  // streams: segments from each cell to its downstream neighbour
  const streams = [];
  for (let j = MAP0 - 2; j < MAP1 + 2; j++) for (let i = MAP0 - 2; i < MAP1 + 2; i++) {
    const k = j * N + i, a = world.acc[k];
    if (a < TH_INT || world.down[k] < 0) continue;
    const d = world.down[k];
    streams.push(i, j, d % N, (d / N) | 0, a >= TH_PER ? 1 : 0);
  }
  return { C, dep, labels, woodsCanvas: wc, streams };
}

// view = { cx, cy, s } : centre of the view in cells and pixels per cell.
export function drawMap(ctx, W, H, view, world, layers, u = 1) {
  const { cx, cy, s } = view;
  const X = i => (i - cx) * s + W / 2, Y = j => (j - cy) * s + H / 2;
  ctx.save();
  ctx.fillStyle = MAPC.margin; ctx.fillRect(0, 0, W, H);
  const x0 = X(MAP0), y0 = Y(MAP0), sz = (MAP1 - MAP0) * s;
  ctx.beginPath(); ctx.rect(x0, y0, sz, sz); ctx.clip();
  ctx.fillStyle = MAPC.paper; ctx.fillRect(x0, y0, sz, sz);
  ctx.imageSmoothingEnabled = s < 3;
  ctx.drawImage(layers.woodsCanvas, x0, y0, sz, sz);
  ctx.imageSmoothingEnabled = true;

  // contours
  const { segs, lvls } = layers.C, dep = layers.dep;
  const lw = Math.max(0.7 * u, Math.min(1.5 * u, s * 0.55));
  const vis = (xa, ya) => xa > -4 && ya > -4 && xa < W + 4 && ya < H + 4;
  for (const idx of [false, true]) {
    ctx.beginPath();
    for (let q = 0; q < lvls.length; q++) {
      if ((lvls[q] % INDEX === 0) !== idx) continue;
      const ax = X(segs[q * 4]), ay = Y(segs[q * 4 + 1]);
      if (!vis(ax, ay)) continue;
      ctx.moveTo(ax, ay); ctx.lineTo(X(segs[q * 4 + 2]), Y(segs[q * 4 + 3]));
    }
    ctx.strokeStyle = idx ? MAPC.index : MAPC.contour; ctx.lineWidth = idx ? lw * 2 : lw; ctx.lineCap = 'round';
    ctx.stroke();
  }
  // depression ticks point downslope (into the depression)
  ctx.beginPath();
  let alt = 0;
  for (let q = 0; q < lvls.length; q++) {
    if (!dep[q] || (alt++ % 2)) continue;
    const ax = segs[q * 4], ay = segs[q * 4 + 1], bx = segs[q * 4 + 2], by = segs[q * 4 + 3];
    const mx = (ax + bx) / 2, my = (ay + by) / 2;
    let nx = -(by - ay), ny = bx - ax; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const hp = world.Hs[Math.round(my + ny) * N + Math.round(mx + nx)], hm = world.Hs[Math.round(my - ny) * N + Math.round(mx - nx)];
    if (hm < hp) { nx = -nx; ny = -ny; }
    ctx.moveTo(X(mx), Y(my)); ctx.lineTo(X(mx) + nx * Math.max(3 * u, s * 1.6), Y(my) + ny * Math.max(3 * u, s * 1.6));
  }
  ctx.strokeStyle = MAPC.contour; ctx.lineWidth = lw; ctx.stroke();

  // streams: perennial solid, intermittent dash-dot
  for (const per of [0, 1]) {
    ctx.beginPath();
    const st = layers.streams;
    for (let q = 0; q < st.length; q += 5) {
      if (st[q + 4] !== per) continue;
      ctx.moveTo(X(st[q] + 0.5), Y(st[q + 1] + 0.5)); ctx.lineTo(X(st[q + 2] + 0.5), Y(st[q + 3] + 0.5));
    }
    ctx.strokeStyle = MAPC.water; ctx.lineWidth = per ? Math.max(1.2 * u, s * 0.7) : Math.max(0.8 * u, s * 0.4);
    ctx.setLineDash(per ? [] : [6 * u, 2 * u, 1.5 * u, 2 * u]); ctx.stroke(); ctx.setLineDash([]);
  }

  // road (hard surface: red with black casing) and trail (black dashed)
  const path = (p) => { ctx.beginPath(); p.forEach(([a, b], k) => (k ? ctx.lineTo(X(a), Y(b)) : ctx.moveTo(X(a), Y(b)))); };
  path(world.roadPath); ctx.strokeStyle = MAPC.black; ctx.lineWidth = Math.max(3 * u, s * 2.2); ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = MAPC.road; ctx.lineWidth = Math.max(1.6 * u, s * 1.4); ctx.stroke();
  if (world.trailPath) { path(world.trailPath); ctx.setLineDash([5 * u, 3 * u]); ctx.strokeStyle = MAPC.black; ctx.lineWidth = u; ctx.stroke(); ctx.setLineDash([]); }
  ctx.fillStyle = MAPC.black;
  for (const b of world.buildings) {
    const bs = Math.max(3 * u, s * 1.5);
    ctx.save(); ctx.translate(X(b.x), Y(b.y)); ctx.rotate(b.a); ctx.fillRect(-bs / 2, -bs / 2, bs, bs); ctx.restore();
  }

  // contour values and spot elevations
  ctx.font = `600 ${Math.round(u * Math.max(10, Math.min(13, s / u * 4)))}px "Barlow", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const l of layers.labels) {
    ctx.save(); ctx.translate(X(l.x), Y(l.y)); ctx.rotate(l.ang);
    ctx.lineWidth = 3.5 * u; ctx.strokeStyle = MAPC.paper; ctx.strokeText(l.t, 0, 0);
    ctx.fillStyle = MAPC.index; ctx.fillText(l.t, 0, 0); ctx.restore();
  }
  ctx.textAlign = 'left';
  for (const sp of world.spots) {
    const px = X(sp.x), py = Y(sp.y);
    ctx.fillStyle = MAPC.black; ctx.beginPath(); ctx.arc(px, py, 1.8 * u, 0, 7); ctx.fill();
    ctx.lineWidth = 3 * u; ctx.strokeStyle = MAPC.paper; ctx.strokeText(sp.h, px + 4 * u, py + u);
    ctx.fillText(sp.h, px + 4 * u, py + u);
  }

  // 1,000 m MGRS grid
  const g = world.grid;
  ctx.beginPath();
  const lines = { e: [], n: [] };
  for (let i = MAP0; i <= MAP1; i++) if (Math.round(eastingAt(world, i)) % 1000 === 0) { lines.e.push(i); ctx.moveTo(X(i), y0); ctx.lineTo(X(i), y0 + sz); }
  for (let j = MAP0; j <= MAP1; j++) if (Math.round(northingAt(world, j)) % 1000 === 0) { lines.n.push(j); ctx.moveTo(x0, Y(j)); ctx.lineTo(x0 + sz, Y(j)); }
  ctx.strokeStyle = MAPC.grid; ctx.lineWidth = 0.9 * u; ctx.stroke();
  ctx.restore();

  // grid labels (principal digits) on the visible edges of the sheet
  ctx.save();
  ctx.font = `700 ${Math.round(13 * u)}px "Barlow", "Arial Narrow", sans-serif`;
  const label = (t, x, y, al) => { ctx.textAlign = al; ctx.lineWidth = 4 * u; ctx.strokeStyle = 'rgba(251,249,241,0.92)'; ctx.strokeText(t, x, y); ctx.fillStyle = MAPC.black; ctx.fillText(t, x, y); };
  const top = Math.max(y0, 0) + 10 * u, left = Math.max(x0, 0) + 4 * u;
  ctx.textBaseline = 'middle';
  for (const i of lines.e) { const px = X(i); if (px > 14 * u && px < W - 14 * u) label(String(Math.round(eastingAt(world, i)) % 100000 / 1000 | 0).padStart(2, '0'), px, top, 'center'); }
  for (const j of lines.n) { const py = Y(j); if (py > 20 * u && py < H - 14 * u) label(String(Math.round(northingAt(world, j)) % 100000 / 1000 | 0).padStart(2, '0'), left, py, 'left'); }
  // neatline
  ctx.strokeStyle = MAPC.black; ctx.lineWidth = 1.5 * u; ctx.strokeRect(x0, y0, sz, sz);
  // scale bar (1 km, true at the current zoom)
  const km = 1000 / CELL * s, bx = 12 * u, by = H - 16 * u;
  ctx.fillStyle = 'rgba(251,249,241,0.9)'; ctx.fillRect(bx - 6 * u, by - 22 * u, km + 70 * u, 34 * u);
  for (let q = 0; q < 4; q++) { ctx.fillStyle = q % 2 ? MAPC.paper : MAPC.black; ctx.fillRect(bx + q * km / 4, by - 4 * u, km / 4, 6 * u); }
  ctx.strokeStyle = MAPC.black; ctx.lineWidth = u; ctx.strokeRect(bx, by - 4 * u, km, 6 * u);
  ctx.font = `600 ${Math.round(11 * u)}px "Barlow", sans-serif`; ctx.fillStyle = MAPC.black; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('0', bx - 2 * u, by - 8 * u); ctx.fillText('1000 m', bx + km - 14 * u, by - 8 * u);
  ctx.fillText(`${g.gzd} ${g.sq}`, bx + km + 8 * u, by + 2 * u);
  ctx.restore();
}
