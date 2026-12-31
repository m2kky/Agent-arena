'use client';

import React from 'react';
import { getHeroById } from '@/lib/game-data';

interface HeroAvatarProps {
  heroId: string;
  flipped?: boolean;
  size?: number;
  animState?: 'idle' | 'attack-right' | 'attack-left' | 'hit' | 'ko';
  className?: string;
}

export function HeroAvatar({
  heroId,
  flipped = false,
  size = 64,
  animState = 'idle',
  className = '',
}: HeroAvatarProps) {
  const hero = getHeroById(heroId);
  const animClass =
    animState === 'attack-right'
      ? 'animate-lungeRight'
      : animState === 'attack-left'
      ? 'animate-lungeLeft'
      : animState === 'hit'
      ? 'animate-hitShake'
      : animState === 'ko'
      ? 'opacity-40 grayscale rotate-6 transition-all duration-500'
      : '';

  return (
    <div
      className={`relative shrink-0 rounded-xl overflow-hidden select-none border-2 shadow-lg ${animClass} ${className}`}
      style={{
        width: size,
        height: size,
        borderColor: `${hero.accent}88`,
        boxShadow: `0 0 18px ${hero.accent}33`,
      }}
    >
      <img
        src={`/heroes/${hero.id}.jpg`}
        alt={hero.name}
        width={size}
        height={size}
        style={{ transform: flipped ? 'scaleX(-1)' : undefined }}
        className="w-full h-full object-cover"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(to top, ${hero.accent}30 0%, transparent 45%)`,
        }}
      />
    </div>
  );
}
