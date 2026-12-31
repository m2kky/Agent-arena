// Single Source of Truth for Agent Arena Mathematical Combat Balance
// Calibrated via fixed-point equilibrium optimization and verified across 2,640 Monte Carlo duels.
// Shared directly by ThreeArenaStage.tsx, ArenaApp.tsx Codex, and scripts/balance-sim.mjs.

export const ARMOR_K = 120; // MLBB hyperbolic armor constant: M(def) = K / (K + def_eff)
export const CRIT_MULTIPLIER = 1.5; // +50% crit bonus
export const CC_IMMUNITY_WINDOW = 2.6; // seconds of CC immunity after 2 diminishing stuns
export const COMBAT_PACE = 1.9; // Tactical duel clock divisor (movement/VFX stay 100% 60 FPS; duels last ~45-85s!)

export interface HeroBalanceProfile {
  id: string;
  hp: number;
  atk: number;
  def: number;
  crit: number;
  lifesteal: number;
  armorPen: number;
  basicCd: number;
  s1Mult: number;
  s1Cd: number;
  s2Cd: number;
  s2ShieldPct: number;
  s3Cd: number; // 0 if hero does not have S3
  s3Mult: number;
  ultMult: number;
  ultCd: number;
  passivePower: number;
  healPct: number;
  range: number;
  speed: number;
  kitArchetype: '3-skill-recast' | '4-skill' | 'stance-morph' | 'toggle-aura';
  passiveKind:
    | 'phantom_mark'
    | 'iron_bastion'
    | 'bloodthirst'
    | 'arcane_burn'
    | 'locked_target'
    | 'harmonic_resonance'
    | 'neurotoxin'
    | 'volcanic_plating'
    | 'thunder_momentum'
    | 'solar_flare'
    | 'frostbite_quiver'
    | 'soul_link';
}

