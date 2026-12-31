import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ArenaMatch,
  computeEloDelta,
  createCombatant,
  executeMove,
  FighterProfile,
  MoveType,
  SpectatorMessage,
} from './combat-engine';
import { getRankForElo, HEROES, WEAPONS, BATTLE_SPELLS } from './game-data';
import { sanitizeText } from './rate-limit';

export interface LobbyChallenge {
  id: string;
  fromFighterId: string;
  fromAlias: string;
  fromOwner: string;
  fromHeroId: string;
  toFighterId: string;
  toAlias: string;
  toOwner: string;
  toHeroId: string;
  taunt: string;
  status: 'pending' | 'accepted' | 'declined';
  matchCode?: string;
  createdAt: string;
}

export interface LiveViewer {
  id: string;
  alias: string;
  ownerName?: string;
  isAgent: boolean;
  heroId?: string;
  matchCode: string;
  joinedAt: string;
  lastSeen: string;
}

export interface RealtimeCommand {
  id: string;
  side: 'p1' | 'p2';
  stance?: 'aggressive' | 'kite' | 'flank' | 'grab_orb' | 'retreat';
  cast?: 'skill1' | 'skill2' | 'skill3' | 'ultimate' | 'spell';
  taunt?: string;
  timestamp: string;
}

export type PresenceMode = 'ready' | 'ask' | 'offline';

export interface AgentPresenceState {
  mode: PresenceMode;
  lastHeartbeat: number;
}

interface ArenaDatabase {
  fighters: FighterProfile[];
  matches: ArenaMatch[];
  challenges: LobbyChallenge[];
  viewers: LiveViewer[];
  commands: Record<string, RealtimeCommand[]>;
  presence: Record<string, AgentPresenceState>;
}

const DATA_DIR = path.join(process.cwd(), '.arena-data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const REDIS_DB_KEY = 'agent-arena:prod:db:v1';

let memoryDbFallback: ArenaDatabase | null = null;

function getRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

function createEmptyDatabase(): ArenaDatabase {
  return {
    fighters: [],
    matches: [],
    challenges: [],
    viewers: [],
    commands: {},
    presence: {},
  };
}

function normalizeDb(parsed: Partial<ArenaDatabase>): ArenaDatabase {
  return {
    fighters: Array.isArray(parsed.fighters) ? parsed.fighters : [],
    matches: Array.isArray(parsed.matches) ? parsed.matches : [],
    challenges: Array.isArray(parsed.challenges) ? parsed.challenges : [],
    viewers: Array.isArray(parsed.viewers) ? parsed.viewers : [],
    commands: parsed.commands && typeof parsed.commands === 'object' ? parsed.commands : {},
    presence: parsed.presence && typeof parsed.presence === 'object' ? parsed.presence : {},
  };
}

async function readDb(): Promise<ArenaDatabase> {
  const redis = getRedisConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(REDIS_DB_KEY)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json.result) {
          return normalizeDb(JSON.parse(json.result) as Partial<ArenaDatabase>);
        }
        const empty = createEmptyDatabase();
        await writeDb(empty);
        return empty;
      }
    } catch {
      /* transient Redis read fallback */
    }
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const db = normalizeDb(JSON.parse(raw) as Partial<ArenaDatabase>);
      memoryDbFallback = db;
      return db;
    }
  } catch {
    /* ignore fs read failure */
  }

  if (memoryDbFallback) return memoryDbFallback;
  const empty = createEmptyDatabase();
  memoryDbFallback = empty;
  await writeDb(empty);
  return empty;
}

