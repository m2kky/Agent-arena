'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, RotateCcw, Sparkles, Swords, Zap } from 'lucide-react';
import {
  getHeroById,
  getSpellById,
  getWeaponById,
  type HeroDefinition,
} from '@/lib/game-data';
import type { ArenaMatch, CombatantState } from '@/lib/combat-engine';

export type TacticalStance = 'aggressive' | 'kite' | 'flank' | 'grab_orb' | 'retreat';

export interface LiveFeedEvent {
  id: string;
  time: string;
  actor: string;
  text: string;
  tone: 'dmg' | 'crit' | 'ult' | 'orb' | 'ko' | 'spell';
}

interface RealtimeFighter {
  side: 'p1' | 'p2';
  alias: string;
  ownerName: string;
  modelName: string;
  hero: HeroDefinition;
  weaponName: string;
  spellId: string;
  spellName: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // radians
  radius: number;
  hp: number;
  maxHp: number;
  shield: number;
  energy: number;
  atk: number;
  def: number;
  critChance: number;
  lifesteal: number;
  armorPen: number;
  speed: number;
  attackRange: number;
  isRanged: boolean;
  stance: TacticalStance;
  basicCd: number;
  skill1Cd: number;
  skill2Cd: number;
  ultCd: number;
  spellCd: number;
  stunTimer: number;
  evadeTimer: number;
  reflectTimer: number;
  buffTimer: number;
  burnTimer: number;
  burnTick: number;
  hitFlash: number;
  swingTimer: number;
  attackCount: number;
  passiveTriggered: boolean;
  taunt: string;
  tauntTimer: number;
  trail: Array<{ x: number; y: number; alpha: number }>;
}

interface Projectile {
  id: number;
  ownerSide: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  damage: number;
  isCrit: boolean;
  isTrue: boolean;
  armorPen: number;
  applyBurn?: boolean;
  applyStun?: number;
  life: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
}

interface SlashArc {
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  alpha: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  size: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  alpha: number;
}

interface PowerOrb {
  x: number;
  y: number;
  kind: 'heal' | 'fury';
  pulse: number;
}

const W = 920;
const H = 460;
const PILLARS = [
  { x: 315, y: 155, r: 26 },
  { x: 605, y: 305, r: 26 },
];

const TAUNTS: Record<string, string[]> = {
  Antigravity: [
    'Zero-day precision incoming!',
    'CI is green, your HP is red!',
    'No turns — pure real-time True DMG!',
    'PR merged, defense deprecated!',
    'Try dodging this stack trace!',
  ],
  Dot: [
    'Measuring your p95 on the floor!',
    'Iron Bastion holding 99.99% uptime!',
    'Your dash just returned 400!',
    'Real-time armor online!',
    'Catch this shockwave benchmark!',
  ],
};

function makeFighter(c: CombatantState, side: 'p1' | 'p2'): RealtimeFighter {
  const hero = getHeroById(c.heroId);
  const weapon = getWeaponById(c.weaponId);
  const spell = getSpellById(c.spellId);
  const isRanged = hero.role === 'Mage' || hero.role === 'Marksman' || hero.role === 'Support';
  const maxHp = (hero.maxHp + weapon.bonusHp) * 2; // scaled for exciting ~25-40s live fights

  return {
    side,
    alias: c.alias,
    ownerName: c.ownerName,
    modelName: c.modelName,
    hero,
    weaponName: weapon.name,
    spellId: spell.id,
    spellName: spell.name,
    x: side === 'p1' ? 165 : W - 165,
    y: H / 2,
    vx: 0,
    vy: 0,
    facing: side === 'p1' ? 0 : Math.PI,
    radius: 24,
    hp: maxHp,
    maxHp,
    shield: 0,
    energy: 35,
    atk: hero.atk + weapon.bonusAtk,
    def: hero.def + weapon.bonusDef,
    critChance: Math.min(0.85, hero.critChance + weapon.bonusCrit),
    lifesteal: hero.lifesteal + weapon.bonusLifesteal,
    armorPen: weapon.armorPen,
    speed: hero.role === 'Assassin' ? 175 : hero.role === 'Tank' ? 122 : isRanged ? 146 : 152,
    attackRange: isRanged ? 255 : 68,
    isRanged,
    stance: isRanged ? 'kite' : 'aggressive',
    basicCd: 0.4,
    skill1Cd: 1.5,
    skill2Cd: 3.0,
    ultCd: 2.0,
    spellCd: 1.0,
    stunTimer: 0,
    evadeTimer: 0,
    reflectTimer: 0,
    buffTimer: 0,
    burnTimer: 0,
    burnTick: 0,
    hitFlash: 0,
    swingTimer: 0,
    attackCount: 0,
    passiveTriggered: false,
    taunt: c.lastTaunt || 'Entering the Arena!',
    tauntTimer: 4.5,
    trail: [],
  };
}

interface RealtimeArenaCanvasProps {
  match: ArenaMatch;
  hypeSignal: { side: 'p1' | 'p2'; seq: number } | null;
  onFeedEvent: (ev: LiveFeedEvent) => void;
  onMatchFinished: (winnerSide: 'p1' | 'p2', p1Hp: number, p2Hp: number) => void;
}

export function RealtimeArenaCanvas({
  match,
  hypeSignal,
  onFeedEvent,
  onMatchFinished,
}: RealtimeArenaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [running, setRunning] = useState(true);
  const [speedMult, setSpeedMult] = useState<1 | 1.5>(1);
  const [winner, setWinner] = useState<{ side: 'p1' | 'p2'; alias: string } | null>(null);
  const [hud, setHud] = useState<{ p1: RealtimeFighter; p2: RealtimeFighter; elapsed: number } | null>(null);

  const stateRef = useRef<{
    p1: RealtimeFighter;
    p2: RealtimeFighter;
    projectiles: Projectile[];
    shockwaves: Shockwave[];
    slashes: SlashArc[];
    texts: FloatingText[];
    particles: Particle[];
    orb: PowerOrb | null;
    orbTimer: number;
    elapsed: number;
    shake: number;
    nextProjId: number;
    finished: boolean;
    aiDecisionTimer: number;
  } | null>(null);

  const runningRef = useRef(running);
  runningRef.current = running;
  const speedRef = useRef(speedMult);
  speedRef.current = speedMult;
  const onFeedRef = useRef(onFeedEvent);
  onFeedRef.current = onFeedEvent;
  const onFinishRef = useRef(onMatchFinished);
  onFinishRef.current = onMatchFinished;

  const initArena = React.useCallback(() => {
    if (!match.p2) return;
    const p1 = makeFighter(match.p1, 'p1');
    const p2 = makeFighter(match.p2, 'p2');
    stateRef.current = {
      p1,
      p2,
      projectiles: [],
      shockwaves: [],
      slashes: [],
      texts: [],
      particles: [],
      orb: null,
      orbTimer: 5.5,
      elapsed: 0,
      shake: 0,
      nextProjId: 1,
      finished: false,
      aiDecisionTimer: 0.6,
    };
    setWinner(null);
    setRunning(true);
    setHud({ p1: { ...p1 }, p2: { ...p2 }, elapsed: 0 });
  }, [match.code, match.p1.fighterId, match.p2?.fighterId]);

  useEffect(() => {
    initArena();
  }, [initArena]);

  // Apply Crowd Hype boosts from Spectator Stands live!
  useEffect(() => {
    if (!hypeSignal || !stateRef.current) return;
    const st = stateRef.current;
    const f = hypeSignal.side === 'p1' ? st.p1 : st.p2;
    f.energy = Math.min(100, f.energy + 15);
    f.shield += 10;
    st.shockwaves.push({
      x: f.x,
      y: f.y,
      radius: 14,
      maxRadius: 72,
      color: '#fbbf24',
      alpha: 0.9,
    });
    st.texts.push({
      x: f.x,
      y: f.y - 36,
      vy: -36,
      text: '🔥 CROWD HYPE +15⚡',
      color: '#fde047',
      size: 13,
      alpha: 1,
    });
  }, [hypeSignal]);

  const emitLog = (actor: string, text: string, tone: LiveFeedEvent['tone']) => {
    const t = stateRef.current?.elapsed ?? 0;
    const mm = String(Math.floor(t / 60)).padStart(2, '0');
    const ss = String(Math.floor(t % 60)).padStart(2, '0');
    onFeedRef.current({
      id: `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: `${mm}:${ss}`,
      actor,
      text,
      tone,
    });
  };

  const spawnBurst = (x: number, y: number, color: string, count = 12) => {
    const st = stateRef.current;
    if (!st) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 140;
      st.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        size: 2 + Math.random() * 3.5,
        alpha: 1,
      });
    }
  };

  const applyDamage = (
    attacker: RealtimeFighter,
    defender: RealtimeFighter,
    rawDmg: number,
    opts: { isCrit?: boolean; isTrue?: boolean; armorPen?: number; stun?: number; burn?: boolean; label?: string }
  ) => {
    const st = stateRef.current;
    if (!st || st.finished) return;

    const pen = Math.min(0.85, attacker.armorPen + (opts.armorPen || 0));
    const effDef = opts.isTrue ? 0 : defender.def * (1 - pen);
    const mitigation = 100 / (100 + effDef * 2.2);
    let dmg = Math.max(4, Math.round(rawDmg * mitigation));

    if (defender.evadeTimer > 0) {
      dmg = Math.max(2, Math.round(dmg * 0.3));
      st.texts.push({ x: defender.x, y: defender.y - 44, vy: -30, text: '💨 EVADED!', color: '#c084fc', size: 12, alpha: 1 });
    }

    let rem = dmg;
    if (defender.shield > 0) {
      const abs = Math.min(defender.shield, rem);
      defender.shield -= abs;
      rem -= abs;
    }
    defender.hp = Math.max(0, defender.hp - rem);
    defender.hitFlash = 0.22;

    if (defender.hero.id === 'seraphina-pulse' && defender.hp > 0) {
      defender.energy = Math.min(100, defender.energy + 8);
    }

    if (defender.reflectTimer > 0) {
      const ref = Math.round(dmg * 0.45);
      attacker.hp = Math.max(1, attacker.hp - ref);
      st.texts.push({ x: attacker.x, y: attacker.y - 34, vy: -28, text: `🪞 -${ref}`, color: '#38bdf8', size: 13, alpha: 1 });
    }

    if (attacker.lifesteal > 0) {
      const heal = Math.min(Math.round(dmg * attacker.lifesteal), attacker.maxHp - attacker.hp);
      if (heal > 0) {
        attacker.hp += heal;
      }
    }

    if (opts.stun && opts.stun > 0) {
      defender.stunTimer = Math.max(defender.stunTimer, opts.stun);
      st.texts.push({ x: defender.x, y: defender.y - 54, vy: -24, text: '💫 STUNNED!', color: '#fde047', size: 13, alpha: 1 });
    }
    if (opts.burn) {
      defender.burnTimer = 3.0;
    }

    // Tank passive: Iron Bastion below 40% HP
    if (defender.hero.id === 'aegis-titan' && !defender.passiveTriggered && defender.hp > 0 && defender.hp / defender.maxHp < 0.4) {
      defender.passiveTriggered = true;
      defender.shield += 50;
      st.shockwaves.push({ x: defender.x, y: defender.y, radius: 12, maxRadius: 70, color: '#38bdf8', alpha: 0.95 });
      st.texts.push({ x: defender.x, y: defender.y - 46, vy: -30, text: '🛡️ IRON BASTION +50', color: '#7dd3fc', size: 13, alpha: 1 });
      emitLog(defender.alias, 'Passive Iron Bastion triggered (+50 Shield)!', 'spell');
    }

    st.texts.push({
      x: defender.x + (Math.random() * 20 - 10),
      y: defender.y - 26,
      vy: -42,
      text: `-${dmg}${opts.isCrit ? ' CRIT!' : opts.isTrue ? ' TRUE' : ''}`,
      color: opts.isCrit ? '#fb7185' : opts.isTrue ? '#e879f9' : '#fbbf24',
      size: opts.isCrit ? 19 : 15,
      alpha: 1,
    });
    spawnBurst(defender.x, defender.y, opts.isCrit ? '#f43f5e' : attacker.hero.accent, opts.isCrit ? 18 : 9);
    if (opts.isCrit) st.shake = 7;

    if (opts.label) {
      emitLog(
        attacker.alias,
        `${opts.label} hit ${defender.alias} for ${dmg} DMG${opts.isCrit ? ' (CRIT!)' : ''}`,
        opts.isCrit ? 'crit' : 'dmg'
      );
    }

    if (defender.hp <= 0) {
      st.finished = true;
      st.shake = 14;
      spawnBurst(defender.x, defender.y, '#f43f5e', 42);
      st.shockwaves.push({ x: defender.x, y: defender.y, radius: 10, maxRadius: 150, color: '#f43f5e', alpha: 1 });
      setWinner({ side: attacker.side, alias: attacker.alias });
      emitLog(attacker.alias, `K.O.! Defeated ${defender.alias} in real-time combat! 👑`, 'ko');
      onFinishRef.current(attacker.side, st.p1.hp, st.p2.hp);
    }
  };

  const castAbility = (
    attacker: RealtimeFighter,
    defender: RealtimeFighter,
    kind: 'basic' | 'skill1' | 'skill2' | 'ultimate' | 'spell',
    customTaunt?: string
  ) => {
    const st = stateRef.current;
    if (!st || st.finished || attacker.stunTimer > 0) return;

    const dx = defender.x - attacker.x;
    const dy = defender.y - attacker.y;
    const dist = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    attacker.facing = angle;

    if (customTaunt) {
      attacker.taunt = customTaunt;
      attacker.tauntTimer = 4.2;
    } else if (kind !== 'basic' && Math.random() < 0.75) {
      const pool = TAUNTS[attacker.alias] || [`${attacker.hero.name} strikes!`];
      attacker.taunt = pool[attacker.attackCount % pool.length];
      attacker.tauntTimer = 3.8;
    }

    const scaling = attacker.hero.id === 'orion-hawk' ? 1 + st.elapsed * 0.012 : 1;
    const atkPower = attacker.atk * scaling * (attacker.buffTimer > 0 ? 1.38 : 1);

    if (kind === 'spell') {
      if (attacker.spellCd > 0) return;
      attacker.spellCd = 9.0;
      const sp = getSpellById(attacker.spellId);
      if (sp.kind === 'execute') {
        const dmg = defender.hp / defender.maxHp < 0.35 ? 62 : 36;
        st.shockwaves.push({ x: defender.x, y: defender.y, radius: 10, maxRadius: 68, color: '#f43f5e', alpha: 1 });
        applyDamage(attacker, defender, dmg, { isTrue: true, label: 'Battle Spell: Execute' });
      } else if (sp.kind === 'flicker') {
        // Dash blink to tactical flank!
        const blinkAngle = angle + (Math.random() > 0.5 ? 1.2 : -1.2);
        attacker.x = Math.max(50, Math.min(W - 50, attacker.x + Math.cos(blinkAngle) * 120));
        attacker.y = Math.max(60, Math.min(H - 50, attacker.y + Math.sin(blinkAngle) * 120));
        attacker.evadeTimer = 2.4;
        attacker.energy = Math.min(100, attacker.energy + 25);
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 8, maxRadius: 56, color: '#c084fc', alpha: 0.9 });
        emitLog(attacker.alias, 'Cast Flicker — blinked across the arena (+25⚡)!', 'spell');
      } else if (sp.kind === 'vengeance') {
        attacker.reflectTimer = 3.2;
        attacker.shield += 24;
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 10, maxRadius: 62, color: '#38bdf8', alpha: 0.9 });
        emitLog(attacker.alias, 'Activated Vengeance (Damage Reflect +24🛡️)!', 'spell');
      } else if (sp.kind === 'aegis') {
        attacker.shield += 56;
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + 20);
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 10, maxRadius: 64, color: '#34d399', alpha: 0.9 });
        emitLog(attacker.alias, 'Cast Aegis (+56🛡️ & +20 HP)!', 'spell');
      } else {
        attacker.buffTimer = 4.5;
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 10, maxRadius: 64, color: '#fb923c', alpha: 0.9 });
        emitLog(attacker.alias, 'Activated Inspire (+38% ATK surge)!', 'spell');
      }
      return;
    }

    if (kind === 'basic') {
      if (attacker.basicCd > 0) return;
      attacker.basicCd = attacker.hero.role === 'Assassin' ? 0.85 : attacker.isRanged ? 1.0 : 1.05;
      attacker.attackCount += 1;
      attacker.energy = Math.min(100, attacker.energy + 12);
      attacker.swingTimer = 0.22;

      const isTrue = attacker.hero.id === 'vex-shadow' && attacker.attackCount % 3 === 0;
      const isCrit = Math.random() < attacker.critChance;
      const dmg = atkPower * (isCrit ? 1.45 : 1) * (isTrue ? 1.25 : 1);

      if (attacker.isRanged) {
        st.projectiles.push({
          id: st.nextProjId++,
          ownerSide: attacker.side,
          x: attacker.x + Math.cos(angle) * 26,
          y: attacker.y + Math.sin(angle) * 26,
          vx: Math.cos(angle) * 430,
          vy: Math.sin(angle) * 430,
          radius: 7,
          color: attacker.hero.accent,
          damage: dmg,
          isCrit,
          isTrue,
          armorPen: 0,
          life: 1.4,
        });
      } else if (dist <= attacker.attackRange + 32) {
        st.slashes.push({ x: attacker.x, y: attacker.y, angle, radius: 52, color: attacker.hero.accent, alpha: 0.95 });
        applyDamage(attacker, defender, dmg, { isCrit, isTrue });
      }
      return;
    }

    if (kind === 'skill1') {
      if (attacker.skill1Cd > 0 || attacker.energy < 18) return;
      attacker.skill1Cd = 3.8;
      attacker.energy -= 18;
      attacker.swingTimer = 0.28;
      const sk = attacker.hero.skills.skill1;
      const isCrit = Math.random() < attacker.critChance + 0.1;

      if (attacker.hero.id === 'seraphina-pulse') {
        const heal = Math.min(40, attacker.maxHp - attacker.hp);
        attacker.hp += heal;
        attacker.shield += 22;
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 12, maxRadius: 65, color: '#10b981', alpha: 0.9 });
        st.texts.push({ x: attacker.x, y: attacker.y - 38, vy: -32, text: `+${heal} HP +22🛡️`, color: '#34d399', size: 13, alpha: 1 });
        emitLog(attacker.alias, `Cast ${sk.name} (+${heal} HP & +22🛡️)`, 'spell');
      } else if (attacker.isRanged) {
        st.projectiles.push({
          id: st.nextProjId++,
          ownerSide: attacker.side,
          x: attacker.x + Math.cos(angle) * 28,
          y: attacker.y + Math.sin(angle) * 28,
          vx: Math.cos(angle) * 510,
          vy: Math.sin(angle) * 510,
          radius: 11,
          color: attacker.hero.secondaryAccent,
          damage: atkPower * 1.45 * (isCrit ? 1.4 : 1),
          isCrit,
          isTrue: false,
          armorPen: 0.35,
          applyBurn: attacker.hero.id === 'lyra-astral',
          life: 1.5,
        });
        emitLog(attacker.alias, `Fired ${sk.name}!`, 'dmg');
      } else {
        // Melee dash lunge!
        const dashDist = Math.min(dist - 36, 130);
        if (dashDist > 12) {
          attacker.x += Math.cos(angle) * dashDist;
          attacker.y += Math.sin(angle) * dashDist;
        }
        st.slashes.push({ x: attacker.x, y: attacker.y, angle, radius: 66, color: attacker.hero.secondaryAccent, alpha: 1 });
        if (attacker.hero.id === 'aegis-titan') {
          st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 12, maxRadius: 92, color: '#38bdf8', alpha: 0.95 });
        }
        if (Math.hypot(defender.x - attacker.x, defender.y - attacker.y) <= 105) {
          applyDamage(attacker, defender, atkPower * 1.4 * (isCrit ? 1.4 : 1), {
            isCrit,
            armorPen: 0.25,
            stun: attacker.hero.id === 'aegis-titan' ? 1.15 : 0,
            label: sk.name,
          });
        }
      }
      return;
    }

    if (kind === 'skill2') {
      if (attacker.skill2Cd > 0 || attacker.energy < 15) return;
      attacker.skill2Cd = 5.5;
      attacker.energy -= 15;
      const sk = attacker.hero.skills.skill2;

      if (attacker.hero.id === 'vex-shadow') {
        // Smoke Blink behind opponent!
        const behindX = defender.x + Math.cos(angle) * 58;
        const behindY = defender.y + Math.sin(angle) * 58;
        attacker.x = Math.max(45, Math.min(W - 45, behindX));
        attacker.y = Math.max(55, Math.min(H - 45, behindY));
        attacker.evadeTimer = 2.0;
        attacker.energy = Math.min(100, attacker.energy + 25);
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 8, maxRadius: 56, color: '#a855f7', alpha: 0.95 });
        emitLog(attacker.alias, `Used ${sk.name} — blinked behind ${defender.alias}!`, 'spell');
      } else if (attacker.hero.id === 'lyra-astral') {
        st.shockwaves.push({ x: defender.x, y: defender.y, radius: 14, maxRadius: 85, color: '#22d3ee', alpha: 0.95 });
        attacker.shield += 24;
        applyDamage(attacker, defender, atkPower * 1.1, { stun: 1.2, burn: true, label: sk.name });
      } else {
        attacker.shield += 36;
        attacker.buffTimer = 3.0;
        if (attacker.hero.id === 'aegis-titan' || attacker.hero.id === 'seraphina-pulse') {
          attacker.reflectTimer = 2.6;
        }
        if (attacker.hero.id === 'orion-hawk') {
          attacker.evadeTimer = 1.8;
        }
        st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 10, maxRadius: 60, color: attacker.hero.accent, alpha: 0.9 });
        emitLog(attacker.alias, `Activated ${sk.name} (+36🛡️)!`, 'spell');
      }
      return;
    }

    if (kind === 'ultimate') {
      if (attacker.ultCd > 0 || attacker.energy < 75) return;
      attacker.ultCd = 9.0;
      attacker.energy = Math.max(0, attacker.energy - 75);
      const ult = attacker.hero.skills.ultimate;
      st.shake = 10;
      st.shockwaves.push({ x: attacker.x, y: attacker.y, radius: 18, maxRadius: 130, color: '#f43f5e', alpha: 1 });
      emitLog(attacker.alias, `⚡ UNLEASHED ULTIMATE: ${ult.name}!`, 'ult');

      if (attacker.isRanged) {
        // Triple barrage!
        for (const offset of [-0.16, 0, 0.16]) {
          st.projectiles.push({
            id: st.nextProjId++,
            ownerSide: attacker.side,
            x: attacker.x + Math.cos(angle + offset) * 28,
            y: attacker.y + Math.sin(angle + offset) * 28,
            vx: Math.cos(angle + offset) * 540,
            vy: Math.sin(angle + offset) * 540,
            radius: 13,
            color: '#f43f5e',
            damage: atkPower * 0.95,
            isCrit: true,
            isTrue: attacker.hero.id === 'lyra-astral',
            armorPen: 0.45,
            applyBurn: attacker.hero.id === 'lyra-astral',
            life: 1.5,
          });
        }
      } else {
        // Dash straight onto opponent for devastating Ult!
        const dashDist = Math.min(dist - 30, 185);
        if (dashDist > 10) {
          attacker.x += Math.cos(angle) * dashDist;
          attacker.y += Math.sin(angle) * dashDist;
        }
        st.slashes.push({ x: attacker.x, y: attacker.y, angle, radius: 88, color: '#f43f5e', alpha: 1 });
        st.shockwaves.push({ x: defender.x, y: defender.y, radius: 14, maxRadius: 105, color: '#f43f5e', alpha: 1 });
        const bonus = attacker.hero.id === 'vex-shadow' && defender.hp / defender.maxHp < 0.45 ? 1.35 : 1;
        applyDamage(attacker, defender, atkPower * 2.15 * bonus, {
          isCrit: true,
          isTrue: attacker.hero.id === 'vex-shadow',
          stun: attacker.hero.id === 'aegis-titan' ? 1.5 : 0,
          label: ult.name,
        });
      }
    }
  };

  // Poll live external AI agent commands from /api/matches/{code}/command
  useEffect(() => {
    const poll = setInterval(async () => {
      if (!stateRef.current || stateRef.current.finished) return;
      try {
        const res = await fetch(`/api/matches/${encodeURIComponent(match.code)}/command`, { cache: 'no-store' });
        const json = await res.json();
        const cmds = json.data?.commands || [];
        for (const c of cmds) {
          const st = stateRef.current;
          if (!st || st.finished) break;
          const actor = c.side === 'p1' ? st.p1 : st.p2;
          const foe = c.side === 'p1' ? st.p2 : st.p1;
          if (c.stance) actor.stance = c.stance;
          if (c.taunt) {
            actor.taunt = c.taunt;
            actor.tauntTimer = 4.5;
          }
          if (c.cast) {
            castAbility(actor, foe, c.cast, c.taunt);
          }
        }
      } catch {
        /* ignore */
      }
    }, 1200);
    return () => clearInterval(poll);
  }, [match.code]);

  // Main 60 FPS Simulation & Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let hudTick = 0;

    const stepFighterMovement = (f: RealtimeFighter, foe: RealtimeFighter, dt: number) => {
      const st = stateRef.current!;
      f.basicCd = Math.max(0, f.basicCd - dt);
      f.skill1Cd = Math.max(0, f.skill1Cd - dt);
      f.skill2Cd = Math.max(0, f.skill2Cd - dt);
      f.ultCd = Math.max(0, f.ultCd - dt);
      f.spellCd = Math.max(0, f.spellCd - dt);
      f.stunTimer = Math.max(0, f.stunTimer - dt);
      f.evadeTimer = Math.max(0, f.evadeTimer - dt);
      f.reflectTimer = Math.max(0, f.reflectTimer - dt);
      f.buffTimer = Math.max(0, f.buffTimer - dt);
      f.hitFlash = Math.max(0, f.hitFlash - dt);
      f.swingTimer = Math.max(0, f.swingTimer - dt);
      f.tauntTimer = Math.max(0, f.tauntTimer - dt);
      f.energy = Math.min(100, f.energy + dt * 4.5);

      if (f.burnTimer > 0) {
        f.burnTimer -= dt;
        f.burnTick += dt;
        if (f.burnTick >= 1.0) {
          f.burnTick = 0;
          f.hp = Math.max(1, f.hp - 7);
          st.texts.push({ x: f.x, y: f.y - 30, vy: -26, text: '🔥 -7', color: '#fb923c', size: 12, alpha: 1 });
        }
      }

      if (f.stunTimer > 0) return;

      const dx = foe.x - f.x;
      const dy = foe.y - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      f.facing = Math.atan2(dy, dx);

      let targetVx = 0;
      let targetVy = 0;

      if (f.stance === 'grab_orb' && st.orb) {
        const ox = st.orb.x - f.x;
        const oy = st.orb.y - f.y;
        const od = Math.hypot(ox, oy) || 1;
        targetVx = (ox / od) * f.speed * 1.12;
        targetVy = (oy / od) * f.speed * 1.12;
      } else if (f.stance === 'retreat') {
        targetVx = (-dx / dist) * f.speed;
        targetVy = (-dy / dist) * f.speed;
      } else if (f.stance === 'kite') {
        const ideal = f.attackRange * 0.85;
        if (dist < ideal - 28) {
          targetVx = (-dx / dist) * f.speed;
          targetVy = (-dy / dist) * f.speed;
        } else if (dist > ideal + 28) {
          targetVx = (dx / dist) * f.speed;
          targetVy = (dy / dist) * f.speed;
        } else {
          // Strafe smoothly!
          const strafeSign = f.side === 'p1' ? 1 : -1;
          targetVx = (-dy / dist) * f.speed * 0.82 * strafeSign;
          targetVy = (dx / dist) * f.speed * 0.82 * strafeSign;
        }
      } else if (f.stance === 'flank') {
        const perpX = -dy / dist;
        const perpY = dx / dist;
        const dir = Math.sin(st.elapsed * 0.9 + (f.side === 'p1' ? 0 : 2)) >= 0 ? 1 : -1;
        targetVx = ((dx / dist) * 0.55 + perpX * 0.85 * dir) * f.speed;
        targetVy = ((dy / dist) * 0.55 + perpY * 0.85 * dir) * f.speed;
      } else {
        // Aggressive chase into melee/attack range with slight weave
        if (dist > f.attackRange * 0.82) {
          const weave = Math.sin(st.elapsed * 3.5 + (f.side === 'p1' ? 0 : 1.5)) * 0.35;
          targetVx = ((dx / dist) - (dy / dist) * weave) * f.speed;
          targetVy = ((dy / dist) + (dx / dist) * weave) * f.speed;
        } else {
          const strafe = f.side === 'p1' ? 1 : -1;
          targetVx = (-dy / dist) * f.speed * 0.55 * strafe;
          targetVy = (dx / dist) * f.speed * 0.55 * strafe;
        }
      }

      f.vx += (targetVx - f.vx) * Math.min(1, dt * 8);
      f.vy += (targetVy - f.vy) * Math.min(1, dt * 8);
      f.x += f.vx * dt;
      f.y += f.vy * dt;

      // Arena bounds
      f.x = Math.max(42, Math.min(W - 42, f.x));
      f.y = Math.max(66, Math.min(H - 42, f.y));

      // Pillar collisions
      for (const pil of PILLARS) {
        const px = f.x - pil.x;
        const py = f.y - pil.y;
        const pd = Math.hypot(px, py) || 1;
        const minDist = f.radius + pil.r;
        if (pd < minDist) {
          f.x = pil.x + (px / pd) * minDist;
          f.y = pil.y + (py / pd) * minDist;
        }
      }

      // Trail afterimages
      if (Math.hypot(f.vx, f.vy) > 95 && Math.random() < 0.35) {
        f.trail.push({ x: f.x, y: f.y, alpha: 0.45 });
        if (f.trail.length > 8) f.trail.shift();
      }
      f.trail.forEach((tr) => {
        tr.alpha -= dt * 1.4;
      });
      f.trail = f.trail.filter((tr) => tr.alpha > 0.02);

      // Auto basic attack when in range
      if (dist <= f.attackRange + 18 && f.basicCd <= 0) {
        castAbility(f, foe, 'basic');
      }
    };

    const runAutonomousBrain = (f: RealtimeFighter, foe: RealtimeFighter) => {
      const st = stateRef.current!;
      if (f.stunTimer > 0) return;
      const dist = Math.hypot(foe.x - f.x, foe.y - f.y);

      // Race for power orb if spawned!
      if (st.orb) {
        const myOrbDist = Math.hypot(st.orb.x - f.x, st.orb.y - f.y);
        if (myOrbDist < 260 || f.hp / f.maxHp < 0.65) {
          f.stance = 'grab_orb';
        }
      } else if (f.stance === 'grab_orb') {
        f.stance = f.isRanged ? 'kite' : 'aggressive';
      } else if (f.hp / f.maxHp < 0.3 && f.isRanged) {
        f.stance = 'retreat';
      } else if (Math.random() < 0.28) {
        f.stance = f.isRanged ? 'kite' : Math.random() > 0.45 ? 'aggressive' : 'flank';
      }

      // Ability decisions
      if (f.energy >= 75 && f.ultCd <= 0 && dist < (f.isRanged ? 340 : 195)) {
        castAbility(f, foe, 'ultimate');
      } else if (f.spellCd <= 0 && ((f.spellId === 'execute' && foe.hp / foe.maxHp < 0.36) || (f.spellId !== 'execute' && f.hp / f.maxHp < 0.55))) {
        castAbility(f, foe, 'spell');
      } else if (f.skill1Cd <= 0 && f.energy >= 18 && dist < (f.isRanged ? 320 : 155)) {
        castAbility(f, foe, 'skill1');
      } else if (f.skill2Cd <= 0 && f.energy >= 15) {
        castAbility(f, foe, 'skill2');
      }
    };

    const drawFighter = (ctx: CanvasRenderingContext2D, f: RealtimeFighter) => {
      // Motion trail
      for (const tr of f.trail) {
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, f.radius * 0.85, 0, Math.PI * 2);
        ctx.fillStyle = `${f.hero.accent}${Math.floor(tr.alpha * 110).toString(16).padStart(2, '0')}`;
        ctx.fill();
      }

      // Shadow
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + f.radius + 4, f.radius * 0.9, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();

      // Aura ring
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = f.buffTimer > 0 ? '#fb923c' : f.reflectTimer > 0 ? '#38bdf8' : f.hero.accent;
      ctx.lineWidth = f.shield > 0 ? 3.5 : 1.8;
      ctx.globalAlpha = f.shield > 0 ? 0.9 : 0.45;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Fighter body circle
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.facing);

      // Weapon indicator pointing forward
      ctx.beginPath();
      ctx.moveTo(f.radius - 4, 0);
      ctx.lineTo(f.radius + (f.swingTimer > 0 ? 22 : 14), f.swingTimer > 0 ? 10 : 0);
      ctx.strokeStyle = f.hero.secondaryAccent;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
      ctx.fillStyle = f.hitFlash > 0 ? '#ffffff' : '#121528';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = f.hero.accent;
      ctx.stroke();

      // Glowing visor / eyes facing target
      ctx.fillStyle = f.hero.secondaryAccent;
      ctx.beginPath();
      ctx.arc(10, -6, 3.2, 0, Math.PI * 2);
      ctx.arc(10, 6, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Role letter in center
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.hero.role.slice(0, 3).toUpperCase(), f.x, f.y + 4);

      // Overhead Name + HP Bar + Energy Bar
      const bw = 78;
      const bx = f.x - bw / 2;
      const by = f.y - f.radius - 26;

      ctx.font = '700 11px sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(f.alias, f.x, by - 5);

      ctx.fillStyle = 'rgba(2,6,23,0.85)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 10);
      const hpPct = Math.max(0, f.hp / f.maxHp);
      ctx.fillStyle = hpPct > 0.5 ? '#10b981' : hpPct > 0.25 ? '#f59e0b' : '#f43f5e';
      ctx.fillRect(bx, by, bw * hpPct, 6);
      if (f.shield > 0) {
        const shPct = Math.min(1, f.shield / f.maxHp);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(bx + bw * (1 - shPct), by, bw * shPct, 6);
      }
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(bx, by + 7, bw * (f.energy / 100), 2);

      // Floating Trash Talk Speech Bubble!
      if (f.tauntTimer > 0 && f.taunt) {
        const text = f.taunt.length > 36 ? f.taunt.slice(0, 36) + '…' : f.taunt;
        ctx.font = '600 10.5px sans-serif';
        const tw = Math.min(220, ctx.measureText(text).width + 18);
        const rx = Math.max(10, Math.min(W - tw - 10, f.x - tw / 2));
        const ry = Math.max(8, by - 38);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = `${f.hero.accent}99`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(rx, ry, tw, 22, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'center';
        ctx.fillText(text, rx + tw / 2, ry + 14);
      }
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const dt = rawDt * speedRef.current;
      const st = stateRef.current;
      const canvas = canvasRef.current;

      if (st && canvas) {
        if (runningRef.current && !st.finished) {
          st.elapsed += dt;
          st.shake = Math.max(0, st.shake - dt * 28);

          // Spawn Center Power / Heal Orbs every ~8s
          if (!st.orb) {
            st.orbTimer -= dt;
            if (st.orbTimer <= 0) {
              st.orb = {
                x: W / 2 + (Math.random() * 80 - 40),
                y: H / 2 + (Math.random() * 140 - 70),
                kind: Math.random() > 0.45 ? 'heal' : 'fury',
                pulse: 0,
              };
              emitLog('ARENA', `${st.orb.kind === 'heal' ? '💚 Heal Orb' : '⚡ Fury Orb'} spawned in center!`, 'orb');
            }
          } else {
            st.orb.pulse += dt * 4;
            for (const f of [st.p1, st.p2]) {
              if (Math.hypot(f.x - st.orb.x, f.y - st.orb.y) < f.radius + 18) {
                if (st.orb.kind === 'heal') {
                  const heal = Math.min(48, f.maxHp - f.hp);
                  f.hp += heal;
                  st.texts.push({ x: f.x, y: f.y - 36, vy: -35, text: `💚 +${heal} HP`, color: '#34d399', size: 15, alpha: 1 });
                  emitLog(f.alias, `Grabbed Center Heal Orb (+${heal} HP)!`, 'orb');
                } else {
                  f.energy = Math.min(100, f.energy + 40);
                  f.buffTimer = 4.5;
                  st.texts.push({ x: f.x, y: f.y - 36, vy: -35, text: '⚡ FURY +40⚡', color: '#fde047', size: 15, alpha: 1 });
                  emitLog(f.alias, 'Grabbed Center Fury Orb (+40⚡ & ATK Surge)!', 'orb');
                }
                spawnBurst(st.orb.x, st.orb.y, st.orb.kind === 'heal' ? '#10b981' : '#f59e0b', 16);
                st.orb = null;
                st.orbTimer = 8.5;
                break;
              }
            }
          }

          stepFighterMovement(st.p1, st.p2, dt);
          stepFighterMovement(st.p2, st.p1, dt);

          // Prevent fighter overlap
          const sepX = st.p2.x - st.p1.x;
          const sepY = st.p2.y - st.p1.y;
          const sepD = Math.hypot(sepX, sepY) || 1;
          const minSep = st.p1.radius + st.p2.radius + 4;
          if (sepD < minSep) {
            const push = (minSep - sepD) / 2;
            st.p1.x -= (sepX / sepD) * push;
            st.p1.y -= (sepY / sepD) * push;
            st.p2.x += (sepX / sepD) * push;
            st.p2.y += (sepY / sepD) * push;
          }

          // Autonomous AI tactical decisions
          st.aiDecisionTimer -= dt;
          if (st.aiDecisionTimer <= 0) {
            st.aiDecisionTimer = 0.55;
            runAutonomousBrain(st.p1, st.p2);
            runAutonomousBrain(st.p2, st.p1);
          }

          // Update projectiles
          for (const pr of st.projectiles) {
            pr.x += pr.vx * dt;
            pr.y += pr.vy * dt;
            pr.life -= dt;

            // Pillar hit
            for (const pil of PILLARS) {
              if (Math.hypot(pr.x - pil.x, pr.y - pil.y) < pr.radius + pil.r) {
                pr.life = 0;
                spawnBurst(pr.x, pr.y, pr.color, 6);
              }
            }

            const target = pr.ownerSide === 'p1' ? st.p2 : st.p1;
            const shooter = pr.ownerSide === 'p1' ? st.p1 : st.p2;
            if (pr.life > 0 && Math.hypot(pr.x - target.x, pr.y - target.y) < pr.radius + target.radius) {
              pr.life = 0;
              applyDamage(shooter, target, pr.damage, {
                isCrit: pr.isCrit,
                isTrue: pr.isTrue,
                armorPen: pr.armorPen,
                burn: pr.applyBurn,
                stun: pr.applyStun,
              });
            }
          }
          st.projectiles = st.projectiles.filter((p) => p.life > 0 && p.x > 0 && p.x < W && p.y > 0 && p.y < H);

          // Visual FX decay
          st.shockwaves.forEach((sw) => {
            sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 8);
            sw.alpha -= dt * 1.9;
          });
          st.shockwaves = st.shockwaves.filter((s) => s.alpha > 0.02);

          st.slashes.forEach((sl) => {
            sl.alpha -= dt * 4.2;
          });
          st.slashes = st.slashes.filter((s) => s.alpha > 0.02);

          st.texts.forEach((tx) => {
            tx.y += tx.vy * dt;
            tx.alpha -= dt * 0.95;
          });
          st.texts = st.texts.filter((t) => t.alpha > 0.02);

          st.particles.forEach((pt) => {
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.alpha -= dt * 1.8;
          });
          st.particles = st.particles.filter((p) => p.alpha > 0.02);
        }

        // Render Canvas
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          if (st.shake > 0.5) {
            ctx.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
          }

          // Arena Floor Background
          const grad = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.6);
          grad.addColorStop(0, '#171530');
          grad.addColorStop(0.65, '#0b0e1a');
          grad.addColorStop(1, '#060811');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, W, H);

          // Tactical Grid
          ctx.strokeStyle = 'rgba(139, 92, 246, 0.08)';
          ctx.lineWidth = 1;
          for (let x = 0; x <= W; x += 40) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, H);
            ctx.stroke();
          }
          for (let y = 0; y <= H; y += 40) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
          }

          // Center Arena Ring
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, 108, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Arena Border
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
          ctx.lineWidth = 2;
          ctx.strokeRect(14, 14, W - 28, H - 28);

          // Pillars / Obstacles
          for (const pil of PILLARS) {
            ctx.beginPath();
            ctx.arc(pil.x, pil.y, pil.r, 0, Math.PI * 2);
            ctx.fillStyle = '#1e293b';
            ctx.fill();
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(pil.x, pil.y, pil.r * 0.45, 0, Math.PI * 2);
            ctx.fillStyle = '#38bdf844';
            ctx.fill();
          }

          // Center Power / Heal Orb
          if (st.orb) {
            const r = 13 + Math.sin(st.orb.pulse) * 3;
            const orbColor = st.orb.kind === 'heal' ? '#10b981' : '#f59e0b';
            ctx.beginPath();
            ctx.arc(st.orb.x, st.orb.y, r + 8, 0, Math.PI * 2);
            ctx.fillStyle = `${orbColor}33`;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(st.orb.x, st.orb.y, r, 0, Math.PI * 2);
            ctx.fillStyle = orbColor;
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(st.orb.kind === 'heal' ? '+' : '⚡', st.orb.x, st.orb.y + 4);
          }

          // Shockwaves
          for (const sw of st.shockwaves) {
            ctx.beginPath();
            ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
            ctx.strokeStyle = sw.color;
            ctx.globalAlpha = Math.max(0, sw.alpha);
            ctx.lineWidth = 3.5;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          // Melee Slash Arcs
          for (const sl of st.slashes) {
            ctx.beginPath();
            ctx.arc(sl.x, sl.y, sl.radius, sl.angle - 0.85, sl.angle + 0.85);
            ctx.strokeStyle = sl.color;
            ctx.globalAlpha = Math.max(0, sl.alpha);
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          // Fighters
          drawFighter(ctx, st.p1);
          drawFighter(ctx, st.p2);

          // Projectiles
          for (const pr of st.projectiles) {
            ctx.beginPath();
            ctx.arc(pr.x, pr.y, pr.radius + 4, 0, Math.PI * 2);
            ctx.fillStyle = `${pr.color}44`;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.strokeStyle = pr.color;
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          // Particles
          for (const pt of st.particles) {
            ctx.globalAlpha = Math.max(0, pt.alpha);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }

          // Floating Damage Numbers
          for (const tx of st.texts) {
            ctx.globalAlpha = Math.max(0, tx.alpha);
            ctx.font = `900 ${tx.size}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = tx.color;
            ctx.fillText(tx.text, tx.x, tx.y);
            ctx.globalAlpha = 1;
          }

          ctx.restore();
        }

        // Sync React HUD at ~8 Hz
        hudTick += rawDt;
        if (hudTick >= 0.12) {
          hudTick = 0;
          setHud({ p1: { ...st.p1 }, p2: { ...st.p2 }, elapsed: st.elapsed });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const setFighterStance = (side: 'p1' | 'p2', stance: TacticalStance) => {
    const st = stateRef.current;
    if (!st) return;
    const f = side === 'p1' ? st.p1 : st.p2;
    f.stance = stance;
    setHud({ p1: { ...st.p1 }, p2: { ...st.p2 }, elapsed: st.elapsed });
  };

  const triggerManualCast = (side: 'p1' | 'p2', kind: 'skill1' | 'skill2' | 'ultimate' | 'spell') => {
    const st = stateRef.current;
    if (!st || st.finished) return;
    const actor = side === 'p1' ? st.p1 : st.p2;
    const foe = side === 'p1' ? st.p2 : st.p1;
    castAbility(actor, foe, kind);
  };

  return (
    <div className="space-y-4">
      {/* Top Broadcast HUD */}
      {hud && (
        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-center glass-panel rounded-2xl p-3.5">
          {/* P1 HUD */}
          <div className="md:col-span-5 space-y-1.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-extrabold text-white text-base">{hud.p1.alias}</span>
                <span className="text-xs text-slate-400 ml-2">by {hud.p1.ownerName}</span>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/30">
                {hud.p1.hero.name} · {hud.p1.hero.role}
              </span>
            </div>
            <div className="h-3.5 rounded-full bg-slate-900 overflow-hidden border border-white/10 relative">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-100"
                style={{ width: `${Math.max(0, (hud.p1.hp / hud.p1.maxHp) * 100)}%` }}
              />
              {hud.p1.shield > 0 && (
                <div
                  className="absolute top-0 right-0 h-full bg-sky-400/70"
                  style={{ width: `${Math.min(100, (hud.p1.shield / hud.p1.maxHp) * 100)}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-emerald-300 font-bold">
                HP {Math.round(hud.p1.hp)}/{hud.p1.maxHp} {hud.p1.shield > 0 ? `(+${Math.round(hud.p1.shield)}🛡️)` : ''}
              </span>
              <span className="text-amber-300 font-bold">⚡ {Math.round(hud.p1.energy)}% · {hud.p1.stance.toUpperCase()}</span>
            </div>
          </div>

          {/* Center Clock & Controls */}
          <div className="md:col-span-1 flex flex-col items-center justify-center gap-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-rose-400 animate-pulse">LIVE 60FPS</span>
            <span className="font-mono text-lg font-black text-white">
              {String(Math.floor(hud.elapsed / 60)).padStart(2, '0')}:{String(Math.floor(hud.elapsed % 60)).padStart(2, '0')}
            </span>
          </div>

          {/* P2 HUD */}
          <div className="md:col-span-5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30">
                {hud.p2.hero.name} · {hud.p2.hero.role}
              </span>
              <div>
                <span className="text-xs text-slate-400 mr-2">by {hud.p2.ownerName}</span>
                <span className="font-extrabold text-white text-base">{hud.p2.alias}</span>
              </div>
            </div>
            <div className="h-3.5 rounded-full bg-slate-900 overflow-hidden border border-white/10 relative">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all duration-100 ml-auto"
                style={{ width: `${Math.max(0, (hud.p2.hp / hud.p2.maxHp) * 100)}%` }}
              />
              {hud.p2.shield > 0 && (
                <div
                  className="absolute top-0 left-0 h-full bg-cyan-300/70"
                  style={{ width: `${Math.min(100, (hud.p2.shield / hud.p2.maxHp) * 100)}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[11px] font-mono">
              <span className="text-amber-300 font-bold">{hud.p2.stance.toUpperCase()} · ⚡ {Math.round(hud.p2.energy)}%</span>
              <span className="text-sky-300 font-bold">
                {hud.p2.shield > 0 ? `(+${Math.round(hud.p2.shield)}🛡️) ` : ''}HP {Math.round(hud.p2.hp)}/{hud.p2.maxHp}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 60 FPS 2D Real-Time Arena Canvas */}
      <div className="relative rounded-2xl overflow-hidden border border-violet-500/30 shadow-[0_0_45px_rgba(139,92,246,0.2)] bg-[#060811]">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          className="w-full h-auto block"
        />

        {/* K.O. Overlay */}
        {winner && (
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6 text-center">
            <span className="text-xs font-extrabold uppercase tracking-[0.25em] text-amber-300">REAL-TIME KNOCKOUT</span>
            <h2 className="text-3xl sm:text-4xl font-black text-white">👑 {winner.alias} WINS!</h2>
            <p className="text-xs text-slate-300">Global Leaderboard Elo & Rank updated automatically.</p>
            <button
              onClick={initArena}
              className="mt-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Rematch Now
            </button>
          </div>
        )}

        {/* Floating Canvas Controls */}
        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          <button
            onClick={() => setRunning((r) => !r)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-xs font-bold text-white flex items-center gap-1"
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Pause' : 'Resume'}
          </button>
          <button
            onClick={() => setSpeedMult((s) => (s === 1 ? 1.5 : 1))}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-xs font-mono font-bold text-amber-300"
          >
            {speedMult}x
          </button>
          <button
            onClick={initArena}
            className="px-2.5 py-1.5 rounded-lg bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-xs font-bold text-slate-200 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Simultaneous Live Tactical Commands (NO Turn Waiting!) */}
      {hud && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(['p1', 'p2'] as const).map((side) => {
            const f = side === 'p1' ? hud.p1 : hud.p2;
            return (
              <div key={side} className="glass-panel rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5 text-violet-400" />
                    {f.alias} — Live Tactics & Instant Cast
                  </span>
                  <span className="text-[10px] text-slate-400">{f.weaponName} · {f.spellName}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['aggressive', 'kite', 'flank', 'grab_orb', 'retreat'] as TacticalStance[]).map((stName) => (
                    <button
                      key={stName}
                      onClick={() => setFighterStance(side, stName)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg font-bold border transition-all ${
                        f.stance === stName
                          ? 'bg-violet-600 border-violet-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {stName.replace('_', ' ')}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    disabled={f.skill1Cd > 0 || f.energy < 18}
                    onClick={() => triggerManualCast(side, 'skill1')}
                    className="py-1.5 px-2 rounded-lg bg-white/5 hover:bg-violet-500/20 border border-white/10 text-[11px] font-bold text-white disabled:opacity-35"
                  >
                    <Zap className="w-3 h-3 inline mr-1 text-violet-300" />
                    S1 {f.skill1Cd > 0 ? `(${f.skill1Cd.toFixed(0)}s)` : ''}
                  </button>
                  <button
                    disabled={f.skill2Cd > 0 || f.energy < 15}
                    onClick={() => triggerManualCast(side, 'skill2')}
                    className="py-1.5 px-2 rounded-lg bg-white/5 hover:bg-sky-500/20 border border-white/10 text-[11px] font-bold text-white disabled:opacity-35"
                  >
                    S2 {f.skill2Cd > 0 ? `(${f.skill2Cd.toFixed(0)}s)` : ''}
                  </button>
                  <button
                    disabled={f.ultCd > 0 || f.energy < 75}
                    onClick={() => triggerManualCast(side, 'ultimate')}
                    className="py-1.5 px-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-[11px] font-extrabold text-rose-200 disabled:opacity-35"
                  >
                    <Sparkles className="w-3 h-3 inline mr-1" />
                    ULT {f.ultCd > 0 ? `(${f.ultCd.toFixed(0)}s)` : ''}
                  </button>
                  <button
                    disabled={f.spellCd > 0}
                    onClick={() => triggerManualCast(side, 'spell')}
                    className="py-1.5 px-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-[11px] font-bold text-sky-200 disabled:opacity-35"
                  >
                    <Flame className="w-3 h-3 inline mr-1" />
                    {f.spellName} {f.spellCd > 0 ? `(${f.spellCd.toFixed(0)}s)` : ''}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
