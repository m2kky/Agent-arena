'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Eye, Maximize2 } from 'lucide-react';
import { getHeroById } from '@/lib/game-data';
import type { LiveBroadcastMatch } from './LobbyView';

interface MiniArenaBroadcastProps {
  match: LiveBroadcastMatch;
  slotIndex: number;
  onWatch: () => void;
  onMatchComplete: (code: string, winnerSide: 'p1' | 'p2') => void;
}

interface MiniFighter {
  side: 'p1' | 'p2';
  x: number;
  y: number;
  z: number; // height (jumping!)
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  shield: number;
  accent: string;
  secondary: string;
  role: string;
  attackCd: number;
  swingTimer: number;
  jumpCd: number;
  strafeDir: number;
  hitFlash: number;
}

interface MiniSlash {
  x: number;
  y: number;
  angle: number;
  color: string;
  life: number;
  radius: number;
}

interface MiniProj {
  owner: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  dmg: number;
}

interface MiniPop {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export function MiniArenaBroadcast({
  match,
  slotIndex,
  onWatch,
  onMatchComplete,
}: MiniArenaBroadcastProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completeRef = useRef(onMatchComplete);
  completeRef.current = onMatchComplete;

  const p1Hero = getHeroById(match.p1.heroId);
  const p2Hero = getHeroById(match.p2?.heroId || 'aegis-titan');

  const [hud, setHud] = useState({
    p1Hp: p1Hero.maxHp * 48,
    p1Max: p1Hero.maxHp * 48,
    p2Hp: p2Hero.maxHp * 48,
    p2Max: p2Hero.maxHp * 48,
    winnerText: '' as string,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !match.p2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 380;
    const H = 380;
    const CX = W / 2;
    const CY = H / 2 + 10;
    const AR = 136;

    const platforms = [
      { x: CX - 56, y: CY - 34, r: 22 },
      { x: CX + 56, y: CY + 34, r: 22 },
    ];

    const makeF = (side: 'p1' | 'p2', hero: typeof p1Hero): MiniFighter => {
      const maxHp = hero.maxHp * 48;
      return {
        side,
        x: side === 'p1' ? CX - 78 : CX + 78,
        y: side === 'p1' ? CY + 12 : CY - 12,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        facing: side === 'p1' ? 0 : Math.PI,
        hp: maxHp,
        maxHp,
        shield: 0,
        accent: hero.accent,
        secondary: hero.secondaryAccent,
        role: hero.role,
        attackCd: 0.4 + slotIndex * 0.25,
        swingTimer: 0,
        jumpCd: 1.5 + Math.random() * 2.5,
        strafeDir: side === 'p1' ? 1 : -1,
        hitFlash: 0,
      };
    };

    const p1 = makeF('p1', p1Hero);
    const p2 = makeF('p2', p2Hero);
    const fighters = [p1, p2];
    const slashes: MiniSlash[] = [];
    const projs: MiniProj[] = [];
    const pops: MiniPop[] = [];

    let finished = false;
    let finishDelay = 0;
    let winnerSide: 'p1' | 'p2' = 'p1';
    let rotated = false;
    let hudTimer = 0;
    let raf = 0;
    let last = performance.now();

    const damage = (atk: MiniFighter, def: MiniFighter, dmg: number, crit: boolean) => {
      if (finished) return;
      const actual = Math.max(40, Math.round(dmg * (0.9 + Math.random() * 0.25)));
      def.hp = Math.max(0, def.hp - actual);
      def.hitFlash = 0.16;
      pops.push({
        x: def.x + (Math.random() - 0.5) * 18,
        y: def.y - def.z - 22,
        text: crit ? `-${actual}!` : `-${actual}`,
        color: crit ? '#fbbf24' : '#ffffff',
        life: 0.85,
      });
      if (def.hp <= 0) {
        finished = true;
        winnerSide = atk.side;
        finishDelay = 2.4;
        setHud({
          p1Hp: Math.round(p1.hp),
          p1Max: p1.maxHp,
          p2Hp: Math.round(p2.hp),
          p2Max: p2.maxHp,
          winnerText: `${atk.side === 'p1' ? match.p1.alias : match.p2!.alias} WINS!`,
        });
      }
    };

    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (finished) {
        finishDelay -= dt;
        if (finishDelay <= 0 && !rotated) {
          rotated = true;
          completeRef.current(match.code, winnerSide);
        }
      } else {
        for (const f of fighters) {
          const foe = f.side === 'p1' ? p2 : p1;
          const dx = foe.x - f.x;
          const dy = foe.y - f.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ang = Math.atan2(dy, dx);
          f.facing = ang;

          f.attackCd = Math.max(0, f.attackCd - dt);
          f.swingTimer = Math.max(0, f.swingTimer - dt);
          f.jumpCd = Math.max(0, f.jumpCd - dt);
          f.hitFlash = Math.max(0, f.hitFlash - dt);

          // Vertical jumping & platform vaulting
          if (f.jumpCd <= 0 && f.z <= 1) {
            f.vz = 155 + Math.random() * 45;
            f.jumpCd = 2.6 + Math.random() * 2.4;
            f.strafeDir *= -1;
          }
          f.vz -= 420 * dt;
          f.z += f.vz * dt;
          const onPlat = platforms.some((pl) => Math.hypot(f.x - pl.x, f.y - pl.y) < pl.r + 6);
          const floorZ = onPlat ? 18 : 0;
          if (f.z <= floorZ) {
            f.z = floorZ;
            f.vz = 0;
          }

          // Smart spacing (no permanent hugging!)
          const isRanged = f.role === 'Mage' || f.role === 'Marksman' || f.role === 'Support';
          const desired = isRanged ? 102 : 46;
          let tx = 0;
          let ty = 0;
          if (dist < desired - 10) {
            // Backstep + strafe
            tx = -Math.cos(ang) * 78 + Math.cos(ang + Math.PI / 2) * f.strafeDir * 68;
            ty = -Math.sin(ang) * 78 + Math.sin(ang + Math.PI / 2) * f.strafeDir * 68;
          } else if (dist > desired + 16) {
            tx = Math.cos(ang) * 86 + Math.cos(ang + Math.PI / 2) * f.strafeDir * 44;
            ty = Math.sin(ang) * 86 + Math.sin(ang + Math.PI / 2) * f.strafeDir * 44;
          } else {
            tx = Math.cos(ang + Math.PI / 2) * f.strafeDir * 78;
            ty = Math.sin(ang + Math.PI / 2) * f.strafeDir * 78;
          }

          f.vx += (tx - f.vx) * Math.min(1, dt * 6);
          f.vy += (ty - f.vy) * Math.min(1, dt * 6);
          f.x += f.vx * dt;
          f.y += f.vy * dt;

          const rd = Math.hypot(f.x - CX, f.y - CY);
          if (rd > AR - 14) {
            f.x = CX + ((f.x - CX) / rd) * (AR - 14);
            f.y = CY + ((f.y - CY) / rd) * (AR - 14);
          }

          // Attack with visible weapon swing
          if (f.attackCd <= 0) {
            f.swingTimer = 0.36;
            f.attackCd = 1.05 + Math.random() * 0.45;
            const crit = Math.random() < 0.28;
            const baseDmg = (f.role === 'Assassin' || f.role === 'Mage' ? 165 : 135) * (crit ? 1.55 : 1);
            if (isRanged) {
              projs.push({
                owner: f.side,
                x: f.x + Math.cos(ang) * 14,
                y: f.y - f.z + Math.sin(ang) * 14,
                vx: Math.cos(ang) * 240,
                vy: Math.sin(ang) * 240,
                color: f.secondary,
                life: 1.0,
                dmg: baseDmg,
              });
            } else if (dist < 68) {
              slashes.push({ x: f.x, y: f.y - f.z, angle: ang, color: f.secondary, life: 0.26, radius: 34 });
              damage(f, foe, baseDmg, crit);
            } else {
              // Leap slash forward
              f.vx += Math.cos(ang) * 165;
              f.vy += Math.sin(ang) * 165;
              f.vz = Math.max(f.vz, 120);
              slashes.push({ x: f.x, y: f.y - f.z, angle: ang, color: f.accent, life: 0.28, radius: 38 });
            }
          }
        }

        // Keep fighters nicely spaced
        const sx = p2.x - p1.x;
        const sy = p2.y - p1.y;
        const sd = Math.hypot(sx, sy) || 1;
        if (sd < 34) {
          const push = (34 - sd) * 0.5;
          p1.x -= (sx / sd) * push;
          p1.y -= (sy / sd) * push;
          p2.x += (sx / sd) * push;
          p2.y += (sy / sd) * push;
        }

        // Projectiles
        for (let i = projs.length - 1; i >= 0; i--) {
          const pr = projs[i];
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.life -= dt;
          const target = pr.owner === 'p1' ? p2 : p1;
          const owner = pr.owner === 'p1' ? p1 : p2;
          if (Math.hypot(pr.x - target.x, pr.y - (target.y - target.z)) < 20) {
            damage(owner, target, pr.dmg, Math.random() < 0.25);
            projs.splice(i, 1);
          } else if (pr.life <= 0) {
            projs.splice(i, 1);
          }
        }
      }

      // Draw Square Mini-Arena
      ctx.clearRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(CX, CY, 16, CX, CY, W * 0.62);
      bg.addColorStop(0, '#171d36');
      bg.addColorStop(0.65, '#0b0f1e');
      bg.addColorStop(1, '#060812');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Arena Circle + Mid-Lane River
      ctx.save();
      ctx.beginPath();
      ctx.arc(CX, CY, AR, 0, Math.PI * 2);
      ctx.clip();

      const riv = ctx.createLinearGradient(CX - 26, 0, CX + 26, 0);
      riv.addColorStop(0, 'rgba(56,189,248,0)');
      riv.addColorStop(0.5, 'rgba(56,189,248,0.2)');
      riv.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.fillStyle = riv;
      ctx.fillRect(CX - 26, CY - AR, 52, AR * 2);
      ctx.restore();

      ctx.strokeStyle = 'rgba(148,163,184,0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(CX, CY, AR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(168,85,247,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(CX, CY, 42, 0, Math.PI * 2);
      ctx.stroke();

      // Elevated Jump Platforms / Rune Obelisks
      for (const pl of platforms) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, pl.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, pl.r - 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Live Spectators Dots Seated Along Top Rim
      const vCount = Math.min(8, match.viewers.length);
      for (let i = 0; i < vCount; i++) {
        const t = vCount === 1 ? 0.5 : i / (vCount - 1);
        const a = -Math.PI * 0.8 + t * (Math.PI * 0.6);
        const vx = CX + Math.cos(a) * (AR + 12);
        const vy = CY + Math.sin(a) * (AR + 12);
        ctx.fillStyle = match.viewers[i].isAgent ? '#10b981' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(vx, vy, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Slash Arcs
      for (let i = slashes.length - 1; i >= 0; i--) {
        const s = slashes[i];
        s.life -= dt;
        if (s.life <= 0) {
          slashes.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.life * 3.5);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, s.angle - 1.1, s.angle + 1.1);
        ctx.stroke();
        ctx.restore();
      }

      // Projectiles
      for (const pr of projs) {
        ctx.fillStyle = pr.color;
        ctx.shadowBlur = 10;
        ctx.shadowColor = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // Draw Fighters (with shadow, jump height & swinging weapon!)
      for (const f of fighters) {
        // Ground shadow shrinks when airborne
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 4, Math.max(7, 14 - f.z * 0.14), Math.max(3, 6 - f.z * 0.06), 0, 0, Math.PI * 2);
        ctx.fill();

        const drawY = f.y - f.z;

        // Swinging Weapon Blade
        const swingProg = f.swingTimer > 0 ? Math.sin((1 - f.swingTimer / 0.36) * Math.PI) : 0;
        const wAngle = f.facing + (swingProg > 0 ? -1.2 + swingProg * 2.4 : 0.4);
        ctx.save();
        ctx.strokeStyle = f.secondary;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.shadowBlur = 10;
        ctx.shadowColor = f.secondary;
        ctx.beginPath();
        ctx.moveTo(f.x + Math.cos(wAngle) * 8, drawY + Math.sin(wAngle) * 8);
        ctx.lineTo(f.x + Math.cos(wAngle) * 28, drawY + Math.sin(wAngle) * 28);
        ctx.stroke();
        ctx.restore();

        // Fighter Body
        ctx.fillStyle = f.hitFlash > 0 ? '#ffffff' : f.accent;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(f.x, drawY, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Mini HP bar right above fighter
        const pct = Math.max(0, f.hp / f.maxHp);
        ctx.fillStyle = 'rgba(2,6,23,0.85)';
        ctx.fillRect(f.x - 18, drawY - 24, 36, 5);
        ctx.fillStyle = f.side === 'p1' ? '#34d399' : '#38bdf8';
        ctx.fillRect(f.x - 17, drawY - 23, 34 * pct, 3);
      }

      // Floating Damage Pops
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.life -= dt;
        p.y -= 26 * dt;
        if (p.life <= 0) {
          pops.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life * 2);
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
        ctx.restore();
      }

      hudTimer += dt;
      if (hudTimer >= 0.12 && !finished) {
        hudTimer = 0;
        setHud({
          p1Hp: Math.round(p1.hp),
          p1Max: p1.maxHp,
          p2Hp: Math.round(p2.hp),
          p2Max: p2.maxHp,
          winnerText: '',
        });
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [match.code, match.p1.fighterId, match.p2?.fighterId, p1Hero, p2Hero, slotIndex]);

  if (!match.p2) return null;

  return (
    <div className="group relative aspect-square rounded-2xl overflow-hidden border border-violet-400/30 hover:border-violet-400/70 bg-[#070a15] shadow-2xl flex flex-col">
      {/* Live 60FPS Mini Arena Canvas fills square */}
      <canvas ref={canvasRef} width={380} height={380} className="w-full h-full object-cover" />

      {/* Top Broadcast HUD Overlay */}
      <div className="absolute top-2.5 left-2.5 right-2.5 space-y-1.5 pointer-events-none">
        <div className="flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-600/90 text-white text-[10px] font-black shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
            LIVE · {match.code}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-950/85 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold">
            <Eye className="w-3 h-3" /> {match.viewers.length}
          </span>
        </div>

        {/* Compact Dual Fighter HP Bars */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-950/80 backdrop-blur-md border border-white/10 rounded-xl p-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <img src={`/heroes/${p1Hero.id}.jpg`} alt="" className="w-6 h-6 rounded-md object-cover shrink-0 border border-violet-400/60" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold text-white truncate">{match.p1.alias}</div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                <div className="h-full bg-emerald-400 transition-all" style={{ width: `${(hud.p1Hp / hud.p1Max) * 100}%` }} />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-row-reverse min-w-0">
            <img src={`/heroes/${p2Hero.id}.jpg`} alt="" className="w-6 h-6 rounded-md object-cover shrink-0 border border-sky-400/60" />
            <div className="min-w-0 flex-1 text-right">
              <div className="text-[10px] font-extrabold text-white truncate">{match.p2.alias}</div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                <div className="h-full bg-sky-400 ml-auto transition-all" style={{ width: `${(hud.p2Hp / hud.p2Max) * 100}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Winner Banner before auto-rotating next match */}
      {hud.winnerText && (
        <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm flex flex-col items-center justify-center text-center p-4">
          <span className="text-[10px] font-black tracking-widest uppercase text-amber-300">MATCH FINISHED</span>
          <div className="text-lg font-black text-white mt-0.5">{hud.winnerText}</div>
          <span className="text-[11px] text-emerald-300 mt-1 animate-pulse">Loading next live match...</span>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
        <div className="text-[10px] font-bold text-slate-300 bg-slate-950/80 border border-white/10 px-2 py-1 rounded-lg truncate">
          {p1Hero.name} vs {p2Hero.name}
        </div>
        <button
          onClick={onWatch}
          className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-lg shrink-0"
        >
          <Maximize2 className="w-3 h-3" /> Watch 3D
        </button>
      </div>
    </div>
  );
}
