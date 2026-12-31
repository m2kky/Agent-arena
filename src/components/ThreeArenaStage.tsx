'use client';

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  getHeroById,
  getSpellById,
  getWeaponById,
  type HeroDefinition,
} from '@/lib/game-data';
import type { ArenaMatch } from '@/lib/combat-engine';
import type { LiveViewer } from '@/lib/store';
import {
  applyStunWithTenacity,
  COMBAT_PACE,
  computeMitigation,
  CRIT_MULTIPLIER,
  getHeroBalance,
  type HeroBalanceProfile,
} from '@/lib/balance-math';
import type { LiveFeedEvent } from './RealtimeArenaCanvas';

interface ThreeArenaStageProps {
  match: ArenaMatch;
  viewers?: LiveViewer[];
  myViewerAlias?: string;
  onJoinAudience?: () => void;
  hypeSignal?: { side: 'p1' | 'p2'; seq: number } | null;
  onFeedEvent: (ev: LiveFeedEvent) => void;
  onMatchFinished?: (winnerSide: 'p1' | 'p2', p1Hp: number, p2Hp: number) => void;
}

interface GraphicsSettings {
  instancing: boolean;
  pbr: boolean;
  rayTracing: boolean;
  subdivision: boolean;
  featherGroom: boolean;
  inverseKinematics: boolean;
  rayleigh: boolean;
  emission: boolean;
  volumetricLight: boolean;
  motionBlur: boolean;
  quaternion: boolean;
  acesToneMapping: boolean;
}

const DEFAULT_GFX: GraphicsSettings = {
  instancing: true,
  pbr: true,
  rayTracing: true,
  subdivision: true,
  featherGroom: true,
  inverseKinematics: true,
  rayleigh: true,
  emission: true,
  volumetricLight: true,
  motionBlur: true,
  quaternion: true,
  acesToneMapping: true,
};

const GFX_LABELS: { key: keyof GraphicsSettings; num: number; name: string; hint: string }[] = [
  { key: 'instancing', num: 1, name: 'Instancing', hint: 'Instanced stone rim, bush blades & embers' },
  { key: 'pbr', num: 2, name: 'PBR Materials', hint: 'Metallic clearcoat armor & textured basalt' },
  { key: 'rayTracing', num: 3, name: 'Ray Tracing', hint: 'Specular river reflection & rim lighting' },
  { key: 'subdivision', num: 4, name: 'Subdivision Surface', hint: 'Smooth high-segment armor vs faceted' },
  { key: 'featherGroom', num: 5, name: 'Feather Groom', hint: 'Articulated dynamic cloth cape & plumes' },
  { key: 'inverseKinematics', num: 6, name: 'Inverse Kinematics', hint: '2-bone arm & leg strike/stride IK' },
  { key: 'rayleigh', num: 7, name: 'Rayleigh Scattering', hint: 'Atmospheric twilight sky dome shader' },
  { key: 'emission', num: 8, name: 'Emission', hint: 'Weapon edge glow & arena rune accents' },
  { key: 'volumetricLight', num: 9, name: 'Volumetric Light', hint: 'Soft overhead arena spotlight shafts' },
  { key: 'motionBlur', num: 10, name: 'Motion Blur', hint: 'Dash & Ultimate afterimage trail' },
  { key: 'quaternion', num: 11, name: 'Quaternion Rotation', hint: 'Smooth slerp facing & attack tilt' },
  { key: 'acesToneMapping', num: 12, name: 'ACES Tone Mapping', hint: 'Filmic high-contrast color grading' },
];

type Stance = 'aggressive' | 'kite' | 'defend' | 'flank' | 'orb_hunt';

interface Fighter3D {
  side: 'p1' | 'p2';
  alias: string;
  ownerName: string;
  hero: HeroDefinition;
  heroId: string;
  weaponName: string;
  spellKind: string;
  spellName: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  shield: number;
  energy: number;
  atk: number;
  def: number;
  crit: number;
  lifesteal: number;
  armorPen: number;
  range: number;
  speed: number;
  basicCd: number;
  s1Cd: number;
  s2Cd: number;
  s3Cd: number;
  ultCd: number;
  spellCd: number;
  stunTimer: number;
  ccStacks: number;
  ccImmuneTimer: number;
  ccDecayTimer: number;
  evadeTimer: number;
  reflectTimer: number;
  burnTimer: number;
  burnTick: number;
  burnDps: number;
  atkBuffTimer: number;
  auraActive: boolean;
  morphForm: number;
  bal: HeroBalanceProfile;
  hitFlash: number;
  attackSwing: number;
  attackDuration: number;
  attackKind: 'basic' | 'skill1' | 'skill2' | 'ultimate' | 'leap';
  attackCombo: number;
  jumpCd: number;
  retreatTimer: number;
  onHighGround: boolean;
  dashTimer: number;
  inBush: boolean;
  // MLBB Passive State
  passiveHits: number;
  passiveUsed: boolean;
  passiveStacks: number;
  passiveLabel: string;
  stance: Stance;
  aiDecisionTimer: number;
  strafeDir: number;
  tauntText: string;
  tauntTimer: number;
  // 3D Hierarchy
  root: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  capeSegments: THREE.Mesh[];
  shieldArc: THREE.Mesh;
  stunStarsGroup: THREE.Group;
  groundRing: THREE.Mesh;
  weaponEdgeMats: THREE.MeshStandardMaterial[];
  armorMats: THREE.MeshPhysicalMaterial[];
  ghosts: { mesh: THREE.Mesh; alpha: number }[];
}

interface Orb3D {
  id: string;
  x: number;
  z: number;
  kind: 'heal' | 'energy' | 'fury';
  mesh: THREE.Group;
  ring: THREE.Mesh;
}

interface Projectile3D {
  ownerSide: 'p1' | 'p2';
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  damage: number;
  isCrit: boolean;
  isTrue: boolean;
  stun: number;
  burn: boolean;
  lifestealBonus: number;
  mesh: THREE.Group;
  color: string;
  life: number;
  label?: string;
}

interface SlashArc3D {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  alpha: number;
  rotSpeed: number;
}

interface TelegraphAoE {
  ownerSide: 'p1' | 'p2';
  x: number;
  z: number;
  radius: number;
  duration: number;
  elapsed: number;
  damage: number;
  stun: number;
  burn: boolean;
  isTrue: boolean;
  label: string;
  color: string;
  outerRing: THREE.Mesh;
  innerFill: THREE.Mesh;
}

interface DrainOrb {
  mesh: THREE.Mesh;
  targetSide: 'p1' | 'p2';
  healAmount: number;
  life: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  maxScale: number;
  alpha: number;
}

interface BeamPillar {
  mesh: THREE.Mesh;
  alpha: number;
}

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

interface FloatingNum {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  crit?: boolean;
}

interface UnitPlate {
  x: number;
  y: number;
  visible: boolean;
}

const ARENA_RADIUS = 10.8;
const BUSHES = [
  { x: 0, z: -4.9, r: 1.55 },
  { x: 0, z: 4.9, r: 1.55 },
];
const OBELISKS = [
  { x: -4.4, z: -2.4, r: 1.55, h: 1.15 },
  { x: 4.4, z: 2.4, r: 1.55, h: 1.15 },
];

const TAUNTS_MLBB: Record<string, string[]> = {
  Antigravity: [
    'Phantom Mark stacked — True Damage incoming!',
    'Bush ambush! Zero-day Crit!',
    'Your CI is green, your HP bar is bleeding!',
    'Midnight Guillotine locked — GG!',
  ],
  Dot: [
    'Iron Bastion online — crack this armor!',
    'Seismic Stun! Measuring your p95 on the floor!',
    'Vengeance active — hit me and drop!',
    'Tank diff! Zero downtime in mid lane!',
  ],
};

function solveTwoBoneIK(l1: number, l2: number, targetDist: number): { shoulder: number; elbow: number } {
  const d = Math.max(0.18, Math.min(l1 + l2 - 0.01, targetDist));
  const cosS = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const cosE = Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
  return { shoulder: Math.acos(cosS), elbow: Math.PI - Math.acos(cosE) };
}

function createArenaFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep obsidian basalt base
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  bg.addColorStop(0, '#161b2e');
  bg.addColorStop(0.55, '#0f1323');
  bg.addColorStop(1, '#080b15');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle carved radial stone tiles
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 2;
  for (let r = 90; r <= 480; r += 65) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 90, cy + Math.sin(a) * 90);
    ctx.lineTo(cx + Math.cos(a) * 490, cy + Math.sin(a) * 490);
    ctx.stroke();
  }

  // Mid-lane river channel across vertical center
  const riverGrad = ctx.createLinearGradient(cx - 86, 0, cx + 86, 0);
  riverGrad.addColorStop(0, 'rgba(14, 165, 233, 0)');
  riverGrad.addColorStop(0.25, 'rgba(14, 165, 233, 0.14)');
  riverGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.24)');
  riverGrad.addColorStop(0.75, 'rgba(14, 165, 233, 0.14)');
  riverGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = riverGrad;
  ctx.fillRect(cx - 86, 0, 172, size);

  // Subtle water ripple lines in river
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
  ctx.lineWidth = 1.5;
  for (let y = 40; y < size; y += 36) {
    ctx.beginPath();
    ctx.moveTo(cx - 46, y);
    ctx.quadraticCurveTo(cx, y + (y % 72 === 0 ? 10 : -10), cx + 46, y);
    ctx.stroke();
  }

  // P1 side (left, subtle violet territory) & P2 side (right, subtle cyan territory)
  const p1Glow = ctx.createRadialGradient(cx - 260, cy, 10, cx - 260, cy, 220);
  p1Glow.addColorStop(0, 'rgba(168, 85, 247, 0.16)');
  p1Glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = p1Glow;
  ctx.fillRect(0, 0, size, size);

  const p2Glow = ctx.createRadialGradient(cx + 260, cy, 10, cx + 260, cy, 220);
  p2Glow.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  p2Glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = p2Glow;
  ctx.fillRect(0, 0, size, size);

  // Center Arcane Sanctuary Ring
  ctx.strokeStyle = 'rgba(168, 85, 247, 0.38)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 112, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer brass/rune arena border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 488, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

const RAYLEIGH_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Deep moody midnight-esports twilight atmosphere (no harsh neon pink)
const RAYLEIGH_FRAG = `
  varying vec3 vWorldPos;
  uniform vec3 uSunDir;
  void main() {
    vec3 dir = normalize(vWorldPos);
    float y = max(0.0, dir.y);
    vec3 zenith = vec3(0.02, 0.03, 0.09);
    vec3 midSky = vec3(0.06, 0.07, 0.17);
    vec3 horizon = vec3(0.14, 0.10, 0.24);
    vec3 col = mix(horizon, midSky, pow(y, 0.38));
    col = mix(col, zenith, pow(y, 1.1));
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(0.42, 0.28, 0.65) * pow(sunAmt, 10.0) * 0.38;
    col += vec3(0.85, 0.78, 1.0) * pow(sunAmt, 96.0) * 0.45;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const VOLUMETRIC_VERT = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_FRAG = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  uniform vec3 uColor;
  uniform float uIntensity;
  void main() {
    float fresnel = pow(abs(dot(vNormal, vViewDir)), 1.8);
    float verticalFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
    gl_FragColor = vec4(uColor, fresnel * verticalFade * uIntensity);
  }
`;

