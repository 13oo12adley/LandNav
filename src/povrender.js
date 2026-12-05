// Point-of-view render: a column ray-caster over the same height field the map
// is contoured from. Woods are drawn as ground cover (dark, textured) instead of
// a canopy wall so the land form stays readable, ridge lines get a thin
// silhouette where nearer ground hides farther ground, and haze grows with range.
import { N, CELL, sampleH, objectAt } from './terrain.js';

export const FOV = 50;      // horizontal field of view, degrees
export const EYE = 1.8;     // eye height, meters
const NOISE = new Float32Array(8192).map(() => 0.88 + Math.random() * 0.24);

export function renderPOV(ctx, W, H, world, x, y, az, showCompass) {
  const img = ctx.createImageData(W, H), px = img.data;
  const f = (W / 2) / Math.tan(FOV * Math.PI / 360);
  const hz = Math.round(H * 0.42);
  const eye = sampleH(world.H, x, y) + EYE;
  const col = world.col, woods = world.woods, Hm = world.H;
  const haze = [200, 212, 222];
  const sky0 = [96, 140, 194], sky1 = [214, 225, 234];
  const x0 = x * CELL, y0 = y * CELL;
  const ustep = Math.max(1, W / 600);
  for (let c = 0; c < W; c++) {
    const off = Math.atan((c - W / 2) / f), a = az * Math.PI / 180 + off;
    const dx = Math.sin(a), dy = -Math.cos(a), co = Math.cos(off);
    let yb = H, d = 2, lastD = 0, hidden = false;
    while (d < 4500 && yb > 0) {
      const mx = (x0 + dx * d) / CELL, my = (y0 + dy * d) / CELL;
      if (mx < 1 || my < 1 || mx >= N - 2 || my >= N - 2) break;
      const k = Math.round(my) * N + Math.round(mx);
      const h = sampleH(Hm, mx, my) + objectAt(world, k);
      const sy = Math.floor(hz - (h - eye) * f / (d * co));
      if (sy < yb) {
        // silhouette: farther ground appears above a nearer crest
        if (hidden && d > lastD * 1.25 && yb < H) {
          const p = (yb * W + c) * 4, s = 0.62;
          for (let q = 0; q < ustep && yb + q < H; q++) { const pp = p + q * W * 4; px[pp] *= s; px[pp + 1] *= s; px[pp + 2] *= s; }
        }
        const t = 1 - Math.exp(-d / 6500);
        let cr = col[k * 3], cg = col[k * 3 + 1], cb = col[k * 3 + 2];
        const tree = woods[k] === 1;
        if (d < 250 && !tree) { // smooth open ground close to the observer
          const i0 = mx | 0, j0 = my | 0, fx = mx - i0, fy = my - j0, q = (j0 * N + i0) * 3;
          const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], o = [0, 3, N * 3, N * 3 + 3];
          cr = cg = cb = 0;
          for (let z = 0; z < 4; z++) { cr += col[q + o[z]] * w[z]; cg += col[q + o[z] + 1] * w[z]; cb += col[q + o[z] + 2] * w[z]; }
        }
        const r = cr * (1 - t) + haze[0] * t, g = cg * (1 - t) + haze[1] * t, b = cb * (1 - t) + haze[2] * t;
        const tex = d < 1500 ? (tree ? 1.1 : 0.5) * (1 - d / 1500) : 0;
        for (let yy = Math.max(0, sy); yy < yb; yy++) {
          const p = (yy * W + c) * 4;
          const m = 1 + (NOISE[(yy * 131 + c * 17 + k) & 8191] - 1) * tex * 2;
          px[p] = r * m; px[p + 1] = g * m; px[p + 2] = b * m; px[p + 3] = 255;
        }
        yb = Math.max(0, sy); lastD = d; hidden = false;
      } else hidden = true;
      d += d < 40 ? 0.6 : d * 0.008;
    }
    for (let yy = 0; yy < yb; yy++) {
      const t = Math.min(1, yy / hz);
      const p = (yy * W + c) * 4;
      px[p] = sky0[0] + (sky1[0] - sky0[0]) * t; px[p + 1] = sky0[1] + (sky1[1] - sky0[1]) * t; px[p + 2] = sky0[2] + (sky1[2] - sky0[2]) * t; px[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const u = W / 600;
  if (showCompass) drawCompassTape(ctx, W, f, az, u);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.moveTo(W / 2, H - 14 * u); ctx.lineTo(W / 2 - 7 * u, H - 4 * u); ctx.lineTo(W / 2 + 7 * u, H - 4 * u); ctx.fill();
}

function drawCompassTape(ctx, W, f, az, u) {
  ctx.save();
  const th = 30 * u;
  ctx.fillStyle = 'rgba(20,24,18,0.55)'; ctx.fillRect(0, 0, W, th);
  ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = Math.max(1, u);
  ctx.font = `600 ${Math.round(13 * u)}px "Barlow", sans-serif`; ctx.textAlign = 'center';
  const half = FOV / 2 + 6;
  for (let dg = Math.ceil((az - half) / 5) * 5; dg <= az + half; dg += 5) {
    const xx = W / 2 + Math.tan((dg - az) * Math.PI / 180) * f;
    const n = ((dg % 360) + 360) % 360;
    ctx.beginPath(); ctx.moveTo(xx, th); ctx.lineTo(xx, th - (n % 10 === 0 ? 10 : 5) * u); ctx.stroke();
    if (n % 10 === 0) {
      const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n];
      ctx.fillText(card || String(n).padStart(3, '0'), xx, 15 * u);
    }
  }
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath(); ctx.moveTo(W / 2, th + 1); ctx.lineTo(W / 2 - 6 * u, th + 8 * u); ctx.lineTo(W / 2 + 6 * u, th + 8 * u); ctx.fill();
  ctx.restore();
}
