import React, { useMemo } from 'react';
import type { ThrowOutcome } from '@bowling-duo/shared';

interface StrikeOverlayProps {
  outcome: ThrowOutcome | null;
  playerName?: string;
  knocked?: number;
}

export const StrikeOverlay: React.FC<StrikeOverlayProps> = ({ outcome, playerName, knocked }) => {
  const particles = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        left: `${(i * 37) % 100}%`,
        delay: `${(i % 7) * 0.06}s`,
        color: ['#22d3ee', '#f59e0b', '#ec4899', '#a855f7', '#4ade80'][i % 5],
      })),
    []
  );

  if (!outcome) return null;

  const config: Record<
    ThrowOutcome,
    { title: string; subtitle: string; gradient: string; showConfetti: boolean } | null
  > = {
    strike: {
      title: 'STRIKE!',
      subtitle: `${playerName ?? 'Bowler'} crushed all 10! Crowd goes wild!`,
      gradient: 'from-amber-300 via-yellow-400 to-rose-500',
      showConfetti: true,
    },
    spare: {
      title: 'SPARE!',
      subtitle: `${playerName ?? 'Bowler'} cleared all 10! Crowd cheers!`,
      gradient: 'from-cyan-300 via-sky-400 to-emerald-400',
      showConfetti: true,
    },
    split: {
      title: 'SPLIT!',
      subtitle: `${knocked ?? 0} down — tricky spare ahead!`,
      gradient: 'from-fuchsia-400 to-purple-500',
      showConfetti: false,
    },
    gutter: {
      title: 'GUTTER!',
      subtitle: `The crowd BOOS ${playerName ?? 'Bowler'}!`,
      gradient: 'from-rose-400 to-slate-400',
      showConfetti: false,
    },
    foul: {
      title: 'FOUL!',
      subtitle: `${playerName ?? 'Bowler'} crossed the line (0 pts) — Crowd BOOS!`,
      gradient: 'from-red-500 via-rose-500 to-amber-500',
      showConfetti: false,
    },
    open: null,
  };

  const c = config[outcome];
  if (!c) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden">
      {c.showConfetti && (
        <div className="absolute inset-0">
          {particles.map((p, idx) => (
            <span
              key={idx}
              className="absolute top-0 h-3 w-3 animate-bounce rounded-sm opacity-90"
              style={{
                left: p.left,
                top: `${15 + ((idx * 19) % 60)}%`,
                backgroundColor: p.color,
                animationDelay: p.delay,
              }}
            />
          ))}
        </div>
      )}

      <div className="animate-popIn rounded-3xl border border-white/20 bg-slate-950/80 px-10 py-6 text-center shadow-[0_0_60px_rgba(34,211,238,0.35)] backdrop-blur-md">
        <div
          className={`bg-gradient-to-r ${c.gradient} bg-clip-text text-5xl font-black tracking-tight text-transparent sm:text-7xl`}
        >
          {c.title}
        </div>
        <div className="mt-1 text-sm font-semibold text-slate-200 sm:text-base">{c.subtitle}</div>
      </div>
    </div>
  );
};