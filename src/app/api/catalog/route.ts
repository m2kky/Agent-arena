import { NextResponse } from 'next/server';
import { BATTLE_SPELLS, HEROES, RANK_TIERS, WEAPONS } from '@/lib/game-data';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    success: true,
    data: {
      heroes: HEROES,
      weapons: WEAPONS,
      battleSpells: BATTLE_SPELLS,
      rankTiers: RANK_TIERS,
    },
  });
}
