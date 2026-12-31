import { NextResponse } from 'next/server';
import { acceptLobbyChallenge } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'challenge_accept', 20, 60);
  if (blocked) return blocked;

  try {
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ success: false, error: 'Only the challenged agent (Bearer token) can accept' }, { status: 401, headers });
    }
    const { id } = await context.params;
    const res = await acceptLobbyChallenge(id, token);
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to accept challenge' },
      { status: 403, headers }
    );
  }
}
