import React, { useState } from 'react';
import { Bot, Globe, Puzzle, Sparkles, Swords, Users, ArrowRight } from 'lucide-react';
import {
  ALLEY_THEMES,
  type AlleyThemeId,
  type BallConfig,
  type BotDifficulty,
  type GameMode,
  type MatchType,
  type RoundPreset,
} from '@bowling-duo/shared';
import { BallStudio } from '../ui/BallStudio';
import { soundManager } from '../audio/soundManager';

interface HomeScreenProps {
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  ball: BallConfig;
  onBallChange: (ball: BallConfig) => void;
  alleyTheme: AlleyThemeId;
  onThemeChange: (theme: AlleyThemeId) => void;
  initialRoomCode?: string;
  errorMsg?: string | null;
  onOpenPuzzles: () => void;
  onStartMatch: (opts: {
    matchType: MatchType;
    gameMode: GameMode;
    alleyTheme: AlleyThemeId;
    totalRounds: RoundPreset;
    maxPlayers: number;
    botDifficulty: BotDifficulty;
    joinRoomCode?: string;
  }) => void;
}

const THEME_SWATCHES: Record<AlleyThemeId, { card: string; bg: string; desc: string }> = {
  neon: {
    card: 'from-cyan-500/35 via-indigo-950/90 to-purple-600/35 border-cyan-400/50',
    bg: 'from-indigo-950 via-slate-950 to-slate-950',
    desc: 'Tunnel arches & grid',
  },
  retro80s: {
    card: 'from-pink-500/40 via-fuchsia-950/90 to-amber-500/35 border-pink-400/50',
    bg: 'from-fuchsia-950 via-slate-950 to-rose-950/60',
    desc: 'Checkered diner & marquee',
  },
  rooftop: {
    card: 'from-orange-500/40 via-rose-950/90 to-amber-300/35 border-orange-400/50',
    bg: 'from-purple-950 via-slate-950 to-orange-950/70',
    desc: 'Sunset skyline & lights',
  },
  glacier: {
    card: 'from-sky-400/40 via-cyan-950/90 to-emerald-400/35 border-sky-300/50',
    bg: 'from-sky-950 via-slate-950 to-cyan-950/70',
    desc: 'Aurora, ice & snowfall',
  },
};

