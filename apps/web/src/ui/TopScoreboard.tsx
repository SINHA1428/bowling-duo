import React, { useEffect, useState } from 'react';
import { Flame, WifiOff } from 'lucide-react';
import { getCurseById, type FrameScore, type RoomState } from '@bowling-duo/shared';
import { getRivalry } from '../social/rivalryStore';

interface TopScoreboardProps {
  room: RoomState;
  myPlayerId: string;
}

function formatRoll(frame: FrameScore, rollIdx: number, isFinal: boolean): string {
  const val = frame.rolls[rollIdx];
  if (val === undefined) return '';
  if (val === 0) return '-';
  if (!isFinal) {
    if (rollIdx === 0 && val === 10) return 'X';
    if (rollIdx === 1 && frame.rolls[0] + val === 10) return '/';
    return String(val);
  }
  if (val === 10) return 'X';
  if (rollIdx === 1 && frame.rolls[0] !== 10 && frame.rolls[0] + val === 10) return '/';
  if (rollIdx === 2 && frame.rolls[1] !== 10 && frame.rolls[1] + val === 10) return '/';
  return String(val);
}

export const TopScoreboard: React.FC<TopScoreboardProps> = ({ room, myPlayerId }) => {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [showFrames, setShowFrames] = useState(false);

  useEffect(() => {
    if (!room.turnDeadlineMs) { setSecondsLeft(null); return; }
    const tick = () => setSecondsLeft(Math.max(0, Math.ceil((room.turnDeadlineMs! - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 300);
    return () => clearInterval(id);
  }, [room.turnDeadlineMs]);

  const opp = room.players.length === 2 && room.matchType !== 'local' ? room.players.find((p) => p.id !== myPlayerId) : null;
  const rivalry = opp ? getRivalry(opp.name) : null;

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-6xl px-3 pt-1">
      <div className="rounded-2xl border border-slate-700/70 bg-slate-950/85 px-3 py-2 shadow-2xl backdrop-blur-md">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-semibold text-cyan-300">
              {room.isTieBreaker ? 'SUDDEN DEATH' : room.gameMode === 'knockout' ? `KNOCKOUT · R${room.currentFrame + 1}` : `R${Math.min(room.currentFrame + 1, room.totalRounds)}/${room.totalRounds}`}
            </span>
            {room.gameMode === 'party' && (
              <span className="rounded-full bg-fuchsia-500/20 px-2 py-0.5 font-semibold text-fuchsia-300 ring-1 ring-fuchsia-500/40">
                {room.activeModifier.badge} {room.activeModifier.name}
              </span>
            )}
            {room.gameMode === 'curse_draft' && (
              <span className="rounded-full bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-300 ring-1 ring-rose-500/40">
                💀 Curse Draft
              </span>
            )}
            {rivalry && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300">
                H2H {rivalry.wins}–{rivalry.losses}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowFrames((value) => !value)} aria-expanded={showFrames} className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-cyan-300 hover:bg-slate-700">
              {showFrames ? 'Hide frames' : 'Show frames'}
            </button>
            {secondsLeft !== null && room.phase === 'aiming' && (
              <span className={`rounded-full px-2 py-0.5 font-mono font-bold ${secondsLeft <= 7 ? 'bg-rose-500/25 text-rose-300 animate-pulse' : 'bg-slate-800 text-slate-300'}`}>
                {secondsLeft}s
              </span>
            )}
            <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-slate-400">{room.roomId}</span>
          </div>
        </div>

        <div className={`grid gap-1.5 ${showFrames ? room.players.length > 2 ? 'max-h-[30vh] grid-cols-2 overflow-y-auto md:grid-cols-3' : 'grid-cols-1 md:grid-cols-2' : room.players.length <= 2 ? 'grid-cols-2' : room.players.length <= 4 ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-3 md:grid-cols-6'}`}>
          {room.players.map((p, idx) => {
            const isTurn = room.phase !== 'finished' && room.phase !== 'waiting' && room.currentPlayerIndex === idx;
            const isMe = p.id === myPlayerId && room.matchType !== 'local';
            const curse = getCurseById(p.activeCurse);
            return (
              <div
                key={p.id}
                className={`rounded-xl border px-2 py-1.5 transition ${
                  isTurn ? 'border-cyan-400/80 bg-cyan-950/30 shadow-[0_0_16px_rgba(34,211,238,0.18)]' : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-black text-amber-200 ring-1 ring-white/30" style={{ backgroundColor: p.ball.color }}>
                      {(p.ball.engraving || 'BD').slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1">
                        {room.defendingChampName === p.name && <span title="Defending Champ">👑</span>}
                        <span className="truncate text-xs font-bold text-white">{p.name}</span>
                        {isMe && <span className="rounded bg-cyan-500/20 px-1 text-[9px] font-semibold text-cyan-300">YOU</span>}
                        {p.streak >= 2 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[9px] font-bold text-amber-300">
                            <Flame className="h-2.5 w-2.5" /> {p.streak}
                          </span>
                        )}
                        {p.calledShot && (
                          <span className="rounded bg-amber-400 px-1.5 text-[9px] font-black text-slate-950 animate-pulse">
                            CALLED {p.calledShot.toUpperCase()}
                          </span>
                        )}
                        {curse && (
                          <span className="rounded bg-rose-500/25 px-1.5 text-[9px] font-bold text-rose-200">
                            {curse.badge} {curse.name}
                          </span>
                        )}
                        {!p.connected && !p.isBot && <WifiOff className="h-3 w-3 text-rose-400" />}
                      </div>
                      {room.gameMode === 'knockout' && (
                        <div className="text-[11px] leading-tight text-rose-400">
                          {'♥'.repeat(p.hearts)}<span className="text-slate-700">{'♥'.repeat(Math.max(0, 3 - p.hearts))}</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-black leading-none text-white">{p.totalScore}</div>
                    {p.bonusPoints > 0 && <div className="text-[9px] font-bold text-amber-300">+{p.bonusPoints} wager</div>}
                  </div>
                </div>

                {showFrames && <div className="mt-1 flex gap-1 overflow-x-auto pb-0.5">
                  {p.frames.map((f, fIdx) => {
                    const isFinal = fIdx === room.totalRounds - 1;
                    return (
                      <div key={fIdx} className={`flex min-w-[28px] flex-1 flex-col rounded border text-center text-[9px] ${isTurn && fIdx === room.currentFrame ? 'border-cyan-400 bg-slate-800/90' : 'border-slate-800 bg-slate-950/70'}`}>
                        <div className="flex border-b border-slate-800/90 font-bold">
                          <span className="flex-1 text-slate-200">{formatRoll(f, 0, isFinal) || '\u00A0'}</span>
                          <span className="flex-1 border-l border-slate-800/90 text-amber-300">{formatRoll(f, 1, isFinal) || '\u00A0'}</span>
                          {isFinal && <span className="flex-1 border-l border-slate-800/90 text-cyan-300">{formatRoll(f, 2, isFinal) || '\u00A0'}</span>}
                        </div>
                        <div className="font-mono text-slate-300">{f.cumulativeScore ?? '\u00A0'}</div>
                      </div>
                    );
                  })}
                </div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
