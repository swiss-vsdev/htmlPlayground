import * as THREE from 'three';
import {
  makeCanvas, canvasTexture, paintPixels, heightToNormal, radialSprite,
  fbm2, ridged2, noise2, rand, rng, mulberry32, clamp, lerp, smoothstep
} from './util.js';

/* ================================================================ WOOD */

export function makeWood({ size = 1024, base = [74, 32, 18], planks = 6, vertical = true, seed = 7 } = {}) {
  const r = mulberry32(seed);
  const plankTone = Array.from({ length: planks + 1 }, () => 0.82 + r() * 0.36);
  const plankHue = Array.from({ length: planks + 1 }, () => (r() - 0.5) * 14);
  const map = paintPixels(size, size, (x, y) => {
    const u = vertical ? x : y, v = vertical ? y : x;
    const p = Math.floor(u / size * planks);
    const localU = (u / size * planks) % 1;
    const tone = plankTone[p], hue = plankHue[p];
    // grain: stretched noise along plank length + warped rings
    const warp = fbm2(u * 0.004, v * 0.004, 3) * 60;
    const g1 = fbm2((u + warp) * 0.09, v * 0.006, 4);
    const rings = Math.sin((u + warp * 2.2) * 0.11 + fbm2(u * 0.01, v * 0.002, 2) * 5.0);
    const fine = noise2(u * 1.7, v * 0.05);
    let l = 0.72 + 0.34 * g1 + 0.10 * rings + 0.05 * fine;
    // plank gap
    const gap = smoothstep(0.0, 0.012, localU) * smoothstep(1.0, 0.988, localU);
    l *= 0.35 + 0.65 * gap;
    // occasional knot
    l *= tone;
    const rr = clamp(base[0] * l + hue, 0, 255);
    const gg = clamp(base[1] * l + hue * 0.4, 0, 255);
    const bb = clamp(base[2] * l, 0, 255);
    return [rr, gg, bb];
  });
  const bump = paintPixels(size, size, (x, y) => {
    const u = vertical ? x : y, v = vertical ? y : x;
    const warp = fbm2(u * 0.004, v * 0.004, 3) * 60;
    const g1 = fbm2((u + warp) * 0.09, v * 0.006, 4);
    const rings = Math.sin((u + warp * 2.2) * 0.11 + fbm2(u * 0.01, v * 0.002, 2) * 5.0);
    const l = clamp(128 + 90 * g1 + 30 * rings, 0, 255);
    return [l, l, l];
  });
  return { map: canvasTexture(map), bump: canvasTexture(bump, { srgb: false }) };
}

/* ================================================================ VELVET */

export function makeVelvet({ size = 512, base = [16, 59, 46], seed = 11 } = {}) {
  const map = paintPixels(size, size, (x, y) => {
    const mott = fbm2(x * 0.012, y * 0.012, 4);
    const fine = noise2(x * 0.9, y * 0.9);
    const fibre = noise2(x * 0.35 + y * 0.02, y * 0.35);
    const l = 0.82 + 0.22 * mott + 0.06 * fine + 0.05 * fibre;
    return [base[0] * l, base[1] * l, base[2] * l];
  });
  return canvasTexture(map);
}

/* tufted diamond normal map for seat backs */
export function makeTuftedNormal(size = 512, cells = 4) {
  const h = makeCanvas(size, size);
  const ctx = h.getContext('2d');
  const img = ctx.createImageData(size, size);
  const step = size / cells;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // diamond lattice: distance to nearest button point
      const gx = x / step, gy = y / step;
      const fx = gx - Math.floor(gx), fy = gy - Math.floor(gy);
      // buttons at lattice points; puff centred in each cell
      const dEdge = Math.min(fx, 1 - fx, fy, 1 - fy);
      let height = smoothstep(0, 0.42, dEdge);           // puff rises away from seams
      const dBtn = Math.sqrt((fx - 0.5) ** 2 + (fy - 0.5) ** 2);
      height *= 0.55 + 0.45 * smoothstep(0.05, 0.3, dBtn); // dimple at button
      const seams = Math.pow(Math.abs(Math.sin((gx + gy) * Math.PI)), 8) +
                    Math.pow(Math.abs(Math.sin((gx - gy) * Math.PI)), 8);
      height -= seams * 0.28;
      const v = clamp(height, 0, 1) * 255;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(heightToNormal(h, 3.2), { srgb: false });
}

