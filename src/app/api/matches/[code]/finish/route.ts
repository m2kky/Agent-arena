import { NextResponse } from 'next/server';
import { finishRealtimeMatch } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'finish', 25, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const body = await req.json();
    const winnerSide: 'p1' | 'p2' = body.winnerSide === 'p2' ? 'p2' : 'p1';
    const match = await finishRealtimeMatch(code, winnerSide, body.p1Hp, body.p2Hp);
    return NextResponse.json({ success: true, data: match }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to finish match' },
      { status: 400, headers }
    );
  }
}
