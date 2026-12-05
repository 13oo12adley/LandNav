// Procedural terrain, hydrography, cultural features and terrain-feature
// classification. Everything is generated from one seed so the map and the
// point-of-view render always describe the same ground.
//
// Coordinates: grid index i = east, j = SOUTH (screen order). One cell = 10 m.

export const CELL = 10;               // meters per cell
export const N = 800;                 // world is 8 km x 8 km
export const MAP0 = 200, MAP1 = 600;  // map sheet extent in cells (4 km x 4 km)
export const IN0 = 270, IN1 = 530;    // candidate positions stay in the central 2.6 km
export const CI = 10;                 // contour interval, meters
export const INDEX = 50;              // index contour every 50 m
export const TH_INT = 2500;           // flow accumulation (cells) for intermittent stream
export const TH_PER = 9000;           // ... for perennial stream

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function vnoise(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, s), b = hash2(ix + 1, iy, s), c = hash2(ix, iy + 1, s), d = hash2(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, s, oct) {
  let a = 1, f = 1, sum = 0, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * vnoise(x * f, y * f, s + o * 17); n += a; a *= 0.5; f *= 2.03; }
  return sum / n;
}

// Bilinear height sample, coordinates in cells.
export function sampleH(H, x, y) {
  if (x < 0) x = 0; if (y < 0) y = 0;
  if (x > N - 1.001) x = N - 1.001; if (y > N - 1.001) y = N - 1.001;
  const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * N + i;
  const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function segDist(px, py, L) {
  const dx = L.x1 - L.x0, dy = L.y1 - L.y0, len2 = dx * dx + dy * dy;
  let t = ((px - L.x0) * dx + (py - L.y0) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = L.x0 + t * dx - px, qy = L.y0 + t * dy - py;
  return [qx * qx + qy * qy, t];
}

function blur(src) {
  const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    const s = pass === 0 ? src : out;
    for (let j = 0; j < N; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; tmp[k] = (s[k - 1] + s[k] + s[k + 1]) / 3; }
    for (let j = 1; j < N - 1; j++) for (let i = 0; i < N; i++) { const k = j * N + i; out[k] = (tmp[k - N] + tmp[k] + tmp[k + N]) / 3; }
    for (let i = 0; i < N; i++) { out[i] = s[i]; out[(N - 1) * N + i] = s[(N - 1) * N + i]; out[i * N] = s[i * N]; out[i * N + N - 1] = s[i * N + N - 1]; }
  }
  return out;
}

// ---------------------------------------------------------------- elevation
function buildHeights(seed, R) {
  const r = (a, b) => a + (b - a) * R();
  const S = N * CELL;
  const blobs = [], lines = [];
  const nh = 6 + ((R() * 5) | 0);
  for (let k = 0; k < nh; k++) {
    const rot = r(0, Math.PI);
    blobs.push({ x: r(800, S - 800), y: r(800, S - 800), amp: r(55, 160), sx: r(260, 700), q: r(0.45, 1), c: Math.cos(rot), s: Math.sin(rot) });
  }
  const addLine = (amp, sig, len, x0, y0, ang) => {
    const L = { x0, y0, x1: x0 + Math.cos(ang) * len, y1: y0 + Math.sin(ang) * len, amp, sig, ph: r(0, 6.28), k: r(2, 5) / len, len, taper: 0 };
    lines.push(L); return L;
  };
  const nr = 2 + ((R() * 2) | 0);
  for (let k = 0; k < nr; k++) {
    const R0 = addLine(r(60, 120), r(150, 260), r(1800, 4200), r(1000, S - 1000), r(1000, S - 1000), r(0, 6.28));
    // spurs jutting out from the side of the ridge
    const ns = 2 + ((R() * 3) | 0);
    for (let m = 0; m < ns; m++) {
      const t = r(0.15, 0.85), side = R() < 0.5 ? 1 : -1;
      const ang = Math.atan2(R0.y1 - R0.y0, R0.x1 - R0.x0) + side * r(1.2, 1.9);
      const sp = addLine(R0.amp * r(0.45, 0.7), r(90, 140), r(400, 800), R0.x0 + (R0.x1 - R0.x0) * t, R0.y0 + (R0.y1 - R0.y0) * t, ang);
      sp.taper = 1;
    }
  }
  const nv = 1 + ((R() * 2) | 0);
  for (let k = 0; k < nv; k++) addLine(-r(35, 65), r(200, 380), r(2500, 5000), r(500, S - 500), r(500, S - 500), r(0, 6.28));
  const deps = [];
  const nd = 1 + ((R() * 3) | 0);
  for (let k = 0; k < nd; k++) deps.push({ x: r(IN0 * CELL + 200, IN1 * CELL - 200), y: r(IN0 * CELL + 200, IN1 * CELL - 200), amp: -r(15, 24), sx: r(55, 85) });

  const H = new Float32Array(N * N);
  const s1 = seed % 100003;
  for (let j = 0; j < N; j++) {
    const y = j * CELL;
    for (let i = 0; i < N; i++) {
      const x = i * CELL;
      const base = 170 + 80 * fbm(x / 2600, y / 2600, s1, 3);
      let h = base + 18 * fbm(x / 600, y / 600, s1 + 50, 3) + 2.5 * vnoise(x / 110, y / 110, s1 + 90);
      for (const b of blobs) {
        const dx = x - b.x, dy = y - b.y;
        if (dx * dx + dy * dy > 10 * b.sx * b.sx) continue;
        const u = dx * b.c + dy * b.s, v = (-dx * b.s + dy * b.c) / b.q;
        h += b.amp * Math.exp(-(u * u + v * v) / (2 * b.sx * b.sx));
      }
      for (const L of lines) {
        const [d2, t] = segDist(x, y, L);
        if (d2 > 10 * L.sig * L.sig) continue;
        let a = L.amp * (0.72 + 0.28 * Math.sin(t * L.len * L.k + L.ph));
        if (L.taper) a *= 1 - 0.85 * t;
        h += a * Math.exp(-d2 / (2 * L.sig * L.sig));
      }
      for (const d of deps) {
        const dx = x - d.x, dy = y - d.y, d2 = dx * dx + dy * dy;
        if (d2 < 12 * d.sx * d.sx) h += d.amp * Math.exp(-d2 / (2 * d.sx * d.sx));
      }
      // Off the sheet the relief dies down, so the views are dominated by
      // ground the trainee can actually see on the map.
      const out = Math.max(MAP0 - i, i - MAP1, MAP0 - j, j - MAP1, 0) * CELL;
      if (out > 0) { const w = 1 - 0.7 * Math.min(1, out / 1200); h = base + (h - base) * w; }
      H[j * N + i] = h;
    }
  }
  return { H, deps };
}

// ---------------------------------------------------------------- hydrography
function buildFlow(H) {
  const n = N * N;
  const order = new Uint32Array(n);
  for (let k = 0; k < n; k++) order[k] = k;
  order.sort((a, b) => H[b] - H[a]);
  const down = new Int32Array(n).fill(-1);
  const acc = new Float32Array(n).fill(1);
  for (let q = 0; q < n; q++) {
    const k = order[q], i = k % N, j = (k / N) | 0;
    let best = -1, bh = H[k];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      const kk = jj * N + ii, w = (di && dj) ? 0.7071 : 1;
      const hh = H[k] - (H[k] - H[kk]) * w;
      if (H[kk] < H[k] && hh < bh) { bh = hh; best = kk; }
    }
    if (best >= 0) { down[k] = best; acc[best] += acc[k]; }
  }
  return { down, acc };
}

