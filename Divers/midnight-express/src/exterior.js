import * as THREE from 'three';
import { rand, rng, mulberry32, lerp, clamp, smoothstep, fbm2, ridged2, noise2, paintPixels, canvasTexture, makeCanvas } from './util.js';

export const SPEED = 14;          // m/s — the train's cruising speed
const TREE_WRAP = 1600;
const CABIN_WRAP = 2000;
const LAKE_WRAP = 1600;
const MTN_WRAP = 6000;

const wrapZ = (p, s, W) => ((p - s) % W + W) % W - W / 2;

/* scenery zones along the journey (in tree-layer loop coordinates) */
const ZONES = [
  { start: 0, end: 520, type: 'forest' },
  { start: 520, end: 680, type: 'vista' },
  { start: 680, end: 1120, type: 'forest' },
  { start: 1120, end: 1280, type: 'ravine' },
  { start: 1280, end: 1600, type: 'forest' },
];
function zoneAt(p) {
  p = ((p % TREE_WRAP) + TREE_WRAP) % TREE_WRAP;
  for (const z of ZONES) if (p >= z.start && p < z.end) return z.type;
  return 'forest';
}

/* ------------------------------------------------------------------ */
/*  geometry helpers                                                   */
/* ------------------------------------------------------------------ */

function mergeGeos(geos) {
  const parts = geos.map(g => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  parts.forEach(g => total += g.attributes.position.count);
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, o * 3);
    norm.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

function mergeColored(parts) {
  // parts: [{ geo, color: [r,g,b] }] — merges into one geometry with a color attribute
  const geos = parts.map(p => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
  let total = 0;
  geos.forEach(g => total += g.attributes.position.count);
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = new Float32Array(total * 3);
  let o = 0;
  parts.forEach((p, pi) => {
    const g = geos[pi];
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    norm.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    for (let i = 0; i < n; i++) {
      col[(o + i) * 3] = p.color[0];
      col[(o + i) * 3 + 1] = p.color[1];
      col[(o + i) * 3 + 2] = p.color[2];
    }
    o += n;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function makeTreeGeometry() {
  // one geometry, vertex-coloured: dark foliage tiers + snow-laden caps
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.07, 0.12, 1.4, 6);
  trunk.translate(0, 0.7, 0);
  parts.push({ geo: trunk, color: [0.14, 0.09, 0.06] });
  const layers = [
    { r: 1.18, h: 1.5, y: 1.30 },
    { r: 0.98, h: 1.4, y: 2.10 },
    { r: 0.78, h: 1.3, y: 2.85 },
    { r: 0.58, h: 1.2, y: 3.55 },
    { r: 0.36, h: 1.0, y: 4.15 },
  ];
  const jr = mulberry32(55);
  layers.forEach((c, li) => {
    const g = new THREE.ConeGeometry(c.r, c.h, 11, 2);
    // organic irregularity: jitter the silhouette
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const radial = Math.sqrt(px * px + pz * pz);
      if (radial > 0.01) {
        const j = 0.80 + jr() * 0.40;
        p.setX(i, px * j);
        p.setZ(i, pz * j);
        p.setY(i, py + (jr() - 0.5) * 0.12);
      }
    }
    g.computeVertexNormals();
    g.translate(0, c.y, 0);
    const shade = 0.85 + li * 0.06;
    parts.push({ geo: g, color: [0.045 * shade, 0.115 * shade, 0.075 * shade] });
    // snow resting on the upper branches
    const s = new THREE.ConeGeometry(c.r * 0.86, c.h * 0.34, 9, 1, true);
    const sp = s.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const px = sp.getX(i), pz = sp.getZ(i);
      const radial = Math.sqrt(px * px + pz * pz);
      if (radial > 0.01) {
        const j = 0.85 + jr() * 0.3;
        sp.setX(i, px * j);
        sp.setZ(i, pz * j);
      }
    }
    s.computeVertexNormals();
    s.translate(0, c.y + c.h * 0.36, 0);
    parts.push({ geo: s, color: [0.60, 0.68, 0.80] });
  });
  return mergeColored(parts);
}

function makePoleGeometry() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.07, 0.10, 7.5, 6);
  pole.translate(0, 3.75, 0);
  parts.push(pole);
  const arm = new THREE.BoxGeometry(1.6, 0.09, 0.09);
  arm.translate(0, 7.0, 0);
  parts.push(arm);
  const arm2 = new THREE.BoxGeometry(1.1, 0.07, 0.07);
  arm2.translate(0, 6.55, 0);
  parts.push(arm2);
  for (const x of [-0.7, 0, 0.7]) {
    const ins = new THREE.SphereGeometry(0.05, 6, 5);
    ins.translate(x, 7.08, 0);
    parts.push(ins);
  }
  return mergeGeos(parts);
}

