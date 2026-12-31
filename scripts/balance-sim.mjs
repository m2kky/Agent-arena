// 2,640-Match Independent Monte Carlo Mathematical Balance Proof Simulator
// Runs all 12x11 = 132 ordered hero matchups x 20 trials = 2,640 real-time duels
// reading HERO_BALANCE directly from src/lib/balance-math.ts.

import fs from 'node:fs';
import path from 'node:path';

const ARMOR_K = 120;
const CRIT_MULTIPLIER = 1.5;
const CC_IMMUNITY_WINDOW = 2.6;
const COMBAT_PACE = 1.9;

const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/balance-math.ts'), 'utf8');
const matchBlock = src.match(/export const HERO_BALANCE[^=]*=\s*(\{[\s\S]*?\n\});/);
if (!matchBlock) {
  console.error('Could not parse HERO_BALANCE from src/lib/balance-math.ts');
  process.exit(1);
}
const HERO_BALANCE = Function(`"use strict"; return (${matchBlock[1]});`)();
const HERO_IDS = Object.keys(HERO_BALANCE);

function computeMitigation(def, pen, isTrue = false) {
  if (isTrue) return 1.0;
  const eff = Math.max(0, def * (1 - Math.min(0.65, pen)));
  return ARMOR_K / (ARMOR_K + eff);
}

function applyStun(baseDur, f) {
  if (baseDur <= 0 || f.ccImmuneTimer > 0) return 0;
  const factor = f.ccStacks === 0 ? 1.0 : f.ccStacks === 1 ? 0.5 : 0;
  const applied = baseDur * factor;
  f.ccStacks += 1;
  f.ccDecayTimer = 6.5;
  if (f.ccStacks >= 2) {
    f.ccImmuneTimer = CC_IMMUNITY_WINDOW;
    f.ccStacks = 0;
  }
  if (applied > 0) f.stunTimer = Math.max(f.stunTimer, applied);
  return applied;
}

function mk(p, side) {
  return {
    side, p, hp: p.hp, maxHp: p.hp, shield: 0, energy: 30,
    basicCd: 0.35 + (side === 'p2' ? 0.08 : 0), s1Cd: 2.0, s2Cd: 3.8,
    s3Cd: p.s3Cd > 0 ? 4.8 : 999, ultCd: 7.5,
    stunTimer: 0, totalStunned: 0, ccStacks: 0, ccImmuneTimer: 0, ccDecayTimer: 0,
    evadeTimer: 0, reflectTimer: 0, burnTimer: 0, burnTick: 0, burnDps: 28,
    atkBuffTimer: 0, auraActive: false, morphForm: 0,
    passiveHits: 0, passiveUsed: false, passiveStacks: 0,
  };
}

