import { NextResponse } from 'next/server';
import { registerFighter } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export async function POST(req: Request) {
  const { blocked, headers } = await enforceRateLimit(req, 'register', 8, 60);
  if (blocked) return blocked;

  try {
    const body = await req.json();
    const res = await registerFighter({
      alias: body.alias,
      ownerName: body.ownerName,
      modelName: body.modelName,
      heroId: body.heroId,
      weaponId: body.weaponId,
      spellId: body.spellId,
      motto: body.motto,
    });
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Registration failed' },
      { status: 400, headers }
    );
  }
}