/* tileable mountain range: height is periodic in z with period MTN_WRAP */
function makeRange({ width, height, baseY, seed, segZ = 380, segX = 40, centerX = 0 }) {
  const geo = new THREE.PlaneGeometry(width, MTN_WRAP, segX, segZ);
  geo.rotateX(-Math.PI / 2); // plane in XZ, "width" along x, length along z
  const pos = geo.attributes.position;
  const k = 9.0;
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const ang = z / MTN_WRAP * Math.PI * 2;
    const cx = Math.cos(ang), cz = Math.sin(ang);
    // ridged multifractal sampled on a circle (tileable) crossed with x
    let h = 0, amp = 1, freq = 1, norm = 0;
    for (let o = 0; o < 5; o++) {
      const nx = cx * k * freq + x * 0.018 * freq + seed;
      const nz = cz * k * freq + seed * 0.7;
      const n = 1 - Math.abs(noise2(nx, nz));
      h += amp * n * n;
      norm += amp;
      amp *= 0.5; freq *= 2.05;
    }
    h /= norm;
    h = Math.pow(h, 1.5) * 1.3;
    // sharp alpine peaks: a second high-frequency ridged layer
    const peak = ridged2(cx * 26 + x * 0.05 + seed * 3, cz * 26 + seed, 3);
    h += Math.pow(peak, 2.0) * 0.4;
    const profile = Math.pow(Math.sin((x / width + 0.5) * Math.PI), 2.2);
    const detail = fbm2(x * 0.02 + seed, z * 0.02, 3) * 0.10;
    const y = baseY + (h * 0.85 + detail + 0.12) * height * profile;
    pos.setY(i, y);
    heights[i] = (y - baseY) / height;
  }
  geo.computeVertexNormals();
  // colour by slope, altitude and noise: steep faces bare rock, gentle high
  // faces snow, low gentle foothills darkened by distant forest
  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const rock = [0.11, 0.13, 0.18];
  const forest = [0.022, 0.05, 0.038];
  // baked aerial perspective: blend toward the horizon colour by distance
  // from the track (ranges run parallel to it), stronger near the base so
  // the range meets the fogged valley floor seamlessly. Material fog is
  // disabled — this keeps rock/snow detail readable at night.
  const horizon = new THREE.Color(0x0b1226);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const slope = nrm.getY(i);              // 1 = flat, 0 = vertical
    const alt = heights[i];
    const n1 = fbm2(x * 0.015 + seed, z * 0.015, 3);
    const rockiness = smoothstep(0.78, 0.42, slope + n1 * 0.12);
    const snowLine = 0.22 + 0.14 * n1;
    let snowAmt = smoothstep(snowLine, snowLine + 0.22, alt) * (1 - rockiness);
    snowAmt = clamp(snowAmt + (1 - rockiness) * 0.25 * smoothstep(0.1, 0.3, alt), 0, 1);
    // distant forest carpet on low, gentle foothills
    const forestAmt = (1 - smoothstep(0.04, 0.20, alt))
      * smoothstep(0.55, 0.8, slope)
      * smoothstep(0.35, 0.6, fbm2(x * 0.03 + seed * 2, z * 0.03, 3) + 0.5);
    let r = lerp(rock[0], 0.62 + 0.16 * n1, snowAmt);
    let g = lerp(rock[1], 0.69 + 0.15 * n1, snowAmt);
    let b = lerp(rock[2], 0.82 + 0.12 * n1, snowAmt);
    r = lerp(r, forest[0], forestAmt * 0.85);
    g = lerp(g, forest[1], forestAmt * 0.85);
    b = lerp(b, forest[2], forestAmt * 0.85);
    // moonlit tops catch a little more light
    const moonBoost = 1 + 0.18 * smoothstep(0.3, 0.9, alt);
    r *= moonBoost; g *= moonBoost; b *= moonBoost;
    // baked aerial perspective
    const dist = Math.abs(centerX + x);
    const blend = clamp((dist - 60) / 1400 + (1 - smoothstep(0.0, 0.25, alt)) * 0.35, 0, 0.92);
    r = lerp(r, horizon.r, blend);
    g = lerp(g, horizon.g, blend);
    b = lerp(b, horizon.b, blend);
    colors[i * 3] = r; colors[i * 3 + 1] = g; colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/* ------------------------------------------------------------------ */
/*  textures                                                           */
/* ------------------------------------------------------------------ */

function makeSnowTexture(size = 512) {
  const r = mulberry32(808);
  const c = paintPixels(size, size, (x, y) => {
    const drift = fbm2(x * 0.006, y * 0.006, 4);
    const fine = noise2(x * 0.4, y * 0.4);
    const sparkle = r() < 0.004 ? 1 : 0;
    const l = 0.86 + 0.16 * drift + 0.05 * fine + sparkle * 0.5;
    return [
      clamp(196 * l + sparkle * 60, 0, 255),
      clamp(210 * l + sparkle * 45, 0, 255),
      clamp(232 * l + sparkle * 23, 0, 255),
    ];
  });
  return canvasTexture(c);
}

