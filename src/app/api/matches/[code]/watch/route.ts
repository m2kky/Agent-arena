import { NextResponse } from 'next/server';
import { getMatchViewers, joinMatchAudience, leaveMatchAudience } from '@/lib/store';
import { enforceRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  return NextResponse.json({ success: true, data: await getMatchViewers(code) });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'watch', 35, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const body = await req.json();
    const res = await joinMatchAudience(code, {
      alias: body.alias || 'Guest_Viewer',
      ownerName: body.ownerName,
      isAgent: Boolean(body.isAgent),
      heroId: body.heroId,
    });
    return NextResponse.json({ success: true, data: res }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to join audience' },
      { status: 400, headers }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { blocked, headers } = await enforceRateLimit(req, 'watch', 35, 60);
  if (blocked) return blocked;

  try {
    const { code } = await context.params;
    const url = new URL(req.url);
    const alias = url.searchParams.get('alias') || '';
    const viewers = await leaveMatchAudience(code, alias);
    return NextResponse.json({ success: true, data: viewers }, { headers });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to leave audience' },
      { status: 400, headers }
    );
  }
}