// ---------------------------------------------------------------- roads (A*)
function astar(H, sx, sy, gx, gy, step, lo, hi, slopeW) {
  const W = Math.floor((hi - lo) / step) + 1;
  const idx = (a, b) => b * W + a;
  const g = new Float32Array(W * W).fill(Infinity), from = new Int32Array(W * W).fill(-1);
  const heap = []; // [f, node]
  const push = (f, v) => { heap.push([f, v]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const a0 = Math.round((sx - lo) / step), b0 = Math.round((sy - lo) / step), a1 = Math.round((gx - lo) / step), b1 = Math.round((gy - lo) / step);
  const hAt = (a, b) => H[(lo + b * step) * N + lo + a * step];
  g[idx(a0, b0)] = 0; push(0, idx(a0, b0));
  const goal = idx(a1, b1);
  const closed = new Uint8Array(W * W);
  while (heap.length) {
    const [, v] = pop();
    if (closed[v]) continue;
    closed[v] = 1;
    if (v === goal) break;
    const a = v % W, b = (v / W) | 0;
    for (let db = -1; db <= 1; db++) for (let da = -1; da <= 1; da++) {
      if (!da && !db) continue;
      const na = a + da, nb = b + db;
      if (na < 0 || nb < 0 || na >= W || nb >= W) continue;
      const dist = Math.hypot(da, db) * step * CELL;
      const sl = Math.abs(hAt(na, nb) - hAt(a, b)) / dist;
      const c = g[v] + dist * (1 + slopeW * sl * sl);
      const u = idx(na, nb);
      if (!closed[u] && c < g[u]) { g[u] = c; from[u] = v; push(c + 1.3 * Math.hypot(na - a1, nb - b1) * step * CELL, u); }
    }
  }
  const path = [];
  for (let v = goal; v >= 0; v = from[v]) path.push([lo + (v % W) * step, lo + ((v / W) | 0) * step]);
  path.reverse();
  // Chaikin smoothing
  let p = path;
  for (let it = 0; it < 3; it++) {
    const q = [p[0]];
    for (let k = 0; k < p.length - 1; k++) {
      const [x0, y0] = p[k], [x1, y1] = p[k + 1];
      q.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

function rasterize(mask, path, rad) {
  for (let k = 0; k < path.length - 1; k++) {
    const [x0, y0] = path[k], [x1, y1] = path[k + 1];
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2) + 1;
    for (let s = 0; s <= n; s++) {
      const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n;
      for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
        const i = Math.round(x) + di, j = Math.round(y) + dj;
        if (i >= 0 && j >= 0 && i < N && j < N) mask[j * N + i] = 1;
      }
    }
  }
}

// ---------------------------------------------------------------- terrain feature classification (TC 3-25.26, ch. 10)
const DIRS = [0, 45, 90, 135, 180, 225, 270, 315];
const DISTS = [60, 120, 200, 300, 420];

export function directionSigns(world, x, y) {
  const { H } = world, h0 = sampleH(H, x, y), t = 1.6 * Math.PI / 180;
  const out = [];
  for (const az of DIRS) {
    const a = az * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
    let mx = -9, mn = 9, far = 0;
    for (const d of DISTS) {
      const h = sampleH(H, x + dx * d / CELL, y + dy * d / CELL);
      const ang = Math.atan2(h - h0, d);
      if (ang > mx) mx = ang; if (ang < mn) mn = ang;
      far = h - h0;
    }
    let s = 0;
    if (mx > t && mx >= -mn) s = 1; else if (mn < -t && -mn > mx) s = -1;
    out.push({ az, s, rise: far });
  }
  return out;
}

export function classify(world, x, y) {
  const sg = directionSigns(world, x, y), s = sg.map(o => o.s);
  const P = s.filter(v => v > 0).length, M = s.filter(v => v < 0).length;
  if (P === 0 && M >= 7) return { type: 'hill', sg };
  if (M === 0 && P >= 7) return { type: 'depression', sg };
  for (let i = 0; i < 4; i++) {
    if (s[i] > 0 && s[i + 4] > 0 && s[(i + 2) % 8] < 0 && s[(i + 6) % 8] < 0 && P <= 4 && M <= 4) return { type: 'saddle', sg };
  }
  const contiguous = (sign) => { // all cells with this sign form one arc
    let runs = 0; for (let k = 0; k < 8; k++) if (s[k] === sign && s[(k + 7) % 8] !== sign) runs++;
    return runs <= 1;
  };
  if (M >= 5 && P >= 1 && P <= 2 && contiguous(1)) {
    const rise = Math.max(...sg.filter(o => o.s > 0).map(o => o.rise));
    return { type: rise < 20 ? 'ridge' : 'spur', sg };
  }
  if (P >= 5 && M >= 1 && M <= 2 && contiguous(-1)) {
    const k = Math.round(y) * N + Math.round(x);
    let acc = 0;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) acc = Math.max(acc, world.acc[k + dj * N + di] || 0);
    return { type: acc >= TH_PER * 0.6 ? 'valley' : 'draw', sg };
  }
  return null;
}

// ---------------------------------------------------------------- horizon scoring for the facing direction
function viewScore(world, x, y, az) {
  const eye = sampleH(world.H, x, y) + 1.8;
  const angs = [];
  let blocked = 0;
  for (let c = -4; c <= 4; c++) {
    const a = (az + c * 7) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a);
    let near = -1, far = -1;
    for (let d = 30; d < 3200; d += d < 400 ? 15 : 30) {
      const px = x + dx * d / CELL, py = y + dy * d / CELL;
      const k = Math.round(py) * N + Math.round(px);
      const h = sampleH(world.H, px, py) + objectAt(world, k);
      const an = (h - eye) / d;
      if (d < 350) { if (an > near) near = an; } else if (an > far) far = an;
    }
    if (near >= far) blocked++;
    angs.push(Math.max(near, far));
  }
  const mean = angs.reduce((a, b) => a + b, 0) / angs.length;
  const sd = Math.sqrt(angs.reduce((a, b) => a + (b - mean) ** 2, 0) / angs.length);
  const range = Math.max(...angs) - Math.min(...angs);
  // prefer views that contain mapped summits the trainee can find on the sheet
  let summits = 0;
  for (const sp of world.spots || []) {
    const d = Math.hypot(sp.x - x, sp.y - y) * CELL;
    if (d < 300 || d > 3000) continue;
    const brg = Math.atan2(sp.x - x, -(sp.y - y)) * 180 / Math.PI;
    if (Math.abs(((brg - az) % 360 + 540) % 360 - 180) < 22) summits++;
  }
  // how far the centre of the view runs before it leaves the sheet
  const a = az * Math.PI / 180;
  let exit = 0;
  while (exit < 2500) { const px = x + Math.sin(a) * exit / CELL, py = y - Math.cos(a) * exit / CELL; if (px < MAP0 || px > MAP1 || py < MAP0 || py > MAP1) break; exit += 50; }
  return sd * 4 + range + Math.max(0, mean) * 0.5 - blocked * 0.05 + Math.min(summits, 2) * 0.04 - Math.max(0, 1500 - exit) / 1500 * 0.08;
}

// Height of man-made objects standing on the ground (buildings). Woods are
// drawn as ground cover rather than as a canopy wall, so the shape of the land,
// which is what the map's contours show, stays visible in the view.
export function objectAt(world, k) {
  return world.bldg[k] ? 6 : 0;
}

// ---------------------------------------------------------------- per-cell colours + hill shade for the POV render
function buildColors(world, seed) {
  const { H, woods, acc, road } = world;
  const col = new Uint8Array(N * N * 3);
  const L = [-0.5, -0.5, 0.7]; const ln = Math.hypot(...L); L[0] /= ln; L[1] /= ln; L[2] /= ln;
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    const gx = (H[k + 1] - H[k - 1]) / (2 * CELL), gy = (H[k + N] - H[k - N]) / (2 * CELL);
    const nl = Math.hypot(gx, gy, 1);
    let sh = (-gx * L[0] - gy * L[1] + L[2]) / nl;
    sh = 0.38 + 0.85 * Math.max(0, sh);
    const nz = vnoise(i * 0.9, j * 0.9, seed + 7) * 0.25 + vnoise(i * 0.13, j * 0.13, seed + 9) * 0.2;
    let r, g, b;
    if (world.bldg[k]) { r = 120; g = 110; b = 104; }
    else if (road[k]) { r = 92; g = 90; b = 86; }
    else if (acc[k] >= TH_PER) { r = 70; g = 105; b = 140; }
    else if (woods[k]) { const t = 0.75 + nz + (hash2(i, j, seed) - 0.5) * 0.4; r = 50 * t; g = 78 * t; b = 40 * t; }
    else { const t = 0.85 + nz; r = 138 * t; g = 152 * t; b = 84 * t; if (acc[k] >= TH_INT) { r *= 0.8; g *= 0.9; } }
    col[k * 3] = Math.min(255, r * sh); col[k * 3 + 1] = Math.min(255, g * sh); col[k * 3 + 2] = Math.min(255, b * sh);
  }
  return col;
}