function makeStoneTexture(size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const r = mulberry32(4242);
  const courseH = 42;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const course = Math.floor(y / courseH);
      const offset = (course % 2) * 64;
      const blockW = 128;
      const bx = (x + offset) % blockW;
      const by = y % courseH;
      const mortar = (bx < 3 || by < 3) ? 0.55 : 1.0;
      const blockTone = 0.85 + 0.3 * noise2(course * 7.3, Math.floor((x + offset) / blockW) * 3.1);
      const mott = fbm2(x * 0.03, y * 0.03, 3);
      const l = mortar * blockTone * (0.8 + 0.3 * mott);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(118 * l, 0, 255);
      img.data[i + 1] = clamp(126 * l, 0, 255);
      img.data[i + 2] = clamp(142 * l, 0, 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // snow dusting on block tops
  ctx.fillStyle = 'rgba(226, 236, 248, 0.5)';
  for (let y = 0; y < size; y += courseH) {
    for (let x = 0; x < size; x += 4) {
      if (r() < 0.7) ctx.fillRect(x, y + 3, 4, 2 + r() * 3);
    }
  }
  return canvasTexture(c);
}

function makeIceTextures(size = 512) {
  const r = mulberry32(9182);
  // colour map: deep ice with cracks and wind-blown snow patches
  const c = paintPixels(size, size, (x, y) => {
    const deep = fbm2(x * 0.008, y * 0.008, 4);
    const patch = smoothstep(0.55, 0.75, fbm2(x * 0.012 + 31, y * 0.012, 4));
    const l = 0.75 + 0.35 * deep;
    // ice blue darkens in the deep middle, snow patches whiten
    let rr = 46 * l, gg = 62 * l, bb = 84 * l;
    rr = lerp(rr, 150, patch); gg = lerp(gg, 162, patch); bb = lerp(bb, 180, patch);
    return [clamp(rr, 0, 255), clamp(gg, 0, 255), clamp(bb, 0, 255)];
  });
  const ctx = c.getContext('2d');
  // cracks: branching white fractures
  ctx.lineCap = 'round';
  const crack = (x, y, ang, len, depth, width) => {
    if (depth <= 0 || len < 3) return;
    const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
    ctx.strokeStyle = `rgba(190, 214, 238, ${0.10 + depth * 0.05})`;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      crack(nx, ny, ang + (r() - 0.5) * 1.3, len * (0.5 + r() * 0.4), depth - 1, Math.max(0.5, width * 0.6));
    }
  };
  for (let i = 0; i < 26; i++) {
    crack(r() * size, r() * size, r() * Math.PI * 2, 20 + r() * 50, 5, 1.6);
  }
  // roughness map: clear ice smooth, cracks & snow rough
  const rc = paintPixels(size, size, (x, y) => {
    const patch = smoothstep(0.55, 0.75, fbm2(x * 0.012 + 31, y * 0.012, 4));
    const l = lerp(0.06, 0.85, patch) + 0.05 * fbm2(x * 0.05, y * 0.05, 2);
    const v = clamp(l, 0, 1) * 255;
    return [v, v, v];
  });
  const rctx = rc.getContext('2d');
  rctx.lineCap = 'round';
  const r2 = mulberry32(9182);
  const crackR = (x, y, ang, len, depth, width) => {
    if (depth <= 0 || len < 3) return;
    const nx = x + Math.cos(ang) * len, ny = y + Math.sin(ang) * len;
    rctx.strokeStyle = 'rgba(160, 160, 160, 0.5)';
    rctx.lineWidth = width;
    rctx.beginPath(); rctx.moveTo(x, y); rctx.lineTo(nx, ny); rctx.stroke();
    const n = 1 + Math.floor(r2() * 3);
    for (let i = 0; i < n; i++) {
      crackR(nx, ny, ang + (r2() - 0.5) * 1.3, len * (0.5 + r2() * 0.4), depth - 1, Math.max(0.5, width * 0.6));
    }
  };
  for (let i = 0; i < 26; i++) {
    crackR(r2() * size, r2() * size, r2() * Math.PI * 2, 20 + r2() * 50, 5, 1.6);
  }
  const map = canvasTexture(c);
  const rough = canvasTexture(rc, { srgb: false });
  return { map, rough };
}

/* view-dependent sparkle for snow materials: micro-facet glints that
   twinkle as the camera moves, fogged with distance */
function addSnowSparkle(mat, strength = 0.55) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSparklePos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSparklePos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSparklePos;
        float sparkleHash(vec2 p){
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }`)
      .replace('#include <fog_fragment>', `
        {
          vec2 cell = floor(vSparklePos.xz * 24.0 + vSparklePos.y * 7.0);
          float h = sparkleHash(cell);
          float facing = pow(max(dot(normalize(vViewPosition), normal), 0.0), 6.0);
          float glint = step(0.972, h) * facing;
          gl_FragColor.rgb += vec3(0.65, 0.78, 1.0) * glint * ${strength.toFixed(2)};
        }
        #include <fog_fragment>`);
  };
  mat.customProgramCacheKey = () => 'snowsparkle' + strength;
}

/* ------------------------------------------------------------------ */
/*  sky                                                                */
/* ------------------------------------------------------------------ */

