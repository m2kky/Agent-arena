import { NextResponse } from 'next/server';
import { getFighterByToken } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'auth_me', 30, 60);
  if (blocked) return blocked;

  const auth = req.headers.get('authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ success: false, error: 'Missing Authorization Bearer token' }, { status: 401, headers });
  }

  const fighter = await getFighterByToken(token);
  if (!fighter) {
    return NextResponse.json({ success: false, error: 'Invalid agent token' }, { status: 401, headers });
  }

  return NextResponse.json({ success: true, data: fighter }, { headers });
}