// ---------------------------------------------------------------- one training round
export function generateRound(seed, difficulty) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = tryRound(seed + attempt * 7919, difficulty);
    if (r) return r;
  }
  throw new Error('terrain generation failed');
}

function tryRound(seed, difficulty) {
  const R = mulberry32(seed);
  const { H, deps } = buildHeights(seed, R);
  const Hs = blur(H);
  const { down, acc } = buildFlow(H);
  const world = { seed, H, Hs, down, acc, deps };

  // vegetation (woods) mask
  const woods = new Uint8Array(N * N), val = new Float32Array(N * N), s1 = seed % 100003;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = i * CELL, y = j * CELL;
    val[k] = fbm(x / 900, y / 900, s1 + 200, 3) + 0.25 * vnoise(x / 160, y / 160, s1 + 300);
  }
  const sample = []; for (let k = 0; k < N * N; k += 97) sample.push(val[k]);
  sample.sort((a, b) => a - b);
  const thr = sample[Math.floor(sample.length * (0.5 + R() * 0.15))];
  for (let k = 0; k < N * N; k++) woods[k] = val[k] > thr ? 1 : 0;
  world.woods = woods;

  // road across the sheet, a trail up to high ground, a few buildings
  const road = new Uint8Array(N * N);
  const ry0 = 260 + ((R() * 280) | 0), ry1 = 260 + ((R() * 280) | 0);
  const roadPath = astar(H, MAP0 - 40, ry0, MAP1 + 40, ry1, 2, MAP0 - 60, MAP1 + 60, 900);
  rasterize(road, roadPath, 1);
  world.road = road; world.roadPath = roadPath;
  const buildings = [];
  const nb = 3 + ((R() * 6) | 0);
  for (let b = 0; b < nb; b++) {
    const k = 20 + ((R() * (roadPath.length - 40)) | 0);
    const [x0, y0] = roadPath[k], [x1, y1] = roadPath[k + 1];
    const a = Math.atan2(y1 - y0, x1 - x0), side = R() < 0.5 ? 1 : -1;
    const bx = x0 - Math.sin(a) * 3.5 * side, by = y0 + Math.cos(a) * 3.5 * side;
    if (bx > MAP0 && bx < MAP1 && by > MAP0 && by < MAP1) buildings.push({ x: bx, y: by, a });
  }
  world.buildings = buildings;
  const bldg = new Uint8Array(N * N);
  for (const b of buildings) for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) bldg[(Math.round(b.y) + dj) * N + Math.round(b.x) + di] = 1;
  world.bldg = bldg;

  // spot elevations on summits
  const spots = [];
  for (let j = MAP0 + 10; j < MAP1 - 10; j += 2) for (let i = MAP0 + 10; i < MAP1 - 10; i += 2) {
    const k = j * N + i, h = Hs[k];
    let isMax = true;
    for (let dj = -14; dj <= 14 && isMax; dj += 2) for (let di = -14; di <= 14; di += 2) {
      if ((di || dj) && Hs[k + dj * N + di] > h) { isMax = false; break; }
    }
    if (!isMax || spots.some(s => Math.hypot(s.x - i, s.y - j) < 15)) continue;
    let ring = Infinity; // prominence over a 250 m ring keeps spot heights to real summits
    for (let a = 0; a < 16; a++) ring = Math.min(ring, sampleH(Hs, i + Math.cos(a * 0.3927) * 25, j + Math.sin(a * 0.3927) * 25));
    if (h - ring > 10) spots.push({ x: i, y: j, h: Math.round(H[k]) });
  }
  world.spots = spots;

  // trail from the road to the highest summit
  if (spots.length) {
    const top = spots.reduce((a, b) => (b.h > a.h ? b : a));
    const near = roadPath.reduce((a, p) => (Math.hypot(p[0] - top.x, p[1] - top.y) < Math.hypot(a[0] - top.x, a[1] - top.y) ? p : a), roadPath[0]);
    const lo = Math.max(2, Math.min(near[0], near[1], top.x, top.y) - 40), hi = Math.min(N - 3, Math.max(near[0], near[1], top.x, top.y) + 40);
    if (Math.hypot(near[0] - top.x, near[1] - top.y) > 40) world.trailPath = astar(H, near[0], near[1], top.x, top.y, 2, lo, hi, 300);
  }

  // candidate positions, by terrain feature type
  const pools = {};
  for (let j = IN0; j <= IN1; j += 4) for (let i = IN0; i <= IN1; i += 4) {
    let nearRoad = false;
    for (let dj = -6; dj <= 6 && !nearRoad; dj += 2) for (let di = -6; di <= 6; di += 2) if (road[(j + dj) * N + i + di]) { nearRoad = true; break; }
    if (nearRoad) continue;
    const c = classify(world, i, j);
    if (!c) continue;
    // A hill candidate must be a mapped summit; every other feature must be
    // clearly off any summit, so the answer matches what the map shows.
    const nearSpot = spots.some(sp => Math.hypot(sp.x - i, sp.y - j) < 14);
    const offSummit = spots.every(sp => Math.hypot(sp.x - i, sp.y - j) >= 22);
    if (c.type === 'hill' ? !nearSpot : (c.type !== 'depression' && !offSummit)) continue;
    if (c.type === 'depression' && !deps.some(d => Math.hypot(d.x / CELL - i, d.y / CELL - j) < 10)) continue;
    (pools[c.type] = pools[c.type] || []).push({ x: i, y: j, type: c.type });
  }
  for (const t in pools) { const a = pools[t]; for (let k = a.length - 1; k > 0; k--) { const m = (R() * (k + 1)) | 0; [a[k], a[m]] = [a[m], a[k]]; } }
  const farEnough = (p, chosen) => chosen.every(q => Math.hypot(p.x - q.x, p.y - q.y) >= 60);
  let chosen = [];
  const types = Object.keys(pools).sort(() => R() - 0.5);
  if (difficulty === 'expert') {
    for (const t of types) {
      const pick = [];
      for (const p of pools[t]) if (farEnough(p, pick)) { pick.push(p); if (pick.length === 4) break; }
      if (pick.length === 4) { chosen = pick; break; }
    }
  }
  if (chosen.length < 4) {
    chosen = [];
    for (const t of types) { const p = pools[t].find(p => farEnough(p, chosen)); if (p) chosen.push(p); if (chosen.length === 4) break; }
    for (const t of types) for (const p of pools[t]) { if (chosen.length === 4) break; if (farEnough(p, chosen)) chosen.push(p); }
  }
  if (chosen.length < 4) return null;
  // snap summits to the top and depressions to the bottom
  for (const p of chosen) {
    if (p.type === 'hill') { // stand on the mapped summit itself
      const sp = spots.reduce((a, q) => (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? q : a));
      p.x = sp.x; p.y = sp.y; continue;
    }
    if (p.type !== 'depression') continue;
    let bx = p.x, by = p.y, bh = H[p.y * N + p.x];
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) {
      const h = H[(p.y + dj) * N + p.x + di];
      if (p.type === 'hill' ? h > bh : h < bh) { bh = h; bx = p.x + di; by = p.y + dj; }
    }
    p.x = bx; p.y = by;
  }
  chosen.sort(() => R() - 0.5);
  const correct = (R() * 4) | 0;
  const c = chosen[correct];
  let best = 0, bestS = -1e9;
  const scores = [];
  for (let az = 0; az < 360; az += 15) scores.push([viewScore(world, c.x, c.y, az), az]);
  scores.sort((a, b) => b[0] - a[0]);
  [bestS, best] = scores[(R() * 3) | 0];
  for (const p of chosen) { p.elev = Math.round(H[p.y * N + p.x]); p.sg = directionSigns(world, p.x, p.y); }

  world.col = buildColors(world, seed);
  // MGRS: 100 km square and the easting/northing of the sheet's south-west corner
  const sq = SQUARES[(R() * SQUARES.length) | 0];
  world.grid = { gzd: sq[0], sq: sq[1], e0: (10 + ((R() * 80) | 0)) * 1000 - MAP0 * CELL, n0: (10 + ((R() * 80) | 0)) * 1000 - (N - MAP1) * CELL };
  return { world, cands: chosen, correct, az: best };
}

const SQUARES = [['17S', 'PU'], ['17S', 'QU'], ['11S', 'NV'], ['16S', 'FB'], ['13S', 'ET'], ['18S', 'UH'], ['14S', 'NA']];

// Grid coordinate of a cell position. Easting grows east; northing grows north (j grows south).
export function mgrs(world, x, y, digits = 8) {
  const g = world.grid;
  const e = Math.floor(g.e0 + x * CELL), n = Math.floor(g.n0 + (N - y) * CELL);
  const half = digits / 2, div = 10 ** (5 - half);
  const pad = v => String(Math.floor(((v % 100000) + 100000) % 100000 / div)).padStart(half, '0');
  return `${g.gzd} ${g.sq} ${pad(e)} ${pad(n)}`;
}
export const eastingAt = (world, x) => world.grid.e0 + x * CELL;
export const northingAt = (world, y) => world.grid.n0 + (N - y) * CELL;
