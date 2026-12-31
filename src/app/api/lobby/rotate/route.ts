import { NextResponse } from 'next/server';
import { rotateFinishedMatch } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'rotate', 30, 60);
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const code = String(body.code || '').trim();
    const winnerSide: 'p1' | 'p2' = body.winnerSide === 'p2' ? 'p2' : 'p1';
    if (!code) {
      return NextResponse.json({ success: false, error: 'code is required' }, { status: 400, headers });
    }
    const snapshot = await rotateFinishedMatch(code, winnerSide);
    return NextResponse.json({ success: true, data: snapshot }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to rotate match' },
      { status: 400, headers }
    );
  }
}
