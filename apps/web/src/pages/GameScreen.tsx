import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, Eye, FastForward, LogOut, Megaphone, Volume2, VolumeX, Zap } from 'lucide-react';
import {
  BALL_RADIUS,
  detectSplit,
  getCurseById,
  PIN_POSITIONS,
  PIN_RADIUS,
  QUICK_EMOTES,
  type AlleyThemeId,
  type BallConfig,
  type CalledShotType,
  type CurseId,
  type DistractionType,
  type EmotePayload,
  type LiveAimUpdate,
  type RoomState,
  type SimFrame,
  type ThrowInput,
  type ThrowOutcome,
  type ThrowResult,
} from '@bowling-duo/shared';
import { BowlingScene, type PlaybackStage, type ThrowPlayback } from '../game/BowlingScene';
import { getPlayerTrackIndex, getTrackCount } from '../game/trackLayout';
import type { GuideMode } from '../game/aimSweep';
import type { CrowdMood } from '../game/CrowdEnvironment';
import { simulatePracticeThrow } from '../game/localPracticeSim';
import { TopScoreboard } from '../ui/TopScoreboard';
import { ThrowControls } from '../controls/ThrowControls';
import { StrikeOverlay } from '../ui/StrikeOverlay';
import { PostMatchModal } from '../ui/PostMatchModal';
import { CurseDraftModal } from '../ui/CurseDraftModal';
import { soundManager } from '../audio/soundManager';

type ReleaseQuality = 'pinpoint' | 'on-pin' | 'wide';

function measureReleaseQuality(
  frames: SimFrame[],
  standingPinIds: number[],
  ballRadius: number,
  pinScale = 1
): ReleaseQuality {
  let closestLateralMiss = Number.POSITIVE_INFINITY;

  for (const id of standingPinIds) {
    const pin = PIN_POSITIONS[id];
    if (!pin) continue;
    for (let index = 1; index < frames.length; index++) {
      const before = frames[index - 1].ball;
      const after = frames[index].ball;
      if (before.z >= pin.z && after.z <= pin.z) {
        const span = Math.max(0.0001, before.z - after.z);
        const progress = (before.z - pin.z) / span;
        const ballXAtPin = before.x + (after.x - before.x) * progress;
        closestLateralMiss = Math.min(closestLateralMiss, Math.abs(ballXAtPin - pin.x));
        break;
      }
    }
  }

  if (closestLateralMiss <= PIN_RADIUS * pinScale * 0.85) return 'pinpoint';
  if (closestLateralMiss <= ballRadius + PIN_RADIUS * pinScale) return 'on-pin';
  return 'wide';
}

const RELEASE_LABELS: Record<ReleaseQuality, string> = {
  pinpoint: 'PINPOINT RELEASE',
  'on-pin': 'ON THE PIN',
  wide: 'WIDE RELEASE',
};

interface GameScreenProps {
  room: RoomState | null;
  myPlayerId: string;
  myBall: BallConfig;
  alleyTheme: AlleyThemeId;
  isRandomQueue: boolean;
  latestThrow: ThrowResult | null;
  latestEmote: EmotePayload | null;
  opponentAim: { playerId: string; laneX: number } | null;
  onThrow: (input: ThrowInput) => void;
  onAimUpdate: (u: LiveAimUpdate) => void;
  onDistraction: (type: DistractionType) => void;
  onCallShot: (shot: CalledShotType) => void;
  onSelectCurse: (curseId: CurseId) => void;
  onEmote: (emoji: string) => void;
  onRematch: () => void;
  onStartRoom: () => void;
  onSwitchToBot: () => void;
  onLeave: () => void;
}