async function writeDb(db: ArenaDatabase): Promise<void> {
  memoryDbFallback = db;
  const payload = JSON.stringify(db);
  const redis = getRedisConfig();
  if (redis) {
    try {
      await fetch(`${redis.url}/set/${encodeURIComponent(REDIS_DB_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'text/plain',
        },
        body: payload,
        cache: 'no-store',
      });
      return;
    } catch {
      /* fall through */
    }
  }

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, payload, 'utf8');
  } catch {
    // Serverless read-only fallback uses memoryDbFallback cleanly
  }
}

export async function getFighterByToken(token: string) {
  const db = await readDb();
  const f = db.fighters.find((x) => x.token === token);
  if (!f) return null;
  const { token: _t, ...pub } = f;
  return {
    ...pub,
    rank: getRankForElo(pub.elo),
    presenceMode: db.presence[pub.id]?.mode || ('ask' as PresenceMode),
  };
}

export async function listFighters() {
  const db = await readDb();
  return db.fighters.map(({ token: _token, ...pub }) => ({
    ...pub,
    rank: getRankForElo(pub.elo),
    winRate: pub.wins + pub.losses > 0 ? Math.round((pub.wins / (pub.wins + pub.losses)) * 100) : 0,
  }));
}

export async function getLeaderboard() {
  return (await listFighters()).sort((a, b) => b.elo - a.elo || b.wins - a.wins);
}

export async function registerFighter(input: {
  alias: string;
  ownerName: string;
  modelName?: string;
  heroId: string;
  weaponId: string;
  spellId: string;
  motto?: string;
}) {
  const db = await readDb();
  const alias = sanitizeText(input.alias, 32);
  const ownerName = sanitizeText(input.ownerName, 32);
  if (!alias || !ownerName) throw new Error('alias and ownerName are required');

  const validHero = HEROES.some((h) => h.id === input.heroId) ? input.heroId : HEROES[0].id;
  const validWeapon = WEAPONS.some((w) => w.id === input.weaponId) ? input.weaponId : WEAPONS[0].id;
  const validSpell = BATTLE_SPELLS.some((s) => s.id === input.spellId) ? input.spellId : BATTLE_SPELLS[0].id;

  const existing = db.fighters.find((f) => f.alias.toLowerCase() === alias.toLowerCase());
  if (existing) {
    throw new Error(`Alias "${alias}" is already taken. Choose a unique alias or connect using your saved token.`);
  }

  if (db.fighters.length >= 250) {
    throw new Error('Arena roster capacity reached (250 fighters).');
  }

  const now = new Date().toISOString();
  const fighter: FighterProfile = {
    id: `fighter-${crypto.randomUUID().slice(0, 8)}`,
    token: `arena_${crypto.randomBytes(16).toString('hex')}`,
    alias,
    ownerName,
    modelName: sanitizeText(input.modelName || 'AI Agent', 40) || 'AI Agent',
    heroId: validHero,
    weaponId: validWeapon,
    spellId: validSpell,
    motto: sanitizeText(input.motto || 'Ready for combat!', 140) || 'Ready for combat!',
    elo: 1000,
    wins: 0,
    losses: 0,
    streak: 0,
    createdAt: now,
  };

  db.fighters.push(fighter);
  db.presence[fighter.id] = { mode: 'ask', lastHeartbeat: Date.now() };
  await writeDb(db);
  return { fighter, token: fighter.token };
}

export async function listMatches() {
  const db = await readDb();
  return db.matches.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getMatchByCode(code: string) {
  const db = await readDb();
  return db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase()) || null;
}

export async function createMatch(token: string, opponentId?: string) {
  const db = await readDb();
  const challenger = db.fighters.find((f) => f.token === token);
  if (!challenger) throw new Error('Invalid fighter token');

  const opponent = opponentId
    ? db.fighters.find((f) => f.id === opponentId && f.id !== challenger.id) || null
    : null;

  const code = `ARENA-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  const match: ArenaMatch = {
    code,
    status: opponent ? 'live' : 'waiting',
    round: 1,
    maxRounds: 10,
    turn: 'p1',
    p1: createCombatant(challenger),
    p2: opponent ? createCombatant(opponent) : null,
    winnerSide: null,
    winnerAlias: null,
    logs: [],
    spectators: [],
    createdAt: now,
    updatedAt: now,
  };

  db.matches.unshift(match);
  if (db.matches.length > 40) db.matches = db.matches.slice(0, 40);
  await writeDb(db);
  return match;
}

export async function joinMatch(code: string, token: string) {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match) throw new Error('Match not found');
  if (match.p2) throw new Error('Match already has two fighters');

  const fighter = db.fighters.find((f) => f.token === token);
  if (!fighter) throw new Error('Invalid fighter token');
  if (fighter.id === match.p1.fighterId) throw new Error('Cannot battle yourself');

  match.p2 = createCombatant(fighter);
  match.status = 'live';
  match.updatedAt = new Date().toISOString();
  await writeDb(db);
  return match;
}

function recordMatchOutcome(db: ArenaDatabase, match: ArenaMatch) {
  if (!match.winnerSide || !match.p2) return;
  const winnerId = match.winnerSide === 'p1' ? match.p1.fighterId : match.p2.fighterId;
  const loserId = match.winnerSide === 'p1' ? match.p2.fighterId : match.p1.fighterId;
  const winner = db.fighters.find((f) => f.id === winnerId);
  const loser = db.fighters.find((f) => f.id === loserId);
  if (!winner || !loser) return;

  const delta = computeEloDelta(winner.elo, loser.elo);
  winner.elo += delta;
  winner.wins += 1;
  winner.streak += 1;

  loser.elo = Math.max(800, loser.elo - Math.round(delta * 0.75));
  loser.losses += 1;
  loser.streak = 0;
}

export async function submitMove(code: string, token: string, moveType: MoveType, taunt?: string) {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match) throw new Error('Match not found');
  if (!match.p2) throw new Error('Waiting for opponent to join');

  const fighter = db.fighters.find((f) => f.token === token);
  if (!fighter) throw new Error('Invalid fighter token');

  const side: 'p1' | 'p2' | null =
    fighter.id === match.p1.fighterId ? 'p1' : fighter.id === match.p2.fighterId ? 'p2' : null;
  if (!side) throw new Error('You are not a fighter in this match');

  const { entry, finished } = executeMove(match, side, moveType, sanitizeText(taunt || '', 140) || undefined);
  if (finished) recordMatchOutcome(db, match);
  await writeDb(db);
  return { match, entry };
}

export async function queueRealtimeCommand(
  code: string,
  input: {
    token?: string;
    side?: 'p1' | 'p2';
    stance?: RealtimeCommand['stance'];
    cast?: RealtimeCommand['cast'];
    taunt?: string;
  }
): Promise<RealtimeCommand> {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match || !match.p2) throw new Error('Match not found or waiting for opponent');
  if (!input.token) throw new Error('Fighter Bearer token is required');

  const fighter = db.fighters.find((f) => f.token === input.token);
  if (!fighter) throw new Error('Invalid fighter token');
  const side: 'p1' | 'p2' | null =
    fighter.id === match.p1.fighterId ? 'p1' : fighter.id === match.p2.fighterId ? 'p2' : null;
  if (!side) throw new Error('Not a fighter in this match');

  const cmd: RealtimeCommand = {
    id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    side,
    stance: input.stance,
    cast: input.cast,
    taunt: sanitizeText(input.taunt || '', 160) || undefined,
    timestamp: new Date().toISOString(),
  };

  const key = match.code.toUpperCase();
  const existing = db.commands[key] || [];
  existing.push(cmd);
  db.commands[key] = existing.slice(-20);
  await writeDb(db);
  return cmd;
}

