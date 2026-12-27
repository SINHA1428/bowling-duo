import React, { useEffect } from 'react';
import { MoveHorizontal, RotateCcw, Target } from 'lucide-react';
import type { CalledShotType, ThrowInput } from '@bowling-duo/shared';
import { getSweepAngleDeg, type GuideMode } from '../game/aimSweep';
import { soundManager } from '../audio/soundManager';

interface ThrowControlsProps {
  value: ThrowInput;
  disabled: boolean;
  label?: string;
  fastSweep?: boolean;
  callableShot?: 'strike' | 'spare' | null;
  calledShot?: CalledShotType;
  onCallShot?: (shot: CalledShotType) => void;
  onChange: (next: ThrowInput, mode: GuideMode) => void;
  onThrow: (input: ThrowInput) => void;
}

export const ThrowControls: React.FC<ThrowControlsProps> = ({
  value,
  disabled,
  label = 'Your Turn',
  fastSweep = false,
  callableShot = null,
  calledShot = null,
  onCallShot,
  onChange,
  onThrow,
}) => {
  const triggerThrow = () => {
    if (disabled) return;
    const lockedAngle = Number(getSweepAngleDeg(performance.now(), value.laneX, fastSweep).toFixed(2));
    soundManager.playClick();
    onThrow({ ...value, angleDeg: lockedAngle });
  };

  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        onChange({ ...value, laneX: Math.max(-0.42, Number((value.laneX - 0.04).toFixed(2))) }, 'none');
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        onChange({ ...value, laneX: Math.min(0.42, Number((value.laneX + 0.04).toFixed(2))) }, 'none');
      } else if (e.code === 'Space') {
        e.preventDefault();
        triggerThrow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <>
      <div className="pointer-events-auto fixed bottom-3 left-3 z-20 w-[calc(50vw-5.2rem)] max-w-[230px]">
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 px-3 py-2 shadow-xl backdrop-blur-xl">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-cyan-300">
            <span className="inline-flex items-center gap-1"><MoveHorizontal className="h-3 w-3" /> Position</span>
            <span className="font-mono text-slate-300">{value.laneX.toFixed(2)}m</span>
          </div>
          <input type="range" min={-0.42} max={0.42} step={0.02} disabled={disabled} value={value.laneX} onChange={(e) => onChange({ ...value, laneX: parseFloat(e.target.value) }, 'none')} className="mt-1.5 h-1.5 w-full cursor-pointer" />
          <div className="mt-0.5 text-[9px] text-slate-400">Keys: A / D · V: Cam</div>
        </div>
      </div>

      {/* Center: Compact Call Shot pill + Low-Profile BOWL Button */}
      <div className="pointer-events-auto fixed bottom-3 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {callableShot && onCallShot && !disabled && (
          <button
            type="button"
            onClick={() => { soundManager.playClick(); onCallShot(callableShot); }}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[10px] font-black uppercase tracking-wider transition ${
              calledShot === callableShot
                ? 'bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.7)] animate-pulse'
                : 'border border-amber-400/50 bg-slate-950/80 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            <Target className="h-3 w-3" />
            {calledShot === callableShot ? `CALLED ${callableShot}! (+15)` : `Call ${callableShot}`}
          </button>
        )}

        <button
          type="button"
          disabled={disabled}
          onClick={triggerThrow}
          className={`flex h-12 min-w-[122px] flex-col items-center justify-center rounded-full border border-white/20 px-6 font-black tracking-widest shadow-[0_0_28px_rgba(34,211,238,0.35)] transition active:scale-95 ${
            disabled ? 'cursor-not-allowed bg-slate-800/90 text-slate-500' : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-500 text-slate-950 hover:brightness-110'
          }`}
        >
          <span className="text-sm leading-none">BOWL</span>
          <span className="mt-0.5 text-[9px] font-bold opacity-80">{label.includes('Practice') ? 'WARM-UP' : 'SPACE'}</span>
        </button>
      </div>

      <div className="pointer-events-auto fixed bottom-3 right-3 z-20 w-[calc(50vw-5.2rem)] max-w-[245px]">
        <div className="rounded-2xl border border-white/10 bg-slate-950/65 px-3 py-2 shadow-xl backdrop-blur-xl">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-9 text-[10px] font-bold uppercase text-blue-300">Spin</span>
              <input type="range" min={-0.85} max={0.85} step={0.05} disabled={disabled} value={value.spin} onChange={(e) => onChange({ ...value, spin: parseFloat(e.target.value) }, 'spin_half')} className="h-1.5 flex-1 cursor-pointer" />
              <span className="w-8 text-right font-mono text-[10px] text-slate-300">{value.spin.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-9 text-[10px] font-bold uppercase text-amber-300">Spd</span>
              <input type="range" min={5.0} max={13.5} step={0.2} disabled={disabled} value={value.speed} onChange={(e) => onChange({ ...value, speed: parseFloat(e.target.value) }, 'sweep')} className="h-1.5 flex-1 cursor-pointer" />
              <span className="w-8 text-right font-mono text-[10px] text-slate-300">{value.speed.toFixed(1)}</span>
              <button type="button" title="Reset" onClick={() => onChange({ laneX: 0, angleDeg: 0, speed: 10.2, spin: 0 }, 'sweep')} className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white">
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};