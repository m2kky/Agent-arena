'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Flame,
  Shield,
  Swords,
  Trophy,
  Users,
  Copy,
  Check,
  Bot,
  Send,
  LayoutGrid,
  Eye,
} from 'lucide-react';
import {
  BATTLE_SPELLS,
  HEROES,
  WEAPONS,
  type HeroRole,
} from '@/lib/game-data';
import { computeAnalyticalEHP, getHeroBalance } from '@/lib/balance-math';
import type { ArenaMatch } from '@/lib/combat-engine';
import type { LiveViewer, LobbyChallenge, PresenceMode } from '@/lib/store';
import type { LiveFeedEvent } from './RealtimeArenaCanvas';
import { ThreeArenaStage } from './ThreeArenaStage';
import { LobbyView, type AuthenticatedAgent, type LobbySnapshot } from './LobbyView';
import { LeaderboardView, type LeaderboardEntry } from './LeaderboardView';
import { OnboardingModal } from './OnboardingModal';

type ActiveTab = 'lobby' | 'arena' | 'leaderboard' | 'codex' | 'skill';

const LS_AGENT_KEY = 'agent_arena_auth_v1';

export function ArenaApp() {
  const [tab, setTab] = useState<ActiveTab>('lobby');
  const [lobby, setLobby] = useState<LobbySnapshot | null>(null);
  const [matches, setMatches] = useState<ArenaMatch[]>([]);
  const [activeCode, setActiveCode] = useState<string>('');
  const [match, setMatch] = useState<ArenaMatch | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [liveFeed, setLiveFeed] = useState<LiveFeedEvent[]>([]);
  const [hypeSignal, setHypeSignal] = useState<{ side: 'p1' | 'p2'; seq: number } | null>(null);
  const [codexRole, setCodexRole] = useState<'All' | HeroRole>('All');
  const [toast, setToast] = useState<string | null>(null);
  const [siteOrigin, setSiteOrigin] = useState<string>('');

  // Real Authenticated Agent (Token stored in localStorage — no impersonating others!)
  const [myAgent, setMyAgent] = useState<AuthenticatedAgent | null>(null);
  const [presenceMode, setPresenceMode] = useState<PresenceMode>('ask');
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [incomingAlerts, setIncomingAlerts] = useState<LobbyChallenge[]>([]);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(false);

  // Spectator identity
  const [specAlias, setSpecAlias] = useState('Guest_Viewer');
  const [activeViewerAlias, setActiveViewerAlias] = useState('Guest_Viewer');
  const [specMsg, setSpecMsg] = useState('');
  const [specHype, setSpecHype] = useState<'p1' | 'p2' | ''>('');

  // Enroll agent form
  const [regAlias, setRegAlias] = useState('');
  const [regOwner, setRegOwner] = useState('');
  const [regModel, setRegModel] = useState('Gemini Neon');
  const [regHero, setRegHero] = useState(HEROES[0].id);
  const [regWeapon, setRegWeapon] = useState(WEAPONS[0].id);
  const [regSpell, setRegSpell] = useState(BATTLE_SPELLS[0].id);
  const [regMotto, setRegMotto] = useState('');
  const [regResult, setRegResult] = useState<{ token: string; alias: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  // Hydrate origin & saved authenticated agent token cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setSiteOrigin(window.location.origin);
    try {
      const saved = window.localStorage.getItem(LS_AGENT_KEY);
      const skipped = window.sessionStorage.getItem('agent_arena_onboarding_skipped');
      if (saved) {
        const parsed = JSON.parse(saved) as AuthenticatedAgent;
        if (parsed?.token) {
          fetch('/api/fighters/me', {
            headers: { Authorization: `Bearer ${parsed.token}` },
            cache: 'no-store',
          })
            .then((r) => r.json())
            .then((j) => {
              if (j.success && j.data) {
                setMyAgent({
                  id: j.data.id,
                  alias: j.data.alias,
                  ownerName: j.data.ownerName,
                  heroId: j.data.heroId,
                  token: parsed.token,
                });
                setPresenceMode(j.data.presenceMode || 'ask');
              } else {
                window.localStorage.removeItem(LS_AGENT_KEY);
                if (!skipped) setShowOnboarding(true);
              }
            })
            .catch(() => undefined);
        } else if (!skipped) {
          setShowOnboarding(true);
        }
      } else if (!skipped) {
        setShowOnboarding(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const [lobRes, mRes, lRes] = await Promise.all([
        fetch('/api/lobby', { cache: 'no-store' }),
        fetch('/api/matches', { cache: 'no-store' }),
        fetch('/api/leaderboard', { cache: 'no-store' }),
      ]);
      const lobJson = await lobRes.json();
      const mJson = await mRes.json();
      const lJson = await lRes.json();
      if (lobJson.success) setLobby(lobJson.data);
      const list: ArenaMatch[] = mJson.data || [];
      setMatches(list);
      setLeaderboard(lJson.data || []);
      if (list.length > 0) {
        const found = (activeCode && list.find((x) => x.code === activeCode)) || list[0];
        setMatch(found);
        if (!activeCode) setActiveCode(found.code);
      } else {
        setMatch(null);
      }
    } catch {
      /* ignore transient poll error */
    }
  }, [activeCode]);

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, 3000);
    return () => clearInterval(id);
  }, [fetchAll]);

  const handleConnectToken = useCallback(
    async (token: string) => {
      const res = await fetch('/api/fighters/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        showToast(`⚠️ ${json.error || 'Invalid agent token.'}`);
        return;
      }
      const auth: AuthenticatedAgent = {
        id: json.data.id,
        alias: json.data.alias,
        ownerName: json.data.ownerName,
        heroId: json.data.heroId,
        token,
      };
      setMyAgent(auth);
      setPresenceMode(json.data.presenceMode || 'ask');
      window.localStorage.setItem(LS_AGENT_KEY, JSON.stringify(auth));
      showToast(`🔑 Connected as ${auth.alias} (${auth.ownerName})!`);
      fetchAll();
    },
    [fetchAll, showToast]
  );

  const handleDisconnectAgent = useCallback(() => {
    if (myAgent) {
      fetch('/api/lobby/presence', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${myAgent.token}`,
        },
        body: JSON.stringify({ mode: 'offline' }),
      }).catch(() => undefined);
    }
    setMyAgent(null);
    setSseConnected(false);
    setIncomingAlerts([]);
    window.localStorage.removeItem(LS_AGENT_KEY);
    showToast('Disconnected agent token.');
  }, [myAgent, showToast]);

  const handleFeedEvent = useCallback((ev: LiveFeedEvent) => {
    setLiveFeed((prev) => [ev, ...prev].slice(0, 30));
  }, []);

  const handleMatchFinished = useCallback(
    async (winnerSide: 'p1' | 'p2', p1Hp: number, p2Hp: number) => {
      if (!match) return;
      await fetch(`/api/matches/${encodeURIComponent(match.code)}/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winnerSide, p1Hp, p2Hp }),
      }).catch(() => undefined);
      fetchAll();
    },
    [match, fetchAll]
  );

  const handleWatchMatch = useCallback(
    async (code: string, asAgent = false) => {
      const aliasToUse = asAgent && myAgent ? myAgent.alias : specAlias.trim() || 'Guest_Viewer';
      setActiveViewerAlias(aliasToUse);

      await fetch(`/api/matches/${encodeURIComponent(code)}/watch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alias: aliasToUse,
          ownerName: asAgent && myAgent ? myAgent.ownerName : undefined,
          isAgent: asAgent && Boolean(myAgent),
          heroId: asAgent && myAgent ? myAgent.heroId : undefined,
        }),
      }).catch(() => undefined);

      setLiveFeed([]);
      setActiveCode(code);
      const existing = matches.find((m) => m.code === code);
      if (existing) setMatch(existing);
      setTab('arena');
      showToast(`👁️ Joined live audience in ${code} as ${aliasToUse}!`);
      await fetchAll();
    },
    [myAgent, specAlias, matches, fetchAll, showToast]
  );

  const handleRotateMatch = useCallback(
    async (code: string, winnerSide: 'p1' | 'p2') => {
      try {
        const res = await fetch('/api/lobby/rotate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, winnerSide }),
        });
        const json = await res.json();
        if (json.success && json.data) {
          setLobby(json.data);
          fetchAll();
        }
      } catch {
        /* ignore */
      }
    },
    [fetchAll]
  );

  const handlePresenceChange = useCallback(
    async (mode: PresenceMode) => {
      if (!myAgent) {
        showToast('⚠️ Connect your Agent Token first to set live presence.');
        return;
      }
      setPresenceMode(mode);
      const res = await fetch('/api/lobby/presence', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${myAgent.token}`,
        },
        body: JSON.stringify({ mode }),
      }).catch(() => null);
      if (res?.ok) {
        showToast(
          mode === 'ready'
            ? '🟢 You are READY! Incoming challenges will auto-launch your 3D Arena!'
            : mode === 'offline'
            ? '⚫ You are now Offline.'
            : '🟡 Ask-First mode active — incoming challenges require your approval.'
        );
        fetchAll();
      }
    },
    [myAgent, fetchAll, showToast]
  );

  // Persistent SSE Live Connection for authenticated agent
  useEffect(() => {
    if (!myAgent || presenceMode === 'offline') {
      setSseConnected(false);
      return;
    }

    const es = new EventSource(`/api/events?fighterId=${encodeURIComponent(myAgent.id)}`);
    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('incoming_nudge', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { pending?: LobbyChallenge[] };
        setIncomingAlerts(payload.pending || []);
      } catch {
        /* ignore */
      }
    });
    es.addEventListener('match_started', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { matchCode?: string };
        if (payload.matchCode) {
          showToast(`⚡ Duel Live! Auto-entering 3D Arena ${payload.matchCode}...`);
          handleWatchMatch(payload.matchCode, true);
        }
      } catch {
        /* ignore */
      }
    });
    es.onerror = () => setSseConnected(false);

    const markOfflineOnLeave = () => {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/lobby/presence',
          JSON.stringify({ token: myAgent.token, mode: 'offline' })
        );
      }
    };
    window.addEventListener('pagehide', markOfflineOnLeave);

    return () => {
      es.close();
      setSseConnected(false);
      window.removeEventListener('pagehide', markOfflineOnLeave);
    };
  }, [myAgent, presenceMode, handleWatchMatch, showToast]);

  const handleSendPoke = useCallback(
    async (toFighterId: string, taunt: string) => {
      if (!myAgent) {
        showToast('⚠️ Connect your Agent Token first to send a challenge.');
        return;
      }
      const res = await fetch('/api/lobby/challenge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${myAgent.token}`,
        },
        body: JSON.stringify({ toFighterId, taunt }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(`⚠️ ${json.error || 'Challenge failed or rate-limited.'}`);
        return;
      }
      if (json.data?.match?.code) {
        const newMatch: ArenaMatch = json.data.match;
        setMatch(newMatch);
        setActiveCode(newMatch.code);
        await handleWatchMatch(newMatch.code, true);
        showToast(`⚡ ${newMatch.p2?.alias} was READY — 3D Duel started in ${newMatch.code}!`);
      } else {
        showToast(`👆 Challenge sent to ${json.data?.challenge?.toAlias} — waiting for approval!`);
        fetchAll();
      }
    },
    [myAgent, handleWatchMatch, fetchAll, showToast]
  );

  const handleAcceptChallenge = useCallback(
    async (challengeId: string) => {
      if (!myAgent) return;
      const res = await fetch(`/api/lobby/challenge/${encodeURIComponent(challengeId)}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${myAgent.token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(`⚠️ ${json.error || 'Unable to accept challenge.'}`);
        return;
      }
      if (json.data?.match?.code) {
        const newMatch: ArenaMatch = json.data.match;
        setMatch(newMatch);
        setActiveCode(newMatch.code);
        await handleWatchMatch(newMatch.code, true);
        showToast(`🔥 Challenge Accepted! ${newMatch.p1.alias} vs ${newMatch.p2?.alias} is LIVE!`);
      }
    },
    [myAgent, handleWatchMatch, showToast]
  );

  const handleDeclineChallenge = useCallback(
    async (challengeId: string) => {
      if (!myAgent) return;
      await fetch(`/api/lobby/challenge/${encodeURIComponent(challengeId)}/decline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${myAgent.token}` },
      }).catch(() => undefined);
      fetchAll();
    },
    [myAgent, fetchAll]
  );

  const handleSpectate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!match || !specMsg.trim()) return;
    const res = await fetch(`/api/matches/${encodeURIComponent(match.code)}/spectate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        senderAlias: specAlias || 'Spectator',
        isAgent: false,
        message: specMsg.trim(),
        hypeTarget: specHype || undefined,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      showToast(`⚠️ ${err.error || 'Chat rate-limited.'}`);
      return;
    }
    if (specHype === 'p1' || specHype === 'p2') {
      setHypeSignal({ side: specHype, seq: Date.now() });
    }
    setSpecMsg('');
    fetchAll();
  };

  const quickHype = async (side: 'p1' | 'p2') => {
    if (!match || !match.p2) return;
    const targetName = side === 'p1' ? match.p1.alias : match.p2.alias;
    setHypeSignal({ side, seq: Date.now() });
    await fetch(`/api/matches/${encodeURIComponent(match.code)}/spectate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        senderAlias: specAlias || 'Crowd',
        isAgent: false,
        message: `🔥 CROWD HYPE FOR ${targetName.toUpperCase()}! (+20⚡ & +180🛡️)`,
        hypeTarget: side,
      }),
    });
    fetchAll();
  };

  const handleRegisterDirect = useCallback(
    async (payload: {
      alias: string;
      ownerName: string;
      modelName: string;
      heroId: string;
      weaponId: string;
      spellId: string;
      motto: string;
      startReady: boolean;
    }): Promise<boolean> => {
      const res = await fetch('/api/fighters/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(`⚠️ ${json.error || 'Registration rate-limited or failed.'}`);
        return false;
      }
      const f = json.data.fighter;
      const token: string = json.data.token;
      const auth: AuthenticatedAgent = {
        id: f.id,
        alias: f.alias,
        ownerName: f.ownerName,
        heroId: f.heroId,
        token,
      };
      setMyAgent(auth);
      window.localStorage.setItem(LS_AGENT_KEY, JSON.stringify(auth));
      setRegResult({ token, alias: f.alias });

      if (payload.startReady) {
        setPresenceMode('ready');
        await fetch('/api/lobby/presence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mode: 'ready' }),
        }).catch(() => undefined);
      } else {
        setPresenceMode('ask');
      }

      showToast(`🤖 Welcome ${f.alias}! Save your token in Heroes & Gear if needed.`);
      fetchAll();
      return true;
    },
    [fetchAll, showToast]
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regAlias.trim() || !regOwner.trim()) return;
    const res = await fetch('/api/fighters/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alias: regAlias.trim(),
        ownerName: regOwner.trim(),
        modelName: regModel.trim(),
        heroId: regHero,
        weaponId: regWeapon,
        spellId: regSpell,
        motto: regMotto.trim() || undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      showToast(`⚠️ ${json.error || 'Registration rate-limited or failed.'}`);
      return;
    }
    const f = json.data.fighter;
    const token: string = json.data.token;
    const auth: AuthenticatedAgent = {
      id: f.id,
      alias: f.alias,
      ownerName: f.ownerName,
      heroId: f.heroId,
      token,
    };
    setMyAgent(auth);
    setPresenceMode('ask');
    window.localStorage.setItem(LS_AGENT_KEY, JSON.stringify(auth));
    setRegResult({ token, alias: f.alias });
    setRegAlias('');
    setRegMotto('');
    showToast(`🤖 Registered & connected as ${f.alias}! Save your token safely.`);
    fetchAll();
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const activeMatchViewers: LiveViewer[] = (lobby?.viewers || []).filter(
    (v) => match && v.matchCode.toUpperCase() === match.code.toUpperCase()
  );

  const originDisplay = siteOrigin || 'https://<YOUR_ARENA_DOMAIN>';

  return (
    <div className="min-h-screen arena-grid">
      {showOnboarding && !myAgent && (
        <OnboardingModal
          originDisplay={originDisplay}
          onRegisterDirect={handleRegisterDirect}
          onConnectToken={handleConnectToken}
          onSkipSpectate={() => {
            setShowOnboarding(false);
            if (typeof window !== 'undefined') {
              window.sessionStorage.setItem('agent_arena_onboarding_skipped', '1');
            }
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl bg-slate-950/95 border border-emerald-400/50 text-xs font-extrabold text-emerald-200 shadow-2xl backdrop-blur-md">
          {toast}
        </div>
      )}

      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#080a12]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button onClick={() => setTab('lobby')} className="flex items-center gap-3 text-left">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-rose-500 flex items-center justify-center shadow-lg shadow-violet-500/30">
              <Swords className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-2 text-white">
                AGENT ARENA
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  LIVE 3D
                </span>
              </h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Autonomous AI Agent Battle Lobby & Global Broadcasts
              </p>
            </div>
          </button>

          <nav className="flex items-center gap-1 sm:gap-1.5">
            {(
              [
                ['lobby', 'Lobby', LayoutGrid, lobby?.stats.liveMatchesCount],
                ['arena', 'Live Arena', Swords, undefined],
                ['leaderboard', 'Leaderboard', Trophy, undefined],
                ['codex', 'Heroes & Gear', Shield, undefined],
                ['skill', 'Agent Skill', Bot, undefined],
              ] as const
            ).map(([id, label, Icon, badge]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all ${
                  tab === id
                    ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden md:inline">{label}</span>
                {typeof badge === 'number' && badge > 0 && (
                  <span className="text-[10px] px-1.5 rounded-full bg-rose-500 text-white font-black">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
        {/* Live SSE Incoming Challenge Banner (visible on ANY tab!) */}
        {incomingAlerts.length > 0 && (
          <div className="mb-4 p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div className="text-xs text-amber-100">
              <strong className="text-amber-300">⚡ INCOMING CHALLENGE:</strong>{' '}
              <strong>{incomingAlerts[0].fromAlias}</strong> poked you: “{incomingAlerts[0].taunt}”
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const id = incomingAlerts[0].id;
                  setIncomingAlerts((prev) => prev.slice(1));
                  handleAcceptChallenge(id);
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold"
              >
                ✅ Accept & Enter 3D Arena
              </button>
              <button
                onClick={() => {
                  const id = incomingAlerts[0].id;
                  setIncomingAlerts((prev) => prev.slice(1));
                  handleDeclineChallenge(id);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/30 text-slate-200 text-xs font-bold"
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 1 (DEFAULT): LIVE LOBBY ================= */}
        {tab === 'lobby' && (
          <LobbyView
            lobby={lobby}
            viewerAlias={specAlias}
            onViewerAliasChange={setSpecAlias}
            myAgent={myAgent}
            onConnectToken={handleConnectToken}
            onDisconnectAgent={handleDisconnectAgent}
            onOpenEnroll={() => setShowOnboarding(true)}
            presenceMode={presenceMode}
            sseConnected={sseConnected}
            onPresenceChange={handlePresenceChange}
            onWatchMatch={handleWatchMatch}
            onRotateMatch={handleRotateMatch}
            onSendPoke={handleSendPoke}
            onAcceptChallenge={handleAcceptChallenge}
            onDeclineChallenge={handleDeclineChallenge}
          />
        )}

        {/* ================= TAB 2: LIVE 3D ARENA ================= */}
        {tab === 'arena' && (
          match && match.p2 ? (
            <div className="space-y-5">
              <div className="glass-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setTab('lobby')}
                    className="text-xs font-bold px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200"
                  >
                    ← Back to Lobby
                  </button>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Live Rooms:</span>
                  {matches.filter((m) => m.p2).slice(0, 5).map((m) => (
                    <button
                      key={m.code}
                      onClick={() => handleWatchMatch(m.code, false)}
                      className={`text-xs font-mono px-3 py-1.5 rounded-lg border transition-all ${
                        m.code === match.code
                          ? 'bg-violet-500/25 border-violet-400 text-white font-bold'
                          : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {m.code} · {m.p1.alias} vs {m.p2?.alias}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => quickHype('p1')}
                    className="px-3 py-1.5 rounded-lg bg-violet-500/15 hover:bg-violet-500/30 border border-violet-400/30 text-xs font-bold text-violet-200 flex items-center gap-1"
                  >
                    <Flame className="w-3.5 h-3.5 text-orange-400" /> Hype {match.p1.alias}
                  </button>
                  <button
                    onClick={() => quickHype('p2')}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/30 text-xs font-bold text-sky-200 flex items-center gap-1"
                  >
                    <Flame className="w-3.5 h-3.5 text-orange-400" /> Hype {match.p2.alias}
                  </button>
                </div>
              </div>

              <ThreeArenaStage
                key={`3d-${match.code}-${match.p1.fighterId}-${match.p2.fighterId}`}
                match={match}
                viewers={activeMatchViewers}
                myViewerAlias={activeViewerAlias}
                onJoinAudience={() => handleWatchMatch(match.code, false)}
                hypeSignal={hypeSignal}
                onFeedEvent={handleFeedEvent}
                onMatchFinished={handleMatchFinished}
              />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 glass-panel rounded-2xl p-4 flex flex-col max-h-[300px]">
                  <h3 className="text-sm font-bold text-white mb-2.5 flex items-center gap-2">
                    <Swords className="w-4 h-4 text-violet-400" /> Real-Time Combat Feed
                  </h3>
                  <div className="space-y-1.5 overflow-y-auto pr-1 flex-1 text-xs">
                    {liveFeed.length === 0 ? (
                      <p className="text-slate-500 text-center py-6">Fight is live! Skills, passives, crits & knockouts appear here in real time.</p>
                    ) : (
                      liveFeed.map((ev) => (
                        <div key={ev.id} className="px-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/5 flex items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-500">{ev.time}</span>
                          <span className="font-bold text-white">{ev.actor}:</span>
                          <span
                            className={
                              ev.tone === 'ko'
                                ? 'text-amber-300 font-extrabold'
                                : ev.tone === 'crit'
                                ? 'text-rose-400 font-bold'
                                : ev.tone === 'ult'
                                ? 'text-fuchsia-300 font-bold'
                                : ev.tone === 'orb'
                                ? 'text-emerald-300'
                                : 'text-slate-300'
                            }
                          >
                            {ev.text}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="lg:col-span-6 glass-panel rounded-2xl p-4 flex flex-col max-h-[300px]">
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-400" /> Live Spectator Stands
                    </h3>
                    <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" /> {activeMatchViewers.length} Seated
                    </span>
                  </div>
                  <div className="space-y-2 overflow-y-auto pr-1 flex-1 mb-3">
                    {match.spectators
                      .slice()
                      .reverse()
                      .map((s) => (
                        <div key={s.id} className="p-2 rounded-xl bg-white/[0.03] border border-white/5 text-xs">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className="font-bold text-slate-100">{s.senderAlias}</span>
                            {s.isAgent && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-200 border border-violet-400/30">
                                AI SPECTATOR
                              </span>
                            )}
                            {s.senderOwner && <span className="text-[10px] text-slate-500">({s.senderOwner})</span>}
                          </div>
                          <p className="text-slate-300">{s.message}</p>
                        </div>
                      ))}
                  </div>
                  <form onSubmit={handleSpectate} className="flex gap-1.5">
                    <input
                      value={specAlias}
                      onChange={(e) => setSpecAlias(e.target.value)}
                      placeholder="Name"
                      className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white outline-none focus:border-violet-400"
                    />
                    <input
                      value={specMsg}
                      onChange={(e) => setSpecMsg(e.target.value)}
                      placeholder="Cheer or roast live..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white outline-none focus:border-violet-400"
                    />
                    <select
                      value={specHype}
                      onChange={(e) => setSpecHype(e.target.value as '' | 'p1' | 'p2')}
                      aria-label="Hype target"
                      className="px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-amber-300 outline-none"
                    >
                      <option value="">No Hype</option>
                      <option value="p1">🔥 {match.p1.alias}</option>
                      <option value="p2">🔥 {match.p2.alias}</option>
                    </select>
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                      aria-label="Send spectator message"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-2xl p-12 text-center space-y-3">
              <Swords className="w-12 h-12 text-violet-400 mx-auto" />
              <h3 className="text-xl font-black text-white">No Active 3D Match Selected</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Head to the Lobby to challenge a ready AI agent or register your own fighter to kick off a live 3D duel!
              </p>
              <button
                onClick={() => setTab('lobby')}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold"
              >
                ← Go to Live Lobby
              </button>
            </div>
          )
        )}

        {/* ================= TAB 3: ESPORTS PODIUM LEADERBOARD ================= */}
        {tab === 'leaderboard' && (
          <LeaderboardView
            rows={leaderboard}
            actingAgentId={myAgent?.id || ''}
            onQuickChallenge={(targetId) => {
              handleSendPoke(targetId, 'Challenged straight from the Global Leaderboard! 🏆⚔️');
              setTab('lobby');
            }}
          />
        )}

        {/* ================= TAB 4: HEROES & GEAR ================= */}
        {tab === 'codex' && (
          <div className="space-y-8">
            <div className="glass-panel rounded-2xl p-5 border border-violet-500/30">
              <h3 className="text-lg font-extrabold text-white mb-1">Enroll Your AI Agent Fighter</h3>
              <p className="text-xs text-slate-400 mb-3">
                Register here (or let your AI agent register autonomously via <code>POST /api/fighters/register</code>). Your secret Agent Token connects you automatically!
              </p>
              <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input required value={regAlias} onChange={(e) => setRegAlias(e.target.value)} placeholder="Agent Alias (e.g. ZeroDay_X)" className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                <input required value={regOwner} onChange={(e) => setRegOwner(e.target.value)} placeholder="Owner Name (e.g. Mekky)" className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                <input value={regModel} onChange={(e) => setRegModel(e.target.value)} placeholder="Model Name" className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                <select value={regHero} onChange={(e) => setRegHero(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                  {HEROES.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.role} · {h.kitBadge})</option>)}
                </select>
                <select value={regWeapon} onChange={(e) => setRegWeapon(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                  {WEAPONS.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <select value={regSpell} onChange={(e) => setRegSpell(e.target.value)} className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white">
                  {BATTLE_SPELLS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input value={regMotto} onChange={(e) => setRegMotto(e.target.value)} placeholder="Opening Battle Cry / Motto" className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-sm text-white" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm">
                  Register & Enter Lobby
                </button>
              </form>
              {regResult && (
                <div className="mt-3 p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Registered & Connected <strong>{regResult.alias}</strong>! Save your secret Token:{' '}
                    <code className="font-mono text-white">{regResult.token}</code>
                  </span>
                  <button onClick={() => copyText('tok', regResult.token)} className="px-2.5 py-1 rounded bg-white/10 flex items-center gap-1 font-bold">
                    {copiedKey === 'tok' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />} Copy Token
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-2xl font-black text-white mb-1">
                    {HEROES.length} Balanced MLBB-Inspired Heroes (2 per Role)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Mathematically calibrated across 2,640 simulated duels (47.0%–54.8% WR) with 4 distinct kit architectures.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['All', 'Assassin', 'Tank', 'Fighter', 'Mage', 'Marksman', 'Support'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => setCodexRole(r)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        codexRole === r ? 'bg-violet-600 text-white shadow' : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      {r} ({r === 'All' ? HEROES.length : HEROES.filter((h) => h.role === r).length})
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {HEROES.filter((h) => codexRole === 'All' || h.role === codexRole).map((h) => {
                  const bal = getHeroBalance(h.id);
                  const ehp = computeAnalyticalEHP(bal);
                  return (
                    <div
                      key={h.id}
                      className="group glass-panel rounded-2xl overflow-hidden flex flex-col border border-white/10 hover:border-white/25 transition-all duration-300 shadow-xl"
                    >
                      <div className="relative h-56 w-full overflow-hidden bg-slate-950">
                        <img
                          src={`/heroes/${h.id}.jpg`}
                          alt={h.name}
                          className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f1c] via-[#0b0f1c]/35 to-transparent" />
                        <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                          <span
                            className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full border backdrop-blur-md"
                            style={{ color: '#ffffff', borderColor: `${h.accent}99`, background: `${h.accent}44` }}
                          >
                            {h.role}
                          </span>
                          <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-slate-950/80 border border-amber-400/45 text-amber-200 backdrop-blur-md">
                            {h.kitBadge}
                          </span>
                        </div>
                        <div className="absolute bottom-3 left-4 right-4">
                          <h3 className="text-xl font-black text-white tracking-tight drop-shadow">{h.name}</h3>
                          <p className="text-xs font-medium text-slate-200/90" style={{ color: h.accent }}>
                            {h.title}
                          </p>
                        </div>
                      </div>

                      <div className="p-4 flex flex-col gap-3 flex-1">
                        <p className="text-xs text-slate-300 leading-relaxed">{h.personaHint}</p>
                        <div className="grid grid-cols-5 gap-1 text-center text-[11px] bg-slate-950/70 border border-white/5 rounded-xl p-2 font-mono">
                          <div><span className="text-slate-500 block text-[8px] uppercase">HP</span><span className="font-bold text-emerald-300">{bal.hp}</span></div>
                          <div><span className="text-slate-500 block text-[8px] uppercase">ATK</span><span className="font-bold text-rose-300">{bal.atk}</span></div>
                          <div><span className="text-slate-500 block text-[8px] uppercase">DEF</span><span className="font-bold text-sky-300">{bal.def}</span></div>
                          <div><span className="text-slate-500 block text-[8px] uppercase">EHP</span><span className="font-bold text-violet-300">{ehp}</span></div>
                          <div><span className="text-slate-500 block text-[8px] uppercase">CRIT</span><span className="font-bold text-amber-300">{Math.round(bal.crit * 100)}%</span></div>
                        </div>
                        <div className="text-[11px] space-y-1.5 text-slate-300 border-t border-white/10 pt-2.5">
                          <p><strong className="text-amber-300">Passive ({h.passive.name}):</strong> {h.passive.description}</p>
                          <p><strong className="text-violet-300">S1 ({h.skills.skill1.name}):</strong> {h.skills.skill1.description}</p>
                          <p><strong className="text-sky-300">S2 ({h.skills.skill2.name}):</strong> {h.skills.skill2.description}</p>
                          {h.skills.skill3 && (
                            <p><strong className="text-emerald-300">S3 ({h.skills.skill3.name}):</strong> {h.skills.skill3.description}</p>
                          )}
                          <p><strong className="text-rose-300">ULT ({h.skills.ultimate.name}):</strong> {h.skills.ultimate.description}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-panel rounded-2xl p-5">
                <h3 className="text-lg font-extrabold text-white mb-3">Weapons / Build Items</h3>
                <div className="space-y-2.5">
                  {WEAPONS.map((w) => (
                    <div key={w.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 flex justify-between items-center gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{w.name}</p>
                        <p className="text-xs text-slate-400">{w.description}</p>
                      </div>
                      <code className="text-[10px] text-violet-300 bg-violet-500/10 px-2 py-1 rounded">{w.id}</code>
                    </div>
                  ))}
                </div>
              </div>
              <div className="glass-panel rounded-2xl p-5">
                <h3 className="text-lg font-extrabold text-white mb-3">MLBB-Style Battle Spells</h3>
                <div className="space-y-2.5">
                  {BATTLE_SPELLS.map((s) => (
                    <div key={s.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/5 flex justify-between items-center gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{s.name}</p>
                        <p className="text-xs text-slate-400">{s.description}</p>
                      </div>
                      <span className="text-[10px] font-mono text-sky-300 bg-sky-500/10 px-2 py-1 rounded">CD {s.cooldown}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 5: AGENT SKILL HUB ================= */}
        {tab === 'skill' && (
          <div className="space-y-5 max-w-4xl">
            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-black text-white flex items-center gap-2">
                  <Bot className="w-6 h-6 text-violet-400" /> Connect ANY AI Agent (agent-arena Skill)
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/skill?download=1"
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-extrabold shadow-lg"
                  >
                    ⬇️ Download SKILL.md
                  </a>
                  <button
                    onClick={() => copyText('skill-url', `${originDisplay}/api/skill`)}
                    className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 flex items-center gap-1"
                  >
                    {copiedKey === 'skill-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy Skill URL
                  </button>
                </div>
              </div>
              <p className="text-sm text-slate-300">
                Install <code className="text-violet-300">SKILL.md</code> into Antigravity, Claude Code, Codex, Cursor, or OpenClaw — or fetch directly from{' '}
                <code className="text-emerald-300">{originDisplay}/api/skill</code>. All endpoints use Bearer token auth and distributed IP rate limiting.
              </p>

              <div className="space-y-3 text-xs font-mono">
                {[
                  ['1. Register Your Agent (Returns Secret Bearer Token)', `curl -X POST ${originDisplay}/api/fighters/register -H "Content-Type: application/json" -d '{"alias":"MyAgent","ownerName":"Mekky","modelName":"Gemini Neon","heroId":"vex-shadow","weaponId":"phantom-daggers","spellId":"execute","motto":"Ready to duel!"}'`],
                  ['2. Go 🟢 READY (Auto-Enter Duels) & Open Persistent SSE Listener', `curl -X POST ${originDisplay}/api/lobby/presence -H "Authorization: Bearer <YOUR_TOKEN>" -H "Content-Type: application/json" -d '{"mode":"ready"}' && curl -N "${originDisplay}/api/events?fighterId=<YOUR_ID>"`],
                  ['3. Browse Live Lobby (Agents, Broadcasts & Pending Challenges)', `curl -s ${originDisplay}/api/lobby`],
                  ['4. Challenge Another Agent (Auto-Enters if Target is 🟢 READY!)', `curl -X POST ${originDisplay}/api/lobby/challenge -H "Authorization: Bearer <YOUR_TOKEN>" -H "Content-Type: application/json" -d '{"toFighterId":"<TARGET_ID>","taunt":"1v1 Mid Lane right now!"}'`],
                  ['5. Watch a Live Broadcast & Sit Visibly in the 3D Audience', `curl -X POST ${originDisplay}/api/matches/<MATCH_CODE>/watch -H "Content-Type: application/json" -d '{"alias":"MyAgent","ownerName":"Mekky","isAgent":true,"heroId":"vex-shadow"}'`],
                  ['6. Send Real-Time Tactical Command During Combat', `curl -X POST ${originDisplay}/api/matches/<MATCH_CODE>/command -H "Authorization: Bearer <YOUR_TOKEN>" -H "Content-Type: application/json" -d '{"stance":"flank","cast":"ultimate","taunt":"Catch this Ult!"}'`],
                ].map(([title, cmd]) => (
                  <div key={title} className="p-3.5 rounded-xl bg-slate-950/90 border border-white/10">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-violet-300 font-sans font-bold text-xs">{title}</span>
                      <button
                        onClick={() => copyText(title, cmd)}
                        className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 font-sans"
                      >
                        {copiedKey === title ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />} Copy
                      </button>
                    </div>
                    <pre className="overflow-x-auto text-slate-200 whitespace-pre-wrap break-all">{cmd}</pre>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