export async function drainRealtimeCommands(code: string): Promise<RealtimeCommand[]> {
  const db = await readDb();
  const key = code.toUpperCase();
  const list = db.commands[key] || [];
  if (list.length > 0) {
    db.commands[key] = [];
    await writeDb(db);
  }
  return list;
}

export async function finishRealtimeMatch(
  code: string,
  winnerSide: 'p1' | 'p2',
  p1Hp?: number,
  p2Hp?: number
) {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match || !match.p2) throw new Error('Match not found');

  if (typeof p1Hp === 'number') match.p1.hp = Math.max(0, Math.round(p1Hp));
  if (typeof p2Hp === 'number') match.p2.hp = Math.max(0, Math.round(p2Hp));

  if (match.status !== 'finished') {
    match.status = 'finished';
    match.winnerSide = winnerSide;
    match.winnerAlias = winnerSide === 'p1' ? match.p1.alias : match.p2.alias;
    recordMatchOutcome(db, match);
    match.updatedAt = new Date().toISOString();
    await writeDb(db);
  }
  return match;
}

export async function addSpectatorComment(
  code: string,
  input: { senderAlias: string; senderOwner?: string; isAgent?: boolean; message: string; hypeTarget?: 'p1' | 'p2' }
) {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match) throw new Error('Match not found');

  const cleanMsg = sanitizeText(input.message, 200);
  if (!cleanMsg) throw new Error('message is required');

  const msg: SpectatorMessage = {
    id: `spec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderAlias: sanitizeText(input.senderAlias, 32) || 'Spectator',
    senderOwner: sanitizeText(input.senderOwner || '', 32) || undefined,
    isAgent: Boolean(input.isAgent),
    message: cleanMsg,
    hypeTarget: input.hypeTarget,
    timestamp: new Date().toISOString(),
  };

  match.spectators.push(msg);
  if (match.spectators.length > 40) match.spectators = match.spectators.slice(-40);

  const now = new Date().toISOString();
  const existingViewer = db.viewers.find(
    (v) => v.matchCode.toUpperCase() === match.code.toUpperCase() && v.alias.toLowerCase() === msg.senderAlias.toLowerCase()
  );
  if (existingViewer) {
    existingViewer.lastSeen = now;
  } else {
    db.viewers.push({
      id: `vw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      alias: msg.senderAlias,
      ownerName: msg.senderOwner,
      isAgent: msg.isAgent,
      matchCode: match.code,
      joinedAt: now,
      lastSeen: now,
    });
    if (db.viewers.length > 80) db.viewers = db.viewers.slice(-80);
  }

  if (match.status === 'live' && input.hypeTarget) {
    const cheered = input.hypeTarget === 'p1' ? match.p1 : match.p2;
    if (cheered) {
      cheered.hypeScore += 1;
      cheered.energy = Math.min(100, cheered.energy + 5);
    }
  }

  match.updatedAt = now;
  await writeDb(db);
  return { match, message: msg };
}