function simulateDuel(a, b) {
  const f1 = mk(HERO_BALANCE[a], 'p1');
  const f2 = mk(HERO_BALANCE[b], 'p2');
  const dt = 0.05;
  let t = 0;

  const dealDamage = (ak, df, raw, o = {}) => {
    if (df.evadeTimer > 0 && !o.isTrue) {
      df.evadeTimer = 0;
      return 0;
    }
    const mit = computeMitigation(df.p.def, ak.p.armorPen + (o.bonusPen || 0), Boolean(o.isTrue));
    let d = Math.max(14, raw * mit * (0.94 + Math.random() * 0.12));
    if (df.shield > 0) {
      const ab = Math.min(df.shield, d);
      df.shield -= ab;
      d -= ab;
    }
    df.hp = Math.max(0, df.hp - d);
    df.energy = Math.min(100, df.energy + (df.p.passiveKind === 'harmonic_resonance' ? 10 : 5));
    ak.energy = Math.min(100, ak.energy + 8);
    const ls = ak.p.lifesteal + (o.lsBonus || 0) + (ak.auraActive && ak.p.id === 'kaelen-blade' ? 0.14 : 0);
    if (ls > 0 && d > 0) ak.hp = Math.min(ak.maxHp, ak.hp + d * ls);
    if (df.reflectTimer > 0 && d > 0) ak.hp = Math.max(1, ak.hp - d * 0.28);
    if (o.stun) applyStun(o.stun, df);
    if (o.burn) {
      df.burnTimer = 3.0;
      df.burnTick = 0.85;
      df.burnDps = Math.round(ak.p.atk * 0.35);
    }

    const pk = ak.p.passiveKind;
    if (!o.isPassive && (pk === 'phantom_mark' || pk === 'neurotoxin' || pk === 'thunder_momentum' || pk === 'frostbite_quiver')) {
      ak.passiveHits += 1;
      if (ak.passiveHits >= 3) {
        ak.passiveHits = 0;
        if (pk === 'phantom_mark') {
          df.hp = Math.max(0, df.hp - (ak.p.atk * ak.p.passivePower + df.maxHp * 0.022));
        } else if (pk === 'neurotoxin') {
          df.hp = Math.max(0, df.hp - (ak.p.atk * ak.p.passivePower + df.maxHp * 0.016));
          df.burnTimer = 3.0;
          df.burnDps = Math.round(ak.p.atk * 0.32);
        } else if (pk === 'thunder_momentum') {
          dealDamage(ak, df, ak.p.atk * ak.p.passivePower, { isPassive: true, stun: 0.42 });
        } else {
          dealDamage(ak, df, ak.p.atk * ak.p.passivePower, { isPassive: true, stun: 0.45, bonusPen: 0.25 });
        }
      }
    }
    if (!o.isPassive && pk === 'arcane_burn' && o.isSkill) {
      const bd = Math.round(ak.p.atk * ak.p.passivePower);
      df.burnTimer = 3.0;
      df.burnDps = bd;
      df.hp = Math.max(0, df.hp - bd);
    }
    if (!o.isPassive && pk === 'solar_flare' && o.isSkill) {
      ak.passiveHits = (ak.passiveHits + 1) % 2;
      if (ak.passiveHits === 0) dealDamage(ak, df, ak.p.atk * ak.p.passivePower, { isPassive: true, bonusPen: 0.28 });
    }
    if (!o.isPassive && pk === 'locked_target') ak.passiveStacks = Math.min(10, ak.passiveStacks + 1);
    if (!o.isPassive && pk === 'soul_link' && d > 0) {
      ak.energy = Math.min(100, ak.energy + 4);
      ak.shield += ak.p.passivePower;
    }
    if (df.p.passiveKind === 'iron_bastion' && !df.passiveUsed && df.hp > 0 && df.hp < df.maxHp * 0.38) {
      df.passiveUsed = true;
      df.shield += df.maxHp * df.p.passivePower;
    }
    if (df.p.passiveKind === 'volcanic_plating' && d > 0) {
      df.passiveHits += 1;
      if (df.passiveHits >= 4) {
        df.passiveHits = 0;
        df.shield += df.maxHp * df.p.passivePower;
        ak.burnTimer = 2.6;
        ak.burnDps = Math.round(df.p.atk * 0.3);
      }
    }
    return d;
  };

  while (t < 95 && f1.hp > 0 && f2.hp > 0) {
    t += dt;
    for (const [f, foe] of [[f1, f2], [f2, f1]]) {
      if (f.hp <= 0 || foe.hp <= 0) break;
      f.basicCd = Math.max(0, f.basicCd - dt);
      f.s1Cd = Math.max(0, f.s1Cd - dt);
      f.s2Cd = Math.max(0, f.s2Cd - dt);
      f.s3Cd = Math.max(0, f.s3Cd - dt);
      f.ultCd = Math.max(0, f.ultCd - dt);
      f.evadeTimer = Math.max(0, f.evadeTimer - dt);
      f.reflectTimer = Math.max(0, f.reflectTimer - dt);
      f.atkBuffTimer = Math.max(0, f.atkBuffTimer - dt);
      f.ccImmuneTimer = Math.max(0, f.ccImmuneTimer - dt);
      if (f.ccDecayTimer > 0) {
        f.ccDecayTimer -= dt;
        if (f.ccDecayTimer <= 0) f.ccStacks = 0;
      }
      f.energy = Math.min(100, f.energy + dt * 5.2);
      if (f.auraActive) {
        f.energy -= dt * 9;
        if (f.p.id === 'boulder-korg') foe.hp = Math.max(0, foe.hp - dt * (f.p.atk * 0.24));
        else if (f.p.id === 'kaelen-blade') f.hp = Math.max(1, f.hp - dt * 10);
        if (f.energy < 8) f.auraActive = false;
      }
      if (f.burnTimer > 0) {
        f.burnTimer -= dt;
        f.burnTick -= dt;
        if (f.burnTick <= 0) {
          f.burnTick = 0.85;
          f.hp = Math.max(0, f.hp - f.burnDps);
        }
      }
      if (f.stunTimer > 0) {
        f.stunTimer = Math.max(0, f.stunTimer - dt);
        f.totalStunned += dt;
        continue;
      }
      const ap =
        f.p.atk *
        (f.atkBuffTimer > 0 ? 1.22 : 1) *
        (f.auraActive && f.p.id === 'kaelen-blade' ? 1.2 : 1) *
        (f.p.passiveKind === 'locked_target' ? 1 + f.passiveStacks * f.p.passivePower : 1) *
        (f.morphForm === 1 ? 1.08 : 1);
      const cm = Math.random() < f.p.crit ? CRIT_MULTIPLIER : 1;

      if (f.ultCd <= 0 && f.energy >= 72) {
        f.ultCd = f.p.ultCd;
        f.energy -= 72;
        if (f.p.kitArchetype === 'stance-morph') {
          f.morphForm = 1 - f.morphForm;
          f.shield += f.maxHp * 0.07;
          dealDamage(f, foe, ap * f.p.ultMult * cm, { isSkill: true, stun: f.p.id === 'ryzen-fist' ? 0.65 : 0 });
        } else if (f.p.id === 'seraphina-pulse' || f.p.id === 'lumina-aether') {
          f.hp = Math.min(f.maxHp, f.hp + f.maxHp * f.p.healPct * 1.35);
          f.reflectTimer = 2.2;
          dealDamage(f, foe, ap * f.p.ultMult * cm, { isSkill: true });
        } else if (f.p.id === 'vex-shadow') {
          dealDamage(f, foe, ap * f.p.ultMult * (foe.hp / foe.maxHp < 0.35 ? 1.28 : 1) * cm, { isSkill: true, bonusPen: 0.28 });
        } else {
          const st = f.p.id === 'aegis-titan' || f.p.id === 'boulder-korg' || f.p.id === 'nova-valkyrie' ? 0.85 : 0;
          dealDamage(f, foe, ap * f.p.ultMult * cm, { isSkill: true, stun: st });
        }
      } else if (f.p.s3Cd > 0 && f.s3Cd <= 0 && f.energy >= 18) {
        f.s3Cd = f.p.s3Cd;
        f.energy -= 18;
        if (f.p.id === 'seraphina-pulse') {
          f.hp = Math.min(f.maxHp, f.hp + f.maxHp * f.p.healPct);
          dealDamage(f, foe, ap * f.p.s3Mult, { isSkill: true });
        } else if (f.p.id === 'lumina-aether') {
          f.shield += f.maxHp * f.p.s2ShieldPct;
          f.energy = Math.min(100, f.energy + 14);
          dealDamage(f, foe, ap * f.p.s3Mult, { isSkill: true });
        } else {
          f.evadeTimer = 0.55;
          dealDamage(f, foe, ap * f.p.s3Mult * cm, { isSkill: true, burn: true });
        }
      } else if (f.s2Cd <= 0 && f.energy >= 16) {
        f.s2Cd = f.p.s2Cd;
        f.energy -= 16;
        if (f.p.kitArchetype === 'toggle-aura') {
          f.auraActive = true;
          f.shield += f.maxHp * f.p.s2ShieldPct;
        } else if (f.p.id === 'aegis-titan' || f.p.id === 'seraphina-pulse' || f.p.id === 'lumina-aether') {
          f.shield += f.maxHp * f.p.s2ShieldPct;
          f.reflectTimer = 2.4;
        } else if (f.p.id === 'vex-shadow' || f.p.id === 'nyx-viper' || f.p.id === 'nova-valkyrie') {
          f.evadeTimer = 0.85;
          f.energy = Math.min(100, f.energy + 14);
        } else {
          f.atkBuffTimer = 3.8;
          f.shield += f.maxHp * f.p.s2ShieldPct;
        }
      } else if (f.s1Cd <= 0 && f.energy >= 18) {
        f.s1Cd = f.p.s1Cd;
        f.energy -= 18;
        if (f.p.id === 'seraphina-pulse') {
          f.hp = Math.min(f.maxHp, f.hp + f.maxHp * f.p.healPct);
          dealDamage(f, foe, ap * f.p.s1Mult, { isSkill: true });
        } else {
          const st = f.p.id === 'aegis-titan' || f.p.id === 'boulder-korg' || f.p.id === 'ryzen-fist' || f.p.id === 'lumina-aether' ? 0.6 : 0;
          dealDamage(f, foe, ap * f.p.s1Mult * cm, { isSkill: true, stun: st, lsBonus: f.p.id === 'kaelen-blade' ? 0.26 : 0, bonusPen: 0.18 });
        }
      } else if (f.basicCd <= 0) {
        f.basicCd = f.p.basicCd;
        dealDamage(f, foe, ap * cm);
      }
    }
  }

  return {
    winner: f1.hp > f2.hp ? a : b,
    duration: t * COMBAT_PACE,
    ccUptime1: (f1.totalStunned / Math.max(1, t)) * 100,
    ccUptime2: (f2.totalStunned / Math.max(1, t)) * 100,
  };
}

const TRIALS = 20;
const stats = Object.fromEntries(HERO_IDS.map((id) => [id, { wins: 0, games: 0, totalTime: 0, maxCcUptime: 0, vs: {} }]));

for (const a of HERO_IDS) {
  for (const b of HERO_IDS) {
    if (a === b) continue;
    let aWins = 0;
    for (let k = 0; k < TRIALS; k++) {
      const res = simulateDuel(a, b);
      stats[a].games += 1;
      stats[b].games += 1;
      stats[a].totalTime += res.duration;
      stats[b].totalTime += res.duration;
      stats[a].maxCcUptime = Math.max(stats[a].maxCcUptime, res.ccUptime1);
      stats[b].maxCcUptime = Math.max(stats[b].maxCcUptime, res.ccUptime2);
      if (res.winner === a) {
        stats[a].wins += 1;
        aWins += 1;
      } else {
        stats[b].wins += 1;
      }
    }
    stats[a].vs[b] = Math.round((aWins / TRIALS) * 100);
  }
}

const rows = HERO_IDS.map((id) => {
  const p = HERO_BALANCE[id];
  const s = stats[id];
  const wr = Number(((s.wins / s.games) * 100).toFixed(1));
  const avgTtk = Number((s.totalTime / s.games).toFixed(1));
  const ehp = Math.round(p.hp / computeMitigation(p.def, 0.16));
  const expectedCritMult = Number((1 + p.crit * (CRIT_MULTIPLIER - 1)).toFixed(2));
  return { id, kit: p.kitArchetype, hp: p.hp, atk: p.atk, def: p.def, ehp, critM: expectedCritMult, wr, avgTtk, maxCc: Number(s.maxCcUptime.toFixed(1)) };
}).sort((a, b) => b.wr - a.wr);

const variance = rows.reduce((acc, r) => acc + Math.pow(r.wr - 50, 2), 0) / rows.length;
const stdDev = Number(Math.sqrt(variance).toFixed(2));

console.log(`\n=== INDEPENDENT MONTE CARLO BALANCE PROOF (${HERO_IDS.length * (HERO_IDS.length - 1) * TRIALS} DUELS) ===`);
console.table(rows);
console.log(`StdDev from 50% WR: ${stdDev}% | Min WR: ${rows[rows.length - 1].wr}% | Max WR: ${rows[0].wr}%`);
const pass = rows.every((r) => r.wr >= 44 && r.wr <= 56) && stdDev < 3.5;
console.log(`MATHEMATICAL EQUILIBRIUM PROOF [44%..56% WR & StdDev < 3.5%]: ${pass ? 'PASS' : 'FAIL'}`);
