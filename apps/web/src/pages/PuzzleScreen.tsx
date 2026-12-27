import React, { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, RotateCcw, Trophy } from 'lucide-react';
import {
  BALL_RADIUS,
  PUZZLE_CHALLENGES,
  type AlleyThemeId,
  type BallConfig,
  type PuzzleChallenge,
  type ThrowInput,
} from '@bowling-duo/shared';
import { BowlingScene, type ThrowPlayback } from '../game/BowlingScene';
import type { GuideMode } from '../game/aimSweep';
import type { CrowdMood } from '../game/CrowdEnvironment';
import { simulatePracticeThrow } from '../game/localPracticeSim';
import { ThrowControls } from '../controls/ThrowControls';
import { soundManager } from '../audio/soundManager';

interface PuzzleScreenProps {
  myBall: BallConfig;
  alleyTheme: AlleyThemeId;
  onExit: () => void;
}

export const PuzzleScreen: React.FC<PuzzleScreenProps> = ({ myBall, alleyTheme, onExit }) => {
  const [active, setActive] = useState<PuzzleChallenge>(PUZZLE_CHALLENGES[0]);
  const [aimInput, setAimInput] = useState<ThrowInput>({ laneX: 0, angleDeg: 0, speed: 11.4, spin: 0 });
  const [guideMode, setGuideMode] = useState<GuideMode>('sweep');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [standing, setStanding] = useState<number[]>([...PUZZLE_CHALLENGES[0].standingPinIds]);
  const [attempts, setAttempts] = useState(0);
  const [rolling, setRolling] = useState(false);
  const [solved, setSolved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [playback, setPlayback] = useState<ThrowPlayback | null>(null);
  const [crowdMood, setCrowdMood] = useState<CrowdMood>('idle');

  const selectPuzzle = (p: PuzzleChallenge) => {
    soundManager.playClick();
    setActive(p);
    setStanding([...p.standingPinIds]);
    setAttempts(0);
    setSolved(false);
    setPlayback(null);
    setRolling(false);
    setCrowdMood('idle');
  };

  const handleChange = useCallback((next: ThrowInput, mode: GuideMode) => {
    setAimInput(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    setGuideMode(mode);
    if (mode !== 'sweep') {
      timerRef.current = setTimeout(() => setGuideMode('sweep'), mode === 'spin_half' ? 650 : 450);
    }
  }, []);

  const handleThrow = useCallback(async (input: ThrowInput) => {
    if (rolling) return;
    setRolling(true);
    setSolved(false);
    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);
    setCrowdMood('idle');

    const res = await simulatePracticeThrow(input, [...active.standingPinIds], active.modifier);
    const isClear = res.remainingPinIds.length === 0;
    setStanding([...active.standingPinIds]);

    setPlayback({
      id: `pz-${Date.now()}`,
      frames: res.frames,
      ballRadius: res.ballRadius ?? BALL_RADIUS,
      pinScale: res.pinScale,
      ballConfig: myBall,
      outcome: isClear ? 'strike' : res.isGutter ? 'gutter' : 'open',
      remainingPinIds: res.remainingPinIds,
      launchLaneX: input.laneX,
      launchAngleDeg: input.angleDeg,
      forceResetRack: isClear,
    });

    const lastT = res.frames[res.frames.length - 1]?.t ?? 2;
    setTimeout(() => {
      if (isClear) {
        setCrowdMood('cheer');
        soundManager.playStrike();
        soundManager.playCrowdCheer();
        setSolved(true);
      } else {
        setCrowdMood('boo');
        soundManager.playCrowdBooDetailed();
        setTimeout(() => setCrowdMood('idle'), 1500);
      }
      setStanding([...active.standingPinIds]);
      setRolling(false);
    }, lastT * 1000);
  }, [rolling, attempts, active, myBall]);

  const copyShare = async () => {
    const txt = `🎳 I cleared "${active.title}" (${active.difficulty}) in Bowling Duo in ${attempts} ${attempts === 1 ? 'try' : 'tries'}! Beat my shot!`;
    await navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <BowlingScene
        standingPinIds={standing}
        aimInput={aimInput}
        showAimGuide={!rolling && !playback}
        guideMode={guideMode}
        activeBall={myBall}
        activeModifier={active.modifier}
        alleyTheme={alleyTheme}
        crowdMood={crowdMood}
        callout={solved ? 'PUZZLE CLEARED!' : active.title.toUpperCase()}
        playback={playback}
        onPlaybackComplete={() => setPlayback(null)}
      />

      <div className="pointer-events-auto fixed inset-x-0 top-0 z-20 flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/85 px-3 py-1.5 text-xs font-bold text-slate-200 backdrop-blur hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>

          <div className="flex flex-wrap justify-center gap-1.5">
            {PUZZLE_CHALLENGES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPuzzle(p)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  active.id === p.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-slate-700 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {p.badge} {p.title}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-900/85 px-3 py-1.5 text-xs font-bold text-cyan-300 backdrop-blur">
            Tries: {attempts}
          </div>
        </div>

        <div className="mx-auto max-w-lg rounded-2xl border border-amber-400/30 bg-slate-950/80 px-4 py-2 text-center backdrop-blur">
          <div className="text-xs font-black text-amber-300">
            {active.difficulty.toUpperCase()} · {active.description}
          </div>
          <div className="text-[11px] text-slate-400">Hint: {active.hint}</div>
        </div>
      </div>

      {solved && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md">
          <div className="animate-popIn w-full max-w-sm rounded-3xl border border-amber-400/60 bg-slate-900 p-6 text-center shadow-2xl">
            <Trophy className="mx-auto h-12 w-12 text-amber-300" />
            <h2 className="mt-2 text-2xl font-black text-white">CLEARED!</h2>
            <p className="mt-1 text-sm text-slate-300">
              You crushed <strong>{active.title}</strong> in <strong>{attempts}</strong> {attempts === 1 ? 'try' : 'tries'}!
            </p>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={copyShare}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Share Score'}
              </button>
              <button
                type="button"
                onClick={() => selectPuzzle(active)}
                className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          </div>
        </div>
      )}

      <ThrowControls
        value={aimInput}
        disabled={rolling || Boolean(playback)}
        label="Puzzle Shot"
        onChange={handleChange}
        onThrow={handleThrow}
      />
    </div>
  );
};