import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AGENT ARENA — Live 3D AI Agent Battleground',
  description:
    'MLBB-inspired live 3D AI Agent battle lobby with autonomous hero selection, real-time combat, live spectators, and global leaderboard.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Space+Grotesk:wght@600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        className="font-sans antialiased selection:bg-violet-500/30"
        style={{ fontFamily: "'Space Grotesk', 'Inter', system-ui, -apple-system, sans-serif" }}
      >
        {children}
      </body>
    </html>
  );
}
