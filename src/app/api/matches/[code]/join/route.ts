import { NextResponse } from 'next/server';
import { joinMatch } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'join', 15, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const body = await req.json().catch(() => ({}));
    const match = await joinMatch(code, token || body.token);
    return NextResponse.json({ success: true, data: match }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to join match' },
      { status: 400, headers }
    );
  }
}
