import * as THREE from 'three';
import { buildMaterials, buildEnvironment } from './materials.js';
import { buildCarriage } from './carriage.js';
import { buildExterior } from './exterior.js';
import { buildEffects } from './effects.js';
import { buildPost } from './post.js';
import { Director, FreeLook } from './camera.js';
import { mergeStatic } from './merge.js';

/* ------------------------------------------------------------------ */
/*  boot                                                               */
/* ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);
const LOW_Q = params.get('q') === 'low';
const START_T = parseFloat(params.get('t') || '0');
const START_SHOT = params.has('shot') ? parseInt(params.get('shot')) : 0;
const DEBUG_CAM = params.has('cam') ? params.get('cam').split(',').map(Number) : null;
const DEBUG_LOOK = params.has('look') ? params.get('look').split(',').map(Number) : null;
const DEBUG_FOV = params.has('fov') ? parseFloat(params.get('fov')) : null;
const FREEZE = params.has('freeze');

const renderer = new THREE.WebGLRenderer({
  antialias: false,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(LOW_Q ? 1 : Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x0b1226, 30, 750);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.08, 4200);
camera.position.set(0, 1.7, -8);

/* environment reflections */
const envMaps = buildEnvironment(renderer);
scene.environment = envMaps.interior;

/* world */
const M = buildMaterials();
const carriage = buildCarriage(M);
scene.add(carriage.group);
const mergeInfo = mergeStatic(carriage.group);
console.log(`merged static geometry: ${mergeInfo.removed} meshes -> ${mergeInfo.mergedMeshes} draw calls`);

const exterior = buildExterior(M, envMaps, M.sprites);
scene.add(exterior.group);

/* pixel scale for point sprites */
function pixelScale() {
  return renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}
const effects = buildEffects(scene, carriage, M.sprites, pixelScale());
exterior.setSnowScale(pixelScale());

/* post-processing */
const post = buildPost(renderer, scene, camera, window.innerWidth, window.innerHeight);

/* camera direction */
const director = new Director(camera);
director.goToShot(START_SHOT);
const freeLook = new FreeLook(camera, renderer.domElement, carriage.bounds);

/* ------------------------------------------------------------------ */
/*  input                                                              */
/* ------------------------------------------------------------------ */

const hint = document.getElementById('hint');
let hintTimer = null;
function showHint(html, ms = 5200) {
  hint.innerHTML = html;
  hint.classList.add('show');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => hint.classList.remove('show'), ms);
}

let mode = 'cinematic';
function setMode(m) {
  mode = m;
  if (m === 'free') {
    director.enabled = false;
    freeLook.enter();
    showHint('<b>W A S D</b> walk &nbsp;·&nbsp; <b>mouse</b> look &nbsp;·&nbsp; <b>C</b> cinematic', 6000);
  } else {
    freeLook.exit();
    director.enabled = true;
    if (document.pointerLockElement) document.exitPointerLock();
    showHint('<b>click</b> to explore the carriage', 4200);
  }
}

renderer.domElement.addEventListener('click', () => {
  if (mode === 'cinematic') {
    setMode('free');
    renderer.domElement.requestPointerLock?.();
  }
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && mode === 'free') setMode('cinematic');
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC') {
    setMode(mode === 'cinematic' ? 'free' : 'cinematic');
    if (mode === 'free') renderer.domElement.requestPointerLock?.();
  }
});

/* ------------------------------------------------------------------ */
/*  resize                                                             */
/* ------------------------------------------------------------------ */

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post.setSize(w, h, renderer.getPixelRatio());
  const ps = pixelScale();
  effects.setPixelScale(ps);
  exterior.setSnowScale(ps);
}
window.addEventListener('resize', onResize);

/* ------------------------------------------------------------------ */
/*  loop                                                               */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
let t = START_T;
let firstFrame = true;

function applyTrainSway(t) {
  // gentle rhythmic motion of the carriage beneath the passenger
  const roll = Math.sin(t * 1.9) * 0.0032 + Math.sin(t * 4.7 + 1.3) * 0.0011;
  const bob = Math.sin(t * 2.3) * 0.0038 + Math.sin(t * 5.1 + 0.7) * 0.0014;
  // rail joints: a soft double-jolt every few seconds
  const period = 2.9;
  const ph = (t % period) / period;
  const jolt = Math.exp(-ph * 9) * Math.sin(ph * 46) * 0.005
             + Math.exp(-Math.max(0, ph - 0.12) * 9) * Math.sin(Math.max(0, ph - 0.12) * 46) * 0.0035 * (ph > 0.12 ? 1 : 0);
  camera.position.y += bob + jolt;
  camera.rotateZ(roll + jolt * 0.15);
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!FREEZE) t += dt;

  if (DEBUG_CAM) {
    camera.position.set(DEBUG_CAM[0], DEBUG_CAM[1], DEBUG_CAM[2]);
    if (DEBUG_LOOK) camera.lookAt(DEBUG_LOOK[0], DEBUG_LOOK[1], DEBUG_LOOK[2]);
    if (DEBUG_FOV) { camera.fov = DEBUG_FOV; camera.updateProjectionMatrix(); }
  } else if (mode === 'cinematic') {
    director.update(t, dt);
  } else {
    freeLook.update(t, dt);
  }

  if (!DEBUG_CAM) applyTrainSway(t);

  carriage.update(t, dt, camera);
  exterior.update(t, dt, camera);
  effects.update(t, dt);

  post.cinema.material.uniforms.uTime.value = t;
  post.composer.render();

  if (firstFrame) {
    firstFrame = false;
    window.__ready = true;
    document.getElementById('loader').classList.add('done');
    document.getElementById('fade').classList.add('out');
    if (!DEBUG_CAM) {
      setTimeout(() => showHint('<b>click</b> to explore &nbsp;·&nbsp; <b>C</b> cinematic tour', 6500), 2600);
    }
  }
}
frame();

/* debug hooks for automated screenshots */
window.__app = {
  setCam(px, py, pz, lx, ly, lz, fov) {
    camera.position.set(px, py, pz);
    camera.lookAt(lx, ly, lz);
    if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
    director.enabled = false;
    freeLook.exit();
    mode = 'debug';
  },
  setTime(v) { t = v; },
  setShot(i) { mode = 'cinematic'; director.enabled = true; freeLook.exit(); director.goToShot(i); },
  get mode() { return mode; },
};
window.__debug = { scene, camera, exterior, carriage, THREE };