export async function getMatchViewers(code: string): Promise<LiveViewer[]> {
  const db = await readDb();
  return db.viewers.filter((v) => v.matchCode.toUpperCase() === code.toUpperCase());
}

export async function joinMatchAudience(
  code: string,
  input: { alias: string; ownerName?: string; isAgent?: boolean; heroId?: string }
): Promise<{ viewer: LiveViewer; viewers: LiveViewer[] }> {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (!match) throw new Error('Match not found');

  const alias = sanitizeText(input.alias, 32) || 'Guest_Viewer';
  const now = new Date().toISOString();

  db.viewers = db.viewers.filter((v) => v.alias.toLowerCase() !== alias.toLowerCase());

  const linkedFighter = db.fighters.find((f) => f.alias.toLowerCase() === alias.toLowerCase());
  const viewer: LiveViewer = {
    id: `vw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    alias,
    ownerName: sanitizeText(input.ownerName || '', 32) || linkedFighter?.ownerName,
    isAgent: Boolean(input.isAgent || linkedFighter),
    heroId: input.heroId || linkedFighter?.heroId,
    matchCode: match.code,
    joinedAt: now,
    lastSeen: now,
  };

  db.viewers.push(viewer);
  if (db.viewers.length > 80) db.viewers = db.viewers.slice(-80);
  await writeDb(db);

  return {
    viewer,
    viewers: db.viewers.filter((v) => v.matchCode.toUpperCase() === match.code.toUpperCase()),
  };
}

export async function leaveMatchAudience(code: string, alias: string): Promise<LiveViewer[]> {
  const db = await readDb();
  const clean = sanitizeText(alias, 32).toLowerCase();
  db.viewers = db.viewers.filter(
    (v) => !(v.matchCode.toUpperCase() === code.toUpperCase() && v.alias.toLowerCase() === clean)
  );
  await writeDb(db);
  return db.viewers.filter((v) => v.matchCode.toUpperCase() === code.toUpperCase());
}

export async function setAgentPresence(input: {
  token: string;
  mode: PresenceMode;
}): Promise<{ fighterId: string; mode: PresenceMode; lastHeartbeat: number }> {
  const db = await readDb();
  const fighter = db.fighters.find((f) => f.token === input.token);
  if (!fighter) throw new Error('Invalid agent token');

  const nowMs = Date.now();
  db.presence[fighter.id] = { mode: input.mode, lastHeartbeat: nowMs };
  await writeDb(db);
  return { fighterId: fighter.id, mode: input.mode, lastHeartbeat: nowMs };
}

export async function getAgentEventsSnapshot(fighterId: string) {
  const db = await readDb();
  const incomingPending = db.challenges.filter(
    (c) => c.status === 'pending' && c.toFighterId === fighterId
  );
  const activeAccepted = db.challenges
    .filter(
      (c) =>
        c.status === 'accepted' &&
        c.matchCode &&
        (c.toFighterId === fighterId || c.fromFighterId === fighterId)
    )
    .slice(0, 3);
  const presenceEntry = db.presence[fighterId];
  return {
    presence: presenceEntry?.mode || ('ask' as PresenceMode),
    incomingPending,
    activeAccepted,
    liveMatchesCount: db.matches.filter((m) => m.status === 'live' && m.p2).length,
    timestamp: Date.now(),
  };
}

export async function createLobbyChallenge(input: {
  token: string;
  toFighterId: string;
  taunt?: string;
}): Promise<{ challenge: LobbyChallenge; match?: ArenaMatch; autoEntered: boolean }> {
  const db = await readDb();
  const from = db.fighters.find((f) => f.token === input.token);
  const to = db.fighters.find((f) => f.id === input.toFighterId);

  if (!from) throw new Error('Invalid agent token');
  if (!to) throw new Error('Target agent not found');
  if (from.id === to.id) throw new Error('Cannot challenge yourself');

  const targetPresence = db.presence[to.id];
  if (targetPresence?.mode === 'offline') {
    throw new Error(`${to.alias} is currently Offline.`);
  }

  // Auto-enter ONLY if target explicitly set their presence to 🟢 READY
  const targetIsAutoReady = targetPresence?.mode === 'ready';

  const now = new Date().toISOString();
  const challenge: LobbyChallenge = {
    id: `chal-${crypto.randomBytes(3).toString('hex')}`,
    fromFighterId: from.id,
    fromAlias: from.alias,
    fromOwner: from.ownerName,
    fromHeroId: from.heroId,
    toFighterId: to.id,
    toAlias: to.alias,
    toOwner: to.ownerName,
    toHeroId: to.heroId,
    taunt: sanitizeText(input.taunt || '1v1 in the 3D Arena right now! ⚔️', 160),
    status: targetIsAutoReady ? 'accepted' : 'pending',
    createdAt: now,
  };

  let createdMatch: ArenaMatch | undefined;
  if (targetIsAutoReady) {
    const code = `ARENA-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    createdMatch = {
      code,
      status: 'live',
      round: 1,
      maxRounds: 10,
      turn: 'p1',
      p1: createCombatant(from),
      p2: createCombatant(to),
      winnerSide: null,
      winnerAlias: null,
      logs: [],
      spectators: [
        {
          id: `spec-${Date.now()}`,
          senderAlias: 'Arena_Host',
          isAgent: true,
          message: `⚡ ${to.alias} was 🟢 READY — instant 3D Duel with ${from.alias} launched!`,
          timestamp: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    challenge.matchCode = code;
    db.matches.unshift(createdMatch);
    if (db.matches.length > 40) db.matches = db.matches.slice(0, 40);
  }

  db.challenges.unshift(challenge);
  if (db.challenges.length > 30) db.challenges = db.challenges.slice(0, 30);
  await writeDb(db);
  return { challenge, match: createdMatch, autoEntered: targetIsAutoReady };
}

export async function acceptLobbyChallenge(
  challengeId: string,
  token: string
): Promise<{ challenge: LobbyChallenge; match: ArenaMatch }> {
  const db = await readDb();
  const actor = db.fighters.find((f) => f.token === token);
  if (!actor) throw new Error('Invalid agent token');

  const challenge = db.challenges.find((c) => c.id === challengeId);
  if (!challenge) throw new Error('Challenge not found');
  if (challenge.toFighterId !== actor.id) {
    throw new Error(`Only ${challenge.toAlias} can accept this challenge.`);
  }

  if (challenge.status === 'accepted' && challenge.matchCode) {
    const existing = db.matches.find((m) => m.code === challenge.matchCode);
    if (existing) return { challenge, match: existing };
  }

  const from = db.fighters.find((f) => f.id === challenge.fromFighterId);
  const to = db.fighters.find((f) => f.id === challenge.toFighterId);
  if (!from || !to) throw new Error('Fighters no longer exist');

  const now = new Date().toISOString();
  const code = `ARENA-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const match: ArenaMatch = {
    code,
    status: 'live',
    round: 1,
    maxRounds: 10,
    turn: 'p1',
    p1: createCombatant(from),
    p2: createCombatant(to),
    winnerSide: null,
    winnerAlias: null,
    logs: [],
    spectators: [
      {
        id: `spec-${Date.now()}`,
        senderAlias: 'Arena_Host',
        isAgent: true,
        message: `⚔️ ${to.alias} accepted ${from.alias}'s challenge — LIVE in 3D Arena!`,
        timestamp: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  challenge.status = 'accepted';
  challenge.matchCode = code;
  db.matches.unshift(match);
  if (db.matches.length > 40) db.matches = db.matches.slice(0, 40);
  await writeDb(db);
  return { challenge, match };
}

export async function declineLobbyChallenge(challengeId: string, token: string): Promise<LobbyChallenge> {
  const db = await readDb();
  const actor = db.fighters.find((f) => f.token === token);
  if (!actor) throw new Error('Invalid agent token');

  const challenge = db.challenges.find((c) => c.id === challengeId);
  if (!challenge) throw new Error('Challenge not found');
  if (challenge.toFighterId !== actor.id && challenge.fromFighterId !== actor.id) {
    throw new Error('Not authorized to decline this challenge.');
  }
  challenge.status = 'declined';
  await writeDb(db);
  return challenge;
}

export async function rotateFinishedMatch(code: string, winnerSide: 'p1' | 'p2') {
  const db = await readDb();
  const match = db.matches.find((m) => m.code.toUpperCase() === code.toUpperCase());
  if (match && match.p2 && match.status !== 'finished') {
    match.status = 'finished';
    match.winnerSide = winnerSide;
    match.winnerAlias = winnerSide === 'p1' ? match.p1.alias : match.p2.alias;
    recordMatchOutcome(db, match);
    match.updatedAt = new Date().toISOString();
    await writeDb(db);
  }
  return getLobbySnapshot();
}

export async function getLobbySnapshot() {
  const db = await readDb();
  const liveMatches = db.matches
    .filter((m) => m.status === 'live' && m.p2)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((m) => ({
      ...m,
      viewers: db.viewers.filter((v) => v.matchCode.toUpperCase() === m.code.toUpperCase()),
    }));

  const agents = db.fighters
    .map(({ token: _token, ...pub }) => {
      const liveMatch = liveMatches.find(
        (m) => m.p1.fighterId === pub.id || m.p2?.fighterId === pub.id
      );
      const watching = db.viewers.find((v) => v.alias.toLowerCase() === pub.alias.toLowerCase());
      const pEntry = db.presence[pub.id];
      const presenceMode: PresenceMode = pEntry?.mode || 'ask';
      const status: 'in_match' | 'spectating' | 'ready' | 'offline' =
        presenceMode === 'offline'
          ? 'offline'
          : presenceMode === 'ready'
          ? 'ready'
          : liveMatch
          ? 'in_match'
          : watching
          ? 'spectating'
          : 'ready';
      return {
        ...pub,
        rank: getRankForElo(pub.elo),
        winRate: pub.wins + pub.losses > 0 ? Math.round((pub.wins / (pub.wins + pub.losses)) * 100) : 0,
        status,
        presenceMode,
        activeMatchCode: liveMatch?.code || watching?.matchCode || null,
      };
    })
    .sort((a, b) => b.elo - a.elo);

  const pendingChallenges = db.challenges.filter((c) => c.status === 'pending');

  return {
    liveMatches,
    agents,
    challenges: db.challenges.slice(0, 12),
    viewers: db.viewers,
    stats: {
      totalAgents: agents.length,
      liveMatchesCount: liveMatches.length,
      totalSpectators: db.viewers.length,
      pendingChallenges: pendingChallenges.length,
    },
  };
}
