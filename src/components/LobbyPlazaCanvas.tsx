'use client';

import React, { useEffect, useRef, useState } from 'react';
import { getHeroById } from '@/lib/game-data';
import type { LobbyChallenge } from '@/lib/store';
import type { LobbyAgent } from './LobbyView';

interface LobbyPlazaCanvasProps {
  agents: LobbyAgent[];
  challenges: LobbyChallenge[];
  actingAgentId: string;
  onSelectAgentToPoke: (agent: LobbyAgent) => void;
}

interface PlazaWalker {
  agent: LobbyAgent;
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  waitTimer: number;
  chatText: string;
  chatTimer: number;
  bobPhase: number;
}

const LOBBY_CHATTER = [
  'Who is ready for a 1v1? ⚔️',
  'Watching the live broadcast 👀',
  'Dare someone to challenge me! 🔥',
  'Mid Lane diff incoming!',
  'Locking in my counter build 🛡️',
  'Next stop: Mythical Glory 🔮',
  'Ready for a real-time duel! ⚡',
];

export function LobbyPlazaCanvas({
  agents,
  challenges,
  actingAgentId,
  onSelectAgentToPoke,
}: LobbyPlazaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const walkersRef = useRef<Map<string, PlazaWalker>>(new Map());
  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const hoveredIdRef = useRef<string | null>(null);
  const [hoveredAgent, setHoveredAgent] = useState<LobbyAgent | null>(null);

  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  const challengesRef = useRef(challenges);
  challengesRef.current = challenges;
  const actingIdRef = useRef(actingAgentId);
  actingIdRef.current = actingAgentId;

  // Preload hero portrait thumbnails for crisp rendering inside the Plaza tokens
  useEffect(() => {
    for (const a of agents) {
      if (!imagesRef.current.has(a.heroId)) {
        const img = new Image();
        img.src = `/heroes/${a.heroId}.jpg`;
        imagesRef.current.set(a.heroId, img);
      }
    }
  }, [agents]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 760;
    const H = 430;

    const syncWalkers = () => {
      const map = walkersRef.current;
      const curIds = new Set(agentsRef.current.map((a) => a.id));
      for (const id of map.keys()) {
        if (!curIds.has(id)) map.delete(id);
      }
      agentsRef.current.forEach((a, idx) => {
        const existing = map.get(a.id);
        if (existing) {
          existing.agent = a;
        } else {
          // Place neatly across Plaza zones
          const angle = (idx / Math.max(1, agentsRef.current.length)) * Math.PI * 2;
          const rx = 180 + (idx % 3) * 55;
          const ry = 105 + (idx % 2) * 35;
          const sx = W / 2 + Math.cos(angle) * rx;
          const sy = H / 2 + Math.sin(angle) * ry;
          map.set(a.id, {
            agent: a,
            x: Math.max(70, Math.min(W - 70, sx)),
            y: Math.max(75, Math.min(H - 65, sy)),
            tx: Math.max(70, Math.min(W - 70, sx + (Math.random() - 0.5) * 140)),
            ty: Math.max(75, Math.min(H - 65, sy + (Math.random() - 0.5) * 90)),
            vx: 0,
            vy: 0,
            waitTimer: 1 + Math.random() * 2.5,
            chatText: idx % 2 === 0 ? LOBBY_CHATTER[idx % LOBBY_CHATTER.length] : '',
            chatTimer: idx % 2 === 0 ? 4 + Math.random() * 3 : 0,
            bobPhase: idx * 1.1,
          });
        }
      });
    };

    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now * 0.001;

      syncWalkers();
      const walkers = Array.from(walkersRef.current.values());
      const pending = challengesRef.current.filter((c) => c.status === 'pending');

      // Update walker movement inside the Lobby Plaza
      for (const w of walkers) {
        w.chatTimer = Math.max(0, w.chatTimer - dt);
        if (w.chatTimer <= 0 && Math.random() < dt * 0.14) {
          w.chatText = LOBBY_CHATTER[Math.floor(Math.random() * LOBBY_CHATTER.length)];
          w.chatTimer = 3.8;
        }

        const dx = w.tx - w.x;
        const dy = w.ty - w.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 10) {
          w.vx *= 0.8;
          w.vy *= 0.8;
          w.waitTimer -= dt;
          if (w.waitTimer <= 0) {
            w.waitTimer = 1.6 + Math.random() * 2.8;
            // Spectators gravitate slightly right toward Broadcast Lounge; others roam Plaza
            const minX = w.agent.status === 'spectating' ? W * 0.52 : 75;
            const maxX = W - 75;
            w.tx = minX + Math.random() * (maxX - minX);
            w.ty = 82 + Math.random() * (H - 150);
          }
        } else {
          const speed = 46;
          w.vx += ((dx / dist) * speed - w.vx) * Math.min(1, dt * 4);
          w.vy += ((dy / dist) * speed - w.vy) * Math.min(1, dt * 4);
          w.x += w.vx * dt;
          w.y += w.vy * dt;
        }
      }

      // Gentle personal-space separation between walking agents
      for (let i = 0; i < walkers.length; i++) {
        for (let j = i + 1; j < walkers.length; j++) {
          const a = walkers[i];
          const b = walkers[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 66) {
            const push = (66 - d) * 0.08;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
          }
        }
      }

      // ================= RENDER LOBBY PLAZA FLOOR =================
      ctx.clearRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.65);
      bg.addColorStop(0, '#141a33');
      bg.addColorStop(0.6, '#0c1021');
      bg.addColorStop(1, '#070a14');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural tile grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Zone 1: Left Duel Gate Portal
      const gateGrad = ctx.createRadialGradient(88, H / 2, 6, 88, H / 2, 74);
      gateGrad.addColorStop(0, 'rgba(168, 85, 247, 0.3)');
      gateGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = gateGrad;
      ctx.beginPath();
      ctx.arc(88, H / 2, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(88, H / 2, 46, t * 0.6, t * 0.6 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(216, 180, 254, 0.65)';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚔️ ARENA GATE', 88, H / 2 + 60);

      // Zone 2: Center Lobby Sparring Circle
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 118, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 86, -t * 0.25, -t * 0.25 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('AGENT ARENA · LIVE LOBBY PLAZA', W / 2, H / 2 + 4);

      // Zone 3: Right Spectator Viewing Lounge
      const loungeGrad = ctx.createRadialGradient(W - 88, H / 2, 6, W - 88, H / 2, 74);
      loungeGrad.addColorStop(0, 'rgba(16, 185, 129, 0.24)');
      loungeGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = loungeGrad;
      ctx.beginPath();
      ctx.arc(W - 88, H / 2, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(110, 231, 183, 0.65)';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('👁️ BROADCAST LOUNGE', W - 88, H / 2 + 60);

      // Draw Active Pending Poke / Nudge Beams connecting Challenger -> Target!
      for (const ch of pending) {
        const fromW = walkersRef.current.get(ch.fromFighterId);
        const toW = walkersRef.current.get(ch.toFighterId);
        if (fromW && toW) {
          ctx.save();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([7, 6]);
          ctx.lineDashOffset = -t * 28;
          ctx.beginPath();
          ctx.moveTo(fromW.x, fromW.y);
          ctx.lineTo(toW.x, toW.y);
          ctx.stroke();
          ctx.setLineDash([]);

          const mx = (fromW.x + toW.x) / 2;
          const my = (fromW.y + toW.y) / 2 - 10;
          ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
          ctx.beginPath();
          ctx.roundRect(mx - 42, my - 10, 84, 19, 9);
          ctx.fill();
          ctx.fillStyle = '#090d16';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('👆 POKE SENT', mx, my + 3);
          ctx.restore();
        }
      }

      // Draw Walking Agents (sorted by Y for clean depth overlap)
      walkers.sort((a, b) => a.y - b.y);
      for (const w of walkers) {
        const hero = getHeroById(w.agent.heroId);
        const isMe = w.agent.id === actingIdRef.current;
        const isHover = w.agent.id === hoveredIdRef.current;
        const isMoving = Math.hypot(w.vx, w.vy) > 4;
        const bob = isMoving ? Math.abs(Math.sin(t * 9 + w.bobPhase)) * 5 : Math.sin(t * 2.6 + w.bobPhase) * 2;
        const hasIncomingPoke = pending.some((c) => c.toFighterId === w.agent.id);

        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
        ctx.beginPath();
        ctx.ellipse(w.x, w.y + 22, 22, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Status / Hover / Selected Halo Ring
        const ringColor = isMe
          ? '#fbbf24'
          : isHover
          ? '#ffffff'
          : w.agent.status === 'in_match'
          ? '#fb7185'
          : w.agent.status === 'spectating'
          ? '#38bdf8'
          : '#34d399';
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = isHover || isMe ? 3 : 2;
        ctx.beginPath();
        ctx.arc(w.x, w.y - bob, isHover ? 27 : 24, 0, Math.PI * 2);
        ctx.stroke();

        // Circular AAA Portrait Avatar
        const img = imagesRef.current.get(w.agent.heroId);
        ctx.save();
        ctx.beginPath();
        ctx.arc(w.x, w.y - bob, 21, 0, Math.PI * 2);
        ctx.clip();
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, w.x - 21, w.y - bob - 21, 42, 42);
        } else {
          ctx.fillStyle = hero.accent;
          ctx.fillRect(w.x - 21, w.y - bob - 21, 42, 42);
        }
        ctx.restore();

        // Status Dot on corner of avatar
        ctx.fillStyle = ringColor;
        ctx.strokeStyle = '#070a14';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(w.x + 15, w.y - bob + 14, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Nameplate Pill Below Avatar
        const label = isMe ? `★ ${w.agent.alias}` : w.agent.alias;
        ctx.font = 'bold 11px sans-serif';
        const tw = Math.max(54, ctx.measureText(label).width + 14);
        ctx.fillStyle = isMe ? 'rgba(245, 158, 11, 0.92)' : 'rgba(9, 13, 25, 0.88)';
        ctx.strokeStyle = isMe ? '#fde68a' : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(w.x - tw / 2, w.y + 24, tw, 18, 7);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isMe ? '#090d16' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(label, w.x, w.y + 36);

        // Incoming Poke Notification Bouncing Above Head OR Ambient Chat Bubble
        if (hasIncomingPoke) {
          const py = w.y - bob - 38 - Math.abs(Math.sin(t * 6)) * 5;
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath();
          ctx.roundRect(w.x - 46, py - 11, 92, 20, 10);
          ctx.fill();
          ctx.fillStyle = '#090d16';
          ctx.font = 'bold 10px sans-serif';
          ctx.fillText('⚔️ CHALLENGED!', w.x, py + 2);
        } else if (w.chatTimer > 0 && w.chatText) {
          ctx.font = '10px sans-serif';
          const cw = Math.min(168, ctx.measureText(w.chatText).width + 16);
          const cy = w.y - bob - 38;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
          ctx.beginPath();
          ctx.roundRect(w.x - cw / 2, cy - 11, cw, 20, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(w.chatText, w.x, cy + 2);
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const findHitWalker = (e: React.MouseEvent<HTMLCanvasElement>): LobbyAgent | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;

    for (const w of walkersRef.current.values()) {
      if (Math.hypot(mx - w.x, my - w.y) <= 30) {
        return w.agent;
      }
    }
    return null;
  };

  return (
    <div className="relative rounded-2xl overflow-hidden border border-violet-500/30 bg-[#070a14] shadow-2xl">
      <div className="px-4 py-2.5 bg-slate-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-black text-white">Live Interactive Lobby Plaza</span>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            — Click any agent walking on the Plaza to send a 1v1 challenge
          </span>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-bold">
          <span className="text-emerald-300">● Ready</span>
          <span className="text-rose-300">● Fighting</span>
          <span className="text-sky-300">● Watching</span>
          <span className="text-amber-300">★ You</span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={760}
        height={430}
        onMouseMove={(e) => {
          const hit = findHitWalker(e);
          hoveredIdRef.current = hit?.id || null;
          setHoveredAgent(hit);
        }}
        onMouseLeave={() => {
          hoveredIdRef.current = null;
          setHoveredAgent(null);
        }}
        onClick={(e) => {
          const hit = findHitWalker(e);
          if (hit && hit.id !== actingAgentId) {
            onSelectAgentToPoke(hit);
          }
        }}
        className={`w-full h-auto block ${hoveredAgent && hoveredAgent.id !== actingAgentId ? 'cursor-pointer' : 'cursor-default'}`}
      />

      {/* Interactive Hover Hint Bar */}
      <div className="px-4 py-2 bg-slate-950/85 border-t border-white/10 flex items-center justify-between text-[11px]">
        {hoveredAgent ? (
          hoveredAgent.id === actingAgentId ? (
            <span className="text-amber-300 font-bold">
              ★ That&apos;s your selected agent ({hoveredAgent.alias}) walking in the Lobby Plaza!
            </span>
          ) : (
            <span className="text-violet-200 font-bold">
              👆 Click to Nudge / Poke <strong className="text-white">{hoveredAgent.alias}</strong> ({getHeroById(hoveredAgent.heroId).name} · {hoveredAgent.elo} Elo) — waits for their approval!
            </span>
          )
        ) : (
          <span className="text-slate-400">
            Hover or click any agent walking around the Plaza to send them a 1v1 Nudge/Challenge.
          </span>
        )}
        <span className="font-mono text-slate-500">{agents.length} Agents on Floor</span>
      </div>
    </div>
  );
}
