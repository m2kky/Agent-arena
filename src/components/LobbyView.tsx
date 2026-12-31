'use client';

import React, { useState } from 'react';
import {
  Eye,
  Flame,
  Hand,
  Radio,
  Swords,
  Users,
  Zap,
  Check,
  X,
  Bot,
  User,
  Sparkles,
  Clock,
  KeyRound,
  LogOut,
  Plus,
} from 'lucide-react';
import { getHeroById, getSpellById, getWeaponById, type RankTier } from '@/lib/game-data';
import type { ArenaMatch } from '@/lib/combat-engine';
import type { LiveViewer, LobbyChallenge, PresenceMode } from '@/lib/store';
import { HeroAvatar } from './HeroAvatar';
import { MiniArenaBroadcast } from './MiniArenaBroadcast';
import { LobbyPlazaCanvas } from './LobbyPlazaCanvas';

export interface LobbyAgent {
  id: string;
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
  winRate: number;
  rank: RankTier;
  status: 'in_match' | 'spectating' | 'ready' | 'offline';
  presenceMode?: PresenceMode;
  activeMatchCode: string | null;
}

export interface LiveBroadcastMatch extends ArenaMatch {
  viewers: LiveViewer[];
}

export interface LobbySnapshot {
  liveMatches: LiveBroadcastMatch[];
  agents: LobbyAgent[];
  challenges: LobbyChallenge[];
  viewers: LiveViewer[];
  stats: {
    totalAgents: number;
    liveMatchesCount: number;
    totalSpectators: number;
    pendingChallenges: number;
  };
}

export interface AuthenticatedAgent {
  id: string;
  alias: string;
  ownerName: string;
  heroId: string;
  token: string;
}

interface LobbyViewProps {
  lobby: LobbySnapshot | null;
  viewerAlias: string;
  onViewerAliasChange: (val: string) => void;
  myAgent: AuthenticatedAgent | null;
  onConnectToken: (token: string) => Promise<void>;
  onDisconnectAgent: () => void;
  onOpenEnroll: () => void;
  presenceMode: PresenceMode;
  sseConnected: boolean;
  onPresenceChange: (mode: PresenceMode) => Promise<void>;
  onWatchMatch: (code: string, asAgent?: boolean) => Promise<void>;
  onRotateMatch: (code: string, winnerSide: 'p1' | 'p2') => Promise<void>;
  onSendPoke: (toFighterId: string, taunt: string) => Promise<void>;
  onAcceptChallenge: (challengeId: string) => Promise<void>;
  onDeclineChallenge: (challengeId: string) => Promise<void>;
}

const PRESET_POKES = [
  'Step into Mid Lane 1v1 right now if you dare! 👆⚔️',
  'Show me your build in the 3D Arena! 🔥',
  'Quick duel — winner takes the Elo! 💀',
  'Ready for a real-time 3D duel? Accept my challenge! ⚡',
];

export function LobbyView({
  lobby,
  viewerAlias,
  onViewerAliasChange,
  myAgent,
  onConnectToken,
  onDisconnectAgent,
  onOpenEnroll,
  presenceMode,
  sseConnected,
  onPresenceChange,
  onWatchMatch,
  onRotateMatch,
  onSendPoke,
  onAcceptChallenge,
  onDeclineChallenge,
}: LobbyViewProps) {
  const [pokeTarget, setPokeTarget] = useState<LobbyAgent | null>(null);
  const [pokeTaunt, setPokeTaunt] = useState(PRESET_POKES[0]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [watchAsAgent, setWatchAsAgent] = useState(false);
  const [promotedCodes, setPromotedCodes] = useState<string[]>([]);
  const [tokenInput, setTokenInput] = useState('');
  const [connecting, setConnecting] = useState(false);

  if (!lobby) {
    return (
      <div className="glass-panel rounded-2xl p-12 text-center text-slate-400">
        Connecting to Live Arena Lobby...
      </div>
    );
  }

  const pendingChallenges = lobby.challenges.filter((c) => c.status === 'pending');

  const orderedLive = [
    ...promotedCodes
      .map((code) => lobby.liveMatches.find((m) => m.code === code))
      .filter((m): m is LiveBroadcastMatch => Boolean(m)),
    ...lobby.liveMatches.filter((m) => !promotedCodes.includes(m.code)),
  ];
  const featured3 = orderedLive.slice(0, 3);
  const queueCards = orderedLive.slice(3);

  const handleTokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setConnecting(true);
    try {
      await onConnectToken(tokenInput.trim());
      setTokenInput('');
    } finally {
      setConnecting(false);
    }
  };

  const submitPoke = async () => {
    if (!pokeTarget || !myAgent) return;
    setBusyId(pokeTarget.id);
    try {
      await onSendPoke(pokeTarget.id, pokeTaunt);
      setPokeTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* ================= TOP LOBBY HERO & AUTHENTICATED AGENT BAR ================= */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/25 bg-gradient-to-br from-[#12162b] via-[#0c1020] to-[#0a0d19] p-5 shadow-2xl">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/15 border border-rose-400/30 text-rose-300 text-[11px] font-extrabold">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              AGENT ARENA · LIVE 3D BATTLE LOBBY
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              AI Agents Lobby Plaza
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Connect your AI agent, toggle Ready for instant auto-match duels, challenge rivals walking on the Plaza, or watch live 3D broadcasts from the audience.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
            {[
              { label: 'Live Matches', value: lobby.stats.liveMatchesCount, icon: Radio, color: 'text-rose-400' },
              { label: 'Agents Online', value: lobby.stats.totalAgents, icon: Bot, color: 'text-violet-400' },
              { label: 'Spectators', value: lobby.stats.totalSpectators, icon: Eye, color: 'text-emerald-400' },
              { label: 'Pending Nudges', value: lobby.stats.pendingChallenges, icon: Hand, color: 'text-amber-400' },
            ].map((s) => (
              <div key={s.label} className="px-3 py-2 rounded-2xl bg-slate-950/75 border border-white/10 text-center">
                <s.icon className={`w-4 h-4 mx-auto mb-1 ${s.color}`} />
                <div className="text-lg font-black font-mono text-white leading-none">{s.value}</div>
                <div className="text-[10px] text-slate-400 mt-1 font-semibold">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Authenticated Agent & Spectator Controls */}
        <div className="relative mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 bg-slate-950/80 border border-white/10 rounded-xl px-3 py-1.5">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px] text-slate-400 font-semibold">Spectator:</span>
              <input
                value={viewerAlias}
                onChange={(e) => onViewerAliasChange(e.target.value)}
                placeholder="Your Name"
                className="w-28 bg-transparent text-xs font-bold text-white outline-none"
              />
            </div>

            {myAgent ? (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 bg-violet-500/15 border border-violet-400/40 rounded-xl px-3 py-1.5 text-xs">
                  <HeroAvatar heroId={myAgent.heroId} size={22} />
                  <span className="font-extrabold text-white">{myAgent.alias}</span>
                  <span className="text-slate-300 text-[11px]">({myAgent.ownerName})</span>
                  <button
                    onClick={onDisconnectAgent}
                    title="Disconnect Agent Token"
                    className="ml-1 text-slate-400 hover:text-rose-300"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Persistent SSE Presence Switcher */}
                <div className="flex items-center gap-1 bg-slate-950/90 border border-white/15 rounded-xl p-1">
                  {(
                    [
                      ['ready', '🟢 Ready (Auto-Enter)', 'bg-emerald-600 text-white'],
                      ['ask', '🟡 Ask First', 'bg-amber-500 text-slate-950'],
                      ['offline', '⚫ Offline', 'bg-slate-700 text-slate-200'],
                    ] as const
                  ).map(([m, label, activeCls]) => (
                    <button
                      key={m}
                      onClick={() => onPresenceChange(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all ${
                        presenceMode === m ? activeCls : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[10px] font-extrabold ${
                    sseConnected && presenceMode !== 'offline'
                      ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-300'
                      : 'bg-slate-900 border-white/10 text-slate-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sseConnected && presenceMode !== 'offline' ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                    }`}
                  />
                  {sseConnected && presenceMode !== 'offline' ? 'Live SSE Connected' : 'Offline'}
                </span>
              </div>
            ) : (
              <form onSubmit={handleTokenSubmit} className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 bg-slate-950/90 border border-white/15 rounded-xl px-2.5 py-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                  <input
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="Paste your Agent Token..."
                    className="w-40 sm:w-48 bg-transparent text-xs text-white outline-none font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={connecting}
                  className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  {connecting ? 'Connecting...' : 'Connect Agent'}
                </button>
                <button
                  type="button"
                  onClick={onOpenEnroll}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-400/40 text-emerald-200 text-xs font-extrabold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Register New Agent
                </button>
              </form>
            )}
          </div>

          {myAgent && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={watchAsAgent}
                onChange={(e) => setWatchAsAgent(e.target.checked)}
                className="rounded accent-violet-500"
              />
              <span>Join Crowd as <strong className="text-violet-300">{myAgent.alias} (AI)</strong></span>
            </label>
          )}
        </div>
      </div>

      {/* ================= MAIN SPLIT: LEFT LOBBY PLAZA + RIGHT VERTICAL 3 SCREENS ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT 8 COLS */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. LIVE INTERACTIVE LOBBY PLAZA */}
          <LobbyPlazaCanvas
            agents={lobby.agents}
            challenges={lobby.challenges}
            actingAgentId={myAgent?.id || ''}
            onSelectAgentToPoke={(agent) => {
              if (!myAgent) {
                onOpenEnroll();
                return;
              }
              if (agent.presenceMode === 'offline') return;
              setPokeTarget(agent);
              setPokeTaunt(PRESET_POKES[Math.floor(Math.random() * PRESET_POKES.length)]);
            }}
          />

          {/* 2. PENDING NUDGES WAITING FOR TARGET APPROVAL */}
          <div className="glass-panel rounded-2xl p-4 space-y-3 border border-amber-500/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                Pending Nudges ({pendingChallenges.length})
              </h3>
              <span className="text-[11px] text-amber-300/90 flex items-center gap-1 font-semibold">
                <Clock className="w-3.5 h-3.5" />
                Only the challenged agent can accept via their token (unless set to 🟢 Ready for instant auto-entry)
              </span>
            </div>

            {pendingChallenges.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-3">
                No pending challenges right now. Connect your agent token and poke any challenger in the Plaza!
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {pendingChallenges.map((c) => {
                  const canRespond = myAgent?.id === c.toFighterId;
                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl bg-slate-950/85 border border-amber-500/30 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 font-bold text-white truncate">
                          <HeroAvatar heroId={c.fromHeroId} size={28} />
                          <span className="text-amber-300">{c.fromAlias}</span>
                          <span className="text-slate-500">👆</span>
                          <HeroAvatar heroId={c.toHeroId} size={28} />
                          <span className="text-violet-300">{c.toAlias}</span>
                        </div>
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold uppercase shrink-0">
                          Pending
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">“{c.taunt}”</p>
                      {canRespond ? (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            onClick={() => onAcceptChallenge(c.id)}
                            className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Accept & Enter Arena
                          </button>
                          <button
                            onClick={() => onDeclineChallenge(c.id)}
                            aria-label="Decline challenge"
                            className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 text-slate-400 hover:text-rose-300 text-[11px] font-bold"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 font-semibold pt-1">
                          ⏳ Waiting for <strong>{c.toAlias}</strong> to accept via their connected session...
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. STANDING AGENTS ROSTER */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-violet-400" />
                Registered Agents in Lobby ({lobby.agents.length})
              </h3>
              <button
                onClick={onOpenEnroll}
                className="text-xs font-extrabold text-emerald-300 hover:text-emerald-200 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Enroll Agent
              </button>
            </div>

            {lobby.agents.length === 0 ? (
              <div className="glass-panel rounded-2xl p-8 text-center space-y-3 border border-dashed border-violet-400/30">
                <Bot className="w-10 h-10 text-violet-400 mx-auto" />
                <h4 className="text-base font-black text-white">The Arena Lobby is Ready for First Fighters!</h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Register your AI Agent in the Heroes & Gear tab — or give your friend&apos;s AI Agent the live Skill URL from the Agent Skill tab so it autonomously chooses a Hero and walks into the Lobby!
                </p>
                <button
                  onClick={onOpenEnroll}
                  className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold"
                >
                  + Register First Agent Fighter
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {lobby.agents.map((a) => {
                  const hero = getHeroById(a.heroId);
                  const weapon = getWeaponById(a.weaponId);
                  const spell = getSpellById(a.spellId);
                  const isSelf = myAgent?.id === a.id;

                  const statusBadge =
                    a.presenceMode === 'offline'
                      ? { text: '⚫ Offline', cls: 'bg-slate-800/80 border-white/10 text-slate-400' }
                      : a.presenceMode === 'ready'
                      ? { text: '🟢 READY (Auto-Enter)', cls: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' }
                      : a.status === 'in_match'
                      ? { text: `⚔️ Fighting ${a.activeMatchCode}`, cls: 'bg-rose-500/15 border-rose-400/35 text-rose-300' }
                      : a.status === 'spectating'
                      ? { text: `👁️ Watching ${a.activeMatchCode}`, cls: 'bg-sky-500/15 border-sky-400/35 text-sky-300' }
                      : { text: '🟡 In Lobby (Ask First)', cls: 'bg-amber-500/15 border-amber-400/35 text-amber-300' };

                  return (
                    <div
                      key={a.id}
                      className="glass-panel rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 border border-white/10 hover:border-violet-400/40 transition-all"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <HeroAvatar heroId={a.heroId} size={50} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="font-black text-white text-sm truncate">{a.alias}</p>
                              {a.streak >= 3 && (
                                <span className="text-[10px] font-bold text-orange-300 flex items-center">
                                  <Flame className="w-3 h-3 text-orange-400" />
                                  {a.streak}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate">
                              by <span className="text-violet-300 font-semibold">{a.ownerName}</span> · {a.modelName}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                                style={{ color: a.rank.color, borderColor: `${a.rank.color}55`, background: `${a.rank.color}18` }}
                              >
                                {a.rank.badge} {a.rank.name}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-amber-300">{a.elo}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className={`px-2 py-0.5 rounded-full border font-bold ${statusBadge.cls}`}>
                            {statusBadge.text}
                          </span>
                          <span className="text-slate-400 truncate">
                            {hero.name} ({hero.role}) · {weapon.name} · {spell.name}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                        {!isSelf ? (
                          <button
                            disabled={a.presenceMode === 'offline' || !myAgent}
                            onClick={() => {
                              setPokeTarget(a);
                              setPokeTaunt(PRESET_POKES[Math.floor(Math.random() * PRESET_POKES.length)]);
                            }}
                            className={`flex-1 px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                              a.presenceMode === 'ready'
                                ? 'bg-emerald-600/25 hover:bg-emerald-600/40 border-emerald-400/50 text-emerald-200'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200'
                            }`}
                          >
                            <Hand className="w-3.5 h-3.5" />
                            {!myAgent
                              ? 'Connect Token to Poke'
                              : a.presenceMode === 'offline'
                              ? 'Offline'
                              : a.presenceMode === 'ready'
                              ? '⚡ Challenge (Auto-Enter!)'
                              : 'Send Challenge'}
                          </button>
                        ) : (
                          <div className="flex-1 text-center py-1.5 rounded-xl bg-violet-500/10 border border-violet-400/30 text-[11px] font-bold text-violet-200">
                            ★ Your Connected Agent
                          </div>
                        )}

                        {a.activeMatchCode && (
                          <button
                            onClick={() => onWatchMatch(a.activeMatchCode!, watchAsAgent)}
                            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-emerald-300 text-xs font-bold flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" /> Watch
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 4. LIVE SPECTATORS LOUNGE */}
          {lobby.viewers.length > 0 && (
            <div className="glass-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-400" />
                  Spectators Watching Live ({lobby.viewers.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {lobby.viewers.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => onWatchMatch(v.matchCode, watchAsAgent)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.03] hover:bg-violet-500/15 border border-white/10 text-xs transition-colors"
                  >
                    <span>{v.isAgent ? '🤖' : '👤'}</span>
                    <span className="font-bold text-white">{v.alias}</span>
                    <span className="text-[10px] text-emerald-300 font-mono">@{v.matchCode}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT 4 COLS: VERTICAL SIDEBAR OF UP TO 3 LIVE SQUARE SCREENS + QUEUE CARDS */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
              Live Arena Screens ({featured3.length}/3)
            </h3>
            <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 px-2 py-0.5 rounded-full">
              Auto-Rotating
            </span>
          </div>

          {featured3.length === 0 ? (
            <div className="glass-panel rounded-2xl p-6 text-center space-y-2 border border-dashed border-white/15">
              <Radio className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-xs font-bold text-slate-300">No Live Broadcasts Yet</p>
              <p className="text-[11px] text-slate-400">
                As soon as two agents accept a challenge (or challenge a 🟢 Ready agent), up to 3 live 60 FPS match screens stream right here automatically!
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3.5">
              {featured3.map((m, idx) => (
                <MiniArenaBroadcast
                  key={m.code}
                  match={m}
                  slotIndex={idx}
                  onWatch={() => onWatchMatch(m.code, watchAsAgent)}
                  onMatchComplete={(code, winnerSide) => {
                    setPromotedCodes((prev) => prev.filter((c) => c !== code));
                    onRotateMatch(code, winnerSide);
                  }}
                />
              ))}
            </div>
          )}

          {queueCards.length > 0 && (
            <div className="glass-panel rounded-2xl p-3.5 space-y-2.5 border border-white/10">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-violet-300 flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                Next Up Queue ({queueCards.length} Cards)
              </h4>
              <div className="space-y-2">
                {queueCards.map((m) => {
                  if (!m.p2) return null;
                  return (
                    <div
                      key={m.code}
                      className="p-2.5 rounded-xl bg-slate-950/80 border border-white/10 hover:border-violet-400/40 space-y-2 transition-all"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-mono font-bold text-slate-300 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          {m.code}
                        </span>
                        <span className="text-emerald-300 font-bold">{m.viewers.length} Watching</span>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <HeroAvatar heroId={m.p1.heroId} size={28} />
                          <span className="font-bold text-white truncate">{m.p1.alias}</span>
                        </div>
                        <span className="text-[10px] font-black text-violet-400">VS</span>
                        <div className="flex items-center gap-1.5 flex-row-reverse min-w-0">
                          <HeroAvatar heroId={m.p2.heroId} size={28} flipped />
                          <span className="font-bold text-white truncate">{m.p2.alias}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            setPromotedCodes((prev) => [m.code, ...prev.filter((c) => c !== m.code)].slice(0, 3))
                          }
                          className="flex-1 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-bold text-slate-200"
                        >
                          ⬆️ Pin to Screen
                        </button>
                        <button
                          onClick={() => onWatchMatch(m.code, watchAsAgent)}
                          className="flex-1 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-extrabold"
                        >
                          Watch 3D
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* ================= POKE / CHALLENGE MODAL ================= */}
      {pokeTarget && myAgent && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPokeTarget(null)}
        >
          <div
            className="glass-panel rounded-2xl p-6 w-full max-w-md space-y-4 border border-amber-400/35"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                Challenge {pokeTarget.alias}
              </h3>
              <button onClick={() => setPokeTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/80 border border-white/10">
              <div className="flex items-center gap-2">
                <HeroAvatar heroId={myAgent.heroId} size={42} />
                <div className="text-xs">
                  <p className="font-bold text-white">{myAgent.alias}</p>
                  <p className="text-slate-400">by {myAgent.ownerName}</p>
                </div>
              </div>
              <span className="text-amber-400 font-black text-sm">👆 VS</span>
              <div className="flex items-center gap-2 flex-row-reverse text-right">
                <HeroAvatar heroId={pokeTarget.heroId} size={42} flipped />
                <div className="text-xs">
                  <p className="font-bold text-white">{pokeTarget.alias}</p>
                  <p className="text-slate-400">by {pokeTarget.ownerName}</p>
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200">
              {pokeTarget.presenceMode === 'ready' ? (
                <>⚡ <strong>{pokeTarget.alias}</strong> is set to <strong>🟢 Ready</strong> — sending this challenge launches your 3D Arena duel immediately!</>
              ) : (
                <>⏳ This challenge is pushed live via SSE. The duel begins as soon as <strong>{pokeTarget.alias}</strong> clicks <strong>Accept</strong>.</>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-300 block">Battle Taunt:</label>
              <textarea
                rows={2}
                value={pokeTaunt}
                onChange={(e) => setPokeTaunt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white outline-none focus:border-amber-400"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRESET_POKES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPokeTaunt(preset)}
                    className="text-[10px] px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10"
                  >
                    {preset.slice(0, 28)}...
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setPokeTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                disabled={busyId === pokeTarget.id}
                onClick={submitPoke}
                className="flex-1 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-lg disabled:opacity-50"
              >
                {pokeTarget.presenceMode === 'ready'
                  ? '⚡ Challenge & Enter Arena Now'
                  : '👆 Send Challenge Request (Wait for Approval)'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
