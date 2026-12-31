import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        hitShake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '20%': { transform: 'translateX(-10px) rotate(-3deg)' },
          '40%': { transform: 'translateX(10px) rotate(3deg)' },
          '60%': { transform: 'translateX(-6px)' },
          '80%': { transform: 'translateX(6px)' },
        },
        lungeRight: {
          '0%, 100%': { transform: 'translateX(0)' },
          '45%': { transform: 'translateX(36px) scale(1.06)' },
        },
        lungeLeft: {
          '0%, 100%': { transform: 'translateX(0)' },
          '45%': { transform: 'translateX(-36px) scale(1.06)' },
        },
        popDamage: {
          '0%': { opacity: '0', transform: 'translateY(8px) scale(0.7)' },
          '25%': { opacity: '1', transform: 'translateY(-14px) scale(1.18)' },
          '100%': { opacity: '0', transform: 'translateY(-44px) scale(0.95)' },
        },
      },
      animation: {
        float: 'float 3s ease-in-out infinite',
        hitShake: 'hitShake 0.45s ease-in-out',
        lungeRight: 'lungeRight 0.45s ease-out',
        lungeLeft: 'lungeLeft 0.45s ease-out',
        popDamage: 'popDamage 1.2s ease-out forwards',
      },
    },
  },
  plugins: [],
};

export default config;