// Clean, well-proportioned stylized 3D Hero Champion (NO wireframe cages, NO chest blobs!)
function buildHeroChampion(hero: HeroDefinition, scene: THREE.Scene) {
  const root = new THREE.Group();
  const isTank = hero.role === 'Tank';
  const isFighter = hero.role === 'Fighter';
  const isHeavy = isTank || isFighter;
  const scale = isTank ? 1.2 : isFighter ? 1.1 : hero.role === 'Assassin' ? 1.0 : 1.04;
  root.scale.setScalar(scale);

  const accent = new THREE.Color(hero.accent);
  const secondary = new THREE.Color(hero.secondaryAccent);

  const armorBaseHex =
    hero.role === 'Tank'
      ? '#1e3252'
      : hero.role === 'Assassin'
      ? '#1c1530'
      : hero.role === 'Fighter'
      ? '#38151d'
      : hero.role === 'Mage'
      ? '#1e1b4b'
      : hero.role === 'Marksman'
      ? '#2b2416'
      : '#12332a';

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(armorBaseHex),
    metalness: 0.78,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
  });

  const underSuitMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0f1422'),
    metalness: 0.25,
    roughness: 0.65,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#cbd5e1'),
    metalness: 0.92,
    roughness: 0.18,
    clearcoat: 0.7,
  });

  const capeMat = new THREE.MeshPhysicalMaterial({
    color: accent.clone().multiplyScalar(0.38),
    metalness: 0.15,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });

  const edgeEmissiveMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 2.2,
    metalness: 0.5,
    roughness: 0.15,
  });

  const weaponBladeMat = new THREE.MeshStandardMaterial({
    color: secondary,
    emissive: secondary,
    emissiveIntensity: 2.6,
    metalness: 0.85,
    roughness: 0.1,
  });

  const armorMats = [armorMat, trimMat];
  const weaponEdgeMats = [edgeEmissiveMat, weaponBladeMat];

  // Ground contact shadow + clean MLBB selection ring under feet
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.66, 28),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  root.add(shadowDisc);

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.82, 40),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.03;
  root.add(groundRing);

  // Articulated Legs (grounded cleanly at y = 0..0.92)
  const makeLeg = (xOff: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOff, 0.92, 0);
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(isHeavy ? 0.14 : 0.11, 0.3, 8, 14), underSuitMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    legGroup.add(thigh);
    const greave = new THREE.Mesh(new THREE.CapsuleGeometry(isHeavy ? 0.15 : 0.115, 0.32, 8, 14), armorMat);
    greave.position.y = -0.62;
    greave.castShadow = true;
    legGroup.add(greave);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(isHeavy ? 0.24 : 0.19, 0.14, 0.34), trimMat);
    boot.position.set(0, -0.84, 0.06);
    boot.castShadow = true;
    legGroup.add(boot);
    root.add(legGroup);
    return legGroup;
  };
  const leftLeg = makeLeg(-0.2);
  const rightLeg = makeLeg(0.2);

  // Sculpted Torso Group
  const torso = new THREE.Group();
  torso.position.y = 1.32;
  root.add(torso);

  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(isHeavy ? 0.42 : 0.33, isHeavy ? 0.28 : 0.22, 0.68, 18),
    armorMat
  );
  chest.castShadow = true;
  chest.receiveShadow = true;
  torso.add(chest);

  // Breastplate ridge & subtle glowing core seam
  const breastPlate = new THREE.Mesh(
    new THREE.BoxGeometry(isHeavy ? 0.56 : 0.44, 0.34, isHeavy ? 0.38 : 0.3),
    armorMat
  );
  breastPlate.position.set(0, 0.1, 0.12);
  breastPlate.castShadow = true;
  torso.add(breastPlate);

  const chestSeam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.06), edgeEmissiveMat);
  chestSeam.position.set(0, 0.1, isHeavy ? 0.31 : 0.27);
  torso.add(chestSeam);

  // Belt & Armored Tassets
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.14, 16), trimMat);
  belt.position.y = -0.34;
  torso.add(belt);

  if (hero.role === 'Mage' || hero.role === 'Support') {
    // Flowing stylized lower coat/robe skirt
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.48, 0.68, 18, 1, true), capeMat);
    robe.position.y = -0.66;
    torso.add(robe);
  }

  // Head & Distinct Role Helmet/Hood/Crown
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.58, 0);
  torso.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 20), armorMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  if (hero.role === 'Assassin') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.52, 16), armorMat);
    hood.position.set(0, 0.08, -0.06);
    hood.rotation.x = -0.32;
    headGroup.add(hood);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.032, 0.05), weaponBladeMat);
      eye.position.set(s * 0.085, 0.01, 0.2);
      eye.rotation.z = -s * 0.24;
      headGroup.add(eye);
    }
  } else if (hero.role === 'Tank') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.075, 0.12), edgeEmissiveMat);
    visor.position.set(0, 0.01, 0.2);
    headGroup.add(visor);
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.34, 10), trimMat);
      horn.position.set(s * 0.24, 0.16, 0.02);
      horn.rotation.z = -s * 0.65;
      headGroup.add(horn);
    }
  } else if (hero.role === 'Fighter') {
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.34), weaponBladeMat);
    crest.position.set(0, 0.2, -0.02);
    headGroup.add(crest);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.08), edgeEmissiveMat);
    visor.position.set(0, 0.01, 0.2);
    headGroup.add(visor);
  } else if (hero.role === 'Mage') {
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 10, 28), edgeEmissiveMat);
    crown.rotation.x = Math.PI / 2 - 0.3;
    crown.position.set(0, 0.26, -0.04);
    headGroup.add(crown);
  } else if (hero.role === 'Marksman') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.12), edgeEmissiveMat);
    visor.position.set(0, 0.02, 0.2);
    headGroup.add(visor);
  } else {
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.022, 10, 28), edgeEmissiveMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.set(0, 0.34, 0);
    headGroup.add(halo);
  }

  // Sculpted Curved Shoulder Pauldrons
  for (const s of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(isHeavy ? 0.24 : 0.18, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      armorMat
    );
    pauldron.position.set(s * (isHeavy ? 0.5 : 0.4), 0.25, 0);
    pauldron.rotation.z = -s * 0.45;
    pauldron.castShadow = true;
    torso.add(pauldron);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(isHeavy ? 0.22 : 0.16, 0.022, 8, 16), edgeEmissiveMat);
    rim.position.set(s * (isHeavy ? 0.5 : 0.4), 0.22, 0);
    rim.rotation.x = Math.PI / 2;
    rim.rotation.y = s * 0.45;
    torso.add(rim);
  }

  // Articulated Flowing Cape / Plume Ribbon on the BACK (5. Feather Groom — zero spiky clutter!)
  const capeSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const segW = 0.46 + i * 0.09;
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(segW, 0.38), capeMat);
    seg.position.set(0, 0.08 - i * 0.34, -0.26 - i * 0.08);
    seg.rotation.x = 0.18 + i * 0.08;
    torso.add(seg);
    capeSegments.push(seg);
  }

  // Articulated 2-Bone Arms + Role-Specific Weapons
  const makeArm = (xOff: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOff, 0.2, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(isHeavy ? 0.11 : 0.085, 0.28, 8, 12), underSuitMat);
    upper.position.y = -0.2;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.38, 0);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(isHeavy ? 0.115 : 0.09, 0.28, 8, 12), armorMat);
    forearm.position.y = -0.18;
    forearm.castShadow = true;
    elbow.add(forearm);
    shoulder.add(elbow);
    torso.add(shoulder);
    return { shoulder, elbow };
  };

  const rightArm = makeArm(isHeavy ? 0.5 : 0.42);
  const leftArm = makeArm(isHeavy ? -0.5 : -0.42);

  // Clean, Sharp Signature Weapons
  if (hero.role === 'Assassin') {
    // Dual Sleek Plasma Daggers
    for (const [arm, zDir] of [[rightArm.elbow, 1], [leftArm.elbow, -1]] as const) {
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 10), trimMat);
      hilt.position.set(0, -0.36, 0.04);
      hilt.rotation.x = Math.PI / 2;
      arm.add(hilt);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.92, 4), weaponBladeMat);
      blade.scale.set(0.35, 1, 1.3);
      blade.position.set(0, -0.36, zDir * 0.56);
      blade.rotation.x = zDir * (Math.PI / 2);
      arm.add(blade);
    }
  } else if (hero.role === 'Tank') {
    // Heavy Plasma Warhammer (right) + Sleek Beveled Tower Shield (left)
    const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.38, 10), trimMat);
    haft.position.set(0, -0.38, 0.48);
    haft.rotation.x = Math.PI / 2;
    rightArm.elbow.add(haft);
    const headHammer = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.3, 0.32), armorMat);
    headHammer.position.set(0, -0.38, 1.12);
    headHammer.castShadow = true;
    rightArm.elbow.add(headHammer);
    const hammerEdge = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.12), weaponBladeMat);
    hammerEdge.position.set(0, -0.38, 1.12);
    rightArm.elbow.add(hammerEdge);

    // Shield mounted cleanly on left forearm
    const shieldPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.48, 0.09, 6), armorMat);
    shieldPlate.rotation.x = Math.PI / 2;
    shieldPlate.position.set(-0.14, -0.26, 0.24);
    shieldPlate.castShadow = true;
    leftArm.elbow.add(shieldPlate);
    const shieldTrim = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.032, 8, 6), edgeEmissiveMat);
    shieldTrim.position.set(-0.14, -0.26, 0.29);
    leftArm.elbow.add(shieldTrim);
  } else if (hero.role === 'Fighter') {
    // Crimson Molten Greatsword
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.09), trimMat);
    guard.position.set(0, -0.38, 0.26);
    rightArm.elbow.add(guard);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 1.55), weaponBladeMat);
    blade.position.set(0, -0.38, 1.04);
    rightArm.elbow.add(blade);
  } else if (hero.role === 'Mage' || hero.role === 'Support') {
    // Ornate Staff + Crisp Floating Crystal
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 1.85, 10), trimMat);
    staff.position.set(0, -0.25, 0.34);
    staff.rotation.x = Math.PI / 2.25;
    rightArm.elbow.add(staff);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), weaponBladeMat);
    crystal.position.set(0, -0.1, 1.18);
    rightArm.elbow.add(crystal);
  } else {
    // Neon Energy Recurve Bow (left)
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.035, 8, 22, Math.PI), weaponBladeMat);
    bow.position.set(0, -0.3, 0.35);
    bow.rotation.y = Math.PI / 2;
    bow.rotation.z = -Math.PI / 2;
    leftArm.elbow.add(bow);
    const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 8), edgeEmissiveMat);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, -0.3, 0.56);
    leftArm.elbow.add(arrow);
  }

  // Sleek Curved Front Energy Shield Arc (ONLY visible when shield > 0 — NEVER a wireframe cage!)
  const shieldArc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.08, 1.08, 1.45, 24, 1, true, -0.78, 1.56),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  shieldArc.position.set(0, 1.25, 0);
  shieldArc.visible = false;
  root.add(shieldArc);

  // Classic MLBB 3 Golden Stun Stars spinning cleanly ABOVE the head (ONLY visible while stunned!)
  const stunStarsGroup = new THREE.Group();
  stunStarsGroup.position.set(0, 2.38, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), starMat);
    star.position.set(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34);
    stunStarsGroup.add(star);
  }
  stunStarsGroup.visible = false;
  root.add(stunStarsGroup);

  // Dash Motion-Blur Afterimage Ghosts (ONLY visible during dashes/ults!)
  const ghosts: { mesh: THREE.Mesh; alpha: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const gm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 1.05, 8, 12),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    gm.visible = false;
    scene.add(gm);
    ghosts.push({ mesh: gm, alpha: 0 });
  }

  scene.add(root);
  return {
    root,
    torso,
    headGroup,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftLeg,
    rightLeg,
    capeSegments,
    shieldArc,
    stunStarsGroup,
    groundRing,
    weaponEdgeMats,
    armorMats,
    ghosts,
  };
}

export function ThreeArenaStage({
  match,
  viewers = [],
  myViewerAlias = '',
  onJoinAudience,
  hypeSignal,
  onFeedEvent,
  onMatchFinished,
}: ThreeArenaStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const viewersRef = useRef<LiveViewer[]>(viewers);
  viewersRef.current = viewers;
  const myAliasRef = useRef<string>(myViewerAlias);
  myAliasRef.current = myViewerAlias;
  const [audienceTags, setAudienceTags] = useState<
    { id: string; alias: string; isAgent: boolean; isMe: boolean; x: number; y: number }[]
  >([]);
  const [gfx, setGfx] = useState<GraphicsSettings>(DEFAULT_GFX);
  const gfxRef = useRef<GraphicsSettings>(DEFAULT_GFX);
  gfxRef.current = gfx;

  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const [speedMult, setSpeedMult] = useState<1 | 1.5 | 2>(1);
  const speedRef = useRef<number>(1);
  speedRef.current = speedMult;

  const [resetSeq, setResetSeq] = useState(0);
  const [winner, setWinner] = useState<{ alias: string; owner: string; heroName: string } | null>(null);
  const [hud, setHud] = useState({
    p1Hp: 2300,
    p1MaxHp: 2300,
    p1Shield: 0,
    p1Energy: 30,
    p1Passive: 'Phantom Mark ○○○ (0/3)',
    p1PassiveStacks: 0,
    p1InBush: false,
    p1Taunt: '',
    p2Hp: 3500,
    p2MaxHp: 3500,
    p2Shield: 0,
    p2Energy: 30,
    p2Passive: 'Iron Bastion: Armed (<35% HP)',
    p2PassiveStacks: 0,
    p2InBush: false,
    p2Taunt: '',
    elapsed: 0,
  });

  const [plates, setPlates] = useState<{ p1: UnitPlate; p2: UnitPlate }>({
    p1: { x: 30, y: 50, visible: false },
    p2: { x: 70, y: 50, visible: false },
  });
  const [floatNums, setFloatNums] = useState<FloatingNum[]>([]);

  const feedRef = useRef(onFeedEvent);
  feedRef.current = onFeedEvent;
  const finishRef = useRef(onMatchFinished);
  finishRef.current = onMatchFinished;
  const hypeAppliedRef = useRef<number>(0);
  const hypeTriggerRef = useRef<{ side: 'p1' | 'p2'; seq: number } | null>(null);
  if (hypeSignal && hypeSignal.seq !== hypeAppliedRef.current) {
    hypeTriggerRef.current = hypeSignal;
  }

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !match.p2) return;

    const p1Hero = getHeroById(match.p1.heroId);
    const p2Hero = getHeroById(match.p2.heroId);
    const p1Weapon = getWeaponById(match.p1.weaponId);
    const p2Weapon = getWeaponById(match.p2.weaponId);
    const p1Spell = getSpellById(match.p1.spellId);
    const p2Spell = getSpellById(match.p2.spellId);

    const width = container.clientWidth || 960;
    const height = 560;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Scene + Depth Fog
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#060913');
    scene.fog = new THREE.FogExp2('#070b18', 0.02);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 180);
    let camYaw = 0;
    let camPitch = 0.56;
    let camZoomOffset = 0;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const camLookTarget = new THREE.Vector3(0, 1.1, 0);

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      camYaw -= (e.clientX - lastX) * 0.006;
      camPitch = Math.max(0.28, Math.min(1.05, camPitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      camZoomOffset = Math.max(-2.5, Math.min(5.0, camZoomOffset + e.deltaY * 0.004));
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });

    // 7. Rayleigh Scattering Twilight Sky Dome
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: RAYLEIGH_VERT,
      fragmentShader: RAYLEIGH_FRAG,
      uniforms: { uSunDir: { value: new THREE.Vector3(0.45, 0.28, -0.84) } },
      side: THREE.BackSide,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(95, 32, 24), skyMat);
    scene.add(skyDome);

    // 3-Point Studio / Arena Lighting (Clean, High-Contrast PBR!)
    const hemiLight = new THREE.HemisphereLight('#a5b4fc', '#1e293b', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#f8fafc', 2.4);
    keyLight.position.set(8, 18, 11);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const sc = 15;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const p1RimLight = new THREE.PointLight(p1Hero.accent, 3.2, 22);
    p1RimLight.position.set(-8.5, 4.5, -5);
    scene.add(p1RimLight);

    const p2RimLight = new THREE.PointLight(p2Hero.accent, 3.2, 22);
    p2RimLight.position.set(8.5, 4.5, -5);
    scene.add(p2RimLight);

    // 2 & 3. High-Res Procedural Obsidian Sanctuary Floor + Glossy Specular Layer
    const floorTex = createArenaFloorTexture();
    const floorMat = new THREE.MeshPhysicalMaterial({
      map: floorTex,
      roughness: 0.34,
      metalness: 0.38,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 0.6, ARENA_RADIUS + 1.1, 0.7, 64), floorMat);
    floor.position.y = -0.35;
    floor.receiveShadow = true;
    scene.add(floor);

    // Outer Architectural Dark Sanctuary Colosseum Rim (ZERO polka dots!)
    const rimStoneMat = new THREE.MeshStandardMaterial({
      color: '#0d1221',
      metalness: 0.55,
      roughness: 0.45,
    });
    const outerRim = new THREE.Mesh(new THREE.RingGeometry(ARENA_RADIUS + 0.6, ARENA_RADIUS + 3.8, 48), rimStoneMat);
    outerRim.rotation.x = -Math.PI / 2;
    outerRim.position.y = -0.08;
    scene.add(outerRim);

    const rimWall = new THREE.Mesh(
      new THREE.CylinderGeometry(ARENA_RADIUS + 3.8, ARENA_RADIUS + 4.4, 1.8, 48, 1, true),
      new THREE.MeshStandardMaterial({ color: '#0a0f1c', metalness: 0.4, roughness: 0.6, side: THREE.DoubleSide })
    );
    rimWall.position.y = 0.6;
    scene.add(rimWall);

    // 12 Architectural Perimeter Colonnade Columns with thin vertical neon accent strips
    const colonnadeGroup = new THREE.Group();
    const colGeo = new THREE.BoxGeometry(0.95, 4.4, 0.95);
    const colStripGeo = new THREE.BoxGeometry(0.12, 3.4, 0.12);
    const p1StripMat = new THREE.MeshStandardMaterial({ color: p1Hero.accent, emissive: p1Hero.accent, emissiveIntensity: 1.8 });
    const p2StripMat = new THREE.MeshStandardMaterial({ color: p2Hero.accent, emissive: p2Hero.accent, emissiveIntensity: 1.8 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      const r = ARENA_RADIUS + 2.4;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const col = new THREE.Mesh(colGeo, rimStoneMat);
      col.position.set(cx, 1.9, cz);
      col.rotation.y = -a;
      col.receiveShadow = true;
      colonnadeGroup.add(col);

      const strip = new THREE.Mesh(colStripGeo, cx < 0 ? p1StripMat : p2StripMat);
      strip.position.set(Math.cos(a) * (r - 0.48), 1.95, Math.sin(a) * (r - 0.48));
      colonnadeGroup.add(strip);
    }
    scene.add(colonnadeGroup);

    // Live 3D Spectator Stands along the back-arc Colosseum Rim (Actual viewers appear here!)
    const crowdGroup = new THREE.Group();
    scene.add(crowdGroup);
    let crowdSignature = '';
    const crowdSlots: { id: string; alias: string; isAgent: boolean; isMe: boolean; x: number; z: number; group: THREE.Group; phase: number }[] = [];

    const syncCrowdMeshes = () => {
      const list = viewersRef.current.slice(0, 12);
      const myLower = myAliasRef.current.trim().toLowerCase();
      const sig = `${myLower}|` + list.map((v) => `${v.id}:${v.alias}:${v.isAgent ? 1 : 0}`).join(',');
      if (sig === crowdSignature) return;
      crowdSignature = sig;

      while (crowdGroup.children.length > 0) {
        crowdGroup.remove(crowdGroup.children[0]);
      }
      crowdSlots.length = 0;

      const count = list.length;
      if (count === 0) return;
      const startAng = -Math.PI * 0.78;
      const endAng = -Math.PI * 0.22;

      list.forEach((v, idx) => {
        const t = count === 1 ? 0.5 : idx / (count - 1);
        const ang = startAng + t * (endAng - startAng);
        const rad = ARENA_RADIUS + 0.95;
        const vx = Math.cos(ang) * rad;
        const vz = Math.sin(ang) * rad;
        const isMe = Boolean(myLower && v.alias.toLowerCase() === myLower);
        const accentHex = isMe ? '#fbbf24' : v.isAgent ? '#10b981' : '#38bdf8';

        const sg = new THREE.Group();
        sg.position.set(vx, 0.05, vz);
        sg.lookAt(0, 0.8, 0);

        const pad = new THREE.Mesh(
          new THREE.CylinderGeometry(0.46, 0.54, 0.14, 16),
          new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.7, roughness: 0.3 })
        );
        pad.position.y = 0.07;
        sg.add(pad);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.48, 0.62, 24),
          new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: isMe ? 0.95 : 0.7 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.15;
        sg.add(ring);

        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.2, 0.52, 6, 12),
          new THREE.MeshStandardMaterial({
            color: isMe ? '#451a03' : v.isAgent ? '#064e3b' : '#1e293b',
            emissive: accentHex,
            emissiveIntensity: isMe ? 0.55 : 0.25,
            metalness: 0.5,
            roughness: 0.35,
          })
        );
        body.position.y = 0.62;
        sg.add(body);

        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 14, 12),
          new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: isMe ? 1.2 : 0.7 })
        );
        head.position.y = 1.16;
        sg.add(head);

        crowdGroup.add(sg);
        crowdSlots.push({
          id: v.id,
          alias: v.alias,
          isAgent: v.isAgent,
          isMe,
          x: vx,
          z: vz,
          group: sg,
          phase: idx * 0.9,
        });
      });
    };
    syncCrowdMeshes();

    // 1. Instancing: 32 Perimeter Rune Flagstones + 140 Stylized Bush Grass Blades + 64 Subtle Ambient Embers
    const dummy = new THREE.Object3D();
    const stoneInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.1, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: '#1b243b', metalness: 0.65, roughness: 0.35 }),
      32
    );
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * (ARENA_RADIUS + 0.15), 0.04, Math.sin(a) * (ARENA_RADIUS + 0.15));
      dummy.rotation.set(0, -a + Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stoneInst.setMatrixAt(i, dummy.matrix);
    }
    stoneInst.instanceMatrix.needsUpdate = true;
    scene.add(stoneInst);

    // Stylized Mid-Lane Stealth Bushes (flat-shaded tapered grass blades — ZERO plastic balls!)
    const bladeCount = 140;
    const bushBladesInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.11, 0.85, 4),
      new THREE.MeshStandardMaterial({
        color: '#0f766e',
        emissive: '#064e3b',
        emissiveIntensity: 0.45,
        roughness: 0.65,
        flatShading: true,
      }),
      bladeCount
    );
    const bushBladeBase: { x: number; z: number; h: number; tiltX: number; tiltZ: number; phase: number }[] = [];
    for (let i = 0; i < bladeCount; i++) {
      const b = BUSHES[i < bladeCount / 2 ? 0 : 1];
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = Math.sqrt(((i % (bladeCount / 2)) + 0.5) / (bladeCount / 2)) * (b.r - 0.15);
      const bx = b.x + Math.cos(ang) * rad;
      const bz = b.z + Math.sin(ang) * rad;
      const h = 0.65 + (1 - rad / b.r) * 0.65;
      bushBladeBase.push({
        x: bx,
        z: bz,
        h,
        tiltX: (Math.random() - 0.5) * 0.35,
        tiltZ: (Math.random() - 0.5) * 0.35,
        phase: Math.random() * Math.PI * 2,
      });
    }
    scene.add(bushBladesInst);

    // Subtle bush moss boundary rings
    for (const b of BUSHES) {
      const bRing = new THREE.Mesh(
        new THREE.RingGeometry(b.r - 0.08, b.r, 32),
        new THREE.MeshBasicMaterial({ color: '#10b981', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
      );
      bRing.rotation.x = -Math.PI / 2;
      bRing.position.set(b.x, 0.03, b.z);
      scene.add(bRing);
    }

    // Subtle rising ambient ember dust motes (tiny 0.045 sparks, NOT giant polka dots!)
    const emberCount = 60;
    const emberInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.05, 0),
      new THREE.MeshBasicMaterial({ color: '#c4b5fd', transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false }),
      emberCount
    );
    const emberData = Array.from({ length: emberCount }, () => ({
      x: (Math.random() - 0.5) * 22,
      y: Math.random() * 6.5,
      z: (Math.random() - 0.5) * 22,
      vy: 0.25 + Math.random() * 0.4,
      phase: Math.random() * Math.PI * 2,
    }));
    scene.add(emberInst);

    // Jumpable Stepped Obsidian Battle Platforms (Heroes leap up onto these for High-Ground Advantage!)
    const obeliskStoneMat = new THREE.MeshPhysicalMaterial({
      color: '#171d2f',
      metalness: 0.65,
      roughness: 0.32,
      clearcoat: 0.5,
    });
    const obeliskRuneMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 1.5,
    });
    for (const ob of OBELISKS) {
      const g = new THREE.Group();
      g.position.set(ob.x, 0, ob.z);
      // Lower stone step
      const lowerStep = new THREE.Mesh(new THREE.CylinderGeometry(ob.r + 0.35, ob.r + 0.52, 0.45, 8), obeliskStoneMat);
      lowerStep.position.y = 0.225;
      lowerStep.castShadow = true;
      lowerStep.receiveShadow = true;
      g.add(lowerStep);
      // Upper flat jumpable battle deck
      const deck = new THREE.Mesh(new THREE.CylinderGeometry(ob.r, ob.r + 0.18, ob.h - 0.45, 8), obeliskStoneMat);
      deck.position.y = 0.45 + (ob.h - 0.45) / 2;
      deck.castShadow = true;
      deck.receiveShadow = true;
      g.add(deck);
      // Glowing rim ring around top deck
      const rim = new THREE.Mesh(new THREE.TorusGeometry(ob.r - 0.06, 0.04, 8, 8), obeliskRuneMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = ob.h + 0.02;
      g.add(rim);
      scene.add(g);
    }

    // Spawn Crystal Turrets (left P1 violet, right P2 cyan)
    const turrets: THREE.Mesh[] = [];
    for (const [tx, col] of [[-9.2, p1Hero.accent], [9.2, p2Hero.accent]] as const) {
      const tg = new THREE.Group();
      tg.position.set(tx, 0, 0);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.95, 1.35, 8), obeliskStoneMat);
      plinth.position.y = 0.675;
      plinth.castShadow = true;
      tg.add(plinth);
      const tRing = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.1, 24),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
      );
      tRing.rotation.x = -Math.PI / 2;
      tRing.position.y = 0.03;
      tg.add(tRing);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.44, 0),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2.2, metalness: 0.3, roughness: 0.1 })
      );
      crystal.scale.set(0.75, 1.45, 0.75);
      crystal.position.y = 2.2;
      tg.add(crystal);
      turrets.push(crystal);
      scene.add(tg);
    }

    // 9. Soft Overhead Volumetric Spotlight Shafts (very subtle, never glaring)
    const volGroup = new THREE.Group();
    const volSpecs = [
      { x: -5.5, z: -2, color: p1Hero.accent },
      { x: 5.5, z: 2, color: p2Hero.accent },
    ];
    for (const vs of volSpecs) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: VOLUMETRIC_VERT,
        fragmentShader: VOLUMETRIC_FRAG,
        uniforms: { uColor: { value: new THREE.Color(vs.color) }, uIntensity: { value: 0.06 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.2, 14, 24, 1, true), mat);
      cone.position.set(vs.x, 7.0, vs.z);
      volGroup.add(cone);
    }
    scene.add(volGroup);

    // Instanced Impact Sparks Pool
    const MAX_SPARKS = 260;
    const sparkInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.085, 0),
      new THREE.MeshBasicMaterial({ color: '#ffffff', blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 }),
      MAX_SPARKS
    );
    sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(sparkInst);
    const sparks: Spark[] = [];

    const spawnSparks = (x: number, y: number, z: number, hex: string, count: number, spread = 6.5) => {
      const c = new THREE.Color(hex);
      for (let i = 0; i < count; i++) {
        if (sparks.length >= MAX_SPARKS) sparks.shift();
        const a = Math.random() * Math.PI * 2;
        const sp = 1.6 + Math.random() * spread;
        sparks.push({
          x,
          y,
          z,
          vx: Math.cos(a) * sp,
          vy: 1.5 + Math.random() * 4.2,
          vz: Math.sin(a) * sp,
          life: 0.25 + Math.random() * 0.32,
          maxLife: 0.55,
          color: c,
        });
      }
    };

    const rings: ShockRing[] = [];
    const spawnRing = (x: number, z: number, hex: string, maxScale = 3.2) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.46, 36),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.06, z);
      scene.add(m);
      rings.push({ mesh: m, maxScale, alpha: 0.85 });
    };

    const beams: BeamPillar[] = [];
    const spawnBeam = (x: number, z: number, hex: string, radius = 0.65) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.45, radius, 7.5, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.position.set(x, 3.75, z);
      scene.add(m);
      beams.push({ mesh: m, alpha: 0.55 });
    };

    const slashArcs: SlashArc3D[] = [];
    const spawnSlashArc = (x: number, z: number, angle: number, hex: string, size = 1.65) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(size * 0.52, size, 24, 1, -1.15, 2.3),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -angle + Math.PI / 2;
      m.position.set(x + Math.cos(angle) * 0.7, 1.15, z + Math.sin(angle) * 0.7);
      scene.add(m);
      slashArcs.push({
        mesh: m,
        vx: Math.cos(angle) * 5.8,
        vz: Math.sin(angle) * 5.8,
        alpha: 0.92,
        rotSpeed: 4.5,
      });
    };

    const telegraphs: TelegraphAoE[] = [];
    const spawnTelegraph = (
      ownerSide: 'p1' | 'p2',
      x: number,
      z: number,
      radius: number,
      duration: number,
      damage: number,
      color: string,
      label: string,
      opts?: { stun?: number; burn?: boolean; isTrue?: boolean }
    ) => {
      const outerRing = new THREE.Mesh(
        new THREE.RingGeometry(radius - 0.08, radius, 44),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
      );
      outerRing.rotation.x = -Math.PI / 2;
      outerRing.position.set(x, 0.05, z);
      scene.add(outerRing);

      const innerFill = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 40),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      innerFill.rotation.x = -Math.PI / 2;
      innerFill.position.set(x, 0.04, z);
      innerFill.scale.setScalar(0.05);
      scene.add(innerFill);

      telegraphs.push({
        ownerSide,
        x,
        z,
        radius,
        duration,
        elapsed: 0,
        damage,
        stun: opts?.stun || 0,
        burn: Boolean(opts?.burn),
        isTrue: Boolean(opts?.isTrue),
        label,
        color,
        outerRing,
        innerFill,
      });
    };

    const drainOrbs: DrainOrb[] = [];
    const spawnDrainOrb = (fromX: number, fromZ: number, targetSide: 'p1' | 'p2', healAmount: number, hex = '#ef4444') => {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 1),
        new THREE.MeshBasicMaterial({ color: hex, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95 })
      );
      mesh.position.set(fromX, 1.3, fromZ);
      scene.add(mesh);
      drainOrbs.push({ mesh, targetSide, healAmount, life: 1.4 });
    };

    const makeFighter = (
      side: 'p1' | 'p2',
      alias: string,
      ownerName: string,
      hero: HeroDefinition,
      weapon: ReturnType<typeof getWeaponById>,
      spell: ReturnType<typeof getSpellById>,
      startX: number
    ): Fighter3D => {
      const rig = buildHeroChampion(hero, scene);
      const bal = getHeroBalance(hero.id);
      const isRanged = bal.range > 3.5;
      const maxHp = bal.hp + weapon.bonusHp * 8;
      const baseAtk = bal.atk + Math.round(weapon.bonusAtk * 0.8);
      const baseDef = bal.def + Math.round(weapon.bonusDef * 1.2);

      return {
        side,
        alias,
        ownerName,
        hero,
        heroId: hero.id,
        weaponName: weapon.name,
        spellKind: spell.kind,
        spellName: spell.name,
        x: startX,
        y: 0,
        z: side === 'p1' ? 0.5 : -0.5,
        vx: 0,
        vy: 0,
        vz: 0,
        facing: side === 'p1' ? 0 : Math.PI,
        hp: maxHp,
        maxHp,
        shield: 0,
        energy: 30,
        atk: baseAtk,
        def: baseDef,
        crit: Math.min(0.6, bal.crit + weapon.bonusCrit * 0.5),
        lifesteal: bal.lifesteal + weapon.bonusLifesteal * 0.5,
        armorPen: bal.armorPen + weapon.armorPen * 0.4,
        range: bal.range,
        speed: bal.speed,
        basicCd: 0.4,
        s1Cd: 2.0,
        s2Cd: 3.8,
        s3Cd: bal.s3Cd > 0 ? 4.8 : 999,
        ultCd: 7.5,
        spellCd: 9.0,
        stunTimer: 0,
        ccStacks: 0,
        ccImmuneTimer: 0,
        ccDecayTimer: 0,
        evadeTimer: 0,
        reflectTimer: 0,
        burnTimer: 0,
        burnTick: 0,
        burnDps: Math.round(baseAtk * 0.35),
        atkBuffTimer: 0,
        auraActive: false,
        morphForm: 0,
        bal,
        hitFlash: 0,
        attackSwing: 0,
        attackDuration: 0.44,
        attackKind: 'basic',
        attackCombo: 0,
        jumpCd: side === 'p1' ? 1.8 : 2.8,
        retreatTimer: 0,
        onHighGround: false,
        dashTimer: 0,
        inBush: false,
        passiveHits: 0,
        passiveUsed: false,
        passiveStacks: 0,
        passiveLabel:
          hero.id === 'vex-shadow'
            ? 'Phantom Mark ○○○ (0/3)'
            : hero.id === 'aegis-titan'
            ? 'Iron Bastion: Armed (<35% HP)'
            : hero.id === 'kaelen-blade'
            ? 'Bloodthirst: 20% Spell Vamp'
            : hero.id === 'orion-hawk'
            ? 'Locked Target: +0% ATK'
            : hero.passive.name,
        stance: isRanged ? 'kite' : 'aggressive',
        aiDecisionTimer: 0.5,
        strafeDir: side === 'p1' ? 1 : -1,
        tauntText: '',
        tauntTimer: 0,
        ...rig,
      };
    };

    const p1 = makeFighter('p1', match.p1.alias, match.p1.ownerName, p1Hero, p1Weapon, p1Spell, -4.6);
    const p2 = makeFighter('p2', match.p2.alias, match.p2.ownerName, p2Hero, p2Weapon, p2Spell, 4.6);
    const fighters = [p1, p2];
    const projectiles: Projectile3D[] = [];
    const orbs: Orb3D[] = [];

    let elapsed = 0;
    let orbTimer = 4.2;
    let shake = 0;
    let hitstop = 0;
    let finished = false;
    let uiTimer = 0;
    let floatCounter = 0;
    const floatStore: { id: string; wx: number; wy: number; wz: number; text: string; color: string; crit?: boolean; life: number }[] = [];

    const fmtTime = () => {
      const m = Math.floor(elapsed / 60).toString().padStart(2, '0');
      const s = Math.floor(elapsed % 60).toString().padStart(2, '0');
      return `${m}:${s}`;
    };

    const emitFeed = (actor: string, text: string, tone: LiveFeedEvent['tone'] = 'dmg') => {
      feedRef.current({ id: `${Date.now()}-${Math.random()}`, time: fmtTime(), actor, text, tone });
    };

    const addFloat = (wx: number, wy: number, wz: number, text: string, color: string, crit = false) => {
      floatCounter++;
      const jitterX = ((floatCounter % 3) - 1) * 0.48;
      floatStore.push({ id: `fl-${floatCounter}`, wx: wx + jitterX, wy, wz, text, color, crit, life: 1.05 });
      if (floatStore.length > 10) floatStore.shift();
    };

    const setTaunt = (f: Fighter3D, custom?: string) => {
      const pool = TAUNTS_MLBB[f.alias] || [`${f.hero.passive.name} active!`, 'Mid-lane diff!'];
      f.tauntText = custom || pool[Math.floor(Math.random() * pool.length)];
      f.tauntTimer = 3.2;
    };

    setTaunt(p1, `${p1.hero.passive.name} locked on!`);
    setTaunt(p2, `${p2.hero.passive.name} standing firm!`);
    emitFeed('SYSTEM', `⚔️ MLBB 3D DUEL LIVE — ${p1.alias} (${p1.hero.name}) vs ${p2.alias} (${p2.hero.name})`, 'ult');

    const spawnOrb = () => {
      if (orbs.length >= 2) return;
      const kinds: Orb3D['kind'][] = ['heal', 'energy', 'fury'];
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const col = kind === 'heal' ? '#10b981' : kind === 'energy' ? '#38bdf8' : '#f59e0b';
      const x = (Math.random() - 0.5) * 1.4;
      const z = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.8);
      const group = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2.2 })
      );
      group.add(core);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.54, 24),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      scene.add(ring);
      group.position.set(x, 0.78, z);
      scene.add(group);
      orbs.push({ id: `o-${Date.now()}`, x, z, kind, mesh: group, ring });
    };

    const updatePassiveText = (f: Fighter3D) => {
      if (f.heroId === 'vex-shadow') {
        const dots = '●'.repeat(f.passiveHits) + '○'.repeat(3 - f.passiveHits);
        f.passiveLabel = `Phantom Mark ${dots} (${f.passiveHits}/3)`;
        f.passiveStacks = f.passiveHits;
      } else if (f.heroId === 'nyx-viper') {
        const dots = '●'.repeat(f.passiveHits) + '○'.repeat(3 - f.passiveHits);
        f.passiveLabel = `Neurotoxin ${dots} (${f.passiveHits}/3)`;
        f.passiveStacks = f.passiveHits;
      } else if (f.heroId === 'ryzen-fist') {
        const dots = '●'.repeat(f.passiveHits) + '○'.repeat(3 - f.passiveHits);
        f.passiveLabel = `Thunder Momentum ${dots} (${f.passiveHits}/3)`;
        f.passiveStacks = f.passiveHits;
      } else if (f.heroId === 'nova-valkyrie') {
        const dots = '●'.repeat(f.passiveHits) + '○'.repeat(3 - f.passiveHits);
        f.passiveLabel = `Frostbite Quiver ${dots} (${f.passiveHits}/3)`;
        f.passiveStacks = f.passiveHits;
      } else if (f.heroId === 'aegis-titan') {
        f.passiveLabel = f.passiveUsed ? 'Iron Bastion: Triggered 🛡️' : 'Iron Bastion: Armed (<35% HP)';
        f.passiveStacks = f.passiveUsed ? 0 : 1;
      } else if (f.heroId === 'boulder-korg') {
        const dots = '●'.repeat(f.passiveHits) + '○'.repeat(4 - f.passiveHits);
        f.passiveLabel = `Volcanic Plating ${dots} (${f.passiveHits}/4)`;
      } else if (f.heroId === 'orion-hawk') {
        f.passiveLabel = `Locked Target: +${Math.min(40, f.passiveStacks * 4)}% ATK`;
      } else if (f.heroId === 'kaelen-blade') {
        f.passiveLabel = `Bloodthirst: ${Math.round(f.lifesteal * 100)}% Spell Vamp`;
      } else {
        f.passiveLabel = `${f.hero.passive.name}: Active`;
      }
    };

    const applyDamage = (
      attacker: Fighter3D,
      defender: Fighter3D,
      rawDmg: number,
      opts: { isCrit?: boolean; isTrue?: boolean; isPassive?: boolean; isSkill?: boolean; bonusPen?: number; stun?: number; burn?: boolean; lifestealBonus?: number; label?: string } = {}
    ) => {
      if (finished) return;
      if (defender.evadeTimer > 0 && !opts.isTrue) {
        defender.evadeTimer = 0;
        addFloat(defender.x, defender.y + 2.35, defender.z, 'EVADED', '#38bdf8');
        spawnSparks(defender.x, defender.y + 1.3, defender.z, '#38bdf8', 10);
        return;
      }

      const mitigation = computeMitigation(defender.def, attacker.armorPen + (opts.bonusPen || 0), Boolean(opts.isTrue));
      let dmg = Math.max(14, Math.round(rawDmg * mitigation * (0.94 + Math.random() * 0.12)));

      if (attacker.inBush && !opts.isTrue) {
        dmg = Math.round(dmg * 1.15);
        attacker.inBush = false;
      }

      if (defender.shield > 0) {
        const absorbed = Math.min(defender.shield, dmg);
        defender.shield -= absorbed;
        dmg -= absorbed;
        if (absorbed > 0) spawnSparks(defender.x, defender.y + 1.35, defender.z, '#38bdf8', 8);
      }

      defender.hp = Math.max(0, defender.hp - dmg);
      defender.hitFlash = 0.16;
      defender.energy = Math.min(100, defender.energy + (defender.bal.passiveKind === 'harmonic_resonance' ? 10 : 5));
      attacker.energy = Math.min(100, attacker.energy + 8);

      if (opts.isCrit || opts.isTrue) {
        shake = Math.min(0.45, shake + (opts.isTrue ? 0.25 : 0.16));
        hitstop = 0.035;
      }

      spawnSparks(defender.x, defender.y + 1.35, defender.z, opts.isTrue ? '#e879f9' : opts.isCrit ? '#fbbf24' : attacker.hero.accent, opts.isCrit ? 18 : 10);

      if (dmg > 0) {
        addFloat(
          defender.x,
          defender.y + 2.25,
          defender.z,
          `-${dmg}${opts.isTrue ? ' TRUE' : opts.isCrit ? ' CRIT!' : ''}`,
          opts.isTrue ? '#e879f9' : opts.isCrit ? '#fbbf24' : '#ffffff',
          opts.isCrit || opts.isTrue
        );
      }

      if (opts.label) {
        emitFeed(attacker.alias, `${opts.label} → -${dmg} HP`, opts.isCrit || opts.isTrue ? 'crit' : 'dmg');
      }

      // === CALIBRATED 12-HERO PASSIVES (Matches balance-math.ts 1:1!) ===
      const pk = attacker.bal.passiveKind;
      if (!opts.isPassive && !opts.isTrue && (pk === 'phantom_mark' || pk === 'neurotoxin' || pk === 'thunder_momentum' || pk === 'frostbite_quiver')) {
        attacker.passiveHits += 1;
        if (attacker.passiveHits >= 3) {
          attacker.passiveHits = 0;
          if (pk === 'phantom_mark') {
            const bonusTrue = Math.round(attacker.atk * attacker.bal.passivePower + defender.maxHp * 0.022);
            defender.hp = Math.max(0, defender.hp - bonusTrue);
            spawnBeam(defender.x, defender.z, '#e879f9', 0.52);
            spawnRing(defender.x, defender.z, '#e879f9', 2.8);
            addFloat(defender.x, defender.y + 2.75, defender.z, `PHANTOM MARK -${bonusTrue}`, '#f0abfc', true);
            emitFeed(attacker.alias, `⚡ Passive [Phantom Mark 3/3] → -${bonusTrue} TRUE DMG!`, 'ult');
          } else if (pk === 'neurotoxin') {
            const toxinDmg = Math.round(attacker.atk * attacker.bal.passivePower + defender.maxHp * 0.016);
            defender.hp = Math.max(0, defender.hp - toxinDmg);
            defender.burnTimer = 3.0;
            defender.burnDps = Math.round(attacker.atk * 0.32);
            spawnRing(defender.x, defender.z, '#22c55e', 2.9);
            addFloat(defender.x, defender.y + 2.75, defender.z, `NEUROTOXIN -${toxinDmg}`, '#4ade80', true);
            emitFeed(attacker.alias, `🐍 Passive [Neurotoxin 3/3] → -${toxinDmg} Poison Burst!`, 'ult');
          } else if (pk === 'thunder_momentum') {
            spawnBeam(defender.x, defender.z, '#38bdf8', 0.55);
            applyDamage(attacker, defender, attacker.atk * attacker.bal.passivePower, { isPassive: true, stun: 0.42, label: 'Passive Thunder Momentum' });
          } else if (pk === 'frostbite_quiver') {
            spawnRing(defender.x, defender.z, '#22d3ee', 2.7);
            applyDamage(attacker, defender, attacker.atk * attacker.bal.passivePower, { isPassive: true, stun: 0.45, bonusPen: 0.25, label: 'Passive Frostbite Shatter' });
          }
        }
        updatePassiveText(attacker);
      }

      if (!opts.isPassive && pk === 'arcane_burn' && opts.isSkill) {
        const bd = Math.round(attacker.atk * attacker.bal.passivePower);
        defender.burnTimer = 3.0;
        defender.burnDps = bd;
        defender.hp = Math.max(0, defender.hp - bd);
        addFloat(defender.x, defender.y + 2.65, defender.z, `ARCANE BURN -${bd}`, '#818cf8');
      }

      if (!opts.isPassive && pk === 'solar_flare' && opts.isSkill) {
        attacker.passiveHits = (attacker.passiveHits + 1) % 2;
        if (attacker.passiveHits === 0) {
          spawnBeam(defender.x, defender.z, '#fb923c', 0.6);
          applyDamage(attacker, defender, attacker.atk * attacker.bal.passivePower, { isPassive: true, bonusPen: 0.28, label: 'Passive Solar Flare' });
        }
      }

      if (!opts.isPassive && pk === 'soul_link' && dmg > 0) {
        attacker.energy = Math.min(100, attacker.energy + 4);
        attacker.shield += attacker.bal.passivePower;
      }

      if (!opts.isPassive && pk === 'locked_target') {
        attacker.passiveStacks = Math.min(10, attacker.passiveStacks + 1);
        updatePassiveText(attacker);
      }

      // Defender passives
      if (defender.bal.passiveKind === 'iron_bastion' && !defender.passiveUsed && defender.hp > 0 && defender.hp < defender.maxHp * 0.38) {
        defender.passiveUsed = true;
        const shieldVal = Math.round(defender.maxHp * defender.bal.passivePower);
        defender.shield += shieldVal;
        spawnRing(defender.x, defender.z, '#38bdf8', 3.4);
        addFloat(defender.x, defender.y + 2.65, defender.z, `IRON BASTION +${shieldVal}`, '#38bdf8', true);
        emitFeed(defender.alias, `🛡️ Passive [Iron Bastion] triggered (+${shieldVal} Shield)!`, 'ult');
        updatePassiveText(defender);
      }

      if (defender.bal.passiveKind === 'volcanic_plating' && dmg > 0) {
        defender.passiveHits += 1;
        if (defender.passiveHits >= 4) {
          defender.passiveHits = 0;
          const magmaShield = Math.round(defender.maxHp * defender.bal.passivePower);
          defender.shield += magmaShield;
          attacker.burnTimer = 2.6;
          attacker.burnDps = Math.round(defender.atk * 0.3);
          spawnRing(defender.x, defender.z, '#f97316', 3.4);
          addFloat(defender.x, defender.y + 2.65, defender.z, `VOLCANIC +${magmaShield}🛡️`, '#fb923c', true);
          emitFeed(defender.alias, `🌋 Passive [Volcanic Plating] (+${magmaShield} Shield & Burn)`, 'ult');
        }
        updatePassiveText(defender);
      }

      // Lifesteal / Spell Vamp (zero cutoff bug — heals every hit cleanly!)
      const extraLs = attacker.auraActive && attacker.heroId === 'kaelen-blade' ? 0.14 : 0;
      const ls = attacker.lifesteal + (opts.lifestealBonus || 0) + extraLs;
      if (ls > 0 && dmg > 0) {
        const heal = Math.round(dmg * ls);
        if (heal >= 14) {
          spawnDrainOrb(defender.x, defender.z, attacker.side, heal, attacker.heroId === 'kaelen-blade' ? '#ef4444' : '#34d399');
        } else if (heal > 0) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        }
      }

      // Vengeance / Reflect Counter
      if (defender.reflectTimer > 0 && dmg > 0) {
        const refDmg = Math.round(dmg * 0.28);
        attacker.hp = Math.max(1, attacker.hp - refDmg);
        spawnSparks(attacker.x, attacker.y + 1.3, attacker.z, '#38bdf8', 8);
        addFloat(attacker.x, attacker.y + 2.1, attacker.z, `REFLECT -${refDmg}`, '#38bdf8');
      }

      // CC Diminishing Returns / Tenacity Law (Prevents Perma-Stun Mathematically!)
      if (opts.stun && opts.stun > 0) {
        const ccRes = applyStunWithTenacity(opts.stun, defender);
        if (ccRes.immune) {
          addFloat(defender.x, defender.y + 2.75, defender.z, 'CC IMMUNE!', '#94a3b8');
        } else if (ccRes.applied > 0) {
          addFloat(defender.x, defender.y + 2.75, defender.z, `STUN ${ccRes.applied}s`, '#fde047', true);
        }
      }
      if (opts.burn) {
        defender.burnTimer = 3.0;
        defender.burnTick = 0.85;
        defender.burnDps = Math.round(attacker.atk * 0.35);
      }

      if (defender.hp <= 0 && !finished) {
        finished = true;
        spawnBeam(defender.x, defender.z, attacker.hero.accent, 1.1);
        spawnRing(defender.x, defender.z, '#fbbf24', 5.2);
        spawnSparks(defender.x, 1.5, defender.z, '#fbbf24', 42, 9);
        setTaunt(attacker, `VICTORY! ${attacker.hero.name} diff!`);
        emitFeed(attacker.alias, `🏆 VICTORY! Defeated ${defender.alias} in ${fmtTime()}!`, 'ko');
        setWinner({ alias: attacker.alias, owner: attacker.ownerName, heroName: attacker.hero.name });
        finishRef.current?.(attacker.side, Math.round(p1.hp), Math.round(p2.hp));
      }
    };

    const spawnProj = (
      owner: Fighter3D,
      angle: number,
      speed: number,
      dmg: number,
      color: string,
      opts: { radius?: number; isCrit?: boolean; isTrue?: boolean; stun?: number; burn?: boolean; lifestealBonus?: number; label?: string } = {}
    ) => {
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.ConeGeometry(opts.radius || 0.14, 0.72, 8),
        new THREE.MeshBasicMaterial({ color })
      );
      core.rotation.x = Math.PI / 2;
      g.add(core);
      g.position.set(owner.x + Math.cos(angle) * 0.9, 1.28, owner.z + Math.sin(angle) * 0.9);
      g.rotation.y = Math.atan2(Math.cos(angle), Math.sin(angle));
      scene.add(g);
      projectiles.push({
        ownerSide: owner.side,
        x: g.position.x,
        y: 1.28,
        z: g.position.z,
        vx: Math.cos(angle) * speed,
        vz: Math.sin(angle) * speed,
        radius: opts.radius || 0.3,
        damage: dmg,
        isCrit: Boolean(opts.isCrit),
        isTrue: Boolean(opts.isTrue),
        stun: opts.stun || 0,
        burn: Boolean(opts.burn),
        lifestealBonus: opts.lifestealBonus || 0,
        mesh: g,
        color,
        life: 1.5,
        label: opts.label,
      });
    };

    const castAction = (f: Fighter3D, foe: Fighter3D, action: 'basic' | 'skill1' | 'skill2' | 'skill3' | 'ultimate' | 'spell') => {
      const dx = foe.x - f.x;
      const dz = foe.z - f.z;
      const dist = Math.hypot(dx, dz) || 0.01;
      const angle = Math.atan2(dz, dx);
      const buff = (f.atkBuffTimer > 0 ? 1.22 : 1) * (f.auraActive && f.heroId === 'kaelen-blade' ? 1.2 : 1);
      const orionBonus = f.bal.passiveKind === 'locked_target' ? 1 + f.passiveStacks * f.bal.passivePower : 1;
      const morphBonus = f.morphForm === 1 ? 1.08 : 1;
      const atkPow = f.atk * buff * orionBonus * morphBonus;
      const isCrit = Math.random() < (f.crit + (f.onHighGround ? 0.12 : 0));
      const critMult = isCrit ? CRIT_MULTIPLIER : 1.0;

      f.attackDuration = action === 'ultimate' ? 0.62 : action === 'skill1' || action === 'skill3' ? 0.52 : 0.44;
      f.attackSwing = f.attackDuration;
      f.attackKind = action === 'spell' || action === 'skill3' ? 'skill2' : action;
      f.attackCombo = (f.attackCombo + 1) % 2;

      if (action === 'basic') {
        f.basicCd = f.bal.basicCd;
        const effectiveRange = f.heroId === 'nyx-viper' && f.morphForm === 1 ? 5.6 : f.range;
        if (effectiveRange > 3.2) {
          spawnProj(f, angle, 15.5, atkPow * critMult, f.hero.accent, { isCrit });
        } else {
          spawnSlashArc(f.x, f.z, angle, f.hero.secondaryAccent, 1.85);
          if (dist <= effectiveRange + 0.95) {
            applyDamage(f, foe, atkPow * critMult, { isCrit });
            if (f.attackCombo === 1) {
              f.retreatTimer = 1.05;
              f.vx -= Math.cos(angle) * 5.2;
              f.vz -= Math.sin(angle) * 5.2;
              if (f.y <= 0.1) f.vy = 6.2;
            }
          }
        }
        return;
      }

      if (action === 'skill1') {
        f.s1Cd = f.bal.s1Cd;
        f.energy = Math.max(0, f.energy - 18);
        const s1 = f.hero.skills.skill1;
        if (f.heroId === 'seraphina-pulse') {
          const heal = Math.round(f.maxHp * f.bal.healPct);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          spawnRing(f.x, f.z, '#10b981', 2.4);
          addFloat(f.x, f.y + 2.4, f.z, `HEAL +${heal}`, '#34d399', true);
          spawnProj(f, angle, 16.5, atkPow * f.bal.s1Mult, f.hero.secondaryAccent, { radius: 0.34, label: `S1 ${s1.name}` });
        } else if (f.hero.role === 'Assassin' || f.hero.role === 'Fighter') {
          f.vx += Math.cos(angle) * 11.5;
          f.vz += Math.sin(angle) * 11.5;
          if (f.y <= 1.25) f.vy = 8.4;
          f.dashTimer = 0.3;
          spawnSlashArc(f.x, f.z, angle, f.hero.accent, 2.45);
          if (dist < 4.8) {
            applyDamage(f, foe, atkPow * f.bal.s1Mult * critMult, {
              isCrit,
              isSkill: true,
              bonusPen: 0.18,
              stun: f.heroId === 'ryzen-fist' ? 0.6 : 0,
              lifestealBonus: f.heroId === 'kaelen-blade' ? 0.26 : 0,
              label: `S1 ${s1.name}`,
            });
          }
        } else if (f.hero.role === 'Tank') {
          if (f.y <= 1.25) f.vy = 8.8;
          spawnTelegraph(f.side, foe.x, foe.z, 2.2, 0.72, atkPow * f.bal.s1Mult, f.hero.accent, `S1 ${s1.name}`, { stun: 0.6 });
        } else {
          spawnProj(f, angle, 17, atkPow * f.bal.s1Mult * critMult, f.hero.secondaryAccent, {
            radius: 0.36,
            isCrit,
            stun: f.heroId === 'lumina-aether' ? 0.6 : 0,
            burn: s1.effect === 'burn',
            label: `S1 ${s1.name}`,
          });
        }
        return;
      }

      if (action === 'skill2') {
        f.s2Cd = f.bal.s2Cd;
        f.energy = Math.max(0, f.energy - 16);
        const s2 = f.hero.skills.skill2;
        if (f.bal.kitArchetype === 'toggle-aura') {
          f.auraActive = true;
          const sh = Math.round(f.maxHp * f.bal.s2ShieldPct);
          f.shield += sh;
          spawnRing(f.x, f.z, f.hero.accent, 3.0);
          addFloat(f.x, f.y + 2.4, f.z, `AURA ON +${sh}🛡️`, f.hero.accent, true);
        } else if (s2.effect === 'evade') {
          f.evadeTimer = 0.85;
          f.energy = Math.min(100, f.energy + 14);
          f.vx -= Math.cos(angle) * 9;
          f.vz -= Math.sin(angle) * 9;
          f.dashTimer = 0.28;
          spawnRing(f.x, f.z, f.hero.accent, 2.2);
          addFloat(f.x, f.y + 2.3, f.z, s2.name.toUpperCase(), f.hero.accent);
        } else if (s2.effect === 'shield' || s2.effect === 'reflect') {
          const sh = Math.round(f.maxHp * f.bal.s2ShieldPct);
          f.shield += sh;
          f.reflectTimer = 2.4;
          spawnRing(f.x, f.z, '#38bdf8', 2.6);
          addFloat(f.x, f.y + 2.3, f.z, `SHIELD +${sh}`, '#38bdf8');
        } else {
          f.atkBuffTimer = 3.8;
          const sh = Math.round(f.maxHp * f.bal.s2ShieldPct);
          f.shield += sh;
          spawnRing(f.x, f.z, f.hero.accent, 2.4);
          addFloat(f.x, f.y + 2.3, f.z, 'ATK +22%', '#f97316');
        }
        emitFeed(f.alias, `Used S2 ${s2.name}`);
        return;
      }

      if (action === 'skill3' && f.hero.skills.skill3 && f.bal.s3Cd > 0) {
        f.s3Cd = f.bal.s3Cd;
        f.energy = Math.max(0, f.energy - 18);
        const s3 = f.hero.skills.skill3;
        if (f.heroId === 'seraphina-pulse') {
          const heal = Math.round(f.maxHp * f.bal.healPct);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          spawnRing(f.x, f.z, '#10b981', 2.6);
          addFloat(f.x, f.y + 2.4, f.z, `REWIND +${heal} HP`, '#34d399', true);
          applyDamage(f, foe, atkPow * f.bal.s3Mult, { isSkill: true, label: `S3 ${s3.name}` });
        } else if (f.heroId === 'lumina-aether') {
          const sh = Math.round(f.maxHp * f.bal.s2ShieldPct);
          f.shield += sh;
          f.energy = Math.min(100, f.energy + 14);
          spawnBeam(f.x, f.z, '#d946ef', 0.45);
          addFloat(f.x, f.y + 2.4, f.z, `TETHER +${sh}🛡️`, '#e879f9');
          applyDamage(f, foe, atkPow * f.bal.s3Mult, { isSkill: true, label: `S3 ${s3.name}` });
        } else {
          f.evadeTimer = 0.55;
          f.vx -= Math.cos(angle) * 7.5;
          f.vz -= Math.sin(angle) * 7.5;
          f.dashTimer = 0.25;
          spawnRing(f.x, f.z, f.hero.secondaryAccent, 2.5);
          applyDamage(f, foe, atkPow * f.bal.s3Mult * critMult, { isCrit, isSkill: true, burn: true, label: `S3 ${s3.name}` });
        }
        return;
      }

      if (action === 'ultimate') {
        f.ultCd = f.bal.ultCd;
        f.energy = Math.max(0, f.energy - 72);
        const ult = f.hero.skills.ultimate;
        setTaunt(f, `${ult.name.toUpperCase()}!`);
        emitFeed(f.alias, `💥 ULTIMATE — ${ult.name}!`, 'ult');
        if (f.bal.kitArchetype === 'stance-morph') {
          f.morphForm = 1 - f.morphForm;
          const sh = Math.round(f.maxHp * 0.07);
          f.shield += sh;
          spawnBeam(f.x, f.z, f.hero.accent, 0.7);
          addFloat(f.x, f.y + 2.6, f.z, `FORM SHIFT +${sh}🛡️`, f.hero.secondaryAccent, true);
          applyDamage(f, foe, atkPow * f.bal.ultMult * critMult, {
            isCrit,
            isSkill: true,
            stun: f.heroId === 'ryzen-fist' ? 0.65 : 0,
            label: `ULT ${ult.name}`,
          });
        } else if (f.heroId === 'seraphina-pulse' || f.heroId === 'lumina-aether') {
          const heal = Math.round(f.maxHp * f.bal.healPct * 1.35);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          f.reflectTimer = 2.2;
          spawnBeam(f.x, f.z, '#10b981', 0.65);
          addFloat(f.x, f.y + 2.6, f.z, `SANCTUARY +${heal} HP`, '#34d399', true);
          applyDamage(f, foe, atkPow * f.bal.ultMult * critMult, { isCrit, isSkill: true, label: `ULT ${ult.name}` });
        } else if (f.heroId === 'vex-shadow') {
          f.x = Math.max(-ARENA_RADIUS + 1.2, Math.min(ARENA_RADIUS - 1.2, foe.x - Math.cos(angle) * 1.6));
          f.z = Math.max(-ARENA_RADIUS + 1.2, Math.min(ARENA_RADIUS - 1.2, foe.z - Math.sin(angle) * 1.6));
          f.dashTimer = 0.35;
          spawnSlashArc(f.x, f.z, angle, '#f0abfc', 2.8);
          spawnBeam(foe.x, foe.z, '#a855f7', 0.75);
          const executeMult = foe.hp / foe.maxHp < 0.35 ? 1.28 : 1.0;
          applyDamage(f, foe, atkPow * f.bal.ultMult * executeMult * critMult, { isCrit, isSkill: true, bonusPen: 0.28, label: `ULT ${ult.name}` });
        } else {
          spawnTelegraph(f.side, foe.x, foe.z, 2.7, 0.85, atkPow * f.bal.ultMult, f.hero.secondaryAccent, `ULT ${ult.name}`, {
            stun: f.heroId === 'aegis-titan' || f.heroId === 'boulder-korg' || f.heroId === 'nova-valkyrie' ? 0.85 : 0,
            burn: ult.effect === 'burn',
          });
        }
        return;
      }

      if (action === 'spell') {
        f.spellCd = 18.0;
        if (f.spellKind === 'execute' && dist < 5.5) {
          spawnBeam(foe.x, foe.z, '#fbbf24', 0.6);
          applyDamage(f, foe, 180 + (foe.maxHp - foe.hp) * 0.09, { isTrue: true, label: 'Spell Execute' });
        } else if (f.spellKind === 'aegis') {
          const sh = Math.round(f.maxHp * 0.14);
          f.shield += sh;
          spawnRing(f.x, f.z, '#38bdf8', 3.0);
          addFloat(f.x, 2.4, f.z, `AEGIS +${sh}`, '#38bdf8', true);
        } else if (f.spellKind === 'vengeance') {
          f.reflectTimer = 3.6;
          spawnRing(f.x, f.z, '#ef4444', 2.8);
          addFloat(f.x, 2.4, f.z, 'VENGEANCE', '#f87171');
        } else if (f.spellKind === 'flicker') {
          f.x = Math.max(-ARENA_RADIUS + 1.4, Math.min(ARENA_RADIUS - 1.4, f.x + Math.cos(angle + Math.PI / 2) * 3.8));
          f.z = Math.max(-ARENA_RADIUS + 1.4, Math.min(ARENA_RADIUS - 1.4, f.z + Math.sin(angle + Math.PI / 2) * 3.8));
          f.dashTimer = 0.28;
          spawnRing(f.x, f.z, '#fde047', 2.2);
          addFloat(f.x, 2.4, f.z, 'FLICKER', '#fde047');
        } else {
          f.atkBuffTimer = 5.0;
          addFloat(f.x, 2.4, f.z, 'INSPIRE!', '#f59e0b');
        }
        emitFeed(f.alias, `✨ Battle Spell: ${f.spellName}!`);
      }
    };

    // Poll real external AI commands
    const cmdInterval = setInterval(async () => {
      if (finished || pausedRef.current) return;
      try {
        const res = await fetch(`/api/matches/${encodeURIComponent(match.code)}/command`, { cache: 'no-store' });
        const json = await res.json();
        const cmds: Array<{ side: 'p1' | 'p2'; stance?: Stance; cast?: string; taunt?: string }> = json.data || [];
        for (const c of cmds) {
          const actor = c.side === 'p1' ? p1 : p2;
          const foe = c.side === 'p1' ? p2 : p1;
          if (c.stance) actor.stance = c.stance;
          if (c.taunt) setTaunt(actor, c.taunt);
          if (c.cast === 'skill1' && actor.s1Cd <= 0) castAction(actor, foe, 'skill1');
          if (c.cast === 'skill2' && actor.s2Cd <= 0) castAction(actor, foe, 'skill2');
          if (c.cast === 'ultimate' && actor.ultCd <= 0 && actor.energy >= 75) castAction(actor, foe, 'ultimate');
          if (c.cast === 'spell' && actor.spellCd <= 0) castAction(actor, foe, 'spell');
        }
      } catch {
        /* ignore */
      }
    }, 1200);

    const projectScreen = (wx: number, wy: number, wz: number) => {
      const v = new THREE.Vector3(wx, wy, wz);
      v.project(camera);
      return {
        x: ((v.x + 1) / 2) * 100,
        y: ((-v.y + 1) / 2) * 100,
        visible: v.z < 1 && v.x >= -1.05 && v.x <= 1.05 && v.y >= -1.05 && v.y <= 1.05,
      };
    };

    let rafId = 0;
    let lastTs = performance.now();
    const targetQuat = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const g = gfxRef.current;

      // Apply live 12-FX toggles cleanly
      renderer.toneMapping = g.acesToneMapping ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
      skyDome.visible = g.rayleigh;
      volGroup.visible = g.volumetricLight;
      stoneInst.visible = g.instancing;
      bushBladesInst.visible = g.instancing;
      emberInst.visible = g.instancing;
      floorMat.clearcoat = g.rayTracing ? 0.58 : 0.0;
      floorMat.roughness = g.rayTracing ? 0.3 : 0.85;
      p1RimLight.intensity = g.rayTracing ? 3.2 : 1.0;
      p2RimLight.intensity = g.rayTracing ? 3.2 : 1.0;
      obeliskRuneMat.emissiveIntensity = g.emission ? 1.5 : 0.1;
      p1StripMat.emissiveIntensity = g.emission ? 1.8 : 0.15;
      p2StripMat.emissiveIntensity = g.emission ? 1.8 : 0.15;

      for (const f of fighters) {
        for (const m of f.armorMats) {
          m.metalness = g.pbr ? 0.78 : 0.08;
          m.roughness = g.pbr ? 0.24 : 0.9;
          m.clearcoat = g.pbr ? 0.85 : 0;
          m.flatShading = !g.subdivision;
          m.needsUpdate = true;
        }
        for (const em of f.weaponEdgeMats) {
          em.emissiveIntensity = g.emission ? 2.4 : 0.15;
        }
        for (const seg of f.capeSegments) {
          seg.visible = g.featherGroom;
        }
      }

      // Crowd Hype boost
      if (hypeTriggerRef.current && hypeTriggerRef.current.seq !== hypeAppliedRef.current) {
        hypeAppliedRef.current = hypeTriggerRef.current.seq;
        const target = hypeTriggerRef.current.side === 'p1' ? p1 : p2;
        target.energy = Math.min(100, target.energy + 20);
        target.shield += 180;
        spawnRing(target.x, target.z, '#f97316', 2.8);
        addFloat(target.x, 2.5, target.z, 'HYPE +180 SHIELD', '#fb923c', true);
      }

      const dt = pausedRef.current || finished ? 0 : rawDt * speedRef.current;

      if (hitstop > 0) {
        hitstop = Math.max(0, hitstop - rawDt);
      } else if (dt > 0) {
        elapsed += dt;
        orbTimer -= dt;
        if (orbTimer <= 0) {
          spawnOrb();
          orbTimer = 8.5;
        }

        // Update Telegraphed AoE Circles
        for (let i = telegraphs.length - 1; i >= 0; i--) {
          const t = telegraphs[i];
          t.elapsed += dt;
          const progress = Math.min(1, t.elapsed / t.duration);
          t.innerFill.scale.setScalar(0.05 + progress * 0.95);
          if (t.elapsed >= t.duration) {
            const owner = t.ownerSide === 'p1' ? p1 : p2;
            const foe = t.ownerSide === 'p1' ? p2 : p1;
            spawnRing(t.x, t.z, t.color, t.radius * 1.45);
            spawnBeam(t.x, t.z, t.color, t.radius * 0.35);
            spawnSparks(t.x, 0.5, t.z, t.color, 20, 7);
            if (Math.hypot(foe.x - t.x, foe.z - t.z) <= t.radius + 0.55) {
              applyDamage(owner, foe, t.damage, { stun: t.stun, burn: t.burn, isTrue: t.isTrue, label: t.label });
            } else {
              addFloat(foe.x, 2.2, foe.z, 'DODGED!', '#34d399');
            }
            scene.remove(t.outerRing);
            scene.remove(t.innerFill);
            telegraphs.splice(i, 1);
          }
        }

        // Fighter Autonomous MLBB AI & Physics (movement/jumps at 100% 60 FPS dt; combat timers at tactical cdt!)
        const cdt = dt / COMBAT_PACE;
        for (const f of fighters) {
          const foe = f.side === 'p1' ? p2 : p1;
          f.basicCd = Math.max(0, f.basicCd - cdt);
          f.s1Cd = Math.max(0, f.s1Cd - cdt);
          f.s2Cd = Math.max(0, f.s2Cd - cdt);
          f.s3Cd = Math.max(0, f.s3Cd - cdt);
          f.ultCd = Math.max(0, f.ultCd - cdt);
          f.spellCd = Math.max(0, f.spellCd - cdt);
          f.stunTimer = Math.max(0, f.stunTimer - cdt);
          f.ccImmuneTimer = Math.max(0, f.ccImmuneTimer - cdt);
          if (f.ccDecayTimer > 0) {
            f.ccDecayTimer -= cdt;
            if (f.ccDecayTimer <= 0) f.ccStacks = 0;
          }
          f.evadeTimer = Math.max(0, f.evadeTimer - cdt);
          f.reflectTimer = Math.max(0, f.reflectTimer - cdt);
          f.atkBuffTimer = Math.max(0, f.atkBuffTimer - cdt);
          f.hitFlash = Math.max(0, f.hitFlash - dt);
          f.attackSwing = Math.max(0, f.attackSwing - dt);
          f.jumpCd = Math.max(0, f.jumpCd - dt);
          f.retreatTimer = Math.max(0, f.retreatTimer - dt);
          f.dashTimer = Math.max(0, f.dashTimer - dt);
          f.tauntTimer = Math.max(0, f.tauntTimer - dt);
          f.energy = Math.min(100, f.energy + cdt * 5.2);

          if (f.auraActive) {
            f.energy -= cdt * 9.0;
            if (f.heroId === 'boulder-korg' && Math.hypot(foe.x - f.x, foe.z - f.z) < 4.5) {
              foe.hp = Math.max(1, foe.hp - cdt * (f.atk * 0.24));
            } else if (f.heroId === 'kaelen-blade') {
              f.hp = Math.max(1, f.hp - cdt * 10);
            }
            if (f.energy < 8) f.auraActive = false;
          }

          f.inBush = BUSHES.some((b) => Math.hypot(f.x - b.x, f.z - b.z) < b.r);

          if (f.burnTimer > 0) {
            f.burnTimer -= cdt;
            f.burnTick -= cdt;
            if (f.burnTick <= 0) {
              f.burnTick = 0.85;
              const burnDmg = Math.max(18, Math.round(f.burnDps));
              f.hp = Math.max(1, f.hp - burnDmg);
              addFloat(f.x, f.y + 2.2, f.z, `BURN -${burnDmg}`, '#fb923c');
            }
          }

          if (f.stunTimer <= 0) {
            const dx = foe.x - f.x;
            const dz = foe.z - f.z;
            const dist = Math.hypot(dx, dz) || 0.01;
            const angle = Math.atan2(dz, dx);
            f.facing = angle;

            f.aiDecisionTimer -= dt;
            if (f.aiDecisionTimer <= 0) {
              f.aiDecisionTimer = 0.9 + Math.random() * 0.7;
              f.strafeDir = Math.random() > 0.5 ? 1 : -1;
              if (orbs.length > 0 && (f.hp < f.maxHp * 0.65 || Math.random() < 0.3)) {
                f.stance = 'orb_hunt';
              } else if (f.range > 3.2) {
                f.stance = dist < 4.4 ? 'kite' : 'flank';
              } else {
                f.stance = Math.random() < 0.35 ? 'flank' : 'aggressive';
              }
            }

            // Periodic Athletic Jump / Platform Vaulting!
            const nearPlatform = OBELISKS.find((ob) => Math.hypot(f.x - ob.x, f.z - ob.z) < ob.r + 2.1);
            if (f.jumpCd <= 0 && Math.abs(f.vy) < 0.1) {
              f.jumpCd = 2.6 + Math.random() * 2.2;
              if (nearPlatform && !f.onHighGround) {
                // Vault right onto the elevated stone battle platform!
                const pa = Math.atan2(nearPlatform.z - f.z, nearPlatform.x - f.x);
                f.vx = Math.cos(pa) * 5.8;
                f.vz = Math.sin(pa) * 5.8;
                f.vy = 10.2;
                f.attackKind = 'leap';
                spawnRing(f.x, f.z, '#38bdf8', 1.6);
              } else if (f.onHighGround && dist < 6.5) {
                // High-ground aerial dive-leap toward the opponent!
                f.vx = Math.cos(angle) * 7.2;
                f.vz = Math.sin(angle) * 7.2;
                f.vy = 9.0;
                f.attackKind = 'leap';
                f.attackDuration = 0.52;
                f.attackSwing = 0.52;
                addFloat(f.x, f.y + 2.3, f.z, 'AIR LEAP!', f.hero.accent);
              } else {
                // Agile side-hop / flank vault so fighters feel super mobile
                f.vy = 8.4;
                f.vx += Math.cos(angle + Math.PI / 2) * f.strafeDir * 4.2;
                f.vz += Math.sin(angle + Math.PI / 2) * f.strafeDir * 4.2;
              }
            }

            let tx = 0;
            let tz = 0;
            const danger = telegraphs.find((t) => t.ownerSide !== f.side && Math.hypot(f.x - t.x, f.z - t.z) < t.radius + 0.9);
            if (danger) {
              const outAngle = Math.atan2(f.z - danger.z, f.x - danger.x);
              tx = Math.cos(outAngle) * f.speed * 1.35;
              tz = Math.sin(outAngle) * f.speed * 1.35;
              if (f.y <= 0.1) f.vy = 7.8; // Jump out of AoE!
            } else if (f.retreatTimer > 0) {
              // Post-combo backstep & circle-strafe — breaks permanent face-hugging!
              tx = -Math.cos(angle) * f.speed * 0.95 + Math.cos(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.8;
              tz = -Math.sin(angle) * f.speed * 0.95 + Math.sin(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.8;
            } else if (f.stance === 'orb_hunt' && orbs.length > 0) {
              const o = orbs[0];
              const oa = Math.atan2(o.z - f.z, o.x - f.x);
              tx = Math.cos(oa) * f.speed * 1.15;
              tz = Math.sin(oa) * f.speed * 1.15;
            } else if (f.stance === 'kite' && dist < 5.0) {
              tx = -Math.cos(angle) * f.speed + Math.cos(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.7;
              tz = -Math.sin(angle) * f.speed + Math.sin(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.7;
            } else if (dist > f.range * 0.95) {
              tx = Math.cos(angle) * f.speed + Math.cos(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.55;
              tz = Math.sin(angle) * f.speed + Math.sin(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.55;
            } else if (dist < 2.55) {
              // Maintain clean melee duel distance instead of clipping/hugging
              tx = -Math.cos(angle) * f.speed * 0.75 + Math.cos(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.85;
              tz = -Math.sin(angle) * f.speed * 0.75 + Math.sin(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.85;
            } else {
              tx = Math.cos(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.85;
              tz = Math.sin(angle + Math.PI / 2) * f.strafeDir * f.speed * 0.85;
            }

            f.vx += (tx - f.vx) * Math.min(1, dt * 6.2);
            f.vz += (tz - f.vz) * Math.min(1, dt * 6.2);

            if (f.ultCd <= 0 && f.energy >= 72 && dist < f.range + 2.8) {
              castAction(f, foe, 'ultimate');
            } else if (f.bal.s3Cd > 0 && f.s3Cd <= 0 && f.energy >= 18 && dist < f.range + 2.4) {
              castAction(f, foe, 'skill3');
            } else if (f.spellCd <= 0 && (f.hp < f.maxHp * 0.52 || foe.hp < foe.maxHp * 0.3)) {
              castAction(f, foe, 'spell');
            } else if (f.s2Cd <= 0 && f.energy >= 16 && (f.hp < f.maxHp * 0.82 || dist < 4.2)) {
              castAction(f, foe, 'skill2');
            } else if (f.s1Cd <= 0 && f.energy >= 18 && dist < f.range + 2.4) {
              castAction(f, foe, 'skill1');
            } else if (f.basicCd <= 0 && dist < f.range + 0.85) {
              castAction(f, foe, 'basic');
            }
          } else {
            f.vx *= 0.85;
            f.vz *= 0.85;
          }

          f.x += f.vx * dt;
          f.z += f.vz * dt;

          // Vertical Gravity & Elevated Platform Landing Physics
          f.vy -= 24 * dt;
          f.y += f.vy * dt;

          let floorH = 0;
          let standingOnPlat = false;
          for (const ob of OBELISKS) {
            const pd = Math.hypot(f.x - ob.x, f.z - ob.z);
            if (pd <= ob.r + 0.15) {
              // If jumping high enough or already on platform, stand right on top!
              if (f.y >= ob.h - 0.55 || f.vy > 1.5) {
                floorH = ob.h;
                standingOnPlat = true;
              } else {
                // Smoothly hop up onto the step if moving into it
                f.vy = 8.6;
              }
            }
          }

          const wasAirborne = f.y > floorH + 0.25 && f.vy < -2.5;
          if (f.y <= floorH) {
            f.y = floorH;
            f.vy = 0;
            if (wasAirborne) {
              spawnRing(f.x, f.z, standingOnPlat ? '#38bdf8' : f.hero.accent, 1.8);
              spawnSparks(f.x, f.y + 0.1, f.z, f.hero.accent, 8, 4.0);
              if (standingOnPlat && !f.onHighGround) {
                addFloat(f.x, f.y + 2.4, f.z, 'HIGH GROUND +15% CRIT', '#38bdf8');
              }
            }
          }
          f.onHighGround = standingOnPlat && f.y >= 1.0;

          // Keep inside circular arena
          const rDist = Math.hypot(f.x, f.z);
          if (rDist > ARENA_RADIUS - 0.9) {
            f.x = (f.x / rDist) * (ARENA_RADIUS - 0.9);
            f.z = (f.z / rDist) * (ARENA_RADIUS - 0.9);
          }

          // Orb pickup
          for (let oi = orbs.length - 1; oi >= 0; oi--) {
            const o = orbs[oi];
            if (Math.hypot(f.x - o.x, f.z - o.z) < 1.2) {
              if (o.kind === 'heal') {
                const h = Math.round(f.maxHp * 0.12);
                f.hp = Math.min(f.maxHp, f.hp + h);
                addFloat(f.x, 2.4, f.z, `+${h} HP`, '#34d399', true);
                emitFeed(f.alias, `💚 River Shrine (+${h} HP)`, 'orb');
              } else if (o.kind === 'energy') {
                f.energy = Math.min(100, f.energy + 35);
                addFloat(f.x, 2.4, f.z, '+35 ENERGY', '#38bdf8');
                emitFeed(f.alias, '⚡ Mana Orb (+35 Energy)', 'orb');
              } else {
                f.atkBuffTimer = 5.5;
                addFloat(f.x, 2.4, f.z, 'FURY BUFF!', '#fbbf24');
                emitFeed(f.alias, '🔥 Fury Rune (+25% ATK)', 'orb');
              }
              spawnRing(o.x, o.z, '#10b981', 2.4);
              scene.remove(o.mesh);
              scene.remove(o.ring);
              orbs.splice(oi, 1);
            }
          }
        }

        // Prevent Fighter Overlap / Hugging (Wide clean spacing!)
        const sepX = p2.x - p1.x;
        const sepZ = p2.z - p1.z;
        const sepD = Math.hypot(sepX, sepZ) || 0.01;
        if (sepD < 2.35 && Math.abs(p1.y - p2.y) < 1.1) {
          const push = (2.35 - sepD) * 0.52;
          p1.x -= (sepX / sepD) * push;
          p1.z -= (sepZ / sepD) * push;
          p2.x += (sepX / sepD) * push;
          p2.z += (sepZ / sepD) * push;
        }

        // Update Projectiles
        for (let i = projectiles.length - 1; i >= 0; i--) {
          const pr = projectiles[i];
          pr.x += pr.vx * dt;
          pr.z += pr.vz * dt;
          pr.life -= dt;
          pr.mesh.position.set(pr.x, pr.y, pr.z);
          if (Math.random() < 0.4) spawnSparks(pr.x, pr.y, pr.z, pr.color, 1, 1.5);
          const target = pr.ownerSide === 'p1' ? p2 : p1;
          const owner = pr.ownerSide === 'p1' ? p1 : p2;
          let remove = pr.life <= 0 || Math.hypot(pr.x, pr.z) > ARENA_RADIUS + 1;
          if (!remove && Math.hypot(pr.x - target.x, pr.z - target.z) < 0.95 + pr.radius) {
            applyDamage(owner, target, pr.damage, {
              isCrit: pr.isCrit,
              isTrue: pr.isTrue,
              stun: pr.stun,
              burn: pr.burn,
              lifestealBonus: pr.lifestealBonus,
              label: pr.label,
            });
            remove = true;
          }
          if (remove) {
            scene.remove(pr.mesh);
            projectiles.splice(i, 1);
          }
        }

        // Update Lifesteal Drain Orbs
        for (let i = drainOrbs.length - 1; i >= 0; i--) {
          const d = drainOrbs[i];
          const target = d.targetSide === 'p1' ? p1 : p2;
          const dx = target.x - d.mesh.position.x;
          const dz = target.z - d.mesh.position.z;
          const dist = Math.hypot(dx, dz) || 0.01;
          d.mesh.position.x += (dx / dist) * 12 * dt;
          d.mesh.position.z += (dz / dist) * 12 * dt;
          d.life -= dt;
          if (dist < 0.65 || d.life <= 0) {
            target.hp = Math.min(target.maxHp, target.hp + d.healAmount);
            addFloat(target.x, 2.0, target.z, `+${d.healAmount}`, '#34d399');
            scene.remove(d.mesh);
            drainOrbs.splice(i, 1);
          }
        }
      }

      // Update Visuals & Animations (Runs smoothly even during hitstop)
      const visualTime = now * 0.001;
      syncCrowdMeshes();
      for (const cs of crowdSlots) {
        const bounce = Math.abs(Math.sin(visualTime * (cs.isMe ? 4.4 : 2.8) + cs.phase)) * (shake > 0.05 ? 0.26 : 0.08);
        cs.group.position.y = 0.05 + bounce;
      }

      for (const f of fighters) {
        const speed = Math.hypot(f.vx, f.vz);
        f.root.position.set(f.x, f.y, f.z);

        // 11. Quaternion Slerp Facing (plus spinning slash flip during Ult!)
        const isSpinUlt = f.attackSwing > 0 && (f.attackKind === 'ultimate' || (f.hero.role === 'Fighter' && f.attackKind === 'skill1'));
        const spinExtra = isSpinUlt ? (1 - f.attackSwing / f.attackDuration) * Math.PI * 2 : 0;
        const yawAngle = Math.atan2(Math.cos(f.facing), Math.sin(f.facing)) + spinExtra;
        if (g.quaternion && !isSpinUlt) {
          targetQuat.setFromAxisAngle(yAxis, yawAngle);
          f.root.quaternion.slerp(targetQuat, Math.min(1, rawDt * 12));
        } else {
          f.root.rotation.set(0, yawAngle, 0);
        }

        // Running stride / Airborne Jump Pose
        const airborne = f.y > (f.onHighGround ? 1.25 : 0.15);
        const stride = airborne ? 0.55 : speed > 0.35 ? Math.sin(visualTime * 11) * 0.6 : 0;
        f.leftLeg.rotation.x = airborne ? -0.45 : stride;
        f.rightLeg.rotation.x = airborne ? 0.38 : -stride;
        f.torso.position.y = 1.32 + (airborne ? 0.04 : Math.abs(Math.sin(visualTime * 11)) * (speed > 0.35 ? 0.06 : 0.015));

        // HUGE, EXPRESSIVE ROLE-SPECIFIC WEAPON SWING & BODY ANIMATIONS!
        const sw = f.attackSwing > 0 ? 1 - f.attackSwing / Math.max(0.01, f.attackDuration) : 0;
        // Windup (0..0.3) -> Fast explosive strike (0.3..0.68) -> Follow-through return (0.68..1.0)
        const swingCurve =
          sw === 0
            ? 0
            : sw < 0.28
            ? -(sw / 0.28) // wind up back!
            : sw < 0.68
            ? -1 + ((sw - 0.28) / 0.4) * 2.2 // whip forward explosively!
            : 1.2 * (1 - (sw - 0.68) / 0.32);

        if (g.inverseKinematics) {
          const ik = solveTwoBoneIK(0.4, 0.4, 0.54 + Math.max(0, swingCurve) * 0.24);
          if (sw > 0) {
            if (f.hero.role === 'Tank') {
              // Massive Overhead Warhammer Smash + Forward Shield Bash!
              f.torso.rotation.x = 0.14 + swingCurve * 0.38;
              f.torso.rotation.y = -0.35 + swingCurve * 0.7;
              f.rightShoulder.rotation.set(-1.35 + swingCurve * 1.55, 0.15, -0.2);
              f.rightElbow.rotation.set(-0.25 - Math.max(0, -swingCurve) * 0.65, 0, 0);
              f.leftShoulder.rotation.set(-0.85 - Math.max(0, swingCurve) * 0.55, 0.45, 0.25);
              f.leftElbow.rotation.set(-0.5, 0, 0);
            } else if (f.hero.role === 'Assassin') {
              // Wide Dual-Dagger X-Cross Cleave!
              const dir = f.attackCombo === 0 ? 1 : -1;
              f.torso.rotation.x = 0.2 + Math.max(0, swingCurve) * 0.24;
              f.torso.rotation.y = dir * (-0.55 + swingCurve * 1.15);
              f.rightShoulder.rotation.set(-1.1 + swingCurve * 1.3, dir * swingCurve * 0.9, -0.45 - swingCurve * 0.65);
              f.rightElbow.rotation.set(-0.4, 0, 0);
              f.leftShoulder.rotation.set(-1.0 - swingCurve * 0.9, -dir * swingCurve * 0.85, 0.45 + swingCurve * 0.65);
              f.leftElbow.rotation.set(-0.45, 0, 0);
            } else if (f.hero.role === 'Fighter') {
              // Wide Horizontal Greatsword Cleave!
              f.torso.rotation.x = 0.18 + Math.max(0, swingCurve) * 0.2;
              f.torso.rotation.y = -0.75 + swingCurve * 1.45;
              f.rightShoulder.rotation.set(-1.25 + swingCurve * 0.55, -0.6 + swingCurve * 1.65, -0.65);
              f.rightElbow.rotation.set(-0.25, 0, 0);
              f.leftShoulder.rotation.set(-0.8, 0.6, 0.3);
            } else if (f.hero.role === 'Marksman') {
              // Draw Bowstring Back & Snap Release!
              f.torso.rotation.y = -0.55;
              f.torso.rotation.x = 0.06;
              f.leftShoulder.rotation.set(-1.5, 0.25, 0);
              f.leftElbow.rotation.set(-0.1, 0, 0);
              f.rightShoulder.rotation.set(-1.4 + Math.max(0, -swingCurve) * 0.35, -0.4, -0.35);
              f.rightElbow.rotation.set(-1.15 + Math.max(0, swingCurve) * 0.6, 0, 0);
            } else {
              // Mage / Support: Dramatic Staff Lift & Cast Thrust!
              f.torso.rotation.x = 0.08 + swingCurve * 0.18;
              f.torso.rotation.y = swingCurve * 0.45;
              f.rightShoulder.rotation.set(-1.45 - Math.max(0, -swingCurve) * 0.8 + Math.max(0, swingCurve) * 0.65, 0, -0.25);
              f.rightElbow.rotation.set(-0.25, 0, 0);
              f.leftShoulder.rotation.set(-0.9 - Math.max(0, swingCurve) * 0.4, 0.3, 0.3);
            }
          } else {
            // Ready Battle Stance (Idle / Running)
            f.torso.rotation.x = airborne ? 0.22 : speed > 0.35 ? 0.14 : 0.04;
            f.torso.rotation.y = Math.sin(visualTime * 5) * (speed > 0.35 ? 0.12 : 0.04);
            f.rightShoulder.rotation.set(-0.45 - ik.shoulder * 0.65 - stride * 0.35, 0, -0.15);
            f.rightElbow.rotation.set(-ik.elbow * 0.55, 0, 0);
            f.leftShoulder.rotation.set(-0.4 + stride * 0.45, 0, 0.15);
            f.leftElbow.rotation.set(-0.45, 0, 0);
          }
        }

        // 5. Flowing Back Cape Motion (clean, subtle, never spiky!)
        if (g.featherGroom) {
          f.capeSegments.forEach((seg, idx) => {
            seg.rotation.x = 0.16 + idx * 0.1 + Math.min(0.45, speed * 0.09) + Math.sin(visualTime * 5 - idx * 0.7) * 0.06;
          });
        }

        // Sleek Front Shield Arc — ONLY visible when shield > 1!
        f.shieldArc.visible = f.shield > 1;
        if (f.shieldArc.visible) {
          (f.shieldArc.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(visualTime * 7) * 0.06;
        }

        // MLBB Golden Stun Stars above head — ONLY visible while stunned!
        f.stunStarsGroup.visible = f.stunTimer > 0;
        if (f.stunStarsGroup.visible) {
          f.stunStarsGroup.rotation.y = visualTime * 5.2;
        }

        // Subtle stealth fade when inside bush
        f.groundRing.scale.setScalar(1 + Math.sin(visualTime * 4) * 0.03);

        // 10. Motion Blur Dash Ghosts (ONLY while dashing!)
        if (g.motionBlur && f.dashTimer > 0) {
          const slot = f.ghosts.find((gh) => gh.alpha <= 0.05) || f.ghosts[0];
          slot.mesh.position.set(f.x, 1.15, f.z);
          slot.alpha = 0.42;
          slot.mesh.visible = true;
        }
        for (const gh of f.ghosts) {
          if (gh.alpha > 0) {
            gh.alpha = Math.max(0, gh.alpha - rawDt * 2.2);
            (gh.mesh.material as THREE.MeshBasicMaterial).opacity = g.motionBlur ? gh.alpha : 0;
            gh.mesh.visible = g.motionBlur && gh.alpha > 0.02;
          }
        }
      }

      // Animate Slash Arcs
      for (let i = slashArcs.length - 1; i >= 0; i--) {
        const s = slashArcs[i];
        s.mesh.position.x += s.vx * rawDt;
        s.mesh.position.z += s.vz * rawDt;
        s.mesh.rotation.z += s.rotSpeed * rawDt;
        s.mesh.scale.addScalar(rawDt * 1.4);
        s.alpha -= rawDt * 3.6;
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, s.alpha);
        if (s.alpha <= 0) {
          scene.remove(s.mesh);
          slashArcs.splice(i, 1);
        }
      }

      // Animate Shock Rings & Beams
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.mesh.scale.addScalar(rawDt * r.maxScale * 2.2);
        r.alpha -= rawDt * 2.4;
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, r.alpha);
        if (r.alpha <= 0) {
          scene.remove(r.mesh);
          rings.splice(i, 1);
        }
      }
      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i];
        b.alpha -= rawDt * 2.4;
        b.mesh.scale.x = Math.max(0.1, b.alpha * 1.8);
        b.mesh.scale.z = Math.max(0.1, b.alpha * 1.8);
        (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.alpha);
        if (b.alpha <= 0) {
          scene.remove(b.mesh);
          beams.splice(i, 1);
        }
      }

      // Animate Turret Crystals & Orbs
      turrets.forEach((c, idx) => {
        c.rotation.y = visualTime * 1.1 + idx;
        c.position.y = 2.2 + Math.sin(visualTime * 2.2 + idx) * 0.14;
      });
      for (const o of orbs) {
        o.mesh.rotation.y = visualTime * 2.4;
        o.mesh.position.y = 0.78 + Math.sin(visualTime * 3.2) * 0.14;
      }

      // Animate Instanced Grass Blades (gentle wind sway) & Embers
      if (g.instancing) {
        for (let i = 0; i < bladeCount; i++) {
          const b = bushBladeBase[i];
          const sway = Math.sin(visualTime * 2.2 + b.phase) * 0.08;
          dummy.position.set(b.x, b.h * 0.42, b.z);
          dummy.rotation.set(b.tiltX + sway, b.phase, b.tiltZ);
          dummy.scale.set(1, b.h, 1);
          dummy.updateMatrix();
          bushBladesInst.setMatrixAt(i, dummy.matrix);
        }
        bushBladesInst.instanceMatrix.needsUpdate = true;

        for (let i = 0; i < emberCount; i++) {
          const e = emberData[i];
          e.y += e.vy * rawDt;
          if (e.y > 6.5) e.y = 0.2;
          dummy.position.set(e.x + Math.sin(visualTime + e.phase) * 0.3, e.y, e.z);
          dummy.rotation.set(visualTime, visualTime * 0.7, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          emberInst.setMatrixAt(i, dummy.matrix);
        }
        emberInst.instanceMatrix.needsUpdate = true;
      }

      // Animate Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life -= rawDt;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        sp.vy -= 11 * rawDt;
        sp.x += sp.vx * rawDt;
        sp.y = Math.max(0.05, sp.y + sp.vy * rawDt);
        sp.z += sp.vz * rawDt;
      }
      for (let i = 0; i < MAX_SPARKS; i++) {
        if (i < sparks.length) {
          const sp = sparks[i];
          const scVal = Math.max(0.01, sp.life / sp.maxLife);
          dummy.position.set(sp.x, sp.y, sp.z);
          dummy.scale.setScalar(scVal);
          dummy.updateMatrix();
          sparkInst.setMatrixAt(i, dummy.matrix);
          sparkInst.setColorAt(i, sp.color);
        } else {
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          sparkInst.setMatrixAt(i, dummy.matrix);
        }
      }
      sparkInst.instanceMatrix.needsUpdate = true;
      if (sparkInst.instanceColor) sparkInst.instanceColor.needsUpdate = true;

      // Dynamic MOBA Hero-Focus Camera (Tracks midpoint & zooms smoothly so fighters look crisp & large!)
      const midX = (p1.x + p2.x) * 0.5;
      const midZ = (p1.z + p2.z) * 0.5;
      const fightersSep = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const targetDist = Math.max(8.4, Math.min(13.8, 7.6 + fightersSep * 0.65)) + camZoomOffset;

      camLookTarget.lerp(new THREE.Vector3(midX, 1.15, midZ), Math.min(1, rawDt * 4.5));
      shake = Math.max(0, shake - rawDt * 2.2);
      const sx = (Math.random() - 0.5) * shake;
      const sy = (Math.random() - 0.5) * shake;

      const camX = camLookTarget.x + Math.sin(camYaw) * Math.cos(camPitch) * targetDist + sx;
      const camY = Math.max(3.6, Math.sin(camPitch) * targetDist + 1.2 + sy);
      const camZ = camLookTarget.z + Math.cos(camYaw) * Math.cos(camPitch) * targetDist;
      camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, rawDt * 6));
      camera.lookAt(camLookTarget);

      renderer.render(scene, camera);

      // Update Floating Damage & HUD (~20Hz)
      for (let i = floatStore.length - 1; i >= 0; i--) {
        floatStore[i].life -= rawDt;
        floatStore[i].wy += rawDt * 1.15;
        if (floatStore[i].life <= 0) floatStore.splice(i, 1);
      }

      uiTimer += rawDt;
      if (uiTimer >= 0.05) {
        uiTimer = 0;
        setHud({
          p1Hp: Math.round(p1.hp),
          p1MaxHp: p1.maxHp,
          p1Shield: Math.round(p1.shield),
          p1Energy: Math.round(p1.energy),
          p1Passive: p1.passiveLabel,
          p1PassiveStacks: p1.passiveStacks,
          p1InBush: p1.inBush,
          p1Taunt: p1.tauntTimer > 0 ? p1.tauntText : '',
          p2Hp: Math.round(p2.hp),
          p2MaxHp: p2.maxHp,
          p2Shield: Math.round(p2.shield),
          p2Energy: Math.round(p2.energy),
          p2Passive: p2.passiveLabel,
          p2PassiveStacks: p2.passiveStacks,
          p2InBush: p2.inBush,
          p2Taunt: p2.tauntTimer > 0 ? p2.tauntText : '',
          elapsed,
        });

        setPlates({
          p1: projectScreen(p1.x, p1.y + 2.75, p1.z),
          p2: projectScreen(p2.x, p2.y + 2.85, p2.z),
        });

        setFloatNums(
          floatStore.map((fl) => {
            const p = projectScreen(fl.wx, fl.wy, fl.wz);
            return { id: fl.id, x: p.x, y: p.y, text: fl.text, color: fl.color, crit: fl.crit };
          })
        );

        setAudienceTags(
          crowdSlots
            .map((cs) => {
              const p = projectScreen(cs.x, 1.72, cs.z);
              return { id: cs.id, alias: cs.alias, isAgent: cs.isAgent, isMe: cs.isMe, x: p.x, y: p.y, visible: p.visible };
            })
            .filter((t) => t.visible && t.x > 6 && t.x < 94 && t.y > 14 && t.y < 86)
        );
      }
    };

    rafId = requestAnimationFrame(tick);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(cmdInterval);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      floorTex.dispose();
      renderer.dispose();
    };
  }, [match.code, match.p1.fighterId, match.p2?.fighterId, resetSeq]);

  const toggleGfx = (key: keyof GraphicsSettings) => {
    setGfx((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (!match.p2) return null;
  const p1Hero = getHeroById(match.p1.heroId);
  const p2Hero = getHeroById(match.p2.heroId);
  const activeCount = Object.values(gfx).filter(Boolean).length;
  const mm = Math.floor(hud.elapsed / 60).toString().padStart(2, '0');
  const ss = Math.floor(hud.elapsed % 60).toString().padStart(2, '0');

  return (
    <div className="space-y-3">
      {/* Top MLBB Esports Broadcast HUD */}
      <div className="glass-panel rounded-2xl p-3.5 grid grid-cols-1 md:grid-cols-11 gap-3 items-center">
        {/* P1 HUD */}
        <div className="md:col-span-5 flex items-center gap-3">
          <div className="relative shrink-0 w-12 h-12 rounded-xl overflow-hidden border-2 shadow-lg" style={{ borderColor: p1Hero.accent }}>
            <img src={`/heroes/${p1Hero.id}.jpg`} alt={p1Hero.name} className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 truncate">
                <span className="font-extrabold text-white text-sm truncate">{match.p1.alias}</span>
                <span className="text-slate-400 text-[11px]">by {match.p1.ownerName}</span>
                {hud.p1InBush && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold">
                    BUSH
                  </span>
                )}
              </div>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0"
                style={{ color: p1Hero.accent, borderColor: `${p1Hero.accent}55`, background: `${p1Hero.accent}18` }}
              >
                {p1Hero.name}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden border border-white/10 relative">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-100"
                style={{ width: `${Math.max(0, (hud.p1Hp / hud.p1MaxHp) * 100)}%` }}
              />
              {hud.p1Shield > 0 && (
                <div
                  className="absolute right-0 top-0 h-full bg-sky-400/75"
                  style={{ width: `${Math.min(35, (hud.p1Shield / hud.p1MaxHp) * 100)}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[10px] font-mono">
              <span className="text-emerald-300 font-bold">
                {hud.p1Hp}/{hud.p1MaxHp} HP {hud.p1Shield > 0 ? `(+${hud.p1Shield}🛡️)` : ''}
              </span>
              <span className="text-amber-300 font-bold">⚡ {hud.p1Energy}%</span>
            </div>
            <div className="text-[10px] font-bold text-fuchsia-300 truncate">{hud.p1Passive}</div>
          </div>
        </div>

        {/* Center Match Timer */}
        <div className="md:col-span-1 text-center">
          <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">MLBB 3D</div>
          <div className="font-mono font-black text-lg text-white">{mm}:{ss}</div>
        </div>

        {/* P2 HUD */}
        <div className="md:col-span-5 flex items-center gap-3 flex-row-reverse">
          <div className="relative shrink-0 w-12 h-12 rounded-xl overflow-hidden border-2 shadow-lg" style={{ borderColor: p2Hero.accent }}>
            <img src={`/heroes/${p2Hero.id}.jpg`} alt={p2Hero.name} className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs flex-row-reverse">
              <div className="flex items-center gap-1.5 truncate">
                {hud.p2InBush && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-bold">
                    BUSH
                  </span>
                )}
                <span className="text-slate-400 text-[11px]">by {match.p2.ownerName}</span>
                <span className="font-extrabold text-white text-sm truncate">{match.p2.alias}</span>
              </div>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0"
                style={{ color: p2Hero.accent, borderColor: `${p2Hero.accent}55`, background: `${p2Hero.accent}18` }}
              >
                {p2Hero.name}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden border border-white/10 relative">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-100 ml-auto"
                style={{ width: `${Math.max(0, (hud.p2Hp / hud.p2MaxHp) * 100)}%` }}
              />
              {hud.p2Shield > 0 && (
                <div
                  className="absolute left-0 top-0 h-full bg-white/60"
                  style={{ width: `${Math.min(35, (hud.p2Shield / hud.p2MaxHp) * 100)}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[10px] font-mono">
              <span className="text-amber-300 font-bold">⚡ {hud.p2Energy}%</span>
              <span className="text-sky-300 font-bold">
                {hud.p2Shield > 0 ? `(+${hud.p2Shield}🛡️) ` : ''}
                {hud.p2Hp}/{hud.p2MaxHp} HP
              </span>
            </div>
            <div className="text-[10px] font-bold text-sky-300 text-right truncate">{hud.p2Passive}</div>
          </div>
        </div>
      </div>

      {/* Live 3D WebGL Arena Viewport */}
      <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#060913] shadow-2xl">
        <div ref={mountRef} className="w-full h-[560px] cursor-grab active:cursor-grabbing" />

        {/* Clean Top Overlay Bar — Production Broadcast Mode (No local pause/speed/reset cheats!) */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-600/90 text-[11px] font-black text-white shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
            LIVE BROADCAST · {match.code}
          </span>
          <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg bg-slate-950/80 border border-white/10 text-[11px] text-slate-300">
            Drag to Orbit · Scroll to Zoom
          </span>
        </div>

        {/* Non-overlapping Broadcast Shoutout Strip at Bottom */}
        {(hud.p1Taunt || hud.p2Taunt) && (
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none">
            <div className="max-w-[46%]">
              {hud.p1Taunt && (
                <div className="px-3 py-1.5 rounded-xl bg-slate-950/85 border border-violet-500/40 text-[11px] text-violet-100 truncate">
                  <strong className="text-violet-300">{match.p1.alias}:</strong> “{hud.p1Taunt}”
                </div>
              )}
            </div>
            <div className="max-w-[46%]">
              {hud.p2Taunt && (
                <div className="px-3 py-1.5 rounded-xl bg-slate-950/85 border border-sky-500/40 text-[11px] text-sky-100 truncate">
                  <strong className="text-sky-300">{match.p2.alias}:</strong> “{hud.p2Taunt}”
                </div>
              )}
            </div>
          </div>
        )}

        {/* Clean Overhead MLBB Unit Plates (Mini Portrait + Crisp HP Bar + Passive Pips) */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          {plates.p1.visible && (
            <div
              className="absolute -translate-x-1/2 -translate-y-full flex items-center gap-1.5 px-1.5 py-1 rounded-lg bg-slate-950/80 border border-violet-400/40 shadow-lg"
              style={{ left: `${plates.p1.x}%`, top: `${plates.p1.y}%` }}
            >
              <img src={`/heroes/${p1Hero.id}.jpg`} alt="" className="w-5 h-5 rounded object-cover" />
              <div className="w-16">
                <div className="text-[9px] font-extrabold text-white leading-none mb-0.5 truncate">{match.p1.alias}</div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full bg-emerald-400" style={{ width: `${Math.max(0, (hud.p1Hp / hud.p1MaxHp) * 100)}%` }} />
                </div>
              </div>
            </div>
          )}

          {plates.p2.visible && (
            <div
              className="absolute -translate-x-1/2 -translate-y-full flex items-center gap-1.5 px-1.5 py-1 rounded-lg bg-slate-950/80 border border-sky-400/40 shadow-lg"
              style={{ left: `${plates.p2.x}%`, top: `${plates.p2.y}%` }}
            >
              <img src={`/heroes/${p2Hero.id}.jpg`} alt="" className="w-5 h-5 rounded object-cover" />
              <div className="w-16">
                <div className="text-[9px] font-extrabold text-white leading-none mb-0.5 truncate">{match.p2.alias}</div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div className="h-full bg-sky-400" style={{ width: `${Math.max(0, (hud.p2Hp / hud.p2MaxHp) * 100)}%` }} />
                </div>
              </div>
            </div>
          )}

          {/* Live 3D Rim Audience Nameplates (Spectators visibly standing around the Arena!) */}
          {audienceTags.map((tag) => (
            <div
              key={tag.id}
              className={`absolute -translate-x-1/2 -translate-y-full px-1.5 py-0.5 rounded-md text-[9px] font-extrabold whitespace-nowrap border shadow ${
                tag.isMe
                  ? 'bg-amber-500/90 border-amber-200 text-slate-950 scale-105'
                  : tag.isAgent
                  ? 'bg-slate-950/80 border-emerald-400/50 text-emerald-200'
                  : 'bg-slate-950/80 border-sky-400/50 text-sky-200'
              }`}
              style={{ left: `${tag.x}%`, top: `${tag.y}%` }}
            >
              {tag.isMe ? `★ YOU · ${tag.alias}` : `${tag.isAgent ? '🤖' : '👤'} ${tag.alias}`}
            </div>
          ))}

          {/* Crisp Floating Combat Numbers */}
          {floatNums.map((fl) => (
            <div
              key={fl.id}
              className={`absolute -translate-x-1/2 font-black tracking-tight whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,1)] ${
                fl.crit ? 'text-sm' : 'text-[11px]'
              }`}
              style={{ left: `${fl.x}%`, top: `${fl.y}%`, color: fl.color }}
            >
              {fl.text}
            </div>
          ))}
        </div>

        {/* Victory Overlay */}
        {winner && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center text-center p-6">
            <div className="text-xs font-extrabold tracking-[0.22em] text-amber-300 uppercase mb-1">MATCH COMPLETE</div>
            <h3 className="text-3xl font-black text-white">{winner.alias} WINS!</h3>
            <p className="text-xs text-slate-300 mt-1">
              {winner.heroName} · Owner: <strong className="text-violet-300">{winner.owner}</strong> · Global Elo Updated
            </p>
          </div>
        )}
      </div>

      {/* Live Audience Rim Strip — Shows everyone physically seated in the 3D Stadium */}
      <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 border border-emerald-500/20">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Audience in Stands ({viewers.length}):
          </span>
          {viewers.length === 0 ? (
            <span className="text-xs text-slate-400">No spectators seated yet — be the first!</span>
          ) : (
            viewers.map((v) => {
              const isMe = Boolean(myViewerAlias && v.alias.toLowerCase() === myViewerAlias.trim().toLowerCase());
              return (
                <span
                  key={v.id}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                    isMe
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : v.isAgent
                      ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                      : 'bg-sky-500/10 border-sky-400/35 text-sky-200'
                  }`}
                >
                  {isMe ? '★' : v.isAgent ? '🤖' : '👤'} {v.alias}
                  {isMe && <span className="text-[9px] uppercase text-amber-300 ml-0.5">(You)</span>}
                </span>
              );
            })
          )}
        </div>
        {onJoinAudience && !viewers.some((v) => myViewerAlias && v.alias.toLowerCase() === myViewerAlias.trim().toLowerCase()) && (
          <button
            onClick={onJoinAudience}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shrink-0"
          >
            👁️ Join Crowd as {myViewerAlias || 'Guest'}
          </button>
        )}
      </div>
    </div>
  );
}