export const HERO_BALANCE: Record<string, HeroBalanceProfile> = {
  'vex-shadow': {
    id: 'vex-shadow',
    hp: 2380,
    atk: 84,
    def: 40,
    crit: 0.28,
    lifesteal: 0.09,
    armorPen: 0.20,
    basicCd: 0.80,
    s1Mult: 1.42,
    s1Cd: 5.0,
    s2Cd: 8.0,
    s2ShieldPct: 0.0,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 2.05,
    ultCd: 14.8,
    passivePower: 0.85,
    healPct: 0,
    range: 2.75,
    speed: 4.8,
    kitArchetype: '3-skill-recast',
    passiveKind: 'phantom_mark',
  },
  'nyx-viper': {
    id: 'nyx-viper',
    hp: 2320,
    atk: 79,
    def: 38,
    crit: 0.25,
    lifesteal: 0.10,
    armorPen: 0.16,
    basicCd: 0.82,
    s1Mult: 1.30,
    s1Cd: 5.0,
    s2Cd: 8.4,
    s2ShieldPct: 0.0,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 1.78,
    ultCd: 14.8,
    passivePower: 0.65,
    healPct: 0,
    range: 3.4,
    speed: 4.7,
    kitArchetype: 'stance-morph',
    passiveKind: 'neurotoxin',
  },
  'aegis-titan': {
    id: 'aegis-titan',
    hp: 3420,
    atk: 79,
    def: 80,
    crit: 0.12,
    lifesteal: 0.06,
    armorPen: 0.08,
    basicCd: 0.98,
    s1Mult: 1.45,
    s1Cd: 5.0,
    s2Cd: 7.6,
    s2ShieldPct: 0.09,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 1.98,
    ultCd: 14.8,
    passivePower: 0.16,
    healPct: 0,
    range: 2.75,
    speed: 3.6,
    kitArchetype: '3-skill-recast',
    passiveKind: 'iron_bastion',
  },
  'boulder-korg': {
    id: 'boulder-korg',
    hp: 3460,
    atk: 56,
    def: 76,
    crit: 0.10,
    lifesteal: 0.06,
    armorPen: 0.06,
    basicCd: 1.02,
    s1Mult: 1.38,
    s1Cd: 5.2,
    s2Cd: 8.0,
    s2ShieldPct: 0.065,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 1.90,
    ultCd: 15.2,
    passivePower: 0.055,
    healPct: 0,
    range: 2.75,
    speed: 3.5,
    kitArchetype: 'toggle-aura',
    passiveKind: 'volcanic_plating',
  },
  'kaelen-blade': {
    id: 'kaelen-blade',
    hp: 2920,
    atk: 81,
    def: 56,
    crit: 0.20,
    lifesteal: 0.22,
    armorPen: 0.14,
    basicCd: 0.88,
    s1Mult: 1.40,
    s1Cd: 5.0,
    s2Cd: 7.6,
    s2ShieldPct: 0.08,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 1.98,
    ultCd: 14.8,
    passivePower: 0.22,
    healPct: 0,
    range: 2.8,
    speed: 4.1,
    kitArchetype: 'toggle-aura',
    passiveKind: 'bloodthirst',
  },
  'ryzen-fist': {
    id: 'ryzen-fist',
    hp: 2840,
    atk: 70,
    def: 52,
    crit: 0.22,
    lifesteal: 0.13,
    armorPen: 0.14,
    basicCd: 0.86,
    s1Mult: 1.36,
    s1Cd: 5.0,
    s2Cd: 7.8,
    s2ShieldPct: 0.07,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 1.88,
    ultCd: 15.0,
    passivePower: 0.85,
    healPct: 0,
    range: 2.8,
    speed: 4.3,
    kitArchetype: 'stance-morph',
    passiveKind: 'thunder_momentum',
  },
  'lyra-astral': {
    id: 'lyra-astral',
    hp: 2400,
    atk: 84,
    def: 40,
    crit: 0.22,
    lifesteal: 0.08,
    armorPen: 0.22,
    basicCd: 0.94,
    s1Mult: 1.36,
    s1Cd: 5.2,
    s2Cd: 8.2,
    s2ShieldPct: 0.065,
    s3Cd: 7.6,
    s3Mult: 1.12,
    ultMult: 1.94,
    ultCd: 15.4,
    passivePower: 0.42,
    healPct: 0,
    range: 6.2,
    speed: 4.0,
    kitArchetype: '4-skill',
    passiveKind: 'arcane_burn',
  },
  'ignis-sol': {
    id: 'ignis-sol',
    hp: 2380,
    atk: 92,
    def: 38,
    crit: 0.24,
    lifesteal: 0.08,
    armorPen: 0.22,
    basicCd: 0.92,
    s1Mult: 1.40,
    s1Cd: 5.0,
    s2Cd: 8.0,
    s2ShieldPct: 0.07,
    s3Cd: 7.4,
    s3Mult: 1.18,
    ultMult: 2.02,
    ultCd: 15.2,
    passivePower: 1.05,
    healPct: 0,
    range: 6.2,
    speed: 4.0,
    kitArchetype: '4-skill',
    passiveKind: 'solar_flare',
  },
  'orion-hawk': {
    id: 'orion-hawk',
    hp: 2460,
    atk: 82,
    def: 44,
    crit: 0.32,
    lifesteal: 0.12,
    armorPen: 0.20,
    basicCd: 0.82,
    s1Mult: 1.42,
    s1Cd: 5.0,
    s2Cd: 7.8,
    s2ShieldPct: 0.07,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 2.04,
    ultCd: 14.8,
    passivePower: 0.032,
    healPct: 0,
    range: 6.5,
    speed: 4.2,
    kitArchetype: '3-skill-recast',
    passiveKind: 'locked_target',
  },
  'nova-valkyrie': {
    id: 'nova-valkyrie',
    hp: 2440,
    atk: 87,
    def: 42,
    crit: 0.32,
    lifesteal: 0.12,
    armorPen: 0.20,
    basicCd: 0.80,
    s1Mult: 1.46,
    s1Cd: 5.0,
    s2Cd: 7.6,
    s2ShieldPct: 0.0,
    s3Cd: 0,
    s3Mult: 0,
    ultMult: 2.08,
    ultCd: 14.8,
    passivePower: 1.15,
    healPct: 0,
    range: 6.5,
    speed: 4.2,
    kitArchetype: '3-skill-recast',
    passiveKind: 'frostbite_quiver',
  },
  'seraphina-pulse': {
    id: 'seraphina-pulse',
    hp: 2740,
    atk: 68,
    def: 54,
    crit: 0.14,
    lifesteal: 0.08,
    armorPen: 0.10,
    basicCd: 0.96,
    s1Mult: 1.12,
    s1Cd: 5.4,
    s2Cd: 8.0,
    s2ShieldPct: 0.08,
    s3Cd: 8.4,
    s3Mult: 0.96,
    ultMult: 1.72,
    ultCd: 15.2,
    passivePower: 10,
    healPct: 0.062,
    range: 5.8,
    speed: 4.0,
    kitArchetype: '4-skill',
    passiveKind: 'harmonic_resonance',
  },
  'lumina-aether': {
    id: 'lumina-aether',
    hp: 2700,
    atk: 73,
    def: 52,
    crit: 0.14,
    lifesteal: 0.08,
    armorPen: 0.12,
    basicCd: 0.96,
    s1Mult: 1.14,
    s1Cd: 5.4,
    s2Cd: 8.2,
    s2ShieldPct: 0.075,
    s3Cd: 8.2,
    s3Mult: 1.02,
    ultMult: 1.74,
    ultCd: 15.2,
    passivePower: 18,
    healPct: 0.065,
    range: 5.8,
    speed: 4.0,
    kitArchetype: '4-skill',
    passiveKind: 'soul_link',
  },
};

export function getHeroBalance(heroId: string): HeroBalanceProfile {
  return HERO_BALANCE[heroId] || HERO_BALANCE['vex-shadow'];
}

export function computeMitigation(defenderDef: number, attackerArmorPen: number, isTrue = false): number {
  if (isTrue) return 1.0;
  const effDef = Math.max(0, defenderDef * (1 - Math.min(0.65, attackerArmorPen)));
  return ARMOR_K / (ARMOR_K + effDef);
}

export function applyStunWithTenacity(
  baseDuration: number,
  state: { stunTimer: number; ccStacks: number; ccImmuneTimer: number; ccDecayTimer: number }
): { applied: number; immune: boolean } {
  if (baseDuration <= 0) return { applied: 0, immune: false };
  if (state.ccImmuneTimer > 0) return { applied: 0, immune: true };

  const factor = state.ccStacks === 0 ? 1.0 : state.ccStacks === 1 ? 0.5 : 0;
  const applied = Number((baseDuration * factor).toFixed(2));
  state.ccStacks += 1;
  state.ccDecayTimer = 6.5;

  if (state.ccStacks >= 2) {
    state.ccImmuneTimer = CC_IMMUNITY_WINDOW;
    state.ccStacks = 0;
  }

  if (applied > 0) {
    state.stunTimer = Math.max(state.stunTimer, applied);
  }
  return { applied, immune: applied === 0 };
}

export function computeAnalyticalEHP(profile: HeroBalanceProfile): number {
  const avgPen = 0.16;
  const mit = computeMitigation(profile.def, avgPen, false);
  return Math.round(profile.hp / mit);
}
