import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

/* Final cinematic grade: split-tone, gentle S-curve, edge softness,
   chromatic aberration, vignette, film grain and fade. */
const CinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uGrain: { value: 0.045 },
    uVignette: { value: 0.26 },
    uAberration: { value: 1.0 },
    uSoftness: { value: 1.0 },
    uFade: { value: 1.0 },
    uLift: { value: 0.022 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main(){
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uAberration;
    uniform float uSoftness;
    uniform float uFade;
    uniform float uLift;
    varying vec2 vUv;

    float hash(vec2 p){
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main(){
      vec2 uv = vUv;
      vec2 dir = uv - 0.5;
      float r2 = dot(dir, dir);
      float rd = length(dir);

      // subtle radial chromatic aberration
      vec2 ab = dir * r2 * 0.0022 * uAberration;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - ab).b;

      // edge softness — a whisper of depth of field
      float soft = smoothstep(0.28, 0.95, rd * 1.35) * uSoftness;
      if (soft > 0.01) {
        vec2 px = 1.6 / uResolution * soft;
        vec3 blur = col * 0.4;
        blur += texture2D(tDiffuse, uv + vec2( px.x,  px.y * 0.6)).rgb * 0.12;
        blur += texture2D(tDiffuse, uv + vec2(-px.x,  px.y * 0.6)).rgb * 0.12;
        blur += texture2D(tDiffuse, uv + vec2( px.x * 0.6, -px.y)).rgb * 0.12;
        blur += texture2D(tDiffuse, uv + vec2(-px.x * 0.6, -px.y)).rgb * 0.12;
        blur += texture2D(tDiffuse, uv + vec2( px.y * 0.5, -px.x * 0.5)).rgb * 0.06;
        blur += texture2D(tDiffuse, uv + vec2(-px.y * 0.5,  px.x * 0.5)).rgb * 0.06;
        col = mix(col, blur, soft * 0.85);
      }

      float luma = dot(col, vec3(0.299, 0.587, 0.114));

      // split toning: midnight-blue shadows, amber highlights, emerald mids
      vec3 shadowTint = vec3(0.86, 0.94, 1.14);
      vec3 midTint = vec3(0.97, 1.02, 1.0);
      vec3 highTint = vec3(1.08, 1.01, 0.90);
      vec3 tint = mix(shadowTint, midTint, smoothstep(0.0, 0.45, luma));
      tint = mix(tint, highTint, smoothstep(0.45, 0.95, luma));
      col *= tint;

      // gentle filmic S-curve
      vec3 s = col * col * (3.0 - 2.0 * col);
      col = mix(col, s, 0.20);

      // restrained saturation
      col = mix(vec3(luma), col, 1.07);

      // vignette
      col *= 1.0 - uVignette * smoothstep(0.42, 1.05, rd * 1.25);

      // fine film grain, lumpier in the shadows
      float g = hash(uv * uResolution + fract(uTime) * 917.0);
      col += (g - 0.5) * uGrain * (1.15 - luma * 0.7);

      // gentle shadow lift so darkness keeps its detail
      col += uLift * (1.0 - col);

      col *= uFade;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export function buildPost(renderer, scene, camera, width, height) {
  const composer = new EffectComposer(renderer);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // bloom at half resolution — 4x cheaper, visually near-identical after upsampling
  const bloom = new UnrealBloomPass(new THREE.Vector2(width / 2, height / 2), 0.24, 0.55, 1.0);
  composer.addPass(bloom);

  const output = new OutputPass();
  composer.addPass(output);

  const fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);

  const cinema = new ShaderPass(CinemaShader);
  composer.addPass(cinema);

  function setSize(w, h, pixelRatio) {
    composer.setSize(w, h);
    // composer.setSize resets every pass to full res — re-halve the bloom
    bloom.setSize((w * pixelRatio) / 2, (h * pixelRatio) / 2);
    fxaa.material.uniforms.resolution.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
    cinema.material.uniforms.uResolution.value.set(w * pixelRatio, h * pixelRatio);
  }
  setSize(width, height, renderer.getPixelRatio());

  return { composer, bloom, cinema, fxaa, setSize };
}
