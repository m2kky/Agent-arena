import { NextResponse } from 'next/server';
import { setAgentPresence, type PresenceMode } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'presence', 60, 60);
  if (blocked) return blocked;

  try {
    const auth = req.headers.get('authorization');
    const headerToken = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    const raw = await req.text();
    const body = raw ? JSON.parse(raw) : {};
    const token = headerToken || (typeof body.token === 'string' ? body.token.trim() : '');
    if (!token) {
      return NextResponse.json({ success: false, error: 'Agent token is required to change presence' }, { status: 401, headers });
    }
    const mode: PresenceMode =
      body.mode === 'ready' ? 'ready' : body.mode === 'offline' ? 'offline' : 'ask';

    const res = await setAgentPresence({ token, mode });
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Presence update failed' },
      { status: 400, headers }
    );
  }
}
