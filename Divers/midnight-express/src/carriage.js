import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rand, rng, mulberry32, pick, lerp, clamp, radialSprite, makeCanvas, canvasTexture } from './util.js';

/* ------------------------------------------------------------------ */
/*  small construction helpers                                         */
/* ------------------------------------------------------------------ */

function box(w, h, d, mat, x = 0, y = 0, z = 0, parent, opts = {}) {
  const geo = opts.round
    ? new RoundedBoxGeometry(w, h, d, opts.seg || 3, opts.radius || Math.min(w, h, d) * 0.2)
    : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

function cyl(rt, rb, h, mat, x = 0, y = 0, z = 0, parent, opts = {}) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, opts.seg || 20, 1, opts.open || false);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

function sphere(r, mat, x = 0, y = 0, z = 0, parent, opts = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, opts.seg || 16, opts.seg || 12), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

function lathe(profile, mat, x = 0, y = 0, z = 0, parent, seg = 28) {
  const pts = profile.map(([px, py]) => new THREE.Vector2(px, py));
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  if (parent) parent.add(m);
  return m;
}

function tube(points, radius, mat, parent, seg = 32) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, 8, false), mat);
  m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}

function glowSprite(mat, x, y, z, scale, parent, opacity = 1) {
  const s = new THREE.Sprite(mat.clone());
  s.material.opacity = opacity;
  s.position.set(x, y, z);
  s.scale.set(scale, scale, 1);
  parent.add(s);
  return s;
}

