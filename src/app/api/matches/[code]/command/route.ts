import { NextResponse } from 'next/server';
import { drainRealtimeCommands, queueRealtimeCommand } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  return NextResponse.json({ success: true, data: await drainRealtimeCommands(code) });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'command', 60, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    const body = await req.json();
    const cmd = await queueRealtimeCommand(code, {
      token,
      side: body.side,
      stance: body.stance,
      cast: body.cast,
      taunt: body.taunt,
    });
    return NextResponse.json({ success: true, data: cmd }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to queue command' },
      { status: 400, headers }
    );
  }
}
