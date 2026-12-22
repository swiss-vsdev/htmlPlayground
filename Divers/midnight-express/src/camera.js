import * as THREE from 'three';
import { clamp, easeInOut, lerp } from './util.js';

/* ------------------------------------------------------------------ */
/*  cinematic director — a slow, composed journey through the carriage */
/* ------------------------------------------------------------------ */

const SHOTS = [
  { // 0 — establishing, down the aisle
    posA: [0.0, 1.78, -8.1], posB: [0.0, 1.72, -6.2],
    lookA: [0.0, 1.42, 4.0], lookB: [0.1, 1.40, 8.0],
    fov: 54, dur: 15,
  },
  { // 1 — candlelit table close-up
    posA: [0.30, 1.44, -5.05], posB: [0.52, 1.38, -5.45],
    lookA: [1.02, 0.88, -6.55], lookB: [1.05, 0.84, -6.6],
    fov: 40, dur: 11,
  },
  { // 2 — out the window toward the moon & aurora
    posA: [0.42, 1.60, -2.05], posB: [0.60, 1.62, -2.35],
    lookA: [3.0, 2.0, -6.0], lookB: [4.5, 2.6, -1.5],
    fov: 46, dur: 13,
  },
  { // 3 — low tracking shot down the carriage
    posA: [-0.32, 1.18, 7.6], posB: [-0.30, 1.22, 3.6],
    lookA: [0.25, 1.30, -1.0], lookB: [0.20, 1.38, -7.0],
    fov: 50, dur: 13,
  },
  { // 4 — the constellation ceiling
    posA: [0.0, 1.52, 0.6], posB: [0.0, 1.56, -0.4],
    lookA: [0.0, 2.92, -2.2], lookB: [0.0, 2.98, 1.8],
    fov: 58, dur: 10,
  },
  { // 5 — the green banker's lamp
    posA: [-0.15, 1.46, 1.75], posB: [-0.38, 1.40, 1.25],
    lookA: [-1.02, 0.92, 0.05], lookB: [-1.05, 0.88, -0.15],
    fov: 38, dur: 11,
  },
  { // 6 — window seat, watching the world drift by
    posA: [0.95, 1.52, 6.35], posB: [1.02, 1.54, 6.75],
    lookA: [2.6, 1.85, 4.2], lookB: [3.8, 2.15, 8.2],
    fov: 50, dur: 15,
  },
  { // 7 — the stained-glass door
    posA: [0.0, 1.62, 6.6], posB: [0.0, 1.64, 7.5],
    lookA: [0.0, 1.72, 9.0], lookB: [0.0, 1.78, 9.0],
    fov: 44, dur: 9,
  },
  { // 8 — across the tables, warm bokeh
    posA: [0.55, 1.62, -1.2], posB: [0.35, 1.58, -2.6],
    lookA: [-1.1, 1.05, -6.2], lookB: [-1.05, 1.00, -6.6],
    fov: 42, dur: 12,
  },
];

export class Director {
  constructor(camera) {
    this.camera = camera;
    this.shotIndex = 0;
    this.shotTime = 0;
    this.enabled = true;
    this.blend = 1; // fade-in on cuts
    this.tmpPos = new THREE.Vector3();
    this.tmpLook = new THREE.Vector3();
  }

  goToShot(i) {
    this.shotIndex = ((i % SHOTS.length) + SHOTS.length) % SHOTS.length;
    this.shotTime = 0;
    this.blend = 0;
  }

  update(t, dt) {
    if (!this.enabled) return;
    const shot = SHOTS[this.shotIndex];
    this.shotTime += dt;
    if (this.shotTime > shot.dur) {
      this.goToShot(this.shotIndex + 1);
    }
    const s = SHOTS[this.shotIndex];
    const k = easeInOut(clamp(this.shotTime / s.dur, 0, 1));
    // slow drift within the shot
    this.tmpPos.set(
      lerp(s.posA[0], s.posB[0], k),
      lerp(s.posA[1], s.posB[1], k),
      lerp(s.posA[2], s.posB[2], k)
    );
    this.tmpLook.set(
      lerp(s.lookA[0], s.lookB[0], k),
      lerp(s.lookA[1], s.lookB[1], k),
      lerp(s.lookA[2], s.lookB[2], k)
    );
    // faint handheld life
    const hx = Math.sin(t * 0.7) * 0.004 + Math.sin(t * 1.31) * 0.002;
    const hy = Math.sin(t * 0.53 + 1.2) * 0.003 + Math.sin(t * 1.07) * 0.0015;
    this.tmpPos.x += hx;
    this.tmpPos.y += hy;
    this.camera.position.copy(this.tmpPos);
    this.camera.fov = lerp(this.camera.fov, s.fov, 1 - Math.pow(0.001, dt));
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.tmpLook);
    this.blend = Math.min(1, this.blend + dt * 1.5);
  }
}

/* ------------------------------------------------------------------ */
/*  first-person exploration                                           */
/* ------------------------------------------------------------------ */

export class FreeLook {
  constructor(camera, domElement, bounds) {
    this.camera = camera;
    this.dom = domElement;
    this.bounds = bounds;
    this.enabled = false;
    this.yaw = 0;
    this.pitch = 0;
    this.keys = {};
    this.velocity = new THREE.Vector3();
    this.bobPhase = 0;
    this.dragging = false;
    this.onModeChange = null;

    this._onMouseMove = (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.dom || this.dragging) {
        const mx = e.movementX || 0, my = e.movementY || 0;
        this.yaw -= mx * 0.0022;
        this.pitch -= my * 0.0022;
        this.pitch = clamp(this.pitch, -1.35, 1.35);
      }
    };
    this._onDown = (e) => {
      if (!this.enabled) return;
      this.dragging = true;
    };
    this._onUp = () => { this.dragging = false; };
    this._onKey = (e) => {
      this.keys[e.code] = e.type === 'keydown';
    };
    document.addEventListener('mousemove', this._onMouseMove);
    this.dom.addEventListener('mousedown', this._onDown);
    document.addEventListener('mouseup', this._onUp);
    document.addEventListener('keydown', this._onKey);
    document.addEventListener('keyup', this._onKey);
  }

  enter() {
    this.enabled = true;
    // derive yaw/pitch from current camera orientation for a seamless switch
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    this.yaw = Math.atan2(-dir.x, -dir.z);
    this.pitch = Math.asin(clamp(dir.y, -1, 1));
    this.camera.position.y = this.bounds.eyeY;
    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();
  }

  exit() {
    this.enabled = false;
    this.dragging = false;
    this.keys = {};
  }

  update(t, dt) {
    if (!this.enabled) return;
    const speed = (this.keys['ShiftLeft'] ? 2.6 : 1.5) * dt;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const move = new THREE.Vector3();
    if (this.keys['KeyW'] || this.keys['ArrowUp']) move.add(forward);
    if (this.keys['KeyS'] || this.keys['ArrowDown']) move.sub(forward);
    if (this.keys['KeyD'] || this.keys['ArrowRight']) move.add(right);
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) move.sub(right);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      this.bobPhase += dt * 7.5;
    }
    this.camera.position.add(move);
    // keep inside the carriage
    const b = this.bounds;
    this.camera.position.x = clamp(this.camera.position.x, -b.x, b.x);
    this.camera.position.z = clamp(this.camera.position.z, b.zMin, b.zMax);
    const bob = move.lengthSq() > 0 ? Math.sin(this.bobPhase) * 0.012 : 0;
    this.camera.position.y = b.eyeY + bob;
    // look
    const dir = new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch)
    );
    this.camera.lookAt(this.camera.position.clone().add(dir));
  }
}

export { SHOTS };