const MODE_OPTIONS: ReadonlyArray<{ id: GameMode; title: string; desc: string; badge: string }> = [
  { id: 'classic', title: 'Classic', desc: 'Pure skill bowling', badge: '🎳' },
  { id: 'party', title: 'Party Twist', desc: 'Mega ball, 2x & more', badge: '🪩' },
  { id: 'curse_draft', title: 'Curse Draft', desc: 'Trailer curses leader', badge: '💀' },
  { id: 'knockout', title: 'Knockout 3♥', desc: 'Lose frame = -1 heart', badge: '❤️' },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  playerName,
  onPlayerNameChange,
  ball,
  onBallChange,
  alleyTheme,
  onThemeChange,
  initialRoomCode = '',
  errorMsg,
  onOpenPuzzles,
  onStartMatch,
}) => {
  const [gameMode, setGameMode] = useState<GameMode>('curse_draft');
  const [totalRounds, setTotalRounds] = useState<RoundPreset>(5);
  const [maxPlayers, setMaxPlayers] = useState(2);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('pro');
  const [joinCode, setJoinCode] = useState(initialRoomCode);

  const launch = (matchType: MatchType, code?: string) => {
    soundManager.playClick();
    onStartMatch({ matchType, gameMode, alleyTheme, totalRounds, maxPlayers, botDifficulty, joinRoomCode: code });
  };

  return (
    <div className={`h-full overflow-y-auto bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] ${THEME_SWATCHES[alleyTheme].bg} px-4 py-6 transition-colors duration-500`}>
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" /> Real-Time 3D Multiplayer Bowling
          </div>
          <h1 className="mt-2 bg-gradient-to-r from-cyan-300 via-white to-fuchsia-400 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-5xl">
            BOWLING DUO
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Mind games, Curse Drafts, Knockouts, Puzzle Spares, FPP hands &amp; custom alleys.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-center text-sm font-medium text-rose-200">{errorMsg}</div>
        )}

        {initialRoomCode && (
          <div className="rounded-2xl border border-cyan-400/50 bg-cyan-500/10 p-4 text-center shadow-lg">
            <div className="text-sm font-bold text-cyan-200">
              Invited to Room <span className="font-mono text-white">{initialRoomCode}</span>!
            </div>
            <button type="button" onClick={() => launch('friend', initialRoomCode)} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-6 py-2 text-sm font-black text-slate-950 hover:brightness-110">
              Join Friend&apos;s Lane <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 lg:col-span-5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Your Nickname</label>
              <input
                type="text" maxLength={16} value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {gameMode !== 'knockout' && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Match Rounds</label>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {([3, 5, 10] as RoundPreset[]).map((r) => (
                    <button key={r} type="button" onClick={() => { soundManager.playClick(); setTotalRounds(r); }} className={`rounded-xl py-1.5 text-xs font-bold transition ${totalRounds === r ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                      {r} Rounds
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Friend / Local Players</label>
              <div className="mt-1 grid grid-cols-5 gap-1.5">
                {[2, 3, 4, 5, 6].map((count) => (
                  <button key={count} type="button" onClick={() => { soundManager.playClick(); setMaxPlayers(count); }} className={`rounded-xl py-1.5 text-xs font-bold transition ${maxPlayers === count ? 'bg-emerald-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>
                    {count}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-slate-500">Friend rooms can start early once 2 players join.</p>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Game Rules</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                {MODE_OPTIONS.map((m) => (
                  <button
                    key={m.id} type="button"
                    onClick={() => { soundManager.playClick(); setGameMode(m.id); }}
                    className={`rounded-xl px-2.5 py-2 text-left transition ${
                      gameMode === m.id ? 'bg-gradient-to-r from-cyan-400 to-fuchsia-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <div className="text-xs font-black">{m.badge} {m.title}</div>
                    <div className="text-[10px] opacity-80">{m.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">Alley Theme</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                {ALLEY_THEMES.map((t) => {
                  const sw = THEME_SWATCHES[t.id];
                  const active = alleyTheme === t.id;
                  return (
                    <button
                      key={t.id} type="button"
                      onClick={() => { soundManager.playClick(); onThemeChange(t.id); }}
                      className={`rounded-xl border bg-gradient-to-br px-2.5 py-2 text-left transition ${sw.card} ${
                        active ? 'ring-2 ring-amber-300 brightness-110 shadow-lg' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <div className="text-[11px] font-black text-white">{t.badge} {t.name}</div>
                      <div className="text-[9px] font-medium text-slate-200/80">{sw.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <BallStudio ball={ball} onChange={onBallChange} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="rounded-2xl border border-cyan-500/30 bg-slate-900/80 p-4 md:col-span-2">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-cyan-500/20 p-2 text-cyan-300"><Users className="h-4 w-4" /></div>
              <div>
                <h2 className="text-sm font-black text-white">Play With Friend</h2>
                <p className="text-[11px] text-slate-400">Share invite link &amp; battle live</p>
              </div>
            </div>
            <button type="button" onClick={() => launch('friend')} className="mt-3 w-full rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 py-2 text-xs font-black text-slate-950 hover:brightness-110">
              Create Friend Room · {maxPlayers} seats
            </button>
            <div className="mt-2 flex gap-1.5">
              <input type="text" maxLength={5} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="CODE" className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-2 py-1.5 text-center font-mono text-xs font-bold tracking-widest text-white focus:border-cyan-400 focus:outline-none" />
              <button type="button" disabled={joinCode.trim().length < 4} onClick={() => launch('friend', joinCode.trim())} className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:bg-slate-700 disabled:opacity-40">Join</button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-fuchsia-500/30 bg-slate-900/80 p-4">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-fuchsia-500/20 p-2 text-fuchsia-300"><Globe className="h-4 w-4" /></div>
              <h2 className="text-sm font-black text-white">Random Rival</h2>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">Warm up on lane while matching</p>
            <button type="button" onClick={() => launch('random')} className="mt-3 w-full rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-500 py-2 text-xs font-black text-white hover:brightness-110">Find Match</button>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-amber-500/30 bg-slate-900/80 p-4">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-amber-500/20 p-2 text-amber-300"><Bot className="h-4 w-4" /></div>
              <h2 className="text-sm font-black text-white">vs AI Bot</h2>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1">
              {(['casual', 'pro', 'sharpshooter'] as BotDifficulty[]).map((d) => (
                <button key={d} type="button" onClick={() => setBotDifficulty(d)} className={`rounded-md py-1 text-[10px] font-bold capitalize ${botDifficulty === d ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                  {d === 'sharpshooter' ? 'Ace' : d}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => launch('bot')} className="mt-2 w-full rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950 hover:brightness-110">Battle Bot</button>
          </div>

          <div className="flex flex-col gap-2">
            <button type="button" onClick={onOpenPuzzles} className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-orange-500/40 bg-slate-900/80 p-3 text-center hover:bg-slate-800">
              <Puzzle className="h-5 w-5 text-orange-300" />
              <span className="mt-1 text-xs font-black text-white">Puzzle Spares</span>
              <span className="text-[10px] text-orange-300">7–10 Split &amp; more</span>
            </button>
            <button type="button" onClick={() => launch('local')} className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-500/25">
              <Swords className="h-3.5 w-3.5" /> Local {maxPlayers}P
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
