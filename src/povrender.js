// Point-of-view render: a column ray-caster over the same height field the map
// is contoured from, with tree canopy, hill shading and atmospheric haze.
import { N, CELL, sampleH, canopyAt } from './terrain.js';

const NOISE = new Float32Array(8192).map(() => 0.88 + Math.random() * 0.24);

export const FOV = 64; // horizontal field of view, degrees

export function renderPOV(ctx, W, H, world, x, y, az, showCompass) {
  const img = ctx.createImageData(W, H), px = img.data;
  const f = (W / 2) / Math.tan(FOV * Math.PI / 360);
  const hz = Math.round(H * 0.46);
  const eye = sampleH(world.H, x, y) + 1.8;
  const col = world.col, woods = world.woods, Hm = world.H;
  const haze = [196, 207, 216];
  const sky0 = [104, 146, 196], sky1 = [206, 219, 230];
  const x0 = x * CELL, y0 = y * CELL;
  for (let c = 0; c < W; c++) {
    const off = Math.atan((c - W / 2) / f), a = az * Math.PI / 180 + off;
    const dx = Math.sin(a), dy = -Math.cos(a), co = Math.cos(off);
    let yb = H, d = 2;
    while (d < 4200 && yb > 0) {
      const mx = (x0 + dx * d) / CELL, my = (y0 + dy * d) / CELL;
      if (mx < 1 || my < 1 || mx >= N - 2 || my >= N - 2) break;
      const k = Math.round(my) * N + Math.round(mx);
      let h = sampleH(Hm, mx, my);
      const tree = woods[k] && d > 6;
      if (tree) h += canopyAt(world, k);
      const sy = Math.floor(hz - (h - eye) * f / (d * co));
      if (sy < yb) {
        const t = 1 - Math.exp(-d / 2600);
        const near = d < 60 ? 1.08 - d / 750 : 1;
        let cr = col[k * 3], cg = col[k * 3 + 1], cb = col[k * 3 + 2];
        if (d < 250 && !tree) { // smooth the ground close to the observer
          const i0 = mx | 0, j0 = my | 0, fx = mx - i0, fy = my - j0, q = (j0 * N + i0) * 3, w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], o = [0, 3, N * 3, N * 3 + 3];
          cr = cg = cb = 0;
          for (let z = 0; z < 4; z++) { cr += col[q + o[z]] * w[z]; cg += col[q + o[z] + 1] * w[z]; cb += col[q + o[z] + 2] * w[z]; }
        }
        const r = (cr * near) * (1 - t) + haze[0] * t;
        const g = (cg * near) * (1 - t) + haze[1] * t;
        const b = (cb * near) * (1 - t) + haze[2] * t;
        const tex = d < 900 ? (tree ? 1 : 0.4) * (1 - d / 900) : 0;
        for (let yy = Math.max(0, sy); yy < yb; yy++) {
          const p = (yy * W + c) * 4;
          const m = 1 + (NOISE[(yy * 131 + c * 17 + k) & 8191] - 1) * tex * 2.2 - (tree && yy > sy + 2 ? 0.12 * tex : 0);
          px[p] = r * m; px[p + 1] = g * m; px[p + 2] = b * m; px[p + 3] = 255;
        }
        yb = Math.max(0, sy);
      }
      d += d < 40 ? 0.6 : d * 0.012;
    }
    for (let yy = 0; yy < yb; yy++) {
      const t = Math.min(1, yy / hz);
      const p = (yy * W + c) * 4;
      px[p] = sky0[0] + (sky1[0] - sky0[0]) * t; px[p + 1] = sky0[1] + (sky1[1] - sky0[1]) * t; px[p + 2] = sky0[2] + (sky1[2] - sky0[2]) * t; px[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (showCompass) drawCompassTape(ctx, W, f, az);
  // crosshair-free centre mark at the bottom: direction of travel
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.moveTo(W / 2, H - 14); ctx.lineTo(W / 2 - 7, H - 4); ctx.lineTo(W / 2 + 7, H - 4); ctx.fill();
}

function drawCompassTape(ctx, W, f, az) {
  ctx.save();
  ctx.fillStyle = 'rgba(20,24,18,0.55)'; ctx.fillRect(0, 0, W, 30);
  ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 1;
  ctx.font = '600 12px "Barlow", sans-serif'; ctx.textAlign = 'center';
  const half = FOV / 2 + 6;
  for (let dg = Math.ceil((az - half) / 5) * 5; dg <= az + half; dg += 5) {
    const xx = W / 2 + Math.tan((dg - az) * Math.PI / 180) * f;
    const n = ((dg % 360) + 360) % 360;
    const major = n % 10 === 0;
    ctx.beginPath(); ctx.moveTo(xx, 30); ctx.lineTo(xx, major ? 20 : 25); ctx.stroke();
    if (n % 30 === 0) {
      const card = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[n];
      ctx.fillText(card || String(n).padStart(3, '0'), xx, 15);
    }
  }
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath(); ctx.moveTo(W / 2, 31); ctx.lineTo(W / 2 - 6, 39); ctx.lineTo(W / 2 + 6, 39); ctx.fill();
  ctx.restore();
}
