import React, { useEffect, useState } from 'react';
import { Download, Home, RotateCcw, Trophy } from 'lucide-react';
import type { RoomState } from '@bowling-duo/shared';
import { downloadHighlightCard } from '../social/highlightCard';
import { recordMatchResult, type RivalryRecord } from '../social/rivalryStore';

interface PostMatchModalProps {
  room: RoomState;
  myPlayerId: string;
  onRematch: () => void;
  onExit: () => void;
}

export const PostMatchModal: React.FC<PostMatchModalProps> = ({ room, myPlayerId, onRematch, onExit }) => {
  const [rivalry, setRivalry] = useState<RivalryRecord | null>(null);

  const sorted = [...room.players].sort((a, b) =>
    room.gameMode === 'knockout'
      ? (b.hearts > 0 ? 1 : 0) - (a.hearts > 0 ? 1 : 0) || b.totalScore - a.totalScore
      : b.totalScore - a.totalScore
  );
  const winner = room.players.find((p) => p.id === room.winnerId) ?? sorted[0];
  const iWon = winner?.id === myPlayerId;

  useEffect(() => {
    if (room.phase !== 'finished' || room.matchType === 'local' || room.players.length !== 2) return;
    const opp = room.players.find((p) => p.id !== myPlayerId);
    if (!opp) return;
    setRivalry(recordMatchResult(opp.name, iWon));
  }, [room.phase, room.roomId, room.winnerId]);

  if (room.phase !== 'finished') return null;

  const hasVoted = room.rematchVotes.includes(myPlayerId);
  const humanCount = room.matchType === 'local' ? 1 : room.players.filter((p) => !p.isBot).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="animate-popIn max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40">
          <Trophy className="h-9 w-9" />
        </div>

        <h2 className="mt-3 text-3xl font-black text-white">
          {room.matchType === 'local' ? `${winner?.name} Wins!` : iWon ? 'Victory!' : `${winner?.name} Wins!`}
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          {room.gameMode === 'knockout' ? 'Knockout Match Complete' : `Final standings (${room.totalRounds} rounds)`}
        </p>

        {rivalry && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/15 px-3 py-1 text-xs font-bold text-fuchsia-200 ring-1 ring-fuchsia-500/30">
            Rivalry vs {rivalry.opponent}: {rivalry.wins}–{rivalry.losses}
            {Math.abs(rivalry.streak) >= 2 && ` (${rivalry.streak > 0 ? '🔥' : '❄️'} ${Math.abs(rivalry.streak)} streak)`}
          </div>
        )}

        <div className="mt-4 space-y-2 text-left">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className={`flex items-center justify-between rounded-2xl border px-4 py-2.5 ${
                idx === 0 ? 'border-amber-400/60 bg-amber-500/10' : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-black text-amber-200 ring-1 ring-white/30" style={{ backgroundColor: p.ball.color }}>
                  {p.ball.engraving || 'BD'}
                </div>
                <div>
                  <div className="font-bold text-white">
                    {idx === 0 ? '👑 ' : `#${idx + 1} `}{p.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {p.frames.filter((f) => f.isStrike).length} Strikes · {p.frames.filter((f) => f.isSpare).length} Spares
                    {p.bonusPoints > 0 && ` · +${p.bonusPoints} Bonus`}
                  </div>
                </div>
              </div>
              <div className="text-2xl font-black text-white">{p.totalScore}</div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => downloadHighlightCard(room)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 py-2.5 text-xs font-black text-amber-200 hover:bg-amber-500/25"
        >
          <Download className="h-4 w-4" /> Download Highlight Card (PNG)
        </button>

        <div className="mt-3 flex gap-3">
          <button type="button" onClick={onExit} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-3 text-sm font-bold text-slate-200 hover:bg-slate-700">
            <Home className="h-4 w-4" /> Menu
          </button>
          <button
            type="button"
            onClick={onRematch}
            disabled={hasVoted && humanCount > 1}
            className="flex flex-[1.5] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-indigo-500 py-3 text-sm font-black text-slate-950 hover:brightness-110 disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" />
            {humanCount > 1 ? (hasVoted ? `Waiting (${room.rematchVotes.length}/${humanCount})` : `Rematch (${room.rematchVotes.length}/${humanCount})`) : 'Play Again'}
          </button>
        </div>
      </div>
    </div>
  );
};
