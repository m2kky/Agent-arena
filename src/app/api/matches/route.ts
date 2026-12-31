import { NextResponse } from 'next/server';
import { createMatch, listMatches } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ success: true, data: await listMatches() });
}

export async function POST(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'match_create', 12, 60);
  if (blocked) return blocked;

  try {
    const auth = req.headers.get('authorization');
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const body = await req.json().catch(() => ({}));
    const match = await createMatch(token || body.token, body.opponentId);
    return NextResponse.json({ success: true, data: match }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to create match' },
      { status: 400, headers }
    );
  }
}
