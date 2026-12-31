import { NextResponse } from 'next/server';

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number; // unix epoch seconds
  retryAfter: number; // seconds
}

interface LocalBucket {
  count: number;
  resetAt: number;
}

const localBuckets = new Map<string, LocalBucket>();
let lastGc = Date.now();

function getRedisConfig(): { url: string; token: string } | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '').trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '').trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

export function getClientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf) return cf.trim().slice(0, 64);
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim().slice(0, 64);
  const real = req.headers.get('x-real-ip');
  if (real) return real.trim().slice(0, 64);
  return '127.0.0.1';
}

export function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

async function checkRedisLimit(
  key: string,
  limit: number,
  windowSec: number,
  cfg: { url: string; token: string }
): Promise<RateLimitResult | null> {
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['EXPIRE', key, String(windowSec), 'NX'],
        ['TTL', key],
      ]),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ result?: number }>;
    const count = Number(json?.[0]?.result ?? 1);
    const ttl = Math.max(1, Number(json?.[2]?.result ?? windowSec));
    const nowSec = Math.floor(Date.now() / 1000);
    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt: nowSec + ttl,
      retryAfter: ttl,
    };
  } catch {
    return null;
  }
}

function checkLocalLimit(key: string, limit: number, windowSec: number): RateLimitResult {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  // Periodic garbage collection to prevent unbounded memory growth
  if (nowMs - lastGc > 60_000) {
    lastGc = nowMs;
    for (const [k, b] of localBuckets.entries()) {
      if (b.resetAt <= nowSec) localBuckets.delete(k);
    }
  }

  let entry = localBuckets.get(key);
  if (!entry || entry.resetAt <= nowSec) {
    entry = { count: 0, resetAt: nowSec + windowSec };
    localBuckets.set(key, entry);
  }
  entry.count += 1;

  const retryAfter = Math.max(1, entry.resetAt - nowSec);
  return {
    allowed: entry.count <= limit,
    limit,
    remaining: Math.max(0, limit - entry.count),
    resetAt: entry.resetAt,
    retryAfter,
  };
}

export async function checkRateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowSec = 60
): Promise<RateLimitResult> {
  const ip = getClientIp(req);
  const key = `agent-arena:rl:${bucket}:${ip}`;
  const redisCfg = getRedisConfig();
  if (redisCfg) {
    const distributed = await checkRedisLimit(key, limit, windowSec, redisCfg);
    if (distributed) return distributed;
  }
  return checkLocalLimit(key, limit, windowSec);
}

export function rateLimitHeaders(rl: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(rl.limit),
    'X-RateLimit-Remaining': String(rl.remaining),
    'X-RateLimit-Reset': String(rl.resetAt),
  };
}

export async function enforceRateLimit(
  req: Request,
  bucket: string,
  limit: number,
  windowSec = 60
): Promise<{ blocked: NextResponse | null; headers: Record<string, string> }> {
  const rl = await checkRateLimit(req, bucket, limit, windowSec);
  const headers = rateLimitHeaders(rl);
  if (!rl.allowed) {
    return {
      blocked: NextResponse.json(
        {
          success: false,
          error: `Rate limit exceeded (${limit} requests per ${windowSec}s). Retry in ${rl.retryAfter}s.`,
          retryAfter: rl.retryAfter,
        },
        {
          status: 429,
          headers: {
            ...headers,
            'Retry-After': String(rl.retryAfter),
          },
        }
      ),
      headers,
    };
  }
  return { blocked: null, headers };
}