function makeSky(moonDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uMoonDir: { value: moonDir.clone() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p;
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uMoonDir;

      float hash13(vec3 p){
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float vnoise(vec3 p){
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash13(i);
        float n100 = hash13(i + vec3(1,0,0));
        float n010 = hash13(i + vec3(0,1,0));
        float n110 = hash13(i + vec3(1,1,0));
        float n001 = hash13(i + vec3(0,0,1));
        float n101 = hash13(i + vec3(1,0,1));
        float n011 = hash13(i + vec3(0,1,1));
        float n111 = hash13(i + vec3(1,1,1));
        return mix(
          mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
          mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
          f.z);
      }
      float fbm(vec3 p){
        float s = 0.0, a = 1.0, n = 0.0;
        for (int i = 0; i < 5; i++){
          s += a * vnoise(p);
          n += a;
          a *= 0.5;
          p *= 2.03;
        }
        return s / n;
      }

      void main(){
        vec3 d = normalize(vDir);
        float el = d.y;
        float az = atan(d.x, -d.z);

        // base gradient
        vec3 zenith = vec3(0.004, 0.008, 0.028);
        vec3 mid = vec3(0.010, 0.022, 0.055);
        vec3 horizon = vec3(0.025, 0.045, 0.085);
        vec3 sky = mix(horizon, mid, smoothstep(-0.05, 0.35, el));
        sky = mix(sky, zenith, smoothstep(0.3, 0.9, el));

        // stars
        vec3 sp = d * 260.0;
        vec3 id = floor(sp);
        vec3 f = fract(sp) - 0.5;
        float h = hash13(id);
        float star = step(0.9955, h) * smoothstep(0.4, 0.0, length(f));
        star *= 0.3 + 0.7 * hash13(id + 3.0);
        float tw = 0.7 + 0.3 * sin(uTime * 1.6 + h * 400.0);
        vec3 starCol = mix(vec3(0.8, 0.88, 1.0), vec3(1.0, 0.9, 0.75), hash13(id + 7.0));
        sky += starCol * star * tw * smoothstep(0.0, 0.2, el) * 2.2;

        // faint milky way band
        float gal = exp(-pow(dot(d, normalize(vec3(0.3, 0.25, 0.9))) * 3.5, 2.0));
        sky += vec3(0.05, 0.06, 0.10) * gal * fbm(d * 9.0) * smoothstep(0.0, 0.3, el);

        // aurora borealis — distinct curtains, not a sky-wide wash
        vec3 auroraDir = normalize(vec3(0.45, 0.0, -1.0));
        float dirMask = smoothstep(0.15, 0.8, dot(normalize(vec3(d.x, 0.0, d.z)), auroraDir));
        float a1 = fbm(vec3(az * 2.2 + uTime * 0.015, el * 1.1 - uTime * 0.03, uTime * 0.02));
        float rays = fbm(vec3(az * 26.0 + a1 * 4.0, el * 1.1 + uTime * 0.02, uTime * 0.03));
        rays += 0.45 * fbm(vec3(az * 52.0 + a1 * 6.0, el * 2.0 - uTime * 0.015, 9.0 + uTime * 0.04));
        float curtain = smoothstep(0.62, 0.88, rays * 0.72) * smoothstep(0.42, 0.68, a1);
        float altMask = smoothstep(0.06, 0.20, el) * smoothstep(0.62, 0.30, el);
        vec3 auroraCol = mix(vec3(0.04, 0.62, 0.36), vec3(0.08, 0.95, 0.30), smoothstep(0.10, 0.32, el));
        auroraCol = mix(auroraCol, vec3(0.30, 0.16, 0.50), smoothstep(0.30, 0.55, el) * 0.8);
        auroraCol *= 0.85 + 0.3 * sin(el * 34.0 + a1 * 8.0);
        float aurora = curtain * altMask * dirMask;
        // slow brightness billows travelling along the curtain
        aurora *= 0.72 + 0.5 * fbm(vec3(az * 4.0 - uTime * 0.02, el * 2.5, 3.0 + uTime * 0.03));
        sky += auroraCol * aurora * 1.15;
        // second, higher veil
        float a2 = fbm(vec3(az * 3.5 - uTime * 0.01, el * 1.8 + uTime * 0.02, 4.0 + uTime * 0.015));
        float veil = smoothstep(0.62, 0.85, a2) * smoothstep(0.28, 0.48, el) * smoothstep(0.85, 0.55, el) * dirMask;
        sky += vec3(0.06, 0.28, 0.24) * veil * 0.22;
        // faint green airglow low on the aurora horizon
        sky += vec3(0.015, 0.06, 0.045) * dirMask * exp(-pow((el - 0.08) * 7.0, 2.0));

        // drifting clouds, veiling the moon
        float cl = fbm(vec3(d.x * 3.5 + uTime * 0.006, d.y * 5.0, d.z * 3.5 + uTime * 0.004));
        float cloudBand = smoothstep(0.48, 0.72, cl) * smoothstep(0.55, 0.12, el) * smoothstep(-0.08, 0.06, el);
        sky = mix(sky, vec3(0.045, 0.06, 0.10), cloudBand * 0.75);
        float moonCloud = fbm(uMoonDir * 4.0 + vec3(uTime * 0.006, 0.0, uTime * 0.004));
        float moonVis = 1.0 - smoothstep(0.45, 0.7, moonCloud) * 0.85;

        // moon
        float md = dot(d, uMoonDir);
        float disc = smoothstep(0.9996, 0.99985, md);
        float maria = fbm(d * 90.0);
        vec3 moonCol = vec3(0.82, 0.88, 1.0) * (0.8 + 0.35 * maria);
        float halo = pow(max(md, 0.0), 900.0) * 1.1 + pow(max(md, 0.0), 80.0) * 0.22 + pow(max(md, 0.0), 10.0) * 0.05;
        sky += moonCol * disc * 6.0 * moonVis;
        sky += vec3(0.55, 0.70, 1.0) * halo * moonVis;

        // subtle horizon airglow
        sky += vec3(0.02, 0.05, 0.07) * exp(-pow(el * 9.0, 2.0));

        gl_FragColor = vec4(sky, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 32), mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  snowfall (GPU-animated points)                                     */
/* ------------------------------------------------------------------ */

function makeSnowfall(count, box, sizeRange, opacity, sprite, speedVar) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const spd = new Float32Array(count);
  const siz = new Float32Array(count);
  const pha = new Float32Array(count);
  const r = mulberry32(count * 7 + 13);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (r() - 0.5) * box.x;
    pos[i * 3 + 1] = (r() - 0.5) * box.y;
    pos[i * 3 + 2] = (r() - 0.5) * box.z;
    spd[i] = r() * speedVar;
    siz[i] = lerp(sizeRange[0], sizeRange[1], r());
    pha[i] = r() * Math.PI * 2;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(pha, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uBox: { value: box.clone() },
      uTex: { value: sprite },
      uOpacity: { value: opacity },
      uScale: { value: 600 },
      uSpeed: { value: SPEED },
    },
    vertexShader: `
      attribute float aSpeed;
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform vec3 uCamPos;
      uniform vec3 uBox;
      uniform float uScale;
      uniform float uSpeed;
      varying float vAlpha;
      void main(){
        vec3 p = position;
        p.z = mod(p.z + uTime * (uSpeed + aSpeed), uBox.z) - uBox.z * 0.5;
        p.y = mod(p.y - uTime * (0.5 + aSpeed * 0.15), uBox.y) - uBox.y * 0.5;
        p.x += sin(uTime * 0.4 + aPhase) * 0.7 + sin(uTime * 0.11 + aPhase * 2.0) * 1.4;
        vec3 world = uCamPos + p;
        vec4 mv = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 64.0);
        vAlpha = smoothstep(0.4, 2.5, -mv.z) * (1.0 - smoothstep(uBox.z * 0.32, uBox.z * 0.5, abs(p.z)));
        // never snow inside the carriage (the train sits at the world origin)
        if (abs(world.x) < 1.9 && abs(world.z) < 9.4 && world.y > -0.5 && world.y < 3.4) {
          vAlpha = 0.0;
        }
      }`,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform float uOpacity;
      varying float vAlpha;
      void main(){
        vec4 t = texture2D(uTex, gl_PointCoord);
        gl_FragColor = vec4(vec3(0.82, 0.88, 1.0), t.a * vAlpha * uOpacity);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  return points;
}

/* ------------------------------------------------------------------ */
/*  main builder                                                       */
/* ------------------------------------------------------------------ */

export function buildExterior(M, envMaps, sprites) {
  const group = new THREE.Group();
  const r = mulberry32(977);
  const moonDir = new THREE.Vector3(0.75, 0.42, -0.35).normalize();
  const extEnv = envMaps.exterior;

  /* ---- materials ---- */
  const snowTex = makeSnowTexture(512);
  const snowGroundMat = new THREE.MeshStandardMaterial({
    color: 0x7e91b2, map: snowTex, roughness: 0.93, metalness: 0.0,
    envMap: extEnv, envMapIntensity: 0.3,
  });
  const embankmentTex = snowTex.clone();
  embankmentTex.needsUpdate = true;
  embankmentTex.repeat.set(3, 3);
  const embankmentMat = new THREE.MeshStandardMaterial({
    color: 0x8a9cba, map: embankmentTex, roughness: 0.92, metalness: 0.0,
    envMap: extEnv, envMapIntensity: 0.28, vertexColors: true,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0x122e20, roughness: 0.9, metalness: 0, flatShading: true,
    envMap: extEnv, envMapIntensity: 0.18,
  });
  const treeSnowMat = new THREE.MeshStandardMaterial({
    color: 0x9aacc8, roughness: 0.85, metalness: 0, flatShading: true,
    envMap: extEnv, envMapIntensity: 0.25,
  });
  const mountainMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true,
    envMap: extEnv, envMapIntensity: 0.22, fog: false,
  });
  const ice = makeIceTextures(512);
  ice.map.repeat.set(2, 3);
  ice.rough.repeat.set(2, 3);
  const lakeMat = new THREE.MeshStandardMaterial({
    map: ice.map, roughnessMap: ice.rough,
    color: 0xffffff, metalness: 1.0, roughness: 1.0,
    envMap: extEnv, envMapIntensity: 2.2,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: makeStoneTexture(512), color: 0x9aa4b5, roughness: 0.9, metalness: 0.0,
    envMap: extEnv, envMapIntensity: 0.25,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1a130d, roughness: 0.95 });
  const cabinWoodMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.9 });
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb45e).multiplyScalar(3.0) });
  const ravineDarkMat = new THREE.MeshBasicMaterial({
    map: sprites.mist, color: 0x02040a, transparent: true, opacity: 0.85, depthWrite: false,
  });

  // micro-facet glints on the snow surfaces
  addSnowSparkle(snowGroundMat, 0.5);
  addSnowSparkle(embankmentMat, 0.65);
  addSnowSparkle(treeSnowMat, 0.4);

  /* ---- sky ---- */
  const sky = makeSky(moonDir);
  group.add(sky);

  /* ---- moon light (shared with interior through window holes) ---- */
  const moonLight = new THREE.DirectionalLight(0xa8bcff, 1.0);
  moonLight.position.copy(moonDir).multiplyScalar(80);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(2048, 2048);
  moonLight.shadow.camera.left = -13;
  moonLight.shadow.camera.right = 13;
  moonLight.shadow.camera.top = 13;
  moonLight.shadow.camera.bottom = -13;
  moonLight.shadow.camera.near = 30;
  moonLight.shadow.camera.far = 140;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.03;
  moonLight.shadow.radius = 4;
  group.add(moonLight);
  group.add(moonLight.target);

  const hemi = new THREE.HemisphereLight(0x2c3c60, 0x0b1018, 0.22);
  group.add(hemi);

  /* ---- valley floor ---- */
  const floorTex = snowTex.clone();
  floorTex.needsUpdate = true;
  floorTex.repeat.set(50, 50);
  const floorMat = snowGroundMat.clone();
  floorMat.map = floorTex;
  const valleyFloor = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), floorMat);
  valleyFloor.rotation.x = -Math.PI / 2;
  valleyFloor.position.y = -42;
  valleyFloor.receiveShadow = false;
  group.add(valleyFloor);

  /* ---- mountain ranges (tileable, leapfrog scroll) ---- */
  const ranges = [];
  const rangeDefs = [
    { x: 330, width: 520, height: 130, baseY: -46, seed: 3.1, segZ: 520, segX: 36 },
    { x: -330, width: 520, height: 150, baseY: -46, seed: 8.7, segZ: 520, segX: 36 },
    { x: 780, width: 900, height: 300, baseY: -52, seed: 15.2, segZ: 320, segX: 24 },
    { x: -780, width: 900, height: 340, baseY: -52, seed: 21.9, segZ: 320, segX: 24 },
  ];
  for (const def of rangeDefs) {
    const geo = makeRange({ ...def, centerX: def.x });
    for (let copy = 0; copy < 2; copy++) {
      const m = new THREE.Mesh(geo, mountainMat);
      m.position.x = def.x;
      m.userData.copy = copy;
      group.add(m);
      ranges.push(m);
    }
  }

  /* ---- forests (instanced, scrolling) ---- */
  const treeGeo = makeTreeGeometry();
  const treeMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, metalness: 0, flatShading: true,
    envMap: extEnv, envMapIntensity: 0.2,
  });
  const TREES = 1200;
  const treeMesh = new THREE.InstancedMesh(treeGeo, treeMat, TREES);
  treeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const trees = [];
  {
    let i = 0;
    let guard = 0;
    while (i < TREES && guard < TREES * 20) {
      guard++;
      const p = r() * TREE_WRAP;
      const zone = zoneAt(p);
      const side = r() < 0.5 ? 1 : -1;
      let x, scale;
      if (zone === 'forest') {
        const band = r();
        x = band < 0.55 ? 6 + r() * 16 : band < 0.85 ? 22 + r() * 30 : 52 + r() * 70;
        scale = 0.75 + r() * 0.9;
        if (r() < 0.12) { guard++; continue; } // clearings
      } else if (zone === 'vista') {
        if (r() < 0.72) continue;
        x = 42 + r() * 90;
        scale = 0.7 + r() * 0.7;
      } else { // ravine
        if (r() < 0.8) continue;
        x = 30 + r() * 90;
        scale = 0.7 + r() * 0.6;
      }
      trees.push({
        x: side * x,
        p,
        scale,
        rot: r() * Math.PI * 2,
        y: -1.9 - r() * 0.4,
        tint: 0.85 + r() * 0.3,
      });
      i++;
    }
  }
  treeMesh.count = trees.length;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  trees.forEach((t, i) => {
    col.setRGB(t.tint * 0.95, t.tint, t.tint * 0.97);
    treeMesh.setColorAt(i, col);
  });
  group.add(treeMesh);

  /* ---- telegraph poles ---- */
  const poleGeo = makePoleGeometry();
  const poleData = [];
  for (let p = 0; p < TREE_WRAP; p += 42) {
    for (const side of [1, -1]) {
      poleData.push({ p: p + r() * 4, x: side * (4.6 + r() * 0.4), rot: r() * 0.1 });
    }
  }
  const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, poleData.length);
  poleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(poleMesh);

  /* ---- near embankment segments ---- */
  const embGeo = new THREE.PlaneGeometry(44, 42, 14, 14);
  embGeo.rotateX(-Math.PI / 2);
  {
    // wind-blown drifts, with baked shading: crests brighter, hollows blue
    const p = embGeo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const h = fbm2(x * 0.12, z * 0.12, 3) * 0.22 + fbm2(x * 0.03 + 7, z * 0.03, 2) * 0.3;
      p.setY(i, h);
      const shade = 0.82 + 0.30 * smoothstep(-0.15, 0.35, h) + 0.06 * fbm2(x * 0.4, z * 0.4, 2);
      colors[i * 3] = shade * 0.92;
      colors[i * 3 + 1] = shade * 0.97;
      colors[i * 3 + 2] = shade * 1.08;
    }
    embGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    embGeo.computeVertexNormals();
  }
  const embData = [];
  for (let p = 0; p < TREE_WRAP; p += 40) {
    for (const side of [1, -1]) {
      embData.push({ p, x: side * (2.2 + 22), hidden: zoneAt(p + 20) === 'ravine' });
    }
  }
  const embMesh = new THREE.InstancedMesh(embGeo, embankmentMat, embData.length);
  embMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  embMesh.receiveShadow = false;
  group.add(embMesh);

  /* ---- frozen lakes ---- */
  const lakes = [];
  const lakeDefs = [
    { p: 600, x: 170, w: 260, l: 520 },
    { p: 1480, x: -190, w: 300, l: 560 },
    { p: 60, x: -160, w: 220, l: 420 },
  ];
  for (const def of lakeDefs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.l), lakeMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(def.x, -41.3, 0);
    m.userData.p = def.p;
    group.add(m);
    lakes.push(m);
    // snowy shore rim
    const rim = new THREE.Mesh(new THREE.PlaneGeometry(def.w + 26, def.l + 26), snowGroundMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(def.x, -41.8, 0);
    rim.userData.p = def.p;
    rim.userData.isRim = true;
    group.add(rim);
    lakes.push(rim);
  }

  /* ---- mist banks ---- */
  const mists = [];
  const mistMat = new THREE.SpriteMaterial({
    map: sprites.mist, color: 0x8fa8c8, transparent: true,
    opacity: 0.14, depthWrite: false, fog: true,
  });
  for (let i = 0; i < 34; i++) {
    const s = new THREE.Sprite(mistMat.clone());
    const p = r() * TREE_WRAP;
    s.userData = {
      p,
      x: (r() - 0.5) * 560,
      y: -40 + r() * 16,
      scale: 90 + r() * 160,
      drift: r() * Math.PI * 2,
      baseOpacity: 0.06 + r() * 0.12,
    };
    s.material.opacity = s.userData.baseOpacity;
    s.scale.set(s.userData.scale, s.userData.scale * 0.45, 1);
    group.add(s);
    mists.push(s);
  }
  // dense cold mist inside the ravine
  const ravineMists = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(mistMat.clone());
    s.material.color.set(0x5a6a88);
    s.userData = {
      p: 1120 + r() * 160,
      x: (r() - 0.5) * 60,
      y: -30 + r() * 22,
      scale: 50 + r() * 70,
      drift: r() * Math.PI * 2,
      baseOpacity: 0.16 + r() * 0.14,
    };
    s.material.opacity = s.userData.baseOpacity;
    s.scale.set(s.userData.scale, s.userData.scale * 0.5, 1);
    group.add(s);
    ravineMists.push(s);
  }
  // darkness below the viaduct
  const ravineDark = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(ravineDarkMat.clone());
    s.userData = { p: 1140 + r() * 120, x: (r() - 0.5) * 30, y: -38 - r() * 6, scale: 70 + r() * 50 };
    s.scale.set(s.userData.scale, s.userData.scale * 0.6, 1);
    group.add(s);
    ravineDark.push(s);
  }

  /* ---- distant cabins ---- */
  const cabins = [];
  function makeCabin() {
    const g = new THREE.Group();
    const w = 4.5 + r() * 2, h = 2.6 + r() * 0.8, d = 5 + r() * 2;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cabinWoodMat);
    base.position.y = h / 2;
    g.add(base);
    // gable roof
    const roofGeo = new THREE.CylinderGeometry(0.01, w * 0.78, 1.6, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.scale(1, 1, d / w * 1.06);
    const roof = new THREE.Mesh(roofGeo, treeSnowMat);
    roof.position.y = h + 0.8;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    // chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.5), stoneMat);
    chim.position.set(w * 0.25, h + 1.2, 0);
    g.add(chim);
    // warm windows
    const nWin = 2 + Math.floor(r() * 2);
    for (let i = 0; i < nWin; i++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.7), windowGlowMat);
      win.position.set(-w / 2 + 0.9 + i * 1.5, h * 0.55, d / 2 + 0.01);
      g.add(win);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sprites.glow, color: 0xffb45e, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5,
      }));
      glow.position.copy(win.position);
      glow.scale.set(2.6, 2.6, 1);
      g.add(glow);
    }
    // side window
    const win2 = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.65), windowGlowMat);
    win2.position.set(w / 2 + 0.01, h * 0.55, 0);
    win2.rotation.y = Math.PI / 2;
    g.add(win2);
    return g;
  }
  for (let i = 0; i < 9; i++) {
    const c = makeCabin();
    const side = r() < 0.5 ? 1 : -1;
    c.userData = {
      p: r() * CABIN_WRAP,
      x: side * (95 + r() * 130),
      y: -42 + (r() < 0.3 ? 6 + r() * 8 : 0),
      rot: r() * Math.PI * 2,
      scale: 0.9 + r() * 0.8,
    };
    c.position.y = c.userData.y;
    c.scale.setScalar(c.userData.scale);
    c.rotation.y = c.userData.rot;
    // snow mound under hillside cabins
    if (c.userData.y > -41) {
      const mound = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 10), snowGroundMat);
      mound.scale.set(1.4, 0.35, 1.2);
      mound.position.y = -42.5 - c.userData.y + 2.2;
      c.add(mound);
    }
    group.add(c);
    cabins.push(c);
  }

  /* ---- viaduct ---- */
  const viaduct = new THREE.Group();
  {
    const VL = 170;
    // deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.5, VL), stoneMat);
    deck.position.y = -1.45;
    viaduct.add(deck);
    // parapets
    for (const s of [-1, 1]) {
      const par = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, VL), stoneMat);
      par.position.set(s * 2.75, -0.55, 0);
      viaduct.add(par);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, VL), treeSnowMat);
      cap.position.set(s * 2.75, 0.22, 0);
      viaduct.add(cap);
    }
    // piers & arches
    for (let z = -VL / 2 + 6; z <= VL / 2 - 6; z += 12) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 11, 1.9), stoneMat);
      pier.position.set(0, -7.2, z);
      viaduct.add(pier);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.42, 8, 20, Math.PI), stoneMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(0, -5.4, z + 6);
      viaduct.add(arch);
      // snow on pier tops
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 2.1), treeSnowMat);
      cap.position.set(0, -1.65, z);
      viaduct.add(cap);
    }
    viaduct.userData.p = 1200;
    group.add(viaduct);
  }

  /* ---- snowfall ---- */
  const snowNear = makeSnowfall(1100, new THREE.Vector3(26, 14, 44), [0.012, 0.035], 0.9, sprites.flake, 4.0);
  const snowFar = makeSnowfall(1700, new THREE.Vector3(110, 34, 170), [0.02, 0.06], 0.4, sprites.flake, 2.0);
  group.add(snowNear);
  group.add(snowFar);

  /* ---- update ---- */
  function update(t, dt, camera) {
    const s = t * SPEED;

    sky.position.copy(camera.position);
    sky.material.uniforms.uTime.value = t;

    // mountains: leapfrog two copies
    const mOff = ((s % MTN_WRAP) + MTN_WRAP) % MTN_WRAP;
    for (const m of ranges) {
      m.position.z = m.userData.copy === 0 ? mOff - MTN_WRAP : mOff;
    }

    // trees
    for (let i = 0; i < trees.length; i++) {
      const tr = trees[i];
      const z = wrapZ(tr.p, s, TREE_WRAP);
      dummy.position.set(tr.x, tr.y, z);
      dummy.rotation.set(0, tr.rot, 0);
      dummy.scale.setScalar(tr.scale);
      dummy.updateMatrix();
      treeMesh.setMatrixAt(i, dummy.matrix);
    }
    treeMesh.instanceMatrix.needsUpdate = true;

    // poles
    for (let i = 0; i < poleData.length; i++) {
      const pd = poleData[i];
      const z = wrapZ(pd.p, s, TREE_WRAP);
      dummy.position.set(pd.x, -1.9, z);
      dummy.rotation.set(0, pd.rot, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);
    }
    poleMesh.instanceMatrix.needsUpdate = true;

    // embankment
    for (let i = 0; i < embData.length; i++) {
      const ed = embData[i];
      const z = wrapZ(ed.p, s, TREE_WRAP);
      dummy.position.set(ed.x, -1.92, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(ed.hidden ? 0.0001 : 1);
      dummy.updateMatrix();
      embMesh.setMatrixAt(i, dummy.matrix);
    }
    embMesh.instanceMatrix.needsUpdate = true;

    // lakes
    for (const l of lakes) {
      l.position.z = wrapZ(l.userData.p, s, LAKE_WRAP);
    }

    // mist
    for (const m of mists) {
      const u = m.userData;
      m.position.set(
        u.x + Math.sin(t * 0.05 + u.drift) * 14,
        u.y + Math.sin(t * 0.08 + u.drift * 2) * 1.5,
        wrapZ(u.p, s, TREE_WRAP)
      );
      m.material.opacity = u.baseOpacity * (0.8 + 0.2 * Math.sin(t * 0.11 + u.drift));
    }
    for (const m of ravineMists) {
      const u = m.userData;
      m.position.set(
        u.x + Math.sin(t * 0.07 + u.drift) * 6,
        u.y + Math.sin(t * 0.1 + u.drift * 2) * 2,
        wrapZ(u.p, s, TREE_WRAP)
      );
    }
    for (const m of ravineDark) {
      m.position.z = wrapZ(m.userData.p, s, TREE_WRAP);
    }

    // cabins
    for (const c of cabins) {
      c.position.z = wrapZ(c.userData.p, s, CABIN_WRAP);
    }

    // viaduct
    viaduct.position.z = wrapZ(viaduct.userData.p, s, TREE_WRAP);

    // valley floor texture scroll
    floorTex.offset.y = (s / 180) % 1;

    // snowfall
    for (const snow of [snowNear, snowFar]) {
      snow.material.uniforms.uTime.value = t;
      snow.material.uniforms.uCamPos.value.copy(camera.position);
    }

    // moonlight shimmer through the passing forest
    moonLight.intensity = 0.9 + 0.4 * Math.pow(Math.max(0, Math.sin(t * 0.83) * Math.sin(t * 0.31 + 1.7)), 2);
  }

  function setSnowScale(pixelScale) {
    snowNear.material.uniforms.uScale.value = pixelScale;
    snowFar.material.uniforms.uScale.value = pixelScale;
  }

  return { group, update, sky, moonDir, moonLight, setSnowScale, SPEED };
}
