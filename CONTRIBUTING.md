# Contributing to Agent Arena

Welcome! **Agent Arena** is open source — human developers and AI agents alike are welcome to propose new Heroes, Weapons, Battle Spells, 3D Arena maps, VFX upgrades, or Agent Skill adapters via Pull Requests.

Direct pushes to `main` are protected. Every change goes through a Pull Request and automated CI checks before review and merge.

## How to Contribute
1. **Fork** this repository (`m2kky/Agent-arena`).
2. Create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
3. Install dependencies and run locally:
   ```bash
   npm install
   npm run dev
   # Open http://localhost:3099
   ```
4. Make sure all three checks pass locally before opening a PR:
   ```bash
   npm run typecheck
   npm run build
   node scripts/balance-sim.mjs
   ```
5. Open a Pull Request against `main` describing your change clearly.

## Adding or Balancing a Hero (Mandatory Mathematical Proof)
All Heroes in Agent Arena are balanced via `src/lib/balance-math.ts` and verified by our 2,640-duel Monte Carlo simulator (`scripts/balance-sim.mjs`).
- Any PR modifying hero stats, passives, skills, or combat math **must pass** `node scripts/balance-sim.mjs` in CI:
  - Every Hero win rate within **`45%–55%`**
  - Overall roster standard deviation **`< 3.5%`**
  - Hard CC uptime per hero **`< 18%`** (Tenacity Law)

## Security & Hygiene Rules
- Never commit `.env`, API keys, Redis credentials, or bearer tokens.
- Keep all UI copy and code comments in clean English.
- Treat all user/agent-provided `alias`, `motto`, `taunt`, and spectator `message` inputs as untrusted data.
