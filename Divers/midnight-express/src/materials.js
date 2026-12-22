import * as THREE from 'three';
import * as TEX from './textures.js';

export function buildMaterials() {
  const wood = TEX.makeWood({ base: [78, 34, 19], planks: 5, vertical: true, seed: 7 });
  const woodFloor = TEX.makeWood({ base: [52, 26, 15], planks: 8, vertical: false, seed: 21 });
  const woodDark = TEX.makeWood({ base: [44, 20, 12], planks: 3, vertical: true, seed: 33 });
  const velvetTex = TEX.makeVelvet({ base: [13, 56, 42] });
  const velvetCurtainTex = TEX.makeVelvet({ base: [10, 46, 36], seed: 23 });
  const tuftedNormal = TEX.makeTuftedNormal(512, 4);
  const carpetTex = TEX.makeCarpet(1024);
  carpetTex.repeat.set(1, 6);
  const ceiling = TEX.makeCeiling(1024);
  ceiling.map.wrapS = ceiling.map.wrapT = THREE.RepeatWrapping;
  ceiling.emissive.wrapS = ceiling.emissive.wrapT = THREE.RepeatWrapping;
  const frost = TEX.makeFrost(512);
  const porcelain = TEX.makePorcelain(512);
  const linen = TEX.makeLinen(512);
  const stainedGlass = TEX.makeStainedGlass(512, 768);
  const brassRough = TEX.makeBrassRoughness(256);
  const leather = TEX.makeLeather(256);
  const leatherGreen = TEX.makeLeather(256, [30, 48, 36]);
  const marble = TEX.makeMarble(256);
  const bookPages = TEX.makeBookPages(512);
  const letter = TEX.makeLetter(256);
  const sprites = TEX.makeSprites();
  const paintings = [TEX.makePainting(0), TEX.makePainting(1), TEX.makePainting(2)];

  const M = {};

  M.mahogany = new THREE.MeshPhysicalMaterial({
    map: wood.map, bumpMap: wood.bump, bumpScale: 0.6,
    color: 0xffffff, roughness: 0.42, metalness: 0.0,
    clearcoat: 0.5, clearcoatRoughness: 0.28,
    envMapIntensity: 0.55,
  });
  M.mahoganyDark = new THREE.MeshPhysicalMaterial({
    map: woodDark.map, bumpMap: woodDark.bump, bumpScale: 0.5,
    roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35,
    envMapIntensity: 0.4,
  });
  M.floorWood = new THREE.MeshPhysicalMaterial({
    map: woodFloor.map, bumpMap: woodFloor.bump, bumpScale: 0.5,
    roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.22,
    envMapIntensity: 0.6,
  });
  M.brass = new THREE.MeshStandardMaterial({
    color: 0xc9a05a, metalness: 1.0, roughness: 0.32,
    roughnessMap: brassRough, envMapIntensity: 1.35,
  });
  M.brassAged = new THREE.MeshStandardMaterial({
    color: 0x8a6a3c, metalness: 1.0, roughness: 0.55,
    roughnessMap: brassRough, envMapIntensity: 1.0,
  });
  M.brassBright = new THREE.MeshStandardMaterial({
    color: 0xe8c37a, metalness: 1.0, roughness: 0.18,
    envMapIntensity: 1.6,
  });
  M.velvet = new THREE.MeshPhysicalMaterial({
    map: velvetTex, color: 0xffffff,
    roughness: 0.92, metalness: 0,
    sheen: 1.0, sheenColor: new THREE.Color(0x2e8a6a), sheenRoughness: 0.55,
    envMapIntensity: 0.35,
  });
  M.velvetTufted = new THREE.MeshPhysicalMaterial({
    map: velvetTex, normalMap: tuftedNormal, normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.9, metalness: 0,
    sheen: 1.0, sheenColor: new THREE.Color(0x2e8a6a), sheenRoughness: 0.5,
    envMapIntensity: 0.35,
  });
  M.velvetCurtain = new THREE.MeshPhysicalMaterial({
    map: velvetCurtainTex, color: 0xffffff, side: THREE.DoubleSide,
    roughness: 0.95,
    sheen: 1.0, sheenColor: new THREE.Color(0x1f6a52), sheenRoughness: 0.6,
    envMapIntensity: 0.3,
  });
  M.carpet = new THREE.MeshStandardMaterial({
    map: carpetTex, bumpMap: carpetTex, bumpScale: 0.35,
    roughness: 0.98, metalness: 0, envMapIntensity: 0.15,
  });
  M.ceiling = new THREE.MeshPhysicalMaterial({
    map: ceiling.map, emissiveMap: ceiling.emissive,
    emissive: new THREE.Color(0xffd98a), emissiveIntensity: 1.05,
    roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.12,
    envMapIntensity: 0.7, side: THREE.BackSide,
  });
  M.ceilingRib = new THREE.MeshStandardMaterial({
    color: 0x1a2242, metalness: 0.6, roughness: 0.35, envMapIntensity: 0.8,
  });
  M.porcelain = new THREE.MeshPhysicalMaterial({
    map: porcelain, roughness: 0.12, metalness: 0,
    clearcoat: 1.0, clearcoatRoughness: 0.08,
    envMapIntensity: 1.0,
    sheen: 0.25, sheenColor: new THREE.Color(0xfff4e0), sheenRoughness: 0.4,
  });
  M.linen = new THREE.MeshPhysicalMaterial({
    map: linen, roughness: 0.88, metalness: 0,
    sheen: 0.5, sheenColor: new THREE.Color(0xfff6e6), sheenRoughness: 0.7,
    envMapIntensity: 0.4, side: THREE.DoubleSide,
  });
  M.crystal = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.06,
    transmission: 0.92, thickness: 0.35, ior: 1.52,
    envMapIntensity: 1.4, transparent: true,
    attenuationColor: new THREE.Color(0xdfe8ff), attenuationDistance: 2,
    specularIntensity: 1.0,
  });
  M.windowGlass = new THREE.MeshPhysicalMaterial({
    color: 0x9fb4d8, metalness: 0, roughness: 0.08,
    transparent: true, opacity: 0.06,
    envMapIntensity: 1.4, side: THREE.DoubleSide,
    depthWrite: false,
  });
  M.candleWax = new THREE.MeshPhysicalMaterial({
    color: 0xf2e6c8, roughness: 0.45,
    sheen: 0.6, sheenColor: new THREE.Color(0xffe9c0), sheenRoughness: 0.5,
    emissive: new THREE.Color(0xffb35c), emissiveIntensity: 0.12,
    transmission: 0.25, thickness: 0.5,
  });
  M.lampshade = new THREE.MeshPhysicalMaterial({
    color: 0xf0d9a8, roughness: 0.6, side: THREE.DoubleSide,
    transmission: 0.55, thickness: 0.8,
    attenuationColor: new THREE.Color(0xffb45e), attenuationDistance: 0.6,
    emissive: new THREE.Color(0xff9d45), emissiveIntensity: 0.55,
    envMapIntensity: 0.4,
  });
  M.lampshadeGreen = new THREE.MeshPhysicalMaterial({
    color: 0x1d5c40, roughness: 0.5, side: THREE.DoubleSide,
    transmission: 0.35, thickness: 0.6,
    attenuationColor: new THREE.Color(0x7fd4a0), attenuationDistance: 0.5,
    emissive: new THREE.Color(0x2a7a4a), emissiveIntensity: 0.4,
  });
  M.stainedGlass = new THREE.MeshPhysicalMaterial({
    map: stainedGlass, emissiveMap: stainedGlass,
    emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.7,
    roughness: 0.15, metalness: 0,
    transmission: 0.25, thickness: 0.3,
    envMapIntensity: 1.0, side: THREE.DoubleSide,
  });
  M.frost = new THREE.MeshBasicMaterial({
    map: frost, transparent: true, opacity: 0.30,
    depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.NormalBlending, color: 0xdfeeff,
  });
  M.leather = new THREE.MeshStandardMaterial({
    map: leather, roughness: 0.62, metalness: 0, envMapIntensity: 0.5,
  });
  M.leatherGreen = new THREE.MeshStandardMaterial({
    map: leatherGreen, roughness: 0.6, metalness: 0, envMapIntensity: 0.5,
  });
  M.marble = new THREE.MeshPhysicalMaterial({
    map: marble, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.1,
    envMapIntensity: 0.9,
  });
  M.bookPages = new THREE.MeshStandardMaterial({
    map: bookPages, roughness: 0.9, metalness: 0, side: THREE.DoubleSide,
  });
  M.bookCover = new THREE.MeshStandardMaterial({
    color: 0x5a1a1e, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.5,
  });
  M.letter = new THREE.MeshStandardMaterial({
    map: letter, roughness: 0.95, side: THREE.DoubleSide,
  });
  M.waxSeal = new THREE.MeshPhysicalMaterial({
    color: 0x7a1420, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3,
  });
  M.silver = new THREE.MeshStandardMaterial({
    color: 0xd8dce2, metalness: 1.0, roughness: 0.22, envMapIntensity: 1.4,
  });
  M.blackIron = new THREE.MeshStandardMaterial({
    color: 0x1c1c22, metalness: 0.85, roughness: 0.5, envMapIntensity: 0.8,
  });
  M.goldFrame = new THREE.MeshStandardMaterial({
    color: 0xb8913f, metalness: 1.0, roughness: 0.38, envMapIntensity: 1.1,
  });
  M.paintings = paintings.map(t => new THREE.MeshStandardMaterial({
    map: t, roughness: 0.42, metalness: 0,
    emissive: new THREE.Color(0xffffff), emissiveMap: t, emissiveIntensity: 0.06,
    envMapIntensity: 0.4,
  }));
  M.coal = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 });
  M.greenShadeOuter = new THREE.MeshStandardMaterial({
    color: 0x0f3d2a, roughness: 0.4, metalness: 0.1,
    side: THREE.DoubleSide, envMapIntensity: 0.7,
  });

  /* sprite materials */
  M.glowSprite = new THREE.SpriteMaterial({
    map: sprites.glow, color: 0xffc478, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
  });
  M.flameSprite = new THREE.SpriteMaterial({
    map: sprites.flame, color: 0xffffff, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  M.softSprite = new THREE.SpriteMaterial({
    map: sprites.soft, color: 0xbfd4ff, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5,
  });

  M.sprites = sprites;
  M.textures = { frost, stainedGlass, carpetTex, ceiling };

  /* shared small materials (also improves static-geometry merging) */
  M.tea = new THREE.MeshPhysicalMaterial({ color: 0x3a1c0e, roughness: 0.15, clearcoat: 1 });
  M.globeGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(1.4) });
  M.brassAgedDouble = M.brassAged.clone();
  M.brassAgedDouble.side = THREE.DoubleSide;
  M.aoShadow = new THREE.MeshBasicMaterial({
    map: sprites.soft, color: 0x000000, transparent: true,
    opacity: 0.4, depthWrite: false,
  });

  return M;
}

/* Procedural environment maps: a tiny "studio" of warm lamps and cool windows,
   prefiltered with PMREM so brass, glass and varnish have something to reflect.
   Returns { interior, exterior } — the exterior variant is sky-only for snow,
   ice and mountain reflections. */
export function buildEnvironment(renderer) {
  const make = (withInterior) => {
    const envScene = new THREE.Scene();

    const skyGeo = new THREE.SphereGeometry(50, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {},
      vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        varying vec3 vPos;
        void main(){
          vec3 d = normalize(vPos);
          float h = d.y * 0.5 + 0.5;
          vec3 top = vec3(0.012, 0.02, 0.06);
          vec3 mid = vec3(0.03, 0.07, 0.12);
          vec3 bot = vec3(0.06, 0.08, 0.12);
          vec3 col = mix(bot, mid, smoothstep(0.0, 0.55, h));
          col = mix(col, top, smoothstep(0.5, 1.0, h));
          float band = exp(-pow((h - 0.62) * 6.0, 2.0));
          col += vec3(0.02, 0.12, 0.09) * band * (0.6 + 0.4 * sin(d.x * 9.0 + d.z * 5.0));
          // moon
          vec3 md = normalize(vec3(0.75, 0.42, -0.35));
          float m = max(dot(d, md), 0.0);
          col += vec3(0.8, 0.88, 1.0) * (pow(m, 900.0) * 8.0 + pow(m, 60.0) * 0.25);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    if (withInterior) {
      const warmPanel = (x, y, z, w, h, intensity, color) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
        );
        m.position.set(x, y, z);
        m.lookAt(0, y, 0);
        envScene.add(m);
      };
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        warmPanel(Math.cos(a) * 20, -2, Math.sin(a) * 20, 3.5, 2.2, 6.0, 0xffb45e);
      }
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + 0.3;
        warmPanel(Math.cos(a) * 24, 6, Math.sin(a) * 24, 5, 6, 1.6, 0x8fb4ff);
      }
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  };

  return { interior: make(true), exterior: make(false) };
}
