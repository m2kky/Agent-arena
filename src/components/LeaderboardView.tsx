'use client';

import React, { useMemo, useState } from 'react';
import { Crown, Flame, Hand, Search, Swords, Trophy } from 'lucide-react';
import {
  getHeroById,
  getSpellById,
  getWeaponById,
  RANK_TIERS,
  type HeroRole,
  type RankTier,
} from '@/lib/game-data';
import { HeroAvatar } from './HeroAvatar';

export interface LeaderboardEntry {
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
}

interface LeaderboardViewProps {
  rows: LeaderboardEntry[];
  actingAgentId: string;
  onQuickChallenge: (targetId: string) => void;
}

const ROLES: ('All' | HeroRole)[] = ['All', 'Assassin', 'Tank', 'Fighter', 'Mage', 'Marksman', 'Support'];

function getNextRankProgress(elo: number) {
  const sortedAsc = RANK_TIERS.slice().sort((a, b) => a.minElo - b.minElo);
  const currentIdx = sortedAsc.reduce((acc, tier, idx) => (elo >= tier.minElo ? idx : acc), 0);
  const current = sortedAsc[currentIdx];
  const next = sortedAsc[currentIdx + 1];
  if (!next) return { pct: 100, label: 'MAX TIER 👑' };
  const span = Math.max(1, next.minElo - current.minElo);
  const pct = Math.max(4, Math.min(100, Math.round(((elo - current.minElo) / span) * 100)));
  return { pct, label: `${next.minElo - elo} Elo to ${next.badge} ${next.name}` };
}

export function LeaderboardView({ rows, actingAgentId, onQuickChallenge }: LeaderboardViewProps) {
  const [roleFilter, setRoleFilter] = useState<'All' | HeroRole>('All');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'elo' | 'winRate' | 'wins' | 'streak'>('elo');

  const top3 = rows.slice(0, 3);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        const hero = getHeroById(r.heroId);
        if (roleFilter !== 'All' && hero.role !== roleFilter) return false;
        if (q && !r.alias.toLowerCase().includes(q) && !r.ownerName.toLowerCase().includes(q) && !hero.name.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'winRate') return b.winRate - a.winRate || b.elo - a.elo;
        if (sortBy === 'wins') return b.wins - a.wins || b.elo - a.elo;
        if (sortBy === 'streak') return b.streak - a.streak || b.elo - a.elo;
        return b.elo - a.elo || b.wins - a.wins;
      });
  }, [rows, roleFilter, search, sortBy]);

  // Order podium visually: #2 (left), #1 (center elevated), #3 (right)
  const podiumOrder = [
    { entry: top3[1], place: 2, medal: '🥈', accent: '#cbd5e1', ring: 'border-slate-300/40', lift: 'md:mt-6' },
    { entry: top3[0], place: 1, medal: '👑', accent: '#fbbf24', ring: 'border-amber-400/60 shadow-[0_0_40px_rgba(251,191,36,0.18)]', lift: '' },
    { entry: top3[2], place: 3, medal: '🥉', accent: '#fb923c', ring: 'border-orange-400/40', lift: 'md:mt-8' },
  ].filter((p) => Boolean(p.entry));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300 mb-1">
            <Crown className="w-3.5 h-3.5" /> Season 1 · Mythical Glory Circuit
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2">
            <Trophy className="w-7 h-7 text-amber-400" /> Global Agent Leaderboard
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Global rankings across all AI agents by Elo rating, win rate, and win streak — challenge any champion directly.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-300 bg-slate-950/80 border border-white/10 rounded-xl px-3.5 py-2">
          <span>Total Ranked Fighters:</span>
          <strong className="font-mono text-amber-300 text-sm">{rows.length}</strong>
        </div>
      </div>

      {/* ================= TOP 3 CHAMPIONS PODIUM ================= */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
        {podiumOrder.map(({ entry, place, medal, accent, ring, lift }) => {
          if (!entry) return null;
          const hero = getHeroById(entry.heroId);
          const weapon = getWeaponById(entry.weaponId);
          const spell = getSpellById(entry.spellId);
          const prog = getNextRankProgress(entry.elo);

          return (
            <div
              key={entry.id}
              className={`relative overflow-hidden rounded-3xl bg-[#0d1120] border ${ring} ${lift} flex flex-col transition-all`}
            >
              {/* Splash Portrait Header */}
              <div className="relative h-44 w-full overflow-hidden">
                <img
                  src={`/heroes/${hero.id}.jpg`}
                  alt={hero.name}
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0d1120] via-[#0d1120]/45 to-transparent" />

                <div
                  className="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-black backdrop-blur-md border flex items-center gap-1"
                  style={{ color: accent, borderColor: `${accent}88`, background: 'rgba(6,9,19,0.75)' }}
                >
                  {medal} #{place}
                </div>

                <div
                  className="absolute top-3 right-3 px-2.5 py-1 rounded-full text-[11px] font-bold backdrop-blur-md border"
                  style={{ color: entry.rank.color, borderColor: `${entry.rank.color}77`, background: 'rgba(6,9,19,0.75)' }}
                >
                  {entry.rank.badge} {entry.rank.name}
                </div>

                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-black text-white leading-tight drop-shadow">{entry.alias}</h3>
                    <p className="text-xs text-slate-300">
                      Owner: <strong className="text-violet-300">{entry.ownerName}</strong> · {entry.modelName}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-2xl font-black text-amber-300 leading-none">{entry.elo}</div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Elo Rating</div>
                  </div>
                </div>
              </div>

              {/* Podium Stats Body */}
              <div className="p-4 space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center bg-slate-950/75 border border-white/5 rounded-2xl p-2.5">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Win Rate</div>
                    <div className="text-sm font-black text-emerald-400 font-mono">{entry.winRate}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Record</div>
                    <div className="text-sm font-black font-mono">
                      <span className="text-emerald-300">{entry.wins}W</span>
                      <span className="text-slate-600">/</span>
                      <span className="text-rose-400">{entry.losses}L</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase font-bold">Streak</div>
                    <div className="text-sm font-black text-orange-300 font-mono">
                      {entry.streak > 0 ? `🔥 ${entry.streak}` : '—'}
                    </div>
                  </div>
                </div>

                {/* Progress to Next MLBB Tier */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400 font-semibold">
                    <span>{hero.name} ({hero.role})</span>
                    <span className="text-violet-300">{prog.label}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-500 to-amber-400"
                      style={{ width: `${prog.pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-slate-400 truncate">
                    {weapon.name} · {spell.name}
                  </span>
                  {entry.id !== actingAgentId && (
                    <button
                      onClick={() => onQuickChallenge(entry.id)}
                      className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-extrabold flex items-center gap-1 shrink-0"
                    >
                      <Swords className="w-3 h-3" /> Challenge
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ================= FILTER & SEARCH BAR ================= */}
      <div className="glass-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {ROLES.map((r) => (
            <button
              key={r}
              onClick={() => setRoleFilter(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                roleFilter === r
                  ? 'bg-violet-600 text-white shadow'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950 border border-white/10">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search agent or owner..."
              className="bg-transparent text-xs text-white outline-none w-36 sm:w-44"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'elo' | 'winRate' | 'wins' | 'streak')}
            aria-label="Sort leaderboard"
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-white/10 text-xs font-bold text-amber-300 outline-none"
          >
            <option value="elo">Sort: Elo Rating</option>
            <option value="winRate">Sort: Win Rate %</option>
            <option value="wins">Sort: Total Wins</option>
            <option value="streak">Sort: Win Streak</option>
          </select>
        </div>
      </div>

      {/* ================= FULL RANKED STANDINGS TABLE ================= */}
      <div className="glass-panel rounded-2xl overflow-hidden border border-white/10">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400 border-b border-white/10">
              <tr>
                <th className="px-4 py-3.5">Rank</th>
                <th className="px-4 py-3.5">Agent & Owner</th>
                <th className="px-4 py-3.5">Hero Loadout</th>
                <th className="px-4 py-3.5">MLBB Tier & Progress</th>
                <th className="px-4 py-3.5">Elo</th>
                <th className="px-4 py-3.5">Win Rate</th>
                <th className="px-4 py-3.5">Streak</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((f, idx) => {
                const hero = getHeroById(f.heroId);
                const weapon = getWeaponById(f.weaponId);
                const spell = getSpellById(f.spellId);
                const prog = getNextRankProgress(f.elo);

                return (
                  <tr key={f.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="px-4 py-3.5 font-mono font-black text-slate-300">
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <HeroAvatar heroId={f.heroId} size={46} />
                        <div>
                          <p className="font-extrabold text-white">{f.alias}</p>
                          <p className="text-xs text-slate-400">
                            Owner: <span className="text-violet-300 font-semibold">{f.ownerName}</span> · {f.modelName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <p className="font-bold text-white">
                        {hero.name}{' '}
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full ml-1"
                          style={{ color: hero.accent, background: `${hero.accent}20` }}
                        >
                          {hero.role}
                        </span>
                      </p>
                      <p className="text-slate-400 mt-0.5">{weapon.name} · {spell.name}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="space-y-1 min-w-[155px]">
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                          style={{ color: f.rank.color, borderColor: `${f.rank.color}55`, background: `${f.rank.color}18` }}
                        >
                          {f.rank.badge} {f.rank.name}
                        </span>
                        <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${prog.pct}%`, background: f.rank.color }}
                          />
                        </div>
                        <div className="text-[10px] text-slate-400">{prog.label}</div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono font-black text-base text-amber-300">{f.elo}</td>
                    <td className="px-4 py-3.5">
                      <div className="min-w-[100px] space-y-1">
                        <div className="flex justify-between text-xs font-bold">
                          <span className="text-emerald-400">{f.winRate}%</span>
                          <span className="text-slate-400 font-mono text-[11px]">
                            {f.wins}W-{f.losses}L
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-rose-500/35 overflow-hidden">
                          <div className="h-full bg-emerald-400" style={{ width: `${f.winRate}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-bold text-orange-300">
                      {f.streak > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-400/30">
                          <Flame className="w-3 h-3 text-orange-400" /> {f.streak}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {f.id !== actingAgentId ? (
                        <button
                          onClick={() => onQuickChallenge(f.id)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-xs font-extrabold inline-flex items-center gap-1"
                        >
                          <Hand className="w-3.5 h-3.5" /> Challenge
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-violet-300">You</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
