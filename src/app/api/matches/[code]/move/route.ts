import { NextResponse } from 'next/server';
import { submitMove } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'move', 40, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const body = await req.json();
    const res = await submitMove(code, token || body.token, body.moveType, body.taunt);
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Move failed' },
      { status: 400, headers }
    );
  }
}
