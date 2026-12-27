import React, { useEffect, useMemo, useState } from 'react';
import type {
  AlleyThemeId,
  BallConfig,
  BotDifficulty,
  CalledShotType,
  CurseId,
  DistractionType,
  EmotePayload,
  GameMode,
  LiveAimUpdate,
  MatchType,
  RoomState,
  RoundPreset,
  ThrowInput,
  ThrowResult,
} from '@bowling-duo/shared';
import { getPlayerToken, getSocket } from './net/socketClient';
import { HomeScreen } from './pages/HomeScreen';
import { GameScreen } from './pages/GameScreen';
import { PuzzleScreen } from './pages/PuzzleScreen';

const DEFAULT_BALL: BallConfig = {
  color: '#ef4444',
  engraving: 'BD',
  finish: 'glossy',
  trail: 'flame',
  celebration: 'jump',
  headwear: 'headband',
};

export function App() {
  const initialRoomCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').toUpperCase().slice(0, 5);
  }, []);

  const [playerName, setPlayerName] = useState(() => localStorage.getItem('bd_name') || 'Bowler');
  const [alleyTheme, setAlleyTheme] = useState<AlleyThemeId>(() => (localStorage.getItem('bd_theme') as AlleyThemeId) || 'neon');
  const [ball, setBall] = useState<BallConfig>(() => {
    try {
      const saved = localStorage.getItem('bd_ball');
      return saved ? { ...DEFAULT_BALL, ...(JSON.parse(saved) as BallConfig) } : DEFAULT_BALL;
    } catch {
      return DEFAULT_BALL;
    }
  });

  const [screen, setScreen] = useState<'home' | 'game' | 'puzzle'>('home');
  const [room, setRoom] = useState<RoomState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string>('p1');
  const [isRandomQueue, setIsRandomQueue] = useState(false);
  const [latestThrow, setLatestThrow] = useState<ThrowResult | null>(null);
  const [latestEmote, setLatestEmote] = useState<EmotePayload | null>(null);
  const [opponentAim, setOpponentAim] = useState<{ playerId: string; laneX: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastMatchPrefs, setLastMatchPrefs] = useState<{ gameMode: GameMode; totalRounds: RoundPreset }>({ gameMode: 'curse_draft', totalRounds: 5 });

  useEffect(() => { localStorage.setItem('bd_name', playerName); }, [playerName]);
  useEffect(() => { localStorage.setItem('bd_ball', JSON.stringify(ball)); }, [ball]);
  useEffect(() => { localStorage.setItem('bd_theme', alleyTheme); }, [alleyTheme]);

  useEffect(() => {
    const socket = getSocket();
    const onRoomState = (next: RoomState) => { setRoom(next); setIsRandomQueue(false); setScreen('game'); };
    const onThrowResult = (res: ThrowResult) => setLatestThrow(res);
    const onEmote = (em: EmotePayload) => setLatestEmote(em);
    const onQueueMatched = () => setIsRandomQueue(false);
    const onOpponentAim = (payload: { playerId: string; laneX: number }) => setOpponentAim(payload);

    socket.on('room_state', onRoomState);
    socket.on('throw_result', onThrowResult);
    socket.on('emote', onEmote);
    socket.on('queue_matched', onQueueMatched);
    socket.on('opponent_aim', onOpponentAim);

    return () => {
      socket.off('room_state', onRoomState);
      socket.off('throw_result', onThrowResult);
      socket.off('emote', onEmote);
      socket.off('queue_matched', onQueueMatched);
      socket.off('opponent_aim', onOpponentAim);
    };
  }, []);

  const handleStartMatch = (opts: {
    matchType: MatchType;
    gameMode: GameMode;
    alleyTheme: AlleyThemeId;
    totalRounds: RoundPreset;
    maxPlayers?: number;
    botDifficulty: BotDifficulty;
    joinRoomCode?: string;
  }) => {
    setErrorMsg(null);
    setLatestThrow(null);
    setOpponentAim(null);
    setLastMatchPrefs({ gameMode: opts.gameMode, totalRounds: opts.totalRounds });

    const socket = getSocket();
    const playerToken = getPlayerToken();

    if (opts.matchType === 'friend' && opts.joinRoomCode) {
      socket.emit('join_friend_room', { roomId: opts.joinRoomCode, playerName, playerToken, ball, matchType: 'friend', gameMode: opts.gameMode, alleyTheme: opts.alleyTheme, totalRounds: opts.totalRounds }, (res: { ok: boolean; error?: string; playerId?: string; room?: RoomState }) => {
        if (!res.ok) { setErrorMsg(res.error ?? 'Could not join room'); return; }
        if (res.playerId) setMyPlayerId(res.playerId);
        if (res.room) setRoom(res.room);
        setScreen('game');
      });
      return;
    }

    if (opts.matchType === 'random') {
      setIsRandomQueue(true); setRoom(null); setScreen('game');
      socket.emit('join_random_queue', { playerName, playerToken, ball, matchType: 'random', gameMode: opts.gameMode, alleyTheme: opts.alleyTheme, totalRounds: opts.totalRounds }, (res: { ok: boolean; matched?: boolean; playerId?: string }) => {
        if (res.matched && res.playerId) { setMyPlayerId(res.playerId); setIsRandomQueue(false); }
        else setMyPlayerId('p1');
      });
      return;
    }

    socket.emit('create_room', { playerName, playerToken, ball, matchType: opts.matchType, gameMode: opts.gameMode, alleyTheme: opts.alleyTheme, totalRounds: opts.totalRounds, maxPlayers: opts.maxPlayers, botDifficulty: opts.botDifficulty }, (res: { ok: boolean; playerId?: string; room?: RoomState }) => {
      if (res.playerId) setMyPlayerId(res.playerId);
      if (res.room) setRoom(res.room);
      setIsRandomQueue(false); setScreen('game');
    });
  };

  const handleLeave = () => {
    getSocket().emit('leave_random_queue');
    setIsRandomQueue(false); setRoom(null); setLatestThrow(null); setOpponentAim(null); setScreen('home');
    if (window.location.search) window.history.replaceState({}, '', '/');
  };

  const handleSwitchToBot = () => {
    getSocket().emit('leave_random_queue');
    handleStartMatch({ matchType: 'bot', gameMode: lastMatchPrefs.gameMode, alleyTheme, totalRounds: lastMatchPrefs.totalRounds, botDifficulty: 'pro' });
  };

  if (screen === 'puzzle') {
    return <PuzzleScreen myBall={ball} alleyTheme={alleyTheme} onExit={() => setScreen('home')} />;
  }

  if (screen === 'home') {
    return (
      <HomeScreen
        playerName={playerName}
        onPlayerNameChange={setPlayerName}
        ball={ball}
        onBallChange={setBall}
        alleyTheme={alleyTheme}
        onThemeChange={setAlleyTheme}
        initialRoomCode={initialRoomCode}
        errorMsg={errorMsg}
        onOpenPuzzles={() => setScreen('puzzle')}
        onStartMatch={handleStartMatch}
      />
    );
  }

  return (
    <GameScreen
      room={room}
      myPlayerId={myPlayerId}
      myBall={ball}
      alleyTheme={alleyTheme}
      isRandomQueue={isRandomQueue}
      latestThrow={latestThrow}
      latestEmote={latestEmote}
      opponentAim={opponentAim}
      onThrow={(input: ThrowInput) => getSocket().emit('submit_throw', input)}
      onAimUpdate={(u: LiveAimUpdate) => getSocket().emit('aim_update', u)}
      onDistraction={(type: DistractionType) => getSocket().emit('trigger_distraction', { type })}
      onCallShot={(shot: CalledShotType) => getSocket().emit('call_shot', { shot })}
      onSelectCurse={(curseId: CurseId) => getSocket().emit('select_curse', { curseId })}
      onEmote={(emoji: string) => getSocket().emit('send_emote', { emoji })}
      onRematch={() => getSocket().emit('vote_rematch')}
      onStartRoom={() => getSocket().emit('start_friend_room')}
      onSwitchToBot={handleSwitchToBot}
      onLeave={handleLeave}
    />
  );
}

export default App;