/* ================================================================ CARPET */

export function makeCarpet(size = 1024) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  // base
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mott = fbm2(x * 0.008, y * 0.008, 4);
      const wear = smoothstep(0.25, 0.75, fbm2(x * 0.003 + 40, y * 0.003, 3));
      const weave = noise2(x * 1.3, y * 0.4) * 0.5 + noise2(x * 0.4, y * 1.3) * 0.5;
      let l = 0.78 + 0.3 * mott + 0.10 * weave + 0.18 * wear;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(96 * l, 0, 255);
      img.data[i + 1] = clamp(22 * l, 0, 255);
      img.data[i + 2] = clamp(38 * l, 0, 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // ornate woven ornament, drawn as line work
  ctx.lineWidth = 3;
  const gold = 'rgba(198, 154, 84, 0.85)';
  const cream = 'rgba(226, 205, 160, 0.7)';
  const deepGold = 'rgba(146, 104, 48, 0.9)';
  // border bands
  ctx.strokeStyle = gold;
  ctx.strokeRect(size * 0.045, size * 0.045, size * 0.91, size * 0.91);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(size * 0.065, size * 0.065, size * 0.87, size * 0.87);
  ctx.strokeRect(size * 0.10, size * 0.10, size * 0.80, size * 0.80);
  // border motifs: repeating diamonds & dots
  ctx.fillStyle = cream;
  const bm = size * 0.082;
  for (let i = 0; i < 24; i++) {
    const t = (i + 0.5) / 24 * size;
    for (const [px, py] of [[t, bm], [t, size - bm], [bm, t], [size - bm, t]]) {
      ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4);
      ctx.fillRect(-4, -4, 8, 8); ctx.restore();
    }
  }
  // central field: lattice of medallions
  const drawMedallion = (cx, cy, s) => {
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = gold; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      const rr = s * (k % 2 === 0 ? 1 : 0.55);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = cream; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.32, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = deepGold;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.12, 0, Math.PI * 2); ctx.fill();
    // petals
    ctx.strokeStyle = 'rgba(198,154,84,0.6)';
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * s * 0.62, Math.sin(a) * s * 0.62, s * 0.16, s * 0.07, a, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };
  const N = 3;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      drawMedallion(size * (0.22 + i * 0.28), size * (0.22 + j * 0.28), size * 0.085);
    }
  }
  // connecting vine work
  ctx.strokeStyle = 'rgba(198,154,84,0.35)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < N - 1; i++) {
    ctx.beginPath();
    ctx.moveTo(size * (0.22 + i * 0.28), size * 0.5);
    ctx.bezierCurveTo(size * (0.3 + i * 0.28), size * 0.42, size * (0.34 + i * 0.28), size * 0.58, size * (0.5 + i * 0.28) - size * 0.06, size * 0.5);
    ctx.stroke();
  }
  // pile noise overlay
  const img2 = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (noise2(x * 1.1, y * 1.1) * 0.5 + noise2(x * 0.23, y * 0.31) * 0.5) * 26;
      img2.data[i] = clamp(img2.data[i] + n, 0, 255);
      img2.data[i + 1] = clamp(img2.data[i + 1] + n, 0, 255);
      img2.data[i + 2] = clamp(img2.data[i + 2] + n, 0, 255);
    }
  }
  ctx.putImageData(img2, 0, 0);
  return canvasTexture(c);
}

/* ================================================================ CEILING */

export function makeCeiling(size = 1024) {
  const r = mulberry32(42);
  const base = paintPixels(size, size, (x, y) => {
    const neb = fbm2(x * 0.006, y * 0.006, 4);
    const lac = Math.pow(Math.abs(noise2(x * 0.002, y * 0.02)), 3.0);
    const l = 0.85 + 0.3 * neb;
    return [
      clamp((10 + 26 * neb + 30 * lac) * l, 0, 255),
      clamp((16 + 34 * neb + 34 * lac) * l, 0, 255),
      clamp((38 + 60 * neb + 50 * lac) * l, 0, 255),
    ];
  });
  const emissive = makeCanvas(size, size);
  const ectx = emissive.getContext('2d');
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, size, size);
  const ctx = base.getContext('2d');

  const drawStar = (g, x, y, s, alpha = 1) => {
    const grad = g.createRadialGradient(x, y, 0, x, y, s * 3.2);
    grad.addColorStop(0, `rgba(255, 226, 150, ${alpha})`);
    grad.addColorStop(0.25, `rgba(230, 190, 110, ${alpha * 0.55})`);
    grad.addColorStop(1, 'rgba(230, 190, 110, 0)');
    g.fillStyle = grad;
    g.fillRect(x - s * 3.2, y - s * 3.2, s * 6.4, s * 6.4);
    g.fillStyle = `rgba(255, 240, 200, ${alpha})`;
    g.beginPath(); g.arc(x, y, s * 0.55, 0, Math.PI * 2); g.fill();
  };

  for (const g of [ctx, ectx]) {
    // scattered faint stars
    for (let i = 0; i < 420; i++) {
      const x = r() * size, y = r() * size, s = 0.5 + r() * 1.1;
      drawStar(g, x, y, s, 0.25 + r() * 0.5);
    }
    // constellations
    for (let k = 0; k < 12; k++) {
      const cx = r() * size, cy = r() * size;
      const n = 4 + Math.floor(r() * 4);
      const pts = [];
      let x = cx, y = cy;
      for (let i = 0; i < n; i++) {
        pts.push([x, y]);
        x += (r() - 0.5) * size * 0.16;
        y += (r() - 0.5) * size * 0.16;
      }
      g.strokeStyle = g === ctx ? 'rgba(212, 175, 105, 0.5)' : 'rgba(212, 175, 105, 0.8)';
      g.lineWidth = 1.4;
      g.beginPath();
      pts.forEach(([px, py], i) => i === 0 ? g.moveTo(px, py) : g.lineTo(px, py));
      g.stroke();
      pts.forEach(([px, py]) => drawStar(g, px, py, 1.6 + r() * 1.4, 0.95));
    }
    // celestial illustration motifs
    const motif = (mx, my, s) => {
      g.save(); g.translate(mx, my);
      g.strokeStyle = g === ctx ? 'rgba(222, 188, 120, 0.75)' : 'rgba(222, 188, 120, 0.95)';
      g.fillStyle = g === ctx ? 'rgba(222, 188, 120, 0.55)' : 'rgba(222, 188, 120, 0.85)';
      g.lineWidth = 2;
      // crescent moon
      g.beginPath(); g.arc(0, 0, s, 0.35 * Math.PI, 1.65 * Math.PI); g.stroke();
      g.beginPath(); g.arc(s * 0.42, 0, s * 0.82, 0.42 * Math.PI, 1.58 * Math.PI); g.stroke();
      // rays
      for (let k = 0; k < 7; k++) {
        const a = -0.4 + k * 0.22;
        g.beginPath();
        g.moveTo(Math.cos(a) * s * 1.25, Math.sin(a) * s * 1.25);
        g.lineTo(Math.cos(a) * s * 1.6, Math.sin(a) * s * 1.6);
        g.stroke();
      }
      // orbiting stars
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * Math.PI * 2 + 0.6;
        drawStar(g, Math.cos(a) * s * 2.0, Math.sin(a) * s * 2.0, 1.4, 0.9);
      }
      g.restore();
    };
    motif(size * 0.2, size * 0.3, size * 0.035);
    motif(size * 0.72, size * 0.68, size * 0.03);
    motif(size * 0.45, size * 0.12, size * 0.024);
    // delicate orbit circles
    g.strokeStyle = g === ctx ? 'rgba(212, 175, 105, 0.28)' : 'rgba(212, 175, 105, 0.5)';
    g.lineWidth = 1.2;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.ellipse(size * (0.15 + r() * 0.7), size * (0.15 + r() * 0.7), size * (0.05 + r() * 0.12), size * (0.02 + r() * 0.05), r() * Math.PI, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return {
    map: canvasTexture(base),
    emissive: canvasTexture(emissive),
  };
}

/* ================================================================ FROST */

export function makeFrost(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const r = mulberry32(99);
  ctx.clearRect(0, 0, size, size);
  const branch = (x, y, ang, len, depth, width) => {
    if (depth <= 0 || len < 2) return;
    const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
    ctx.strokeStyle = `rgba(255,255,255,${0.05 + depth * 0.045})`;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      branch(nx, ny, ang + (r() - 0.5) * 1.1, len * (0.55 + r() * 0.25), depth - 1, Math.max(0.4, width * 0.6));
    }
  };
  // crystals creep in from every edge — fine and feathery
  for (let i = 0; i < 150; i++) {
    const edge = Math.floor(r() * 4);
    let x, y, ang;
    if (edge === 0) { x = r() * size; y = 0; ang = Math.PI / 2; }
    else if (edge === 1) { x = r() * size; y = size; ang = -Math.PI / 2; }
    else if (edge === 2) { x = 0; y = r() * size; ang = 0; }
    else { x = size; y = r() * size; ang = Math.PI; }
    branch(x, y, ang + (r() - 0.5) * 0.8, 5 + r() * 14, 4, 1.1);
  }
  // soft rime vignette at edges
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.30, size / 2, size / 2, size * 0.72);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(240,248,255,0.38)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/* ================================================================ PORCELAIN */

export function makePorcelain(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const mott = fbm2(x * 0.02, y * 0.02, 3);
      const l = 0.94 + 0.06 * mott;
      const i = (y * size + x) * 4;
      img.data[i] = 244 * l; img.data[i + 1] = 240 * l; img.data[i + 2] = 230 * l; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // lathe UV: v runs along the profile — paint horizontal bands
  ctx.fillStyle = 'rgba(184, 141, 74, 0.9)';
  ctx.fillRect(0, size * 0.06, size, size * 0.012);
  ctx.fillRect(0, size * 0.14, size, size * 0.005);
  ctx.fillStyle = 'rgba(46, 84, 110, 0.75)';
  // delicate repeating floral sprigs between the bands
  for (let i = 0; i < 24; i++) {
    const x = (i + 0.5) / 24 * size;
    ctx.save(); ctx.translate(x, size * 0.10);
    ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(46, 84, 110, 0.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-5, 3); ctx.quadraticCurveTo(0, -6, 5, 3); ctx.stroke();
    ctx.restore();
  }
  return canvasTexture(c);
}

/* ================================================================ LINEN */

export function makeLinen(size = 512, base = [238, 228, 205]) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = (Math.sin(x * Math.PI / 2) * Math.sin(y * Math.PI / 2)) * 0.5 + 0.5;
      const slub = noise2(x * 0.06, y * 0.5) * 0.5 + noise2(x * 0.5, y * 0.06) * 0.5;
      const damask = smoothstep(0.55, 0.8, fbm2(x * 0.008, y * 0.008, 3)) * 0.05;
      const l = 0.93 + 0.05 * weave + 0.04 * slub - damask;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(base[0] * l, 0, 255);
      img.data[i + 1] = clamp(base[1] * l, 0, 255);
      img.data[i + 2] = clamp(base[2] * l, 0, 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c);
}

/* ================================================================ STAINED GLASS */

export function makeStainedGlass(w = 512, h = 768) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const r = mulberry32(777);
  // deep blue glass field with polygonal leading
  ctx.fillStyle = '#0d1c3f';
  ctx.fillRect(0, 0, w, h);
  const cols = ['#12275a', '#0e1f4a', '#1a3268', '#0a1838', '#163a5f', '#231d4d'];
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = cols[Math.floor(r() * cols.length)];
    ctx.beginPath();
    const cx = r() * w, cy = r() * h, rad = 24 + r() * 60;
    const n = 5 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      const px = cx + Math.cos(a) * rad * (0.6 + r() * 0.6);
      const py = cy + Math.sin(a) * rad * (0.6 + r() * 0.6);
      k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(5, 8, 16, 0.9)'; ctx.lineWidth = 3; ctx.stroke();
  }
  // celestial motifs in amber glass
  const amber = ['#c8930a', '#e0aa1e', '#a8760c', '#f0c24a'];
  const teal = ['#1d6a6a', '#155a5a', '#2a8a7a'];
  const ruby = ['#7a1f2b', '#9a2a33'];
  const star = (x, y, s, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 - Math.PI / 2;
      const rr = k % 2 === 0 ? s : s * 0.38;
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(5,8,16,0.9)'; ctx.lineWidth = 3; ctx.stroke();
  };
  // great crescent moon
  ctx.fillStyle = amber[1];
  ctx.beginPath(); ctx.arc(w * 0.5, h * 0.34, w * 0.20, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(5,8,16,0.9)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#0d1c3f';
  ctx.beginPath(); ctx.arc(w * 0.58, h * 0.30, w * 0.17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(5,8,16,0.9)'; ctx.lineWidth = 4; ctx.stroke();
  // stars around
  for (let i = 0; i < 9; i++) {
    const x = w * (0.12 + r() * 0.76), y = h * (0.08 + r() * 0.5);
    if (Math.hypot(x - w * 0.5, y - h * 0.34) < w * 0.26) continue;
    star(x, y, 10 + r() * 16, amber[Math.floor(r() * amber.length)]);
  }
  // lower band: mountains & river of stars
  ctx.fillStyle = teal[0];
  ctx.beginPath();
  ctx.moveTo(0, h * 0.78);
  for (let x = 0; x <= w; x += 32) ctx.lineTo(x, h * 0.78 - Math.abs(Math.sin(x * 0.02)) * h * 0.08 - r() * 12);
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(5,8,16,0.9)'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = ruby[0];
  ctx.beginPath(); ctx.arc(w * 0.5, h * 0.88, w * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 6; i++) star(w * (0.15 + i * 0.14), h * (0.70 + r() * 0.05), 7 + r() * 6, amber[3]);
  // leading grid over everything
  ctx.strokeStyle = 'rgba(4, 6, 12, 0.95)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, h * 0.62); ctx.lineTo(w, h * 0.62); ctx.stroke();
  return canvasTexture(c);
}

/* ================================================================ PAINTINGS */

export function makePainting(variant = 0, w = 256, h = 320) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const r = mulberry32(300 + variant * 17);
  const skies = [
    ['#1a2a4a', '#3a4a6a', '#c98d5a'],   // alpine dusk
    ['#050a1a', '#0d2a3a', '#1d6a5a'],   // aurora night
    ['#2a1a2a', '#5a3a3a', '#d9a05a'],   // sunset forest
  ];
  const [top, mid, horizon] = skies[variant % 3];
  const g = ctx.createLinearGradient(0, 0, 0, h * 0.75);
  g.addColorStop(0, top); g.addColorStop(0.6, mid); g.addColorStop(1, horizon);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  if (variant % 3 === 1) {
    // aurora ribbons
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = `rgba(${60 + r() * 40}, ${200 + r() * 55}, ${150 + r() * 60}, ${0.25 + r() * 0.3})`;
      ctx.lineWidth = 6 + r() * 10;
      ctx.beginPath();
      ctx.moveTo(-10, h * (0.15 + r() * 0.2));
      ctx.bezierCurveTo(w * 0.3, h * (0.05 + r() * 0.3), w * 0.6, h * (0.2 + r() * 0.2), w + 10, h * (0.1 + r() * 0.25));
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      ctx.fillRect(r() * w, r() * h * 0.5, 1.2, 1.2);
    }
  } else {
    // sun / moon
    ctx.fillStyle = variant % 3 === 0 ? 'rgba(240, 220, 180, 0.9)' : 'rgba(255, 200, 120, 0.95)';
    ctx.beginPath(); ctx.arc(w * (0.3 + r() * 0.4), h * 0.3, 14 + r() * 8, 0, Math.PI * 2); ctx.fill();
  }
  // mountain layers
  const layers = 4;
  for (let l = 0; l < layers; l++) {
    const baseY = h * (0.52 + l * 0.11);
    const shade = 30 + l * 18;
    ctx.fillStyle = `rgb(${shade * 0.7}, ${shade * 0.8}, ${shade + 14})`;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, baseY);
    for (let x = 0; x <= w; x += 16) {
      ctx.lineTo(x, baseY - Math.abs(Math.sin(x * (0.02 + l * 0.008) + l * 2.1)) * h * (0.16 - l * 0.025) - r() * 6);
    }
    ctx.lineTo(w, h);
    ctx.closePath(); ctx.fill();
    // snow caps
    if (l < 2) {
      ctx.fillStyle = 'rgba(230, 238, 248, 0.75)';
      ctx.beginPath();
      ctx.moveTo(0, baseY + 4);
      for (let x = 0; x <= w; x += 16) {
        ctx.lineTo(x, baseY - Math.abs(Math.sin(x * (0.02 + l * 0.008) + l * 2.1)) * h * (0.16 - l * 0.025) - r() * 6 + 5);
      }
      ctx.lineTo(w, baseY + 4);
      ctx.closePath(); ctx.fill();
    }
  }
  // foreground pines
  ctx.fillStyle = '#0a1410';
  for (let i = 0; i < 14; i++) {
    const x = r() * w, baseY = h * (0.86 + r() * 0.1), s = 10 + r() * 22;
    ctx.beginPath();
    ctx.moveTo(x, baseY - s * 2.2);
    ctx.lineTo(x - s * 0.5, baseY);
    ctx.lineTo(x + s * 0.5, baseY);
    ctx.closePath(); ctx.fill();
  }
  // varnish craquelure & vignette
  const vg = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,6,2,0.5)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(20,12,4,0.14)'; ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    ctx.beginPath();
    let x = r() * w, y = r() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/* ================================================================ PAPER */

export function makeBookPages(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const r = mulberry32(5150);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const age = fbm2(x * 0.01, y * 0.01, 3);
      const fox = smoothstep(0.72, 0.9, fbm2(x * 0.03 + 9, y * 0.03, 2)) * 26;
      const l = 0.9 + 0.1 * age;
      const i = (y * size + x) * 4;
      img.data[i] = clamp(232 * l - fox, 0, 255);
      img.data[i + 1] = clamp(218 * l - fox, 0, 255);
      img.data[i + 2] = clamp(188 * l - fox * 0.6, 0, 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // gutter shadow
  const g = ctx.createLinearGradient(size * 0.46, 0, size * 0.54, 0);
  g.addColorStop(0, 'rgba(60,40,20,0)'); g.addColorStop(0.5, 'rgba(60,40,20,0.35)'); g.addColorStop(1, 'rgba(60,40,20,0)');
  ctx.fillStyle = g; ctx.fillRect(size * 0.46, 0, size * 0.08, size);
  // printed text lines
  ctx.strokeStyle = 'rgba(48, 34, 22, 0.75)';
  for (const side of [0, 1]) {
    const x0 = side === 0 ? size * 0.08 : size * 0.56;
    const x1 = side === 0 ? size * 0.44 : size * 0.92;
    let y = size * 0.1;
    while (y < size * 0.92) {
      const indent = r() < 0.12 ? 14 : 0;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      let x = x0 + indent;
      ctx.moveTo(x, y);
      while (x < x1 - r() * 20) {
        const wlen = 2 + r() * 7;
        ctx.lineTo(x + wlen, y + (r() - 0.5) * 1.6);
        x += wlen + 1.5 + r() * 2;
      }
      ctx.stroke();
      y += 7 + r() * 3;
      if (r() < 0.08) y += 10; // paragraph break
    }
  }
  // drop cap
  ctx.fillStyle = 'rgba(120, 30, 30, 0.85)';
  ctx.font = 'bold 34px Georgia';
  ctx.fillText('L', size * 0.08, size * 0.16);
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function makeLetter(size = 256) {
  const c = makeCanvas(size, size * 1.3);
  const h = size * 1.3;
  const ctx = c.getContext('2d');
  const r = mulberry32(6160);
  ctx.fillStyle = '#e9dcbe';
  ctx.fillRect(0, 0, size, h);
  const img = ctx.getImageData(0, 0, size, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 10;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  // handwriting: slanted wavy lines
  ctx.strokeStyle = 'rgba(36, 28, 60, 0.8)';
  ctx.lineWidth = 1.2;
  let y = h * 0.12;
  while (y < h * 0.88) {
    ctx.beginPath();
    let x = size * 0.1;
    ctx.moveTo(x, y);
    while (x < size * 0.9) {
      const wlen = 3 + r() * 6;
      ctx.quadraticCurveTo(x + wlen * 0.5, y - 2 - r() * 3, x + wlen, y + (r() - 0.5) * 2);
      x += wlen + 2 + r() * 3;
    }
    ctx.stroke();
    y += 9 + r() * 4;
    if (r() < 0.1) y += 12;
  }
  // signature flourish
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(size * 0.55, h * 0.92);
  ctx.bezierCurveTo(size * 0.65, h * 0.86, size * 0.7, h * 0.98, size * 0.85, h * 0.9);
  ctx.stroke();
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/* ================================================================ METALS */

export function makeBrassRoughness(size = 256) {
  const r = mulberry32(2024);
  const c = paintPixels(size, size, (x, y) => {
    const tarnish = fbm2(x * 0.02, y * 0.02, 4);
    let l = 0.30 + 0.22 * tarnish;
    return [l * 255, l * 255, l * 255];
  });
  const ctx = c.getContext('2d');
  // microscopic scratches
  for (let i = 0; i < 340; i++) {
    const x = r() * size, y = r() * size;
    const a = r() * Math.PI * 2, len = 4 + r() * 26;
    const bright = r() < 0.5;
    ctx.strokeStyle = bright ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  return canvasTexture(c, { srgb: false });
}

/* ================================================================ SPRITES */

export function makeSprites() {
  const glow = canvasTexture(radialSprite(128, [
    [0, 'rgba(255, 214, 150, 1)'],
    [0.18, 'rgba(255, 190, 110, 0.55)'],
    [0.5, 'rgba(255, 160, 80, 0.12)'],
    [1, 'rgba(255, 150, 70, 0)'],
  ]), { wrap: false });

  const moonHalo = canvasTexture(radialSprite(256, [
    [0, 'rgba(226, 238, 255, 1)'],
    [0.12, 'rgba(210, 228, 255, 0.9)'],
    [0.22, 'rgba(180, 205, 245, 0.35)'],
    [0.55, 'rgba(150, 180, 230, 0.08)'],
    [1, 'rgba(140, 170, 220, 0)'],
  ]), { wrap: false });

  const flake = canvasTexture(radialSprite(64, [
    [0, 'rgba(255,255,255,1)'],
    [0.4, 'rgba(240,246,255,0.6)'],
    [1, 'rgba(230,240,255,0)'],
  ]), { wrap: false });

  const soft = canvasTexture(radialSprite(128, [
    [0, 'rgba(255,255,255,0.85)'],
    [0.5, 'rgba(255,255,255,0.25)'],
    [1, 'rgba(255,255,255,0)'],
  ]), { wrap: false });

  // candle flame: teardrop
  const fc = makeCanvas(64, 128);
  const fx = fc.getContext('2d');
  const fg = fx.createRadialGradient(32, 86, 2, 32, 80, 46);
  fg.addColorStop(0, 'rgba(255, 255, 236, 1)');
  fg.addColorStop(0.22, 'rgba(255, 232, 160, 0.95)');
  fg.addColorStop(0.5, 'rgba(255, 176, 74, 0.55)');
  fg.addColorStop(1, 'rgba(255, 140, 40, 0)');
  fx.fillStyle = fg;
  fx.beginPath();
  fx.moveTo(32, 6);
  fx.bezierCurveTo(52, 52, 56, 84, 32, 112);
  fx.bezierCurveTo(8, 84, 12, 52, 32, 6);
  fx.fill();
  const flame = canvasTexture(fc, { wrap: false });

  // mist blob: fbm modulated radial
  const mc = makeCanvas(256, 256);
  const mctx = mc.getContext('2d');
  const mimg = mctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const dx = (x - 128) / 128, dy = (y - 128) / 128;
      const d = Math.sqrt(dx * dx + dy * dy);
      const n = fbm2(x * 0.02, y * 0.02, 4) * 0.5 + 0.5;
      const a = clamp((1 - d) * 1.4, 0, 1) * n;
      const i = (y * 256 + x) * 4;
      mimg.data[i] = mimg.data[i + 1] = mimg.data[i + 2] = 255;
      mimg.data[i + 3] = a * 255;
    }
  }
  mctx.putImageData(mimg, 0, 0);
  const mist = canvasTexture(mc, { wrap: false });

  return { glow, moonHalo, flake, soft, flame, mist };
}

/* ================================================================ MISC */

export function makeLeather(size = 256, base = [66, 38, 22]) {
  const c = paintPixels(size, size, (x, y) => {
    const grain = fbm2(x * 0.05, y * 0.05, 4);
    const crease = ridged2(x * 0.012, y * 0.012, 3);
    const l = 0.7 + 0.4 * grain + 0.2 * crease;
    return [base[0] * l, base[1] * l, base[2] * l];
  });
  return canvasTexture(c);
}

export function makeMarble(size = 256) {
  const c = paintPixels(size, size, (x, y) => {
    const v = fbm2(x * 0.008, y * 0.008, 5);
    const vein = Math.pow(Math.abs(Math.sin((x + v * 120) * 0.03)), 14);
    const l = 0.82 + 0.14 * v - vein * 0.35;
    return [226 * l, 222 * l, 214 * l];
  });
  return canvasTexture(c);
}
