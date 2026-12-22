import * as THREE from 'three';
import { rand, mulberry32 } from './util.js';

/* ------------------------------------------------------------------ */
/*  steam curling from hot cups & teapots                              */
/* ------------------------------------------------------------------ */

class SteamSystem {
  constructor(source, sprite, pixelScale) {
    this.source = source;
    this.count = 16;
    this.particles = [];
    const r = mulberry32(Math.floor(source.pos.x * 1000 + source.pos.z * 77) + 5);
    for (let i = 0; i < this.count; i++) {
      this.particles.push({
        age: r() * 2.2,
        life: 1.6 + r() * 1.4,
        phase: r() * Math.PI * 2,
        speed: 0.6 + r() * 0.5,
        size: 0.05 + r() * 0.05,
        ox: (r() - 0.5) * source.spread * 2,
        oz: (r() - 0.5) * source.spread * 2,
      });
    }
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(this.count * 3);
    this.alphas = new Float32Array(this.count);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(this.count).fill(1), 1));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTex: { value: sprite },
        uScale: { value: pixelScale },
        uColor: { value: new THREE.Color(0xcfd8e8) },
      },
      vertexShader: `
        attribute float aAlpha;
        attribute float aSize;
        uniform float uScale;
        varying float vAlpha;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 128.0);
          vAlpha = aAlpha;
        }`,
      fragmentShader: `
        uniform sampler2D uTex;
        uniform vec3 uColor;
        varying float vAlpha;
        void main(){
          vec4 t = texture2D(uTex, gl_PointCoord);
          gl_FragColor = vec4(uColor, t.a * vAlpha * 0.16);
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  update(t, dt) {
    const src = this.source;
    for (let i = 0; i < this.count; i++) {
      const p = this.particles[i];
      p.age += dt * p.speed * src.rate;
      if (p.age > p.life) {
        p.age = 0;
        p.phase = Math.random() * Math.PI * 2;
      }
      const a = p.age;
      const rise = a * 0.16;
      const curl = a * 1.6 + p.phase;
      this.positions[i * 3] = src.pos.x + p.ox + Math.sin(curl) * 0.018 * a + Math.sin(curl * 2.3) * 0.006 * a;
      this.positions[i * 3 + 1] = src.pos.y + rise;
      this.positions[i * 3 + 2] = src.pos.z + p.oz + Math.cos(curl * 0.8) * 0.015 * a;
      const fadeIn = Math.min(1, a * 6);
      const fadeOut = Math.max(0, 1 - a / p.life);
      this.alphas[i] = fadeIn * fadeOut * fadeOut;
      this.geo.attributes.aSize.array[i] = p.size * (1 + a * 1.6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/*  dust motes drifting in the lamplight                               */
/* ------------------------------------------------------------------ */

function makeDust(sprite, pixelScale) {
  const N = 240;
  const r = mulberry32(31337);
  const base = new Float32Array(N * 3);
  const phase = new Float32Array(N);
  const size = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    base[i * 3] = (r() - 0.5) * 2.6;
    base[i * 3 + 1] = 0.3 + r() * 2.4;
    base[i * 3 + 2] = (r() - 0.5) * 17;
    phase[i] = r() * Math.PI * 2;
    size[i] = 0.004 + r() * 0.008;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uTex: { value: sprite },
      uScale: { value: pixelScale },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aSize;
      uniform float uTime;
      uniform float uScale;
      varying float vAlpha;
      void main(){
        vec3 p = position;
        p.x += sin(uTime * 0.11 + aPhase) * 0.14 + sin(uTime * 0.037 + aPhase * 2.0) * 0.08;
        p.y += sin(uTime * 0.07 + aPhase * 1.3) * 0.10;
        p.z += cos(uTime * 0.09 + aPhase * 0.7) * 0.12;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * uScale / -mv.z, 1.0, 24.0);
        vAlpha = (0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * 0.8 + aPhase * 3.0), 2.0));
      }`,
    fragmentShader: `
      uniform sampler2D uTex;
      varying float vAlpha;
      void main(){
        vec4 t = texture2D(uTex, gl_PointCoord);
        gl_FragColor = vec4(vec3(1.0, 0.83, 0.6), t.a * vAlpha * 0.30);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  return points;
}

/* ------------------------------------------------------------------ */

export function buildEffects(scene, carriage, sprites, pixelScale) {
  const steam = carriage.steamSources.map(s => new SteamSystem(s, sprites.soft, pixelScale));
  steam.forEach(s => scene.add(s.points));
  const dust = makeDust(sprites.soft, pixelScale);
  scene.add(dust);

  function update(t, dt) {
    steam.forEach(s => s.update(t, dt));
    dust.material.uniforms.uTime.value = t;
  }
  function setPixelScale(s) {
    steam.forEach(st => st.mat.uniforms.uScale.value = s);
    dust.material.uniforms.uScale.value = s;
  }
  return { update, setPixelScale };
}
