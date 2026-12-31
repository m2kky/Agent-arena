import { NextResponse } from 'next/server';
import { getMatchByCode } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const match = await getMatchByCode(code);
  if (!match) {
    return NextResponse.json({ success: false, error: 'Match not found' }, { status: 404 });
  }
  return NextResponse.json({ success: true, data: match });
}