export const GameScreen: React.FC<GameScreenProps> = ({
  room,
  myPlayerId,
  myBall,
  alleyTheme,
  isRandomQueue,
  latestThrow,
  latestEmote,
  opponentAim,
  onThrow,
  onAimUpdate,
  onDistraction,
  onCallShot,
  onSelectCurse,
  onEmote,
  onRematch,
  onStartRoom,
  onSwitchToBot,
  onLeave,
}) => {
  const [aimInput, setAimInput] = useState<ThrowInput>({ laneX: 0, angleDeg: 0, speed: 10.2, spin: 0 });
  const [guideMode, setGuideMode] = useState<GuideMode>('sweep');
  const [firstPerson, setFirstPerson] = useState(false);
  const [viewChoice, setViewChoice] = useState<'mine' | 'live' | number>('mine');
  const [voiceOn, setVoiceOn] = useState(true);
  const modeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const releaseFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingReleasePinsRef = useRef<number[] | null>(null);
  const lastAimSentRef = useRef(0);

  const [muted, setMuted] = useState(soundManager.isMuted());
  const [copied, setCopied] = useState(false);

  const [practicePins, setPracticePins] = useState<number[]>([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const [practiceRolling, setPracticeRolling] = useState(false);
  const [playback, setPlayback] = useState<ThrowPlayback | null>(null);
  const [playbackStage, setPlaybackStage] = useState<PlaybackStage>('idle');
  const [skipReplaySignal, setSkipReplaySignal] = useState(0);
  const [crowdMood, setCrowdMood] = useState<CrowdMood>('idle');
  const [releaseFeedback, setReleaseFeedback] = useState<ReleaseQuality | null>(null);

  useEffect(() => { setViewChoice('mine'); }, [room?.roomId]);

  const [overlay, setOverlay] = useState<{ outcome: ThrowOutcome; name: string; knocked: number } | null>(null);
  const [announcerToast, setAnnouncerToast] = useState<string | null>(null);
  const [shakeScreen, setShakeScreen] = useState(false);
  const [emoteToast, setEmoteToast] = useState<EmotePayload | null>(null);
  const lastDistractionRef = useRef<number>(0);

  const pendingPracticePinsRef = useRef<number[] | null>(null);

  const handleAimChange = useCallback((next: ThrowInput, mode: GuideMode) => {
    setAimInput(next);
    if (modeTimerRef.current) { clearTimeout(modeTimerRef.current); modeTimerRef.current = null; }
    setGuideMode(mode);
    if (mode !== 'sweep') {
      modeTimerRef.current = setTimeout(() => setGuideMode('sweep'), mode === 'spin_half' ? 650 : 450);
    }
    // Live opponent ghost sync (throttled ~12Hz)
    const now = performance.now();
    if (now - lastAimSentRef.current > 80) {
      lastAimSentRef.current = now;
      onAimUpdate({ laneX: next.laneX, spin: next.spin, speed: next.speed });
    }
  }, [onAimUpdate]);

  const showReleaseFeedback = useCallback((quality: ReleaseQuality) => {
    setReleaseFeedback(quality);
    soundManager.playReleaseFeedback(quality);
    if (releaseFeedbackTimerRef.current) clearTimeout(releaseFeedbackTimerRef.current);
    releaseFeedbackTimerRef.current = setTimeout(() => setReleaseFeedback(null), 1500);
  }, []);

  useEffect(() => () => {
    if (releaseFeedbackTimerRef.current) clearTimeout(releaseFeedbackTimerRef.current);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyV') setFirstPerson((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => { if (modeTimerRef.current) clearTimeout(modeTimerRef.current); }, []);

  // Distraction audio/FX trigger
  useEffect(() => {
    const d = room?.activeDistraction;
    if (!d || d.expiresAtMs <= Date.now() || d.expiresAtMs === lastDistractionRef.current) return;
    lastDistractionRef.current = d.expiresAtMs;
    if (d.type === 'air_horn') soundManager.playAirHorn();
    setAnnouncerToast(`${d.fromName}: ${d.type === 'miss_banner' ? 'MISS! 😈' : d.type === 'flash_lights' ? 'FLASH! 📸' : 'AIR HORN! 📢'}`);
    setTimeout(() => setAnnouncerToast(null), 2000);
  }, [room?.activeDistraction]);

  useEffect(() => {
    if (!latestEmote) return;
    soundManager.playEmote();
    setEmoteToast(latestEmote);
    setCrowdMood((cur) => (cur === 'idle' ? 'ripple' : cur));
    const t = setTimeout(() => { setEmoteToast(null); setCrowdMood((cur) => (cur === 'ripple' ? 'idle' : cur)); }, 1800);
    return () => clearTimeout(t);
  }, [latestEmote]);

  useEffect(() => {
    if (!latestThrow || !room) return;
    const thrower = room.players.find((p) => p.id === latestThrow.playerId);
    const isEndOfFrame = latestThrow.frameIndex < room.totalRounds - 1 && (latestThrow.rollIndex >= 1 || latestThrow.outcome === 'strike');
    const releasePins = pendingReleasePinsRef.current;
    pendingReleasePinsRef.current = null;
    const releaseQuality = releasePins
      ? measureReleaseQuality(latestThrow.frames, releasePins, latestThrow.ballRadius, latestThrow.pinScale)
      : null;

    pendingPracticePinsRef.current = null;
    setCrowdMood('idle');
    setPlayback({
      id: `${latestThrow.frameIndex}-${latestThrow.rollIndex}-${Date.now()}`,
      frames: latestThrow.frames,
      ballRadius: latestThrow.ballRadius,
      pinScale: latestThrow.pinScale,
      ballConfig: thrower?.ball ?? myBall,
      outcome: latestThrow.outcome,
      remainingPinIds: latestThrow.standingPinIds,
      isFoul: latestThrow.isFoul,
      launchLaneX: latestThrow.frames[0]?.ball.x ?? 0,
      forceResetRack: isEndOfFrame || latestThrow.standingPinIds.length === 0,
    });

    const lastT = latestThrow.frames[latestThrow.frames.length - 1]?.t ?? 2.0;
    const triggerAt = latestThrow.isFoul ? 350 : Math.max(800, lastT * 1000 - 350);

    const timer = setTimeout(() => {
      if (releaseQuality) showReleaseFeedback(releaseQuality);
      if (latestThrow.announcerCallout) {
        setAnnouncerToast(latestThrow.announcerCallout);
        if (voiceOn) soundManager.speakCallout(latestThrow.announcerCallout);
        setTimeout(() => setAnnouncerToast(null), 2400);
      }

      if (latestThrow.outcome === 'strike' || latestThrow.outcome === 'spare') {
        setCrowdMood('cheer');
        if (latestThrow.outcome === 'strike') {
          soundManager.playStrike(); soundManager.playCrowdCheer();
          setShakeScreen(true); setTimeout(() => setShakeScreen(false), 450);
        } else {
          soundManager.playSpare(); soundManager.playCrowdCheer();
        }
        setTimeout(() => setCrowdMood('idle'), 2600);
      } else if (latestThrow.outcome === 'foul' || latestThrow.outcome === 'gutter' || (latestThrow.calledShot && !latestThrow.calledShotHit)) {
        setCrowdMood('boo');
        soundManager.playCrowdBooDetailed();
        setTimeout(() => setCrowdMood('idle'), 2200);
      }

      if (latestThrow.outcome !== 'open') {
        setOverlay({ outcome: latestThrow.outcome, name: thrower?.name ?? 'Player', knocked: latestThrow.knockedThisRoll });
        setTimeout(() => setOverlay(null), 1850);
      }
    }, triggerAt);

    return () => clearTimeout(timer);
  }, [latestThrow]);

  const isWaitingLobby = isRandomQueue || room?.phase === 'waiting';

  const handlePracticeThrow = useCallback(async (input: ThrowInput) => {
    if (practiceRolling) return;
    setPracticeRolling(true);
    setCrowdMood('idle');
    const releasePins = [...practicePins];
    const res = await simulatePracticeThrow(input, practicePins);
    const releaseQuality = measureReleaseQuality(res.frames, releasePins, res.ballRadius ?? BALL_RADIUS, res.pinScale);
    let outcome: ThrowOutcome = 'open';
    if (input.isFoul) outcome = 'foul';
    else if (res.isGutter) outcome = 'gutter';
    else if (res.remainingPinIds.length === 0) outcome = practicePins.length === 10 ? 'strike' : 'spare';
    else if (practicePins.length === 10 && detectSplit(res.remainingPinIds)) outcome = 'split';

    pendingPracticePinsRef.current = res.remainingPinIds.length === 0 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] : res.remainingPinIds;
    setPlayback({
      id: `practice-${Date.now()}`, frames: res.frames, ballRadius: res.ballRadius ?? BALL_RADIUS,
      pinScale: res.pinScale, ballConfig: myBall, outcome, remainingPinIds: res.remainingPinIds,
      isFoul: input.isFoul, launchLaneX: input.laneX, launchAngleDeg: input.angleDeg, forceResetRack: res.remainingPinIds.length === 0,
    });

    const lastT = res.frames[res.frames.length - 1]?.t ?? 2.0;
    setTimeout(() => {
      showReleaseFeedback(releaseQuality);
      if (outcome === 'foul' || outcome === 'gutter') { setCrowdMood('boo'); soundManager.playCrowdBooDetailed(); setOverlay({ outcome, name: 'Practice', knocked: 0 }); setTimeout(() => { setOverlay(null); setCrowdMood('idle'); }, 1800); }
      else if (outcome === 'strike' || outcome === 'spare') {
        setCrowdMood('cheer'); if (outcome === 'strike') { soundManager.playStrike(); setShakeScreen(true); setTimeout(() => setShakeScreen(false), 450); } else soundManager.playSpare();
        soundManager.playCrowdCheer(); setOverlay({ outcome, name: 'Practice', knocked: 10 }); setTimeout(() => { setOverlay(null); setCrowdMood('idle'); }, 1800);
      } else if (outcome === 'split') { setOverlay({ outcome: 'split', name: 'Practice', knocked: practicePins.length - res.remainingPinIds.length }); setTimeout(() => setOverlay(null), 1600); }
    }, input.isFoul ? 350 : Math.max(800, lastT * 1000 - 350));
  }, [practiceRolling, practicePins, myBall, showReleaseFeedback]);

  const handlePlaybackComplete = useCallback(() => {
    if (pendingPracticePinsRef.current) { setPracticePins(pendingPracticePinsRef.current); pendingPracticePinsRef.current = null; setPracticeRolling(false); }
    setPlayback(null); setPlaybackStage('idle');
  }, []);

  const activePlayer = room?.players[room.currentPlayerIndex];
  const maxPlayers = room?.maxPlayers ?? 2;
  const trackCount = getTrackCount(maxPlayers);
  const myPlayerIndex = room?.players.findIndex((p) => p.id === myPlayerId) ?? 0;
  const liveTrackIndex = getPlayerTrackIndex(room?.currentPlayerIndex ?? 0, maxPlayers);
  const myTrackIndex = getPlayerTrackIndex(myPlayerIndex, maxPlayers);
  const scenePlayerIndex = isWaitingLobby && room ? Math.max(0, myPlayerIndex) : room?.currentPlayerIndex ?? 0;
  const sceneTrackIndex = getPlayerTrackIndex(scenePlayerIndex, maxPlayers);
  const viewedTrackIndex = isWaitingLobby ? myTrackIndex
    : viewChoice === 'live' || room?.matchType === 'local' && viewChoice === 'mine' ? liveTrackIndex
      : viewChoice === 'mine' ? myTrackIndex
        : Math.max(0, Math.min(trackCount - 1, viewChoice));
  const effectiveFirstPerson = firstPerson && viewedTrackIndex === sceneTrackIndex;
  const mePlayer = room?.players.find((p) => p.id === myPlayerId);
  const isMyTurn = isWaitingLobby ? !practiceRolling : Boolean(room && !playback && room.phase === 'aiming' && (room.matchType === 'local' || activePlayer?.id === myPlayerId));
  const activeBall = isWaitingLobby ? myBall : activePlayer?.ball ?? myBall;
  const standingPins = isWaitingLobby ? practicePins : room?.standingPinIds ?? [];
  const hasCrown = Boolean(room && activePlayer && room.defendingChampName === activePlayer.name);
  const activeDistType = room?.activeDistraction && room.activeDistraction.expiresAtMs > Date.now() ? room.activeDistraction.type : null;
  const liveOpponentLaneX = !isMyTurn && opponentAim && activePlayer && opponentAim.playerId === activePlayer.id ? opponentAim.laneX : null;
  const callableShot: 'strike' | 'spare' | null = !isWaitingLobby && room?.phase === 'aiming' ? (room.currentRollInFrame === 0 ? 'strike' : room.currentRollInFrame === 1 ? 'spare' : null) : null;
  const turnStatus = playbackStage === 'replay'
    ? 'Slow-Motion Replay...'
    : playbackStage === 'celebrate'
      ? 'Celebrating...'
      : playbackStage === 'sweep'
        ? 'Pinsetter Running...'
        : playbackStage === 'return'
          ? 'Setting up next shot...'
        : room?.phase === 'rolling'
          ? room.matchType === 'local'
            ? `${activePlayer?.name ?? 'Player'} is rolling...`
            : activePlayer?.id === myPlayerId
              ? 'Your roll is in progress...'
              : `${activePlayer?.name ?? 'Opponent'} is rolling...`
          : activePlayer?.isBot
            ? `${activePlayer.name} aiming...`
            : `Watching ${activePlayer?.name ?? 'opponent'}...`;

  const copyInviteLink = async () => {
    if (!room) return;
    await navigator.clipboard.writeText(`${window.location.origin}/?room=${room.roomId}`);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`relative h-full w-full overflow-hidden bg-slate-950 ${shakeScreen ? 'animate-shake' : ''}`}>
      <BowlingScene
        key={room?.roomId ?? 'queue'}
        firstPerson={effectiveFirstPerson}
        standingPinIds={standingPins}
        aimInput={aimInput}
        showAimGuide={isMyTurn && !playback}
        guideMode={guideMode}
        activeBall={activeBall}
        activeModifier={room?.activeModifier.id ?? 'normal'}
        activeCurse={isWaitingLobby ? null : activePlayer?.activeCurse ?? null}
        alleyTheme={room?.alleyTheme ?? alleyTheme}
        crowdMood={crowdMood}
        players={room?.players ?? []}
        maxPlayers={maxPlayers}
        activePlayerIdx={scenePlayerIndex}
        viewTrackIndex={viewedTrackIndex}
        isKnockout={room?.gameMode === 'knockout'}
        hasCrown={hasCrown}
        callout={announcerToast ?? room?.lastCallout ?? null}
        distractionType={activeDistType}
        opponentLaneX={liveOpponentLaneX}
        playback={playback}
        skipReplaySignal={skipReplaySignal}
        onStageChange={setPlaybackStage}
        onPlaybackComplete={handlePlaybackComplete}
      />

      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col">
        <div className="pointer-events-auto flex items-center justify-between px-3 pt-2">
          <button type="button" onClick={onLeave} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/85 px-3 py-1.5 text-xs font-bold text-slate-200 backdrop-blur hover:bg-slate-800">
            <LogOut className="h-3.5 w-3.5" /> Leave
          </button>

          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => { if (viewedTrackIndex !== sceneTrackIndex) { setViewChoice('live'); setFirstPerson(true); } else setFirstPerson((v) => !v); }} className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-900/85 px-2.5 py-1.5 text-xs font-bold text-slate-200 backdrop-blur hover:bg-slate-800" title="Switch camera view (V)">
              <Eye className="h-3.5 w-3.5 text-cyan-300" /> {effectiveFirstPerson ? 'FPP' : '3P'}
            </button>
            <button type="button" onClick={() => setVoiceOn((v) => !v)} className={`rounded-xl border border-slate-700/80 bg-slate-900/85 p-1.5 backdrop-blur hover:bg-slate-800 ${voiceOn ? 'text-amber-300' : 'text-slate-500'}`} title="Toggle announcer voice">
              <Megaphone className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => { const next = !muted; soundManager.setMuted(next); setMuted(next); }} className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-1.5 text-slate-200 backdrop-blur hover:bg-slate-800">
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
            </button>
          </div>
        </div>

        {room && !isWaitingLobby && <TopScoreboard room={room} myPlayerId={myPlayerId} />}

        {room && !isWaitingLobby && trackCount > 1 && (
          <div className="pointer-events-auto mx-auto mt-1 flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-slate-700/70 bg-slate-950/85 px-2 py-1 text-[10px] font-bold text-slate-300 backdrop-blur-md">
            {room.matchType !== 'local' && <button type="button" aria-pressed={viewChoice === 'mine'} onClick={() => setViewChoice('mine')} className={`shrink-0 rounded-full px-2 py-1 ${viewChoice === 'mine' ? 'bg-amber-400 text-slate-950' : 'hover:bg-slate-700'}`}>My Lane</button>}
            <button type="button" aria-pressed={viewChoice === 'live'} onClick={() => setViewChoice('live')} className={`shrink-0 rounded-full px-2 py-1 ${viewChoice === 'live' || room.matchType === 'local' && viewChoice === 'mine' ? 'bg-cyan-400 text-slate-950' : 'hover:bg-slate-700'}`}>Live</button>
            {Array.from({ length: trackCount }, (_, index) => (
              <button key={index} type="button" aria-pressed={viewChoice === index} onClick={() => setViewChoice(index)} title={room.players.filter((_, playerIndex) => getPlayerTrackIndex(playerIndex, maxPlayers) === index).map((player) => player.name).join(', ') || 'Open lane'} className={`shrink-0 rounded-full px-2 py-1 ${viewChoice === index ? 'bg-emerald-400 text-slate-950' : 'hover:bg-slate-700'}`}>Lane {index + 1}</button>
            ))}
          </div>
        )}

        {isWaitingLobby && (
          <div className="pointer-events-auto mx-auto mt-2 w-full max-w-xl px-3">
            <div className="rounded-2xl border border-cyan-400/40 bg-slate-950/85 p-4 text-center shadow-2xl backdrop-blur-md">
              {isRandomQueue ? (
                <>
                  <div className="flex items-center justify-center gap-2 text-sm font-black text-fuchsia-300">
                    <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-400 animate-ping" /> Searching for opponent...
                  </div>
                  <button type="button" onClick={onSwitchToBot} className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-black text-slate-950">
                    <Bot className="h-3.5 w-3.5" /> Play vs AI Bot Instead
                  </button>
                </>
              ) : (
                <>
                  <div className="text-sm font-black text-cyan-300">
                    Waiting for players in Room <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-white">{room?.roomId}</span>
                  </div>
                  {room && <div className="mt-1 text-xs text-slate-300">{room.players.length}/{room.maxPlayers} players joined</div>}
                  {room && (
                    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                      {room.players.map((player) => (
                        <span key={player.id} className="rounded-full border border-slate-600 bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-white">
                          <span className="mr-1" style={{ color: player.ball.color }}>●</span>{player.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <button type="button" onClick={copyInviteLink} className="mt-2 inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950">
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Invite Link Copied!' : 'Copy Invite Link'}
                  </button>
                  {room?.matchType === 'friend' && myPlayerId === 'p1' && room.players.length >= 2 && (
                    <button type="button" onClick={onStartRoom} className="ml-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-black text-slate-950 hover:brightness-110">Start Match Now</button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Active Curse Warning Pill */}
      {room && !isWaitingLobby && activePlayer?.activeCurse && (
        <div className="pointer-events-none fixed left-1/2 top-44 z-30 -translate-x-1/2">
          <div className="rounded-full border border-rose-500/60 bg-rose-950/90 px-4 py-1 text-[11px] font-black uppercase tracking-wider text-rose-200 shadow-xl backdrop-blur">
            {getCurseById(activePlayer.activeCurse)?.badge} ACTIVE CURSE: {getCurseById(activePlayer.activeCurse)?.name} — {getCurseById(activePlayer.activeCurse)?.description}
          </div>
        </div>
      )}

      {/* Dynamic Alley Announcer Banner */}
      {announcerToast && (
        <div className="pointer-events-none fixed left-1/2 top-36 z-30 -translate-x-1/2 animate-popIn">
          <div className="rounded-full border border-amber-400/50 bg-slate-950/90 px-5 py-1.5 text-xs font-black tracking-widest text-amber-300 shadow-2xl backdrop-blur">
            🎙️ {announcerToast}
          </div>
        </div>
      )}

      {playbackStage === 'replay' && (
        <div className="pointer-events-auto fixed bottom-16 right-4 z-30 flex items-center gap-2 rounded-full border border-rose-400/50 bg-slate-950/85 px-3.5 py-1.5 shadow-2xl backdrop-blur-xl">
          <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
          <span className="text-[11px] font-black tracking-wider text-rose-200">REPLAY · 0.38×</span>
          <button type="button" onClick={() => setSkipReplaySignal((n) => n + 1)} className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-white/20">
            <FastForward className="h-3 w-3" /> Skip
          </button>
        </div>
      )}

      {playbackStage === 'celebrate' && (
        <div className="pointer-events-none fixed bottom-16 right-4 z-30 flex items-center gap-2 rounded-full border border-fuchsia-400/50 bg-slate-950/85 px-3.5 py-1.5 backdrop-blur-xl">
          <span className="h-2 w-2 rounded-full bg-fuchsia-400 animate-ping" />
          <span className="text-[10px] font-black uppercase tracking-wider text-fuchsia-200">Signature Celebration!</span>
        </div>
      )}

      {playbackStage === 'sweep' && (
        <div className="pointer-events-none fixed bottom-16 right-4 z-30 flex items-center gap-2 rounded-full border border-amber-400/40 bg-slate-950/80 px-3 py-1 backdrop-blur-xl">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Resetting Pins...</span>
        </div>
      )}

      {emoteToast && (
        <div className="pointer-events-none fixed left-1/2 top-48 z-30 -translate-x-1/2 animate-popIn">
          <div className="flex items-center gap-2 rounded-full border border-white/20 bg-slate-900/90 px-4 py-2 shadow-xl backdrop-blur">
            <span className="text-2xl">{emoteToast.emoji}</span>
            <span className="text-xs font-bold text-white">{emoteToast.playerName}</span>
          </div>
        </div>
      )}

      <StrikeOverlay outcome={overlay?.outcome ?? null} playerName={overlay?.name} knocked={overlay?.knocked} />
      {releaseFeedback && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2 rounded-full border bg-slate-950/90 px-4 py-2 text-[10px] font-black uppercase tracking-[0.16em] shadow-xl backdrop-blur-xl animate-popIn ${
            releaseFeedback === 'pinpoint'
              ? 'border-emerald-400/70 text-emerald-200 shadow-emerald-500/20'
              : releaseFeedback === 'on-pin'
                ? 'border-amber-400/70 text-amber-200 shadow-amber-500/20'
                : 'border-rose-400/70 text-rose-200 shadow-rose-500/20'
          }`}
        >
          {RELEASE_LABELS[releaseFeedback]}
        </div>
      )}

      {/* Left-edge Emotes + Right-edge Mind Game Distractions (when waiting on opponent!) */}
      {room && !isWaitingLobby && room.matchType !== 'local' && (
        <div className="pointer-events-auto fixed left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-full border border-white/10 bg-slate-950/60 p-1.5 shadow-xl backdrop-blur-xl">
          {QUICK_EMOTES.map((e) => (
            <button key={e.emoji} type="button" title={e.label} onClick={() => onEmote(e.emoji)} className="rounded-full p-1 text-base transition hover:scale-125 active:scale-95">
              {e.emoji}
            </button>
          ))}
        </div>
      )}

      {room && !isWaitingLobby && !isMyTurn && room.phase === 'aiming' && room.matchType !== 'local' && mePlayer && mePlayer.distractionsLeft > 0 && (
        <div className="pointer-events-auto fixed right-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-2xl border border-rose-500/40 bg-slate-950/75 p-2 shadow-2xl backdrop-blur-xl">
          <div className="text-center text-[9px] font-black uppercase tracking-wider text-rose-300">
            <Zap className="mx-auto mb-0.5 h-3 w-3" /> Troll (1)
          </div>
          <button type="button" onClick={() => onDistraction('miss_banner')} className="rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-black text-rose-200 hover:bg-rose-500/40">MISS!</button>
          <button type="button" onClick={() => onDistraction('flash_lights')} className="rounded-lg bg-amber-500/20 px-2 py-1 text-[10px] font-black text-amber-200 hover:bg-amber-500/40">FLASH</button>
          <button type="button" onClick={() => onDistraction('air_horn')} className="rounded-lg bg-fuchsia-500/20 px-2 py-1 text-[10px] font-black text-fuchsia-200 hover:bg-fuchsia-500/40">HORN</button>
        </div>
      )}

      <div className="pointer-events-none fixed inset-0 z-20">
        {isWaitingLobby ? (
          <ThrowControls value={aimInput} disabled={practiceRolling} label="Practice" onChange={handleAimChange} onThrow={handlePracticeThrow} />
        ) : isMyTurn ? (
          <ThrowControls
            value={aimInput}
            disabled={false}
            fastSweep={activePlayer?.activeCurse === 'fast_sweep'}
            callableShot={callableShot}
            calledShot={activePlayer?.calledShot ?? null}
            onCallShot={onCallShot}
            label={room?.matchType === 'local' ? `${activePlayer?.name}` : 'Your Turn'}
            onChange={handleAimChange}
            onThrow={(input) => {
              pendingReleasePinsRef.current = [...standingPins];
              onThrow(input);
            }}
          />
        ) : room && room.phase !== 'finished' && room.phase !== 'curse_draft' ? (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-slate-950/70 px-5 py-2 text-xs font-bold text-slate-300 shadow-xl backdrop-blur-xl"
          >
            {turnStatus}
          </div>
        ) : null}
      </div>

      {room && <CurseDraftModal room={room} myPlayerId={myPlayerId} onSelectCurse={onSelectCurse} />}
      {room && <PostMatchModal room={room} myPlayerId={myPlayerId} onRematch={onRematch} onExit={onLeave} />}
    </div>
  );
};
