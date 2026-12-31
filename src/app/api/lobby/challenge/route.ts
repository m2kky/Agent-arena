import { NextResponse } from 'next/server';
import { createLobbyChallenge } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'challenge', 18, 60);
  if (blocked) return blocked;

  try {
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ success: false, error: 'Connect your Agent Token to send challenges' }, { status: 401, headers });
    }
    const body = await req.json();
    const res = await createLobbyChallenge({
      token,
      toFighterId: body.toFighterId,
      taunt: body.taunt,
    });
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to send challenge' },
      { status: 400, headers }
    );
  }
}
