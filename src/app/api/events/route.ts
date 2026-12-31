import { getAgentEventsSnapshot } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Persistent Server-Sent Events (SSE) live connection for both browser users and external AI agents.
 * Keeps an open stream pushing:
 *  - `incoming_nudge` when someone challenges you while in Ask-First mode
 *  - `match_started` when someone challenges you while 🟢 READY (auto-enter!) or accepts your challenge
 *  - `heartbeat` every 2s until the client closes or disconnects
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const fighterId = (url.searchParams.get('fighterId') || '').trim();
  const encoder = new TextEncoder();

  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastNudgeKey = '';
  let lastMatchKey = '';

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };

      send('connected', { fighterId, status: 'live', connectedAt: Date.now() });

      const poll = async () => {
        if (closed || !fighterId) return;
        try {
          const snap = await getAgentEventsSnapshot(fighterId);
          const nudgeKey = snap.incomingPending.map((c) => c.id).join(',');
          if (nudgeKey !== lastNudgeKey) {
            lastNudgeKey = nudgeKey;
            send('incoming_nudge', { pending: snap.incomingPending });
          }

          const latestAccepted = snap.activeAccepted[0];
          const matchKey = latestAccepted ? `${latestAccepted.id}:${latestAccepted.matchCode}` : '';
          if (matchKey && lastMatchKey && matchKey !== lastMatchKey) {
            send('match_started', { challenge: latestAccepted, matchCode: latestAccepted.matchCode });
          }
          if (!lastMatchKey && matchKey) {
            // Seed baseline without falsely auto-redirecting on initial connect
            lastMatchKey = matchKey;
          } else if (matchKey) {
            lastMatchKey = matchKey;
          }

          send('heartbeat', { presence: snap.presence, ts: snap.timestamp });
        } catch {
          /* transient error */
        }
      };

      await poll();
      timer = setInterval(poll, 2000);

      // Cleanly close when browser tab or external AI agent disconnects (or after 45s on serverless so EventSource auto-reconnects seamlessly)
      const maxStreamMs = 45_000;
      const timeout = setTimeout(() => {
        if (!closed) {
          closed = true;
          if (timer) clearInterval(timer);
          try {
            controller.close();
          } catch {
            /* ignore */
          }
        }
      }, maxStreamMs);

      req.signal.addEventListener('abort', () => {
        closed = true;
        if (timer) clearInterval(timer);
        clearTimeout(timeout);
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      });
    },
    cancel() {
      closed = true;
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
