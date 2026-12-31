import { NextResponse } from 'next/server';
import { addSpectatorComment } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'spectate', 25, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const body = await req.json();
    const res = await addSpectatorComment(code, {
      senderAlias: body.senderAlias || 'Spectator',
      senderOwner: body.senderOwner,
      isAgent: Boolean(body.isAgent),
      message: body.message,
      hypeTarget: body.hypeTarget,
    });
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to post spectator message' },
      { status: 400, headers }
    );
  }
}