/* draped tablecloth: top grid + four folding skirts */
function makeTablecloth(w, topY, drop, mat) {
  const pos = [], uv = [], idx = [];
  const N = 14, M = 8;
  const half = w / 2;
  let vi = 0;
  const push = (x, y, z, u, v) => { pos.push(x, y, z); uv.push(u, v); return vi++; };
  // top
  const topStart = vi;
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const u = i / N, v = j / N;
      const x = (u - 0.5) * w, z = (v - 0.5) * w;
      const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
      const sag = -0.012 * Math.pow(edge, 3);
      push(x, topY + sag, z, u, v);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = topStart + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // skirts
  const sides = [
    { dx: 1, dz: 0 }, { dx: -1, dz: 0 }, { dx: 0, dz: 1 }, { dx: 0, dz: -1 },
  ];
  for (const s of sides) {
    const start = vi;
    for (let j = 0; j <= M; j++) {
      const v = j / M;
      const y = topY - v * drop;
      const flare = 1 + v * 0.06;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const along = (u - 0.5) * w * flare;
        const fold = Math.sin(u * Math.PI * 7 + s.dx * 2.1 + s.dz * 1.3) * 0.016 * (0.25 + v * 0.75)
                   + Math.sin(u * Math.PI * 13 + 1.7) * 0.006 * v;
        const out = half * flare + fold + v * 0.012;
        const x = s.dx !== 0 ? s.dx * out : along;
        const z = s.dz !== 0 ? s.dz * out : along;
        push(x, y + Math.sin(u * Math.PI * 7) * 0.004 * v, z, u, v);
      }
    }
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const a = start + j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
        if (s.dx + s.dz > 0) idx.push(a, b, c, b, d, c);
        else idx.push(a, c, b, b, c, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/* velvet curtain with folds, tieback gather and sway-ready base positions */
function makeCurtain(w, h, mat, folds = 5) {
  const geo = new THREE.PlaneGeometry(w, h, 28, 10);
  const p = geo.attributes.position;
  const base = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const u = x / w + 0.5;
    const v = y / h + 0.5; // 1 = top
    const gather = 1 - 0.52 * Math.exp(-Math.pow((v - 0.42) / 0.16, 2));
    const flare = 1 + 0.10 * Math.pow(1 - v, 2);
    const nx = x * gather * flare;
    const fold = Math.sin(u * Math.PI * 2 * folds) * 0.028 * (0.35 + 0.65 * (1 - v))
               + Math.sin(u * Math.PI * 2 * folds * 2.3 + 1.2) * 0.008;
    const z = fold * (0.4 + 0.6 * (1 - v));
    p.setXYZ(i, nx, y, z);
    base[i * 3] = nx; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.base = base;
  mesh.userData.w = w;
  return mesh;
}

/* ------------------------------------------------------------------ */
/*  main builder                                                       */
/* ------------------------------------------------------------------ */

export function buildCarriage(M) {
  const group = new THREE.Group();
  const flames = [];
  const pendants = [];
  const curtains = [];
  const steamSources = [];
  const moonPatches = [];
  const glowSprites = [];
  const r = mulberry32(1891);

  const L = 18;          // length
  const HW = 1.5;        // half width
  const SPRING_Y = 2.25; // arch springing height
  const R_ARCH = 1.9;

  const emissiveWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc478).multiplyScalar(2.2) });
  const emissiveSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(1.2) });
  const beamMat = new THREE.SpriteMaterial({
    map: M.sprites.soft, color: 0xffc478, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.05,
  });

  /* ---------------- floor ---------------- */
  box(HW * 2 + 0.3, 0.12, L + 0.4, M.floorWood, 0, -0.06, 0, group, { cast: false });
  const carpet = box(1.18, 0.024, L - 1.6, M.carpet, 0, 0.013, 0, group, { cast: false });
  carpet.receiveShadow = true;
  // brass carpet rods
  for (const z of [-L / 2 + 0.8, L / 2 - 0.8]) {
    cyl(0.012, 0.012, 1.3, M.brassBright, 0, 0.03, z, group, { rz: Math.PI / 2 });
    sphere(0.02, M.brassBright, 0.65, 0.03, z, group);
    sphere(0.02, M.brassBright, -0.65, 0.03, z, group);
  }

  /* ---------------- ceiling vault ---------------- */
  {
    const segU = 40, segV = 26;
    const pos = [], uv = [], idx = [];
    const A = Math.asin(HW / R_ARCH);
    for (let j = 0; j <= segU; j++) {
      const z = (j / segU - 0.5) * L;
      for (let i = 0; i <= segV; i++) {
        const a = -A + (i / segV) * 2 * A;
        const x = Math.sin(a) * R_ARCH;
        const y = SPRING_Y + (Math.cos(a) * R_ARCH - (R_ARCH - 0.0)) + (R_ARCH - Math.cos(A) * R_ARCH);
        // simpler: y = crown - R + R*cos(a) with crown at SPRING_Y + rise
        pos.push(x, 0, z); // placeholder replaced below
        uv.push(j / segU * 3, i / segV);
      }
    }
    // recompute y properly
    const rise = R_ARCH - Math.cos(A) * R_ARCH;
    let k = 0;
    for (let j = 0; j <= segU; j++) {
      for (let i = 0; i <= segV; i++) {
        const a = -A + (i / segV) * 2 * A;
        pos[k * 3 + 1] = SPRING_Y + rise - R_ARCH + Math.cos(a) * R_ARCH;
        k++;
      }
    }
    for (let j = 0; j < segU; j++) {
      for (let i = 0; i < segV; i++) {
        const a = j * (segV + 1) + i, b = a + 1, c = a + segV + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    M.ceiling.side = THREE.DoubleSide;
    const vault = new THREE.Mesh(geo, M.ceiling);
    vault.receiveShadow = true;
    group.add(vault);

    // arch ribs
    const ribPts = [];
    for (let i = 0; i <= 20; i++) {
      const a = -A + (i / 20) * 2 * A;
      ribPts.push([Math.sin(a) * (R_ARCH - 0.015), SPRING_Y + rise - R_ARCH + Math.cos(a) * (R_ARCH - 0.015), 0]);
    }
    for (let z = -L / 2 + 0.75; z <= L / 2; z += 1.5) {
      const pts = ribPts.map(([x, y]) => [x, y, z]);
      tube(pts, 0.022, M.ceilingRib, group, 40);
    }
    // cornice + cove light strips at the springing line
    for (const s of [-1, 1]) {
      box(0.10, 0.09, L, M.mahoganyDark, s * (HW - 0.03), SPRING_Y - 0.02, 0, group);
      box(0.035, 0.02, L - 0.2, emissiveWarm, s * (HW - 0.10), SPRING_Y + 0.045, 0, group, { cast: false });
    }
  }

  /* ---------------- side walls ---------------- */
  const windowZ = [-6.6, -2.2, 2.2, 6.6];
  const WIN_W = 1.28, WIN_H = 1.02, WIN_Y = 1.63;

  function buildWall(side) {
    const g = new THREE.Group();
    g.position.set(side * HW, 0, 0);
    g.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(g);
    // local: x along carriage length, +z points into the carriage

    // lower panelling
    box(L, 0.14, 0.05, M.mahoganyDark, 0, 0.07, 0.025, g); // baseboard
    box(L, 0.88, 0.04, M.mahogany, 0, 0.58, 0.02, g);
    // recessed panels between windows
    const panelCenters = [-8.2, -4.2, 0, 4.2, 8.2];
    for (const px of panelCenters) {
      const pw = 1.5, ph = 0.62, py = 0.56;
      box(pw, ph, 0.015, M.mahoganyDark, px, py, 0.045, g);
      // moulding frame
      box(pw + 0.08, 0.035, 0.03, M.mahogany, px, py + ph / 2 + 0.02, 0.055, g);
      box(pw + 0.08, 0.035, 0.03, M.mahogany, px, py - ph / 2 - 0.02, 0.055, g);
      box(0.035, ph + 0.08, 0.03, M.mahogany, px - pw / 2 - 0.02, py, 0.055, g);
      box(0.035, ph + 0.08, 0.03, M.mahogany, px + pw / 2 + 0.02, py, 0.055, g);
      // brass inlay line
      box(pw - 0.12, 0.008, 0.006, M.brassAged, px, py + ph / 2 - 0.06, 0.055, g, { cast: false });
      box(pw - 0.12, 0.008, 0.006, M.brassAged, px, py - ph / 2 + 0.06, 0.055, g, { cast: false });
    }
    // chair rail
    box(L, 0.05, 0.07, M.mahoganyDark, 0, 1.05, 0.045, g);
    box(L, 0.012, 0.075, M.brassAged, 0, 1.083, 0.045, g, { cast: false });

    // window band: pillars between windows
    const edges = [-L / 2];
    for (const wz of windowZ) { edges.push(wz - WIN_W / 2 - 0.18, wz + WIN_W / 2 + 0.18); }
    edges.push(L / 2);
    for (let i = 0; i < edges.length; i += 2) {
      const x0 = edges[i], x1 = edges[i + 1];
      if (x1 - x0 < 0.01) continue;
      box(x1 - x0, WIN_H + 0.24, 0.05, M.mahogany, (x0 + x1) / 2, WIN_Y, 0.025, g);
      // fluted pillar detail
      const n = Math.max(1, Math.floor((x1 - x0) / 0.12));
      for (let k = 0; k < n; k++) {
        const px = lerp(x0 + 0.06, x1 - 0.06, n === 1 ? 0.5 : k / (n - 1));
        box(0.03, WIN_H + 0.1, 0.02, M.mahoganyDark, px, WIN_Y, 0.055, g);
      }
    }
    // header & sill rails
    box(L, 0.14, 0.06, M.mahoganyDark, 0, WIN_Y + WIN_H / 2 + 0.10, 0.03, g);
    box(L, 0.06, 0.09, M.mahoganyDark, 0, WIN_Y - WIN_H / 2 - 0.05, 0.045, g);
    box(L, 0.015, 0.095, M.brassAged, 0, WIN_Y - WIN_H / 2 - 0.015, 0.045, g, { cast: false });
    // frieze above windows
    box(L, 0.16, 0.04, M.mahogany, 0, WIN_Y + WIN_H / 2 + 0.24, 0.02, g);
    box(L, 0.02, 0.05, M.brassAged, 0, WIN_Y + WIN_H / 2 + 0.17, 0.045, g, { cast: false });

    // windows
    windowZ.forEach((wz, wi) => {
      const wg = new THREE.Group();
      wg.position.set(wz, WIN_Y, 0);
      g.add(wg);
      // glass
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_H), M.windowGlass);
      glass.position.z = -0.01;
      wg.add(glass);
      // frost creeping at the edges
      const frost = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W * 1.02, WIN_H * 1.04), M.frost);
      frost.position.z = 0.012;
      wg.add(frost);
      // frame moulding
      box(WIN_W + 0.10, 0.045, 0.05, M.mahoganyDark, 0, WIN_H / 2 + 0.02, 0.03, wg);
      box(WIN_W + 0.10, 0.045, 0.05, M.mahoganyDark, 0, -WIN_H / 2 - 0.02, 0.03, wg);
      box(0.045, WIN_H + 0.08, 0.05, M.mahoganyDark, -WIN_W / 2 - 0.02, 0, 0.03, wg);
      box(0.045, WIN_H + 0.08, 0.05, M.mahoganyDark, WIN_W / 2 + 0.02, 0, 0.03, wg);
      // mullions
      box(0.022, WIN_H, 0.03, M.mahoganyDark, 0, 0, 0.02, wg);
      box(WIN_W, 0.022, 0.03, M.mahoganyDark, 0, WIN_H * 0.18, 0.02, wg);
      // art-nouveau arch crown
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(WIN_W / 2 + 0.02, 0.018, 8, 24, Math.PI),
        M.brassAged
      );
      arch.position.set(0, WIN_H / 2 + 0.04, 0.03);
      wg.add(arch);
      box(0.05, 0.07, 0.04, M.brassAged, 0, WIN_H / 2 + WIN_W / 2 + 0.02, 0.03, wg); // keystone
      // little brass latch
      box(0.03, 0.05, 0.02, M.brassBright, WIN_W * 0.28, -0.05, 0.035, wg);

      // curtain rod + rings
      cyl(0.012, 0.012, WIN_W + 0.5, M.brassBright, 0, WIN_H / 2 + 0.14, 0.10, wg, { rz: Math.PI / 2 });
      sphere(0.024, M.brassBright, (WIN_W + 0.5) / 2, WIN_H / 2 + 0.14, 0.10, wg);
      sphere(0.024, M.brassBright, -(WIN_W + 0.5) / 2, WIN_H / 2 + 0.14, 0.10, wg);
      // curtains
      for (const s of [-1, 1]) {
        const cw = 0.34, ch = WIN_H + 0.30;
        const cur = makeCurtain(cw, ch, M.velvetCurtain, 4);
        cur.position.set(s * (WIN_W / 2 + 0.06), WIN_H / 2 + 0.12 - ch / 2, 0.09);
        cur.userData.phase = r() * Math.PI * 2;
        cur.userData.dynamic = true;
        wg.add(cur);
        curtains.push(cur);
        // rings
        for (let k = 0; k < 5; k++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.004, 6, 12), M.brassBright);
          ring.position.set(s * (WIN_W / 2 + 0.06) + (k - 2) * 0.06 * s, WIN_H / 2 + 0.12, 0.10);
          wg.add(ring);
        }
        // gold fringe + tassels along the bottom
        const fg = new THREE.Group();
        fg.position.set(s * (WIN_W / 2 + 0.06), WIN_H / 2 + 0.12 - ch + 0.01, 0.09);
        box(cw * 0.82, 0.025, 0.02, M.brassBright, 0, 0, 0.01, fg, { cast: false });
        for (let k = 0; k < 7; k++) {
          const tx = (k / 6 - 0.5) * cw * 0.75;
          cyl(0.004, 0.007, 0.035, M.brassBright, tx, -0.028, 0.01, fg, { seg: 6, cast: false });
        }
        wg.add(fg);
        // tieback
        const tb = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 16, Math.PI * 1.2), M.brassBright);
        tb.position.set(s * (WIN_W / 2 - 0.02), WIN_H / 2 + 0.12 - ch * 0.58, 0.10);
        tb.rotation.z = s * 0.4;
        wg.add(tb);
      }

      // moonlight patch cast into the carriage (animated)
      if (wi % 2 === 0) {
        const patchMat = new THREE.MeshBasicMaterial({
          map: M.sprites.soft, color: 0x8fa8e8, transparent: true,
          blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.0,
        });
        const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), patchMat);
        patch.rotation.x = -Math.PI / 2;
        patch.rotation.z = Math.PI / 2;
        patch.position.set(-side * 0.55, 0.032, wz * 1.0);
        patch.userData.dynamic = true;
        group.add(patch);
        moonPatches.push({ mesh: patch, phase: r() * 10, side });
      }
    });

    // framed paintings between windows
    const paintingZ = [-4.2, 0, 4.2];
    paintingZ.forEach((pz, i) => {
      const pg = new THREE.Group();
      pg.position.set(pz, 1.72, 0.06);
      g.add(pg);
      const pw = 0.52, ph = 0.64;
      const mat = M.paintings[(i + (side > 0 ? 1 : 0)) % M.paintings.length];
      const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
      canvasMesh.position.z = 0.012;
      pg.add(canvasMesh);
      box(pw + 0.09, 0.045, 0.035, M.goldFrame, 0, ph / 2 + 0.025, 0.02, pg);
      box(pw + 0.09, 0.045, 0.035, M.goldFrame, 0, -ph / 2 - 0.025, 0.02, pg);
      box(0.045, ph + 0.09, 0.035, M.goldFrame, -pw / 2 - 0.025, 0, 0.02, pg);
      box(0.045, ph + 0.09, 0.035, M.goldFrame, pw / 2 + 0.025, 0, 0.02, pg);
      // picture light
      tube([[0, ph / 2 + 0.10, 0.02], [0, ph / 2 + 0.14, 0.10], [0, ph / 2 + 0.10, 0.16]], 0.008, M.brassBright, pg, 12);
      cyl(0.012, 0.02, 0.06, M.brassBright, 0, ph / 2 + 0.09, 0.17, pg, { rx: 0.9, seg: 10 });
      glowSprite(M.glowSprite, 0, ph / 2 + 0.07, 0.17, 0.14, pg, 0.35);
    });

    // brass sconces on the end pillars
    [-8.2, 8.2].forEach((sz, i) => {
      const sg = new THREE.Group();
      sg.position.set(sz, 2.02, 0.05);
      g.add(sg);
      cyl(0.05, 0.06, 0.02, M.brassAged, 0, 0, 0.01, sg, { rx: Math.PI / 2, seg: 16 });
      tube([[0, 0, 0.02], [0, 0.06, 0.10], [0, 0.02, 0.17]], 0.009, M.brassBright, sg, 12);
      for (const s of [-1, 1]) {
        tube([[0, 0.02, 0.17], [s * 0.05, 0.05, 0.20], [s * 0.09, 0.03, 0.21]], 0.007, M.brassBright, sg, 10);
        cyl(0.028, 0.045, 0.07, M.lampshade, s * 0.09, 0.075, 0.21, sg, { open: true, seg: 16, cast: false });
        glowSprite(M.glowSprite, s * 0.09, 0.06, 0.21, 0.20, sg, 0.5);
      }
    });

    // luggage rack
    {
      const rg = new THREE.Group();
      rg.position.set(0, 2.16, 0);
      g.add(rg);
      for (const off of [0.14, 0.34]) {
        cyl(0.011, 0.011, L - 0.6, M.brassBright, 0, 0, off, rg, { rz: Math.PI / 2, seg: 10 });
      }
      for (let z = -L / 2 + 0.8; z <= L / 2 - 0.5; z += 1.7) {
        const bracket = tube([[0, -0.10, 0.02], [0, 0.0, 0.14], [0, 0.0, 0.34], [0, -0.06, 0.40]], 0.008, M.brassAged, rg, 10);
        bracket.position.x = z;
      }
      // suitcases & hatboxes (storytelling)
      const caseCols = [M.leather, M.leatherGreen, M.leather];
      [[-5.4, 0], [-1.2, 1], [3.4, 2], [6.8, 0]].forEach(([z, ci], i) => {
        const w = 0.46 + r() * 0.14, h = 0.16 + r() * 0.08, d = 0.26;
        const cg = new THREE.Group();
        cg.position.set(z, 0.10 + h / 2, 0.24);
        cg.rotation.y = (r() - 0.5) * 0.3;
        rg.add(cg);
        box(w, h, d, caseCols[ci], 0, 0, 0, cg, { round: true, radius: 0.03 });
        for (const sx of [-1, 1]) {
          box(0.03, h + 0.01, d + 0.01, M.brassAged, sx * w * 0.32, 0, 0, cg);
        }
        box(w * 0.3, 0.025, 0.03, M.brassAged, 0, h / 2 + 0.012, 0, cg); // handle
        box(w + 0.005, 0.02, d + 0.005, M.mahoganyDark, 0, -h * 0.18, 0, cg); // strap
      });
      // hatbox
      cyl(0.11, 0.11, 0.14, M.leatherGreen, 1.9, 0.17, 0.24, rg, { seg: 20 });
      cyl(0.115, 0.115, 0.02, M.leatherGreen, 1.9, 0.25, 0.24, rg, { seg: 20 });
    }

    return g;
  }

  buildWall(1);
  buildWall(-1);

  /* ---------------- end walls & doors ---------------- */
  function buildEndWall(zSign) {
    const g = new THREE.Group();
    g.position.set(0, 0, zSign * L / 2);
    g.rotation.y = zSign > 0 ? Math.PI : 0; // inner face toward carriage
    group.add(g);
    const DW = 1.02, DH = 2.06;
    const WALL_H = 3.12;
    // wall segments around the door
    box(HW - DW / 2, WALL_H, 0.08, M.mahogany, -(DW / 2 + (HW - DW / 2) / 2), WALL_H / 2, 0, g);
    box(HW - DW / 2, WALL_H, 0.08, M.mahogany, (DW / 2 + (HW - DW / 2) / 2), WALL_H / 2, 0, g);
    box(DW + 0.2, WALL_H - DH, 0.08, M.mahogany, 0, DH + (WALL_H - DH) / 2, 0, g);
    // door frame
    box(DW + 0.14, 0.06, 0.10, M.mahoganyDark, 0, DH + 0.03, 0.02, g);
    box(0.06, DH, 0.10, M.mahoganyDark, -DW / 2 - 0.03, DH / 2, 0.02, g);
    box(0.06, DH, 0.10, M.mahoganyDark, DW / 2 + 0.03, DH / 2, 0.02, g);
    // door slab
    box(DW, DH, 0.045, M.mahoganyDark, 0, DH / 2, -0.01, g);
    // lower recessed panels
    for (const py of [0.35, 0.85]) {
      box(DW - 0.24, 0.36, 0.012, M.mahogany, 0, py, 0.018, g);
      box(DW - 0.20, 0.02, 0.02, M.brassAged, 0, py + 0.20, 0.024, g, { cast: false });
      box(DW - 0.20, 0.02, 0.02, M.brassAged, 0, py - 0.20, 0.024, g, { cast: false });
    }
    // arched stained-glass window
    const glassH = 0.62, glassW = DW - 0.30;
    const shape = new THREE.Shape();
    shape.moveTo(-glassW / 2, 0);
    shape.lineTo(glassW / 2, 0);
    shape.lineTo(glassW / 2, glassH * 0.55);
    shape.absarc(0, glassH * 0.55, glassW / 2, 0, Math.PI, false);
    shape.lineTo(-glassW / 2, 0);
    const glassGeo = new THREE.ShapeGeometry(shape, 24);
    const glass = new THREE.Mesh(glassGeo, M.stainedGlass);
    glass.position.set(0, 1.32, 0.026);
    g.add(glass);
    // glass frame
    const frameShape = new THREE.Shape();
    frameShape.moveTo(-glassW / 2 - 0.05, -0.05);
    frameShape.lineTo(glassW / 2 + 0.05, -0.05);
    frameShape.lineTo(glassW / 2 + 0.05, glassH * 0.55);
    frameShape.absarc(0, glassH * 0.55, glassW / 2 + 0.05, 0, Math.PI, false);
    frameShape.lineTo(-glassW / 2 - 0.05, -0.05);
    const hole = new THREE.Path();
    hole.moveTo(-glassW / 2, 0);
    hole.lineTo(glassW / 2, 0);
    hole.lineTo(glassW / 2, glassH * 0.55);
    hole.absarc(0, glassH * 0.55, glassW / 2, 0, Math.PI, false);
    hole.lineTo(-glassW / 2, 0);
    frameShape.holes.push(hole);
    const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape, { depth: 0.03, bevelEnabled: false }), M.brassAged);
    frame.position.set(0, 1.32, 0.02);
    g.add(frame);
    // handle & push plate
    tube([[-0.32, 1.02, 0.05], [-0.36, 1.02, 0.09], [-0.36, 0.94, 0.09]], 0.012, M.brassBright, g, 12);
    box(0.10, 0.16, 0.008, M.brassBright, 0.30, 1.00, 0.028, g);
    // destination sign above the door
    const signCanvas = makeCanvas(512, 128);
    const sctx = signCanvas.getContext('2d');
    sctx.fillStyle = '#0c1426'; sctx.fillRect(0, 0, 512, 128);
    sctx.strokeStyle = '#c9a05a'; sctx.lineWidth = 4; sctx.strokeRect(8, 8, 496, 112);
    sctx.fillStyle = '#d8b36a';
    sctx.font = '34px Georgia'; sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
    sctx.fillText(zSign > 0 ? 'VOITURE  ·  Restaurant' : 'The Midnight Express', 256, 66);
    const signTex = canvasTexture(signCanvas);
    signTex.wrapS = signTex.wrapT = THREE.ClampToEdgeWrapping;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.18),
      new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5 }));
    sign.position.set(0, DH + 0.22, 0.05);
    g.add(sign);
    box(0.80, 0.24, 0.03, M.mahoganyDark, 0, DH + 0.22, 0.03, g);
    sign.position.z = 0.05;
    // warm vestibule glow spilling through the glass
    const vestibule = new THREE.PointLight(0xffb45e, 3.0, 3.2, 2);
    vestibule.position.set(0, 1.6, -0.4);
    g.add(vestibule);
    glowSprite(M.glowSprite, 0, 1.55, 0.10, 0.9, g, 0.2);

    // umbrella stand beside the door
    const us = new THREE.Group();
    us.position.set(HW - 0.28, 0, 0.55);
    g.add(us);
    cyl(0.09, 0.10, 0.45, M.brassAged, 0, 0.225, 0, us, { open: true, seg: 18 });
    cyl(0.095, 0.095, 0.02, M.brassAged, 0, 0.45, 0, us, { seg: 18 });
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const ux = Math.cos(a) * 0.03, uz = Math.sin(a) * 0.03;
      cyl(0.012, 0.014, 0.72, i === 1 ? M.leatherGreen : M.blackIron, ux, 0.42, uz, us, { rz: Math.cos(a) * 0.12, rx: Math.sin(a) * 0.12, seg: 8 });
      sphere(0.016, M.brassBright, ux * 1.4, 0.80, uz * 1.4, us);
    }
  }
  buildEndWall(1);
  buildEndWall(-1);

  /* ---------------- pendant lamps ---------------- */
  for (let i = 0; i < 5; i++) {
    const z = -7.2 + i * 3.6;
    const pg = new THREE.Group();
    pg.position.set(0, 2.98, z);
    group.add(pg);
    const swing = new THREE.Group();
    swing.userData.dynamic = true;
    pg.add(swing);
    cyl(0.008, 0.008, 0.34, M.brassAged, 0, -0.17, 0, swing, { seg: 8 });
    cyl(0.05, 0.06, 0.03, M.brassBright, 0, -0.35, 0, swing, { seg: 16 });
    // frosted glass globe — pure emissive so nearby lights can't blow it out
    sphere(0.075, M.globeGlow, 0, -0.44, 0, swing, { seg: 20 });
    cyl(0.03, 0.045, 0.04, M.brassBright, 0, -0.36, 0, swing, { seg: 12 });
    const glow = glowSprite(M.glowSprite, 0, -0.44, 0, 0.42, swing, 0.32);
    // faint volumetric haze beneath the lamp
    const beam = new THREE.Sprite(beamMat);
    beam.position.set(0, -1.25, 0);
    beam.scale.set(0.8, 1.9, 1);
    swing.add(beam);
    pendants.push({ swing, phase: r() * Math.PI * 2, amp: 0.012 + r() * 0.01, glow });
    if (i === 1 || i === 3) {
      const pl = new THREE.PointLight(0xffb45e, 3.0, 5.0, 2);
      pl.position.set(0, -0.62, 0);
      swing.add(pl);
    }
  }

  /* ---------------- dining booths ---------------- */
  const tableZ = [-6.6, 0, 6.6];
  const boothLights = [];

  function makePlate(x, y, z, parent, s = 1) {
    lathe([[0, 0], [0.075, 0.002], [0.10, 0.012], [0.112, 0.024], [0.113, 0.028], [0.108, 0.028], [0.105, 0.022], [0.09, 0.012], [0, 0.008]]
      .map(([a, b]) => [a * s, b * s]), M.porcelain, x, y, z, parent);
  }
  function makeCup(x, y, z, parent, withSaucer = true) {
    if (withSaucer) {
      lathe([[0, 0], [0.045, 0.002], [0.068, 0.010], [0.072, 0.016], [0.068, 0.016], [0.062, 0.010], [0, 0.006]], M.porcelain, x, y, z, parent);
    }
    const cy = y + (withSaucer ? 0.016 : 0);
    lathe([[0, 0], [0.026, 0], [0.028, 0.004], [0.030, 0.042], [0.032, 0.048], [0.029, 0.048], [0.027, 0.042], [0.024, 0.006], [0, 0.005]], M.porcelain, x, cy, z, parent);
    // tea surface
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), M.tea);
    tea.rotation.x = -Math.PI / 2;
    tea.position.set(x, cy + 0.040, z);
    parent.add(tea);
    // handle
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0042, 8, 16, Math.PI * 1.4), M.porcelain);
    handle.position.set(x + 0.034, cy + 0.026, z);
    handle.rotation.z = -0.5;
    parent.add(handle);
    return new THREE.Vector3(x, cy + 0.045, z);
  }
  function makeGlass(x, y, z, parent, scale = 1) {
    const s = scale;
    lathe([[0, 0], [0.024, 0], [0.024, 0.004], [0.005, 0.012], [0.004, 0.055], [0.016, 0.068], [0.026, 0.092], [0.027, 0.108], [0.025, 0.108], [0.023, 0.092], [0.013, 0.070], [0.002, 0.058], [0, 0.012]]
      .map(([a, b]) => [a * s, b * s]), M.crystal, x, y, z, parent, 20);
  }
  function makeCutlery(x, y, z, rotY, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    box(0.013, 0.0025, 0.10, M.silver, 0, 0, 0.02, g, { round: true, radius: 0.001 });
    box(0.016, 0.003, 0.055, M.silver, 0, 0, -0.055, g, { round: true, radius: 0.0012 });
    return g;
  }
  function makeCandle(x, y, z, parent, withLight, seed) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    lathe([[0, 0], [0.032, 0], [0.034, 0.006], [0.014, 0.014], [0.010, 0.075], [0.016, 0.085], [0.017, 0.092], [0.013, 0.092], [0.011, 0.085], [0.007, 0.02], [0, 0.012]], M.brassBright, 0, 0, 0, g);
    cyl(0.0115, 0.0125, 0.085, M.candleWax, 0, 0.135, 0, g, { seg: 14 });
    // wick
    cyl(0.0012, 0.0012, 0.012, M.coal, 0, 0.183, 0, g, { seg: 5, cast: false });
    const flame = glowSprite(M.flameSprite, 0, 0.205, 0, 0.09, g, 1);
    flame.material = M.flameSprite.clone();
    const glow = glowSprite(M.glowSprite, 0, 0.20, 0, 0.32, g, 0.38);
    let light = null;
    if (withLight) {
      light = new THREE.PointLight(0xffa54e, 1.5, 2.4, 2);
      light.position.set(0, 0.24, 0);
      g.add(light);
    }
    flames.push({ sprite: flame, glow, light, seed, baseY: 0.205, baseIntensity: light ? light.intensity : 0 });
    return g;
  }
  function makeBankersLamp(x, y, z, parent, withLight) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    lathe([[0, 0], [0.05, 0], [0.052, 0.008], [0.02, 0.016], [0.012, 0.03], [0.010, 0.16], [0.014, 0.17], [0.012, 0.175], [0, 0.17]], M.brassBright, 0, 0, 0, g);
    // green glass half-cylinder shade, axis along z, opening facing down
    const shadeGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.20, 24, 1, true, 0, Math.PI);
    const shade = new THREE.Mesh(shadeGeo, M.lampshadeGreen);
    shade.rotation.set(0, Math.PI / 2, Math.PI / 2);
    shade.position.set(0, 0.215, 0);
    shade.castShadow = true;
    g.add(shade);
    // shade end caps
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(0.075, 20, 0, Math.PI), M.brassAgedDouble);
      cap.position.set(0, 0.215, s * 0.10);
      cap.rotation.z = Math.PI / 2;
      g.add(cap);
    }
    box(0.21, 0.012, 0.03, M.brassBright, 0, 0.178, 0, g);
    // warm bulb glow under the shade
    const bulb = sphere(0.016, emissiveWarm, 0, 0.185, 0, g, { seg: 10 });
    bulb.castShadow = false;
    const glow = glowSprite(M.glowSprite, 0, 0.16, 0, 0.42, g, 0.6);
    let light = null;
    if (withLight) {
      light = new THREE.PointLight(0xffb45e, 2.8, 3.2, 2);
      light.position.set(0, 0.10, 0);
      g.add(light);
      boothLights.push(light);
    }
    flames.push({ sprite: null, glow, light, seed: r() * 100, baseY: 0, baseIntensity: light ? light.intensity : 0, isLamp: true });
    return g;
  }
  function makeBook(x, y, z, rotY, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    // covers
    box(0.15, 0.006, 0.21, M.bookCover, -0.077, 0.003, 0, g, { rz: 0.12 });
    box(0.15, 0.006, 0.21, M.bookCover, 0.077, 0.003, 0, g, { rz: -0.12 });
    // open pages, gently tented
    const left = box(0.145, 0.005, 0.20, M.bookPages, -0.074, 0.012, 0, g, { rz: 0.10, cast: false });
    const right = box(0.145, 0.005, 0.20, M.bookPages, 0.074, 0.012, 0, g, { rz: -0.10, cast: false });
    // spine
    cyl(0.008, 0.008, 0.20, M.bookCover, 0, 0.008, 0, g, { rx: Math.PI / 2, seg: 8 });
    // ribbon bookmark
    box(0.012, 0.001, 0.09, M.waxSeal, 0.02, 0.006, 0.13, g, { rx: 0.25, cast: false });
    return g;
  }
  function makeLetters(x, y, z, rotY, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    const l1 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), M.letter);
    l1.rotation.x = -Math.PI / 2;
    l1.rotation.z = 0.12;
    l1.position.y = 0.002;
    g.add(l1);
    const l2 = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), M.letter);
    l2.rotation.x = -Math.PI / 2;
    l2.rotation.z = -0.2;
    l2.position.set(0.03, 0.004, 0.02);
    g.add(l2);
    // envelope
    box(0.15, 0.004, 0.10, M.linen, -0.02, 0.006, -0.08, g, { ry: 0.25 });
    const seal = cyl(0.012, 0.012, 0.004, M.waxSeal, -0.02, 0.010, -0.08, g, { seg: 12 });
    return g;
  }
  function makePocketWatch(x, y, z, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    cyl(0.021, 0.021, 0.008, M.brassBright, 0, 0.004, 0, g, { seg: 24 });
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.017, 24),
      new THREE.MeshStandardMaterial({ color: 0xf2ead6, roughness: 0.4 }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.0085;
    g.add(face);
    // hands
    box(0.0015, 0.001, 0.012, M.blackIron, 0, 0.0095, -0.005, g, { cast: false });
    box(0.0015, 0.001, 0.009, M.blackIron, 0.004, 0.0095, 0.002, g, { ry: 0.9, cast: false });
    cyl(0.004, 0.004, 0.006, M.brassBright, 0, 0.006, -0.024, g, { rx: Math.PI / 2, seg: 8 });
    // chain
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push([Math.sin(t * 5.0) * 0.03 + t * 0.06, 0.004, -0.03 - t * 0.09 + Math.sin(t * 7.0) * 0.015]);
    }
    tube(pts, 0.0018, M.brassBright, g, 24);
    return g;
  }
  function makeChess(x, y, z, rotY, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    // board
    const bc = makeCanvas(256, 256);
    const bx = bc.getContext('2d');
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        bx.fillStyle = (i + j) % 2 === 0 ? '#d8c49a' : '#4a2c18';
        bx.fillRect(i * 32, j * 32, 32, 32);
      }
    }
    bx.strokeStyle = '#2a1a0e'; bx.lineWidth = 6; bx.strokeRect(3, 3, 250, 250);
    const btex = canvasTexture(bc);
    btex.wrapS = btex.wrapT = THREE.ClampToEdgeWrapping;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.008, 0.17),
      [M.mahoganyDark, M.mahoganyDark, new THREE.MeshStandardMaterial({ map: btex, roughness: 0.5 }), M.mahoganyDark, M.mahoganyDark, M.mahoganyDark]);
    board.position.y = 0.004;
    board.castShadow = true; board.receiveShadow = true;
    g.add(board);
    const ivory = new THREE.MeshPhysicalMaterial({ color: 0xe8dcc0, roughness: 0.25, clearcoat: 0.8 });
    const ebony = new THREE.MeshPhysicalMaterial({ color: 0x1a1414, roughness: 0.25, clearcoat: 0.8 });
    const pawnProfile = [[0, 0], [0.008, 0], [0.008, 0.003], [0.005, 0.006], [0.004, 0.014], [0.007, 0.017], [0.006, 0.020], [0.0035, 0.021], [0.0045, 0.026], [0.003, 0.030], [0, 0.031]];
    const rr = mulberry32(77);
    const occupied = [[1, 1, 0], [2, 3, 0], [4, 2, 0], [5, 5, 0], [3, 6, 1], [6, 2, 1], [1, 5, 1], [4, 4, 1], [2, 6, 0], [5, 1, 1]];
    for (const [cx, cz, col] of occupied) {
      const px = (cx - 3.5) * 0.021, pz = (cz - 3.5) * 0.021;
      lathe(pawnProfile, col ? ebony : ivory, px, 0.008, pz, g, 12);
    }
    // fallen king
    const king = lathe([[0, 0], [0.010, 0], [0.010, 0.004], [0.006, 0.008], [0.005, 0.024], [0.009, 0.028], [0.007, 0.032], [0.004, 0.033], [0.005, 0.040], [0, 0.042]], ivory, 0.05, 0.012, -0.06, g, 12);
    king.rotation.z = Math.PI / 2;
    king.rotation.y = 0.7;
    return g;
  }
  function makeTeapot(x, y, z, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    lathe([[0, 0], [0.045, 0], [0.055, 0.012], [0.058, 0.045], [0.048, 0.075], [0.030, 0.088], [0.028, 0.095], [0.034, 0.100], [0.030, 0.106], [0.012, 0.108], [0.010, 0.118], [0, 0.120]], M.porcelain, 0, 0, 0, g);
    // spout
    tube([[0.05, 0.03, 0], [0.075, 0.05, 0], [0.085, 0.08, 0]], 0.008, M.porcelain, g, 12);
    // handle
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 8, 20, Math.PI * 1.3), M.porcelain);
    h.position.set(-0.055, 0.055, 0);
    h.rotation.z = Math.PI * 0.35;
    g.add(h);
    return new THREE.Vector3(x, y + 0.12, z);
  }
  function makeFruitBowl(x, y, z, parent) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    lathe([[0, 0], [0.03, 0], [0.05, 0.01], [0.075, 0.035], [0.08, 0.045], [0.076, 0.045], [0.70 * 0.1, 0.036], [0.04, 0.012], [0, 0.008]], M.porcelain, 0, 0, 0, g);
    const orangeMat = new THREE.MeshPhysicalMaterial({ color: 0xd97a1e, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffb46b), sheenRoughness: 0.6, clearcoat: 0.3 });
    const rr = mulberry32(31);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      sphere(0.024, orangeMat, Math.cos(a) * 0.028, 0.045 + (i === 3 ? 0.02 : 0), Math.sin(a) * 0.028, g, { seg: 14 });
    }
    sphere(0.024, orangeMat, 0, 0.068, 0, g, { seg: 14 });
    return g;
  }

  function makeBench(side, z, facing, parent) {
    // facing: +1 backrest at -z side (seat faces +z), -1 opposite
    const g = new THREE.Group();
    g.position.set(side * 1.13, 0, z);
    parent.add(g);
    const W = 0.62; // along x (wall to aisle)
    // plinth
    box(W, 0.10, 0.56, M.mahoganyDark, 0, 0.05, 0, g, { round: true, radius: 0.02 });
    box(W - 0.04, 0.30, 0.50, M.mahogany, 0, 0.24, 0, g);
    // seat cushion
    box(W - 0.02, 0.13, 0.54, M.velvetTufted, 0, 0.445, 0, g, { round: true, radius: 0.05, seg: 4 });
    // backrest
    const back = new THREE.Group();
    back.position.set(0, 0.50, -facing * 0.26);
    back.rotation.x = facing * 0.14;
    g.add(back);
    box(W - 0.02, 0.62, 0.11, M.velvetTufted, 0, 0.31, 0, back, { round: true, radius: 0.045, seg: 4 });
    // buttons
    const btnGeo = new THREE.SphereGeometry(0.009, 8, 6);
    const btnMat = new THREE.MeshStandardMaterial({ color: 0x0a2e22, roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const b = new THREE.Mesh(btnGeo, btnMat);
        b.position.set((i - 1) * 0.17 + (j % 2) * 0.085, 0.18 + j * 0.20, facing * 0.056);
        back.add(b);
      }
    }
    // wood cap on the backrest
    box(W + 0.02, 0.035, 0.13, M.mahoganyDark, 0, 0.64, 0, back, { round: true, radius: 0.015 });
    // armrest on the aisle side
    const armX = -side * (W / 2 - 0.03);
    tube([[armX, 0.50, facing * 0.20], [armX, 0.62, facing * 0.16], [armX, 0.63, -facing * 0.10], [armX, 0.55, -facing * 0.24]], 0.018, M.mahoganyDark, g, 16);
    sphere(0.022, M.brassBright, armX, 0.63, facing * 0.14, g);
    // brass studs along the seat front
    for (let k = 0; k < 9; k++) {
      sphere(0.005, M.brassBright, (k / 8 - 0.5) * (W - 0.08), 0.385, facing * 0.275, g, { seg: 6 });
    }
    // piping around cushion top edge
    box(W - 0.01, 0.012, 0.55, M.velvet, 0, 0.512, 0, g, { cast: false });
    return g;
  }

  function buildBooth(side, z0, index) {
    const g = new THREE.Group();
    group.add(g);
    const tx = side * 1.02;
    const topY = 0.76;
    // table
    const tg = new THREE.Group();
    tg.position.set(tx, 0, z0);
    g.add(tg);
    cyl(0.20, 0.24, 0.025, M.brassAged, 0, 0.0125, 0, tg, { seg: 24 });
    cyl(0.035, 0.045, 0.68, M.blackIron, 0, 0.36, 0, tg, { seg: 16 });
    cyl(0.05, 0.05, 0.03, M.brassAged, 0, 0.10, 0, tg, { seg: 16 });
    cyl(0.05, 0.05, 0.03, M.brassAged, 0, 0.66, 0, tg, { seg: 16 });
    box(0.86, 0.04, 0.86, M.mahogany, 0, topY - 0.02, 0, tg, { round: true, radius: 0.015 });
    // tablecloth
    const cloth = makeTablecloth(0.94, topY + 0.005, 0.22, M.linen);
    cloth.position.set(tx, 0, z0);
    g.add(cloth);
    const ty = topY + 0.012;

    // benches facing each other across the table
    makeBench(side, z0 - 0.66, 1, g);
    makeBench(side, z0 + 0.66, -1, g);

    // ---- table settings, varied per table ----
    const rr = mulberry32(100 + index * 7 + (side > 0 ? 3 : 0));
    const settings = [-0.24, 0.24];
    settings.forEach((off, si) => {
      const px = tx + off * 0.4, pz = z0 + off;
      makePlate(px, ty, pz, g);
      makeCutlery(px - 0.16, ty + 0.002, pz, Math.PI / 2 + (rr() - 0.5) * 0.2, g);
      makeCutlery(px + 0.16, ty + 0.002, pz, -Math.PI / 2 + (rr() - 0.5) * 0.2, g);
      // folded napkin on the plate
      const nap = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.13, 4, 4), M.linen);
      const np = nap.geometry.attributes.position;
      for (let i = 0; i < np.count; i++) np.setZ(i, Math.sin(np.getX(i) * 40) * 0.004);
      nap.geometry.computeVertexNormals();
      nap.rotation.x = -Math.PI / 2;
      nap.rotation.z = rr() * 0.6 - 0.3;
      nap.position.set(px, ty + 0.032, pz);
      g.add(nap);
      if (rr() < 0.75) makeGlass(px + 0.13, ty, pz - 0.13, g, 0.9 + rr() * 0.25);
      if (rr() < 0.5) makeGlass(px + 0.17, ty, pz - 0.05, g, 0.75);
    });

    // centerpieces & stories per table
    switch (index) {
      case 0: {
        makeCandle(tx, ty, z0, g, true, rr() * 100);
        const cupPos = makeCup(tx + 0.18, ty, z0 + 0.18, g);
        steamSources.push({ pos: cupPos, rate: 1.0, spread: 0.012 });
        makeBook(tx - 0.20, ty, z0 - 0.16, 0.5 + rr() * 0.4, g);
        makeGlass(tx - 0.05, ty, z0 + 0.25, g, 1.0);
        break;
      }
      case 1: {
        makeBankersLamp(tx, ty, z0 - 0.05, g, true);
        makeLetters(tx + 0.16, ty, z0 + 0.14, rr() * 0.8 - 0.4, g);
        const cupPos = makeCup(tx - 0.17, ty, z0 + 0.20, g);
        steamSources.push({ pos: cupPos, rate: 0.7, spread: 0.01 });
        makePocketWatch(tx + 0.02, ty, z0 + 0.26, g);
        break;
      }
      case 2: {
        makeChess(tx, ty, z0, rr() * 0.6 - 0.3, g);
        makeCandle(tx - 0.28, ty, z0 - 0.26, g, false, rr() * 100);
        makeGlass(tx + 0.26, ty, z0 + 0.24, g, 1.05);
        makeGlass(tx + 0.30, ty, z0 + 0.14, g, 0.85);
        const cupPos = makeCup(tx + 0.24, ty, z0 - 0.22, g);
        steamSources.push({ pos: cupPos, rate: 0.8, spread: 0.012 });
        break;
      }
      case 3: {
        makeTeapot(tx - 0.05, ty, z0, g);
        steamSources.push({ pos: new THREE.Vector3(tx - 0.05, ty + 0.13, z0), rate: 1.2, spread: 0.015 });
        makeCup(tx + 0.20, ty, z0 + 0.18, g);
        makeCup(tx + 0.20, ty, z0 - 0.16, g);
        makeFruitBowl(tx - 0.24, ty, z0 + 0.22, g);
        break;
      }
      case 4: {
        makeCandle(tx - 0.14, ty, z0 - 0.02, g, false, rr() * 100);
        makeCandle(tx + 0.16, ty, z0 + 0.10, g, false, rr() * 100);
        makeBook(tx + 0.02, ty, z0 - 0.24, -0.4, g);
        makeGlass(tx + 0.05, ty, z0 + 0.28, g, 0.95);
        makeLetters(tx - 0.24, ty, z0 + 0.22, 0.5, g);
        break;
      }
      case 5: {
        makeCandle(tx, ty, z0 - 0.02, g, true, rr() * 100);
        makeFruitBowl(tx + 0.22, ty, z0 + 0.20, g);
        makeLetters(tx - 0.20, ty, z0 - 0.18, 0.3, g);
        const cupPos = makeCup(tx + 0.02, ty, z0 + 0.26, g);
        steamSources.push({ pos: cupPos, rate: 0.9, spread: 0.012 });
        break;
      }
    }

    // fake contact shadow under the table
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.9), M.aoShadow);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(tx, 0.028, z0);
    g.add(ao);
  }

  let boothIndex = 0;
  for (const side of [1, -1]) {
    for (const z0 of tableZ) {
      buildBooth(side, z0, boothIndex++);
    }
  }

  /* ---------------- loose chairs for variation ---------------- */
  function makeChair(x, z, rotY) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    group.add(g);
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      cyl(0.014, 0.018, 0.44, M.mahoganyDark, lx, 0.22, lz, g, { seg: 10 });
    }
    box(0.44, 0.06, 0.44, M.mahogany, 0, 0.45, 0, g, { round: true, radius: 0.02 });
    box(0.40, 0.07, 0.40, M.velvetTufted, 0, 0.51, 0, g, { round: true, radius: 0.03 });
    const back = new THREE.Group();
    back.position.set(0, 0.48, -0.20);
    back.rotation.x = -0.12;
    g.add(back);
    for (const lx of [-0.17, 0.17]) cyl(0.013, 0.013, 0.52, M.mahoganyDark, lx, 0.26, 0, back, { seg: 8 });
    box(0.40, 0.30, 0.05, M.velvetTufted, 0, 0.40, 0, back, { round: true, radius: 0.025 });
    box(0.44, 0.04, 0.06, M.mahoganyDark, 0, 0.57, 0, back, { round: true, radius: 0.015 });
    // brass casters
    for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      sphere(0.018, M.brassAged, lx, 0.018, lz, g, { seg: 8 });
    }
    return g;
  }
  makeChair(-0.88, -3.4, 0.5);
  makeChair(0.88, 3.1, Math.PI - 0.4);

  /* ---------------- folded newspaper on a seat ---------------- */
  {
    const news = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.20, 6, 2), M.bookPages);
    const p = news.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 18) * 0.008);
    news.geometry.computeVertexNormals();
    news.rotation.x = -Math.PI / 2;
    news.rotation.z = 0.3;
    news.position.set(-1.13, 0.515, 5.94);
    group.add(news);
  }

  /* ---------------- lighting ---------------- */
  const lights = new THREE.Group();
  group.add(lights);

  const hemi = new THREE.HemisphereLight(0x33406b, 0x3a2415, 0.65);
  lights.add(hemi);

  const ambient = new THREE.AmbientLight(0x1a2338, 0.5);
  lights.add(ambient);

  // warm ceiling wash (cove light approximation)
  for (const z of [-6, 0, 6]) {
    const cove = new THREE.PointLight(0xffc078, 3.0, 5.5, 2);
    cove.position.set(0, 2.35, z);
    lights.add(cove);
  }

  // shadow-casting spot from the ceiling, warm, down the aisle
  const spot = new THREE.SpotLight(0xffb45e, 9, 12, Math.PI / 3.2, 0.6, 1.6);
  spot.position.set(0, 2.9, 0);
  spot.target.position.set(0, 0, 0);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  spot.shadow.radius = 6;
  spot.shadow.camera.near = 0.5;
  spot.shadow.camera.far = 12;
  lights.add(spot);
  lights.add(spot.target);

  // cool moonlight raking through the windows (the true moonlight with
  // shadows comes from the exterior directional light through the window holes)
  const moon = new THREE.DirectionalLight(0x9db4ff, 0.2);
  moon.position.set(6, 5, -2);
  moon.target.position.set(0, 0.5, 0);
  lights.add(moon);
  lights.add(moon.target);

  // sconce fill lights (two, near the end pillars)
  for (const s of [-1, 1]) {
    const sl = new THREE.PointLight(0xffb45e, 1.4, 2.8, 2);
    sl.position.set(s * 1.15, 1.95, s * 8.2);
    lights.add(sl);
  }

  /* ---------------- update ---------------- */
  const tmpV = new THREE.Vector3();
  function update(t, dt, camera) {
    // candle & lamp flicker
    for (const f of flames) {
      const n = Math.sin(t * 11.3 + f.seed) * 0.5 + Math.sin(t * 23.7 + f.seed * 2.1) * 0.3 + Math.sin(t * 5.1 + f.seed * 0.7) * 0.2;
      if (f.sprite) {
        const s = 1 + n * 0.14;
        f.sprite.scale.set(0.09 * (1 + n * 0.08), 0.09 * s * 1.35, 1);
        f.sprite.position.y = f.baseY + n * 0.004;
        f.sprite.material.rotation = n * 0.08;
      }
      if (f.glow) f.glow.material.opacity = (f.isLamp ? 0.55 : 0.35) + n * 0.06;
      if (f.light) f.light.intensity = f.baseIntensity * (1 + n * (f.isLamp ? 0.05 : 0.16));
    }
    // pendant sway
    for (const p of pendants) {
      p.swing.rotation.z = Math.sin(t * 1.7 + p.phase) * p.amp + Math.sin(t * 3.9 + p.phase * 2) * p.amp * 0.4;
      p.swing.rotation.x = Math.sin(t * 1.3 + p.phase * 1.7) * p.amp * 0.8;
    }
    // curtain sway
    for (const c of curtains) {
      const pos = c.geometry.attributes.position;
      const base = c.userData.base;
      const ph = c.userData.phase;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
        const v = by / 1.4 + 0.5;
        const sway = Math.sin(t * 1.4 + ph + bx * 6.0) * 0.006 * (1.2 - v)
                   + Math.sin(t * 2.9 + ph * 1.3 + bx * 11.0) * 0.002;
        pos.setZ(i, bz + sway);
        pos.setX(i, bx + sway * 0.35);
      }
      pos.needsUpdate = true;
    }
    // moonlight patches drift & flicker as trees pass
    for (const mp of moonPatches) {
      const treePass = Math.pow(Math.max(0, Math.sin(t * 0.9 + mp.phase) * Math.sin(t * 0.37 + mp.phase * 2.3)), 2);
      const gust = 0.35 + 0.65 * treePass;
      mp.mesh.material.opacity = 0.05 + 0.16 * gust * (0.7 + 0.3 * Math.sin(t * 7.0 + mp.phase));
      mp.mesh.position.x = -mp.side * (0.45 + 0.25 * Math.sin(t * 0.5 + mp.phase));
    }
    // moonlight intensity follows the same rhythm
    moon.intensity = 0.16 + 0.08 * Math.pow(Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1.3)), 2);
  }

  return {
    group, update, flames, pendants, curtains, steamSources, lights,
    moonLight: moon,
    bounds: { x: 1.22, zMin: -8.3, zMax: 8.3, eyeY: 1.58 },
  };
}
