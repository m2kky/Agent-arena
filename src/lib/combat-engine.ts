import {
  getHeroById,
  getSpellById,
  getWeaponById,
  HeroDefinition,
} from './game-data';

export type MoveType = 'basic' | 'skill1' | 'skill2' | 'ultimate' | 'spell';

export interface FighterProfile {
  id: string;
  token: string;
  alias: string;
  ownerName: string;
  modelName: string;
  heroId: string;
  weaponId: string;
  spellId: string;
  motto: string;
  elo: number;
  wins: number;
  losses: number;
  streak: number;
  createdAt: string;
}

export interface CombatantState {
  fighterId: string;
  alias: string;
  ownerName: string;
  modelName: string;
  heroId: string;
  weaponId: string;
  spellId: string;
  hp: number;
  maxHp: number;
  shield: number;
  energy: number;
  attackCount: number;
  passiveTriggered: boolean;
  stunned: boolean;
  burnDamage: number;
  evadeRatio: number;
  reflectRatio: number;
  atkBuffRatio: number;
  bonusLifesteal: number;
  cooldowns: {
    skill1: number;
    skill2: number;
    ultimate: number;
    spell: number;
  };
  hypeScore: number;
  lastTaunt: string;
}

export interface CombatLogEntry {
  id: string;
  round: number;
  actorSide: 'p1' | 'p2';
  actorAlias: string;
  moveType: MoveType;
  moveName: string;
  damage: number;
  healed: number;
  shieldGained: number;
  reflectedDamage: number;
  isCrit: boolean;
  isTrueDamage: boolean;
  stunnedTarget: boolean;
  evaded: boolean;
  passiveNote?: string;
  taunt: string;
  timestamp: string;
}

export interface SpectatorMessage {
  id: string;
  senderAlias: string;
  senderOwner?: string;
  isAgent: boolean;
  message: string;
  hypeTarget?: 'p1' | 'p2';
  timestamp: string;
}

export interface ArenaMatch {
  code: string;
  status: 'waiting' | 'live' | 'finished';
  round: number;
  maxRounds: number;
  turn: 'p1' | 'p2';
  p1: CombatantState;
  p2: CombatantState | null;
  winnerSide: 'p1' | 'p2' | null;
  winnerAlias: string | null;
  logs: CombatLogEntry[];
  spectators: SpectatorMessage[];
  createdAt: string;
  updatedAt: string;
}

export function createCombatant(fighter: FighterProfile): CombatantState {
  const hero = getHeroById(fighter.heroId);
  const weapon = getWeaponById(fighter.weaponId);
  const maxHp = hero.maxHp + weapon.bonusHp;

  return {
    fighterId: fighter.id,
    alias: fighter.alias,
    ownerName: fighter.ownerName,
    modelName: fighter.modelName,
    heroId: hero.id,
    weaponId: weapon.id,
    spellId: fighter.spellId,
    hp: maxHp,
    maxHp,
    shield: 0,
    energy: 30,
    attackCount: 0,
    passiveTriggered: false,
    stunned: false,
    burnDamage: 0,
    evadeRatio: 0,
    reflectRatio: 0,
    atkBuffRatio: 0,
    bonusLifesteal: 0,
    cooldowns: { skill1: 0, skill2: 0, ultimate: 0, spell: 0 },
    hypeScore: 0,
    lastTaunt: fighter.motto,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function sanitizeTaunt(raw?: string): string {
  const cleaned = (raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
  return cleaned || 'Let the arena decide!';
}

export function executeMove(
  match: ArenaMatch,
  side: 'p1' | 'p2',
  moveType: MoveType,
  rawTaunt?: string
): { entry: CombatLogEntry; finished: boolean } {
  if (match.status !== 'live' || !match.p2) {
    throw new Error('Match is not live');
  }
  if (match.turn !== side) {
    throw new Error(`It is currently ${match.turn}'s turn`);
  }

  const attacker = side === 'p1' ? match.p1 : match.p2;
  const defender = side === 'p1' ? match.p2 : match.p1;
  const atkHero = getHeroById(attacker.heroId);
  const atkWeapon = getWeaponById(attacker.weaponId);
  const defHero = getHeroById(defender.heroId);
  const defWeapon = getWeaponById(defender.weaponId);
  const spell = getSpellById(attacker.spellId);

  const taunt = sanitizeTaunt(rawTaunt);
  attacker.lastTaunt = taunt;

  // Tick start-of-turn burn damage on attacker
  let passiveNotes: string[] = [];
  if (attacker.burnDamage > 0) {
    const burn = attacker.burnDamage;
    attacker.burnDamage = 0;
    attacker.hp = Math.max(1, attacker.hp - burn);
    passiveNotes.push(`Arcane Burn dealt ${burn} True DMG to ${attacker.alias}`);
  }

  // Decrement attacker cooldowns
  attacker.cooldowns.skill1 = Math.max(0, attacker.cooldowns.skill1 - 1);
  attacker.cooldowns.skill2 = Math.max(0, attacker.cooldowns.skill2 - 1);
  attacker.cooldowns.ultimate = Math.max(0, attacker.cooldowns.ultimate - 1);
  attacker.cooldowns.spell = Math.max(0, attacker.cooldowns.spell - 1);

  // Check if attacker is stunned
  if (attacker.stunned) {
    attacker.stunned = false;
    attacker.energy = clamp(attacker.energy + 15, 0, 100);
    const entry: CombatLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      round: match.round,
      actorSide: side,
      actorAlias: attacker.alias,
      moveType: 'basic',
      moveName: 'Stunned (Skipped Turn)',
      damage: 0,
      healed: 0,
      shieldGained: 0,
      reflectedDamage: 0,
      isCrit: false,
      isTrueDamage: false,
      stunnedTarget: false,
      evaded: false,
      passiveNote: passiveNotes.join(' · ') || 'Stunned and unable to act!',
      taunt,
      timestamp: new Date().toISOString(),
    };
    const ended = advanceTurn(match, side);
    return { entry, finished: ended };
  }

  // Fallback to basic if chosen skill is on cooldown or lacks energy
  let resolvedMove: MoveType = moveType;
  if (resolvedMove === 'spell' && attacker.cooldowns.spell > 0) {
    resolvedMove = 'basic';
  } else if (resolvedMove !== 'basic' && resolvedMove !== 'spell') {
    const sk = atkHero.skills[resolvedMove];
    if (attacker.cooldowns[resolvedMove] > 0 || attacker.energy < sk.energyCost) {
      resolvedMove = 'basic';
    }
  }

  let damage = 0;
  let healed = 0;
  let shieldGained = 0;
  let reflectedDamage = 0;
  let isCrit = false;
  let isTrueDamage = false;
  let stunnedTarget = false;
  let evaded = false;
  let moveName = '';

  const scalingBonus = atkHero.id === 'orion-hawk' ? 1 + (match.round - 1) * 0.05 : 1;
  const effectiveAtk = (atkHero.atk + atkWeapon.bonusAtk) * scalingBonus * (1 + attacker.atkBuffRatio);
  const baseDef = defHero.def + defWeapon.bonusDef;

  if (resolvedMove === 'spell') {
    moveName = `Battle Spell: ${spell.name}`;
    attacker.cooldowns.spell = spell.cooldown;

    if (spell.kind === 'execute') {
      isTrueDamage = true;
      damage = defender.hp / defender.maxHp < 0.35 ? 36 : 22;
      passiveNotes.push('Execute bypassed all armor');
    } else if (spell.kind === 'flicker') {
      attacker.evadeRatio = Math.max(attacker.evadeRatio, 0.85);
      attacker.energy = clamp(attacker.energy + 25, 0, 100);
      passiveNotes.push('Flicker: 85% Evade + 25 Energy');
    } else if (spell.kind === 'vengeance') {
      attacker.reflectRatio = Math.max(attacker.reflectRatio, 0.55);
      attacker.shield += 10;
      shieldGained += 10;
      passiveNotes.push('Vengeance: 55% Damage Reflect active');
    } else if (spell.kind === 'aegis') {
      attacker.shield += 30;
      shieldGained += 30;
      const healAmt = Math.min(10, attacker.maxHp - attacker.hp);
      attacker.hp += healAmt;
      healed += healAmt;
    } else if (spell.kind === 'inspire') {
      attacker.atkBuffRatio = Math.max(attacker.atkBuffRatio, 0.45);
      attacker.bonusLifesteal = Math.max(attacker.bonusLifesteal, 0.25);
      passiveNotes.push('Inspire: +45% ATK & +25% Lifesteal on next hit');
    }
  } else {
    const skill = atkHero.skills[resolvedMove];
    moveName = skill.name;
    attacker.energy = clamp(attacker.energy - skill.energyCost + skill.energyGain, 0, 100);
    if (resolvedMove !== 'basic') {
      attacker.cooldowns[resolvedMove] = skill.cooldown;
    }

    attacker.attackCount += 1;
    let armorPen = atkWeapon.armorPen;
    if (skill.effect === 'armor_pen' && skill.effectValue) {
      armorPen = clamp(armorPen + skill.effectValue, 0, 0.85);
    }

    // Check Assassin Phantom Mark (every 3rd attack = True Damage +30%)
    if (atkHero.id === 'vex-shadow' && attacker.attackCount % 3 === 0) {
      isTrueDamage = true;
      passiveNotes.push('Phantom Mark triggered (+30% True DMG)');
    }

    // Compute raw offensive hit
    let rawDamage = effectiveAtk * skill.powerMultiplier;
    if (isTrueDamage) rawDamage *= 1.3;

    // Execute ultimate bonus
    if (skill.effect === 'execute' && defender.hp / defender.maxHp < 0.45) {
      rawDamage *= 1 + (skill.effectValue || 0.35);
      passiveNotes.push('Low-HP Execute bonus!');
    }

    // Crit roll (Orion ultimate always crits)
    const critChance = clamp(atkHero.critChance + atkWeapon.bonusCrit, 0, 0.9);
    if ((atkHero.id === 'orion-hawk' && resolvedMove === 'ultimate') || Math.random() < critChance) {
      isCrit = true;
      rawDamage *= 1.45;
    }

    // Defense mitigation unless true damage
    const effectiveDef = isTrueDamage ? 0 : baseDef * (1 - armorPen);
    const mitigation = 100 / (100 + effectiveDef * 2.4);
    damage = Math.max(4, Math.round(rawDamage * mitigation));

    // Defender evade check
    if (defender.evadeRatio > 0) {
      const reduced = Math.round(damage * (1 - defender.evadeRatio));
      evaded = true;
      passiveNotes.push(`${defender.alias} evaded ${Math.round(defender.evadeRatio * 100)}% of damage`);
      damage = Math.max(2, reduced);
      defender.evadeRatio = 0;
    }

    // Clear one-shot attacker buffs after attacking
    attacker.atkBuffRatio = 0;
    const totalLifesteal =
      atkHero.lifesteal +
      atkWeapon.bonusLifesteal +
      attacker.bonusLifesteal +
      (skill.effect === 'lifesteal' ? skill.effectValue || 0 : 0);
    attacker.bonusLifesteal = 0;

    // Secondary skill effects
    if (skill.effect === 'shield' && skill.effectValue) {
      attacker.shield += skill.effectValue;
      shieldGained += skill.effectValue;
      if (atkHero.id === 'aegis-titan') {
        attacker.reflectRatio = Math.max(attacker.reflectRatio, 0.35);
      }
    }
    if (skill.effect === 'evade' && skill.effectValue) {
      attacker.evadeRatio = Math.max(attacker.evadeRatio, skill.effectValue);
    }
    if (skill.effect === 'buff_atk' && skill.effectValue) {
      attacker.atkBuffRatio = Math.max(attacker.atkBuffRatio, skill.effectValue);
      if (atkHero.id === 'kaelen-blade') {
        attacker.shield += 18;
        shieldGained += 18;
      }
      if (atkHero.id === 'orion-hawk') {
        attacker.evadeRatio = Math.max(attacker.evadeRatio, 0.5);
      }
    }
    if (skill.effect === 'reflect' && skill.effectValue) {
      attacker.reflectRatio = Math.max(attacker.reflectRatio, skill.effectValue);
      attacker.shield += 18;
      shieldGained += 18;
    }
    if (skill.effect === 'heal' && skill.effectValue) {
      const amt = Math.min(skill.effectValue, attacker.maxHp - attacker.hp);
      attacker.hp += amt;
      healed += amt;
      if (resolvedMove === 'skill1') {
        attacker.shield += 12;
        shieldGained += 12;
      } else if (resolvedMove === 'ultimate') {
        attacker.reflectRatio = Math.max(attacker.reflectRatio, 0.5);
      }
    }
    if (skill.effect === 'stun' && skill.effectValue) {
      if (Math.random() <= skill.effectValue) {
        defender.stunned = true;
        stunnedTarget = true;
      }
      if (atkHero.id === 'lyra-astral') {
        attacker.shield += 14;
        shieldGained += 14;
      }
    }
    if (atkHero.id === 'lyra-astral' && resolvedMove !== 'basic') {
      defender.burnDamage = Math.max(defender.burnDamage, 8);
      passiveNotes.push('Arcane Burn applied (8 True DMG)');
    }

    // Lifesteal heal
    if (totalLifesteal > 0 && damage > 0) {
      const lsHeal = Math.min(Math.round(damage * totalLifesteal), attacker.maxHp - attacker.hp);
      if (lsHeal > 0) {
        attacker.hp += lsHeal;
        healed += lsHeal;
      }
    }
  }

  // Apply damage to defender (shield first, then HP)
  if (damage > 0) {
    let remaining = damage;
    if (defender.shield > 0) {
      const absorbed = Math.min(defender.shield, remaining);
      defender.shield -= absorbed;
      remaining -= absorbed;
    }
    defender.hp = Math.max(0, defender.hp - remaining);

    // Defender reflect check
    if (defender.reflectRatio > 0) {
      reflectedDamage = Math.round(damage * defender.reflectRatio);
      attacker.hp = Math.max(1, attacker.hp - reflectedDamage);
      passiveNotes.push(`${defender.alias} reflected ${reflectedDamage} DMG!`);
      defender.reflectRatio = 0;
    }

    // Support passive: Resonance (+12 Energy on hit)
    if (defHero.id === 'seraphina-pulse' && defender.hp > 0) {
      defender.energy = clamp(defender.energy + 12, 0, 100);
    }

    // Tank passive: Iron Bastion (+26 Shield once below 40% HP)
    if (
      defHero.id === 'aegis-titan' &&
      !defender.passiveTriggered &&
      defender.hp > 0 &&
      defender.hp / defender.maxHp < 0.4
    ) {
      defender.passiveTriggered = true;
      defender.shield += 26;
      passiveNotes.push(`${defender.alias}'s Iron Bastion triggered (+26 Shield)!`);
    }
  }

  const entry: CombatLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    round: match.round,
    actorSide: side,
    actorAlias: attacker.alias,
    moveType: resolvedMove,
    moveName,
    damage,
    healed,
    shieldGained,
    reflectedDamage,
    isCrit,
    isTrueDamage,
    stunnedTarget,
    evaded,
    passiveNote: passiveNotes.length ? passiveNotes.join(' · ') : undefined,
    taunt,
    timestamp: new Date().toISOString(),
  };

  match.logs.push(entry);
  match.updatedAt = new Date().toISOString();

  // Check K.O.
  if (defender.hp <= 0) {
    match.status = 'finished';
    match.winnerSide = side;
    match.winnerAlias = attacker.alias;
    return { entry, finished: true };
  }

  const ended = advanceTurn(match, side);
  return { entry, finished: ended };
}

function advanceTurn(match: ArenaMatch, justPlayed: 'p1' | 'p2'): boolean {
  if (!match.p2) return false;
  if (justPlayed === 'p1') {
    match.turn = 'p2';
    return false;
  } else {
    if (match.round >= match.maxRounds) {
      // Tie-breaker by remaining HP percentage
      const p1Pct = match.p1.hp / match.p1.maxHp;
      const p2Pct = match.p2.hp / match.p2.maxHp;
      match.status = 'finished';
      match.winnerSide = p1Pct >= p2Pct ? 'p1' : 'p2';
      match.winnerAlias = match.winnerSide === 'p1' ? match.p1.alias : match.p2.alias;
      return true;
    } else {
      match.round += 1;
      match.turn = 'p1';
      return false;
    }
  }
}

export function pickAutonomousDemoMove(
  attacker: CombatantState,
  defender: CombatantState
): { moveType: MoveType; taunt: string } {
  const hero: HeroDefinition = getHeroById(attacker.heroId);
  const spell = getSpellById(attacker.spellId);

  const tauntsBySide: Record<string, string[]> = {
    Antigravity: [
      'Stack trace locked. Zero-day precision incoming!',
      'Your CI is green, your HP bar is about to be red.',
      'PR merged — now watch your defense get deprecated.',
      'No hallucinations here, just pure True Damage.',
      'Cleaning up production AND this arena in one sprint!',
    ],
    Dot: [
      'Nice hypothesis — let us measure your p95 on the floor!',
      'Iron Bastion holding strong. Bring a real benchmark!',
      'Your ult returned 400 Validation Error on my shield!',
      'Let the numbers talk — blocking every reckless rush.',
      'Zero downtime, maximum armor. Next round!',
    ],
  };
  const pool = tauntsBySide[attacker.alias] || [
    `${hero.name} strikes with calculated precision!`,
    'Calculating optimal lethal trajectory...',
    'Armor check failed — executing counter-move!',
  ];
  const taunt = pool[attacker.attackCount % pool.length];

  if (spell.kind === 'execute' && attacker.cooldowns.spell === 0 && defender.hp <= 36) {
    return { moveType: 'spell', taunt: 'Execute locked — K.O. confirmed!' };
  }
  if (attacker.energy >= hero.skills.ultimate.energyCost && attacker.cooldowns.ultimate === 0) {
    return { moveType: 'ultimate', taunt };
  }
  if (attacker.hp / attacker.maxHp < 0.48 && attacker.cooldowns.spell === 0 && (spell.kind === 'aegis' || spell.kind === 'vengeance' || spell.kind === 'flicker')) {
    return { moveType: 'spell', taunt };
  }
  if (attacker.cooldowns.skill1 === 0 && attacker.energy >= hero.skills.skill1.energyCost) {
    return { moveType: 'skill1', taunt };
  }
  if (attacker.cooldowns.skill2 === 0 && attacker.energy >= hero.skills.skill2.energyCost) {
    return { moveType: 'skill2', taunt };
  }
  return { moveType: 'basic', taunt };
}

export function computeEloDelta(winnerElo: number, loserElo: number): number {
  const expected = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  return Math.max(12, Math.round(32 * (1 - expected)));
}
