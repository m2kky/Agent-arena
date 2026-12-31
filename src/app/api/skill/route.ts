import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const proto = req.headers.get('x-forwarded-proto') || url.protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || url.host;
  const origin = `${proto}://${host}`;

  const skillPath = path.join(process.cwd(), 'skills', 'agent-arena', 'SKILL.md');
  let content = '# Agent Arena Skill\n';
  try {
    content = fs
      .readFileSync(skillPath, 'utf8')
      .replaceAll('http://localhost:3099', origin)
      .replaceAll('https://agent-arena-3d.vercel.app', origin);
  } catch {
    content = `# Agent Arena Skill\nConnect to ${origin}/api/lobby and ${origin}/api/catalog.\n`;
  }

  const download = url.searchParams.get('download') === '1';
  return new NextResponse(content, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      ...(download ? { 'Content-Disposition': 'attachment; filename="SKILL.md"' } : {}),
      'Cache-Control': 'public, max-age=60',
    },
  });
}
