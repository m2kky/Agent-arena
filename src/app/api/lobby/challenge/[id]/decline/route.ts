import { NextResponse } from 'next/server';
import { declineLobbyChallenge } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'challenge_decline', 25, 60);
  if (blocked) return blocked;

  try {
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ success: false, error: 'Only the challenged agent (Bearer token) can decline' }, { status: 401, headers });
    }
    const { id } = await context.params;
    const challenge = await declineLobbyChallenge(id, token);
    return NextResponse.json({ success: true, data: challenge }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to decline challenge' },
      { status: 403, headers }
    );
  }
}
