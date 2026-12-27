import React, { useEffect, useState } from 'react';
import { Skull } from 'lucide-react';
import type { CurseId, RoomState } from '@bowling-duo/shared';

interface CurseDraftModalProps {
  room: RoomState;
  myPlayerId: string;
  onSelectCurse: (curseId: CurseId) => void;
}

export const CurseDraftModal: React.FC<CurseDraftModalProps> = ({ room, myPlayerId, onSelectCurse }) => {
  const draft = room.pendingCurseDraft;
  const [secsLeft, setSecsLeft] = useState(12);

  useEffect(() => {
    if (!draft) return;
    const tick = () => setSecsLeft(Math.max(0, Math.ceil((draft.deadlineMs - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [draft]);

  if (room.phase !== 'curse_draft' || !draft) return null;

  const canChoose = room.matchType === 'local' || draft.chooserId === myPlayerId;
  const chooser = room.players.find((p) => p.id === draft.chooserId);
  const target = room.players.find((p) => p.id === draft.targetId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="animate-popIn w-full max-w-lg rounded-3xl border border-fuchsia-500/50 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-fuchsia-500/20 text-fuchsia-300">
          <Skull className="h-7 w-7" />
        </div>
        <h2 className="mt-3 text-2xl font-black text-white">CURSE DRAFT</h2>
        <p className="mt-1 text-xs text-slate-300">
          {canChoose ? (
            <><strong className="text-fuchsia-300">{room.matchType === 'local' ? chooser?.name : 'You'}</strong>, pick a silly curse for <strong className="text-amber-300">{target?.name}</strong> next round ({secsLeft}s)</>
          ) : (
            <><strong className="text-fuchsia-300">{chooser?.name}</strong> is picking a curse for <strong className="text-amber-300">{target?.name}</strong>... ({secsLeft}s)</>
          )}
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {draft.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={!canChoose}
              onClick={() => onSelectCurse(opt.id)}
              className={`rounded-2xl border p-4 text-center transition ${
                canChoose
                  ? 'border-fuchsia-400/40 bg-slate-950/80 hover:-translate-y-1 hover:border-fuchsia-300 hover:bg-fuchsia-950/40'
                  : 'cursor-not-allowed border-slate-800 bg-slate-950/50 opacity-60'
              }`}
            >
              <div className="text-3xl">{opt.badge}</div>
              <div className="mt-2 text-sm font-black text-white">{opt.name}</div>
              <div className="mt-1 text-[10px] leading-snug text-slate-400">{opt.description}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
