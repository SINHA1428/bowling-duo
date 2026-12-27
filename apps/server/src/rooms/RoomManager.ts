import type { Server } from 'socket.io';
import {
  BALL_COLORS,
  MAX_MATCH_PLAYERS,
  calculateFrames,
  computeBotThrow,
  detectSplit,
  isFrameComplete,
  pickRandomCurseOptions,
  pickRoundModifier,
  RECONNECT_GRACE_MS,
  TURN_TIMEOUT_MS,
  type ActiveDistraction,
  type AlleyThemeId,
  type BallConfig,
  type BotDifficulty,
  type CalledShotType,
  type CurseId,
  type DistractionType,
  type EmotePayload,
  type FrameScore,
  type GameMode,
  type LiveAimUpdate,
  type MatchType,
  type PendingCurseDraft,
  type PlayerState,
  type RoomState,
  type ThrowInput,
  type ThrowOutcome,
  type ThrowResult,
} from '@bowling-duo/shared';
import { simulateThrow } from '../physics/laneSim.js';

interface InternalPlayer extends PlayerState {
  token: string;
  socketId: string | null;
  disconnectTimer?: ReturnType<typeof setTimeout>;
  rawFrames: FrameScore[];
}

interface InternalRoom {
  roomId: string;
  maxPlayers: number;
  matchType: MatchType;
  gameMode: GameMode;
  alleyTheme: AlleyThemeId;
  totalRounds: number;
  baseRounds: number;
  botDifficulty: BotDifficulty;
  phase: RoomState['phase'];
  currentPlayerIndex: number;
  currentFrame: number;
  currentRollInFrame: number;
  standingPinIds: number[];
  players: InternalPlayer[];
  winnerId: string | null;
  isTieBreaker: boolean;
  tieBreakerPlayerIds: Set<string> | null;
  rematchVotes: Set<string>;
  turnDeadlineMs: number | null;
  turnTimer?: ReturnType<typeof setTimeout>;
  botTimer?: ReturnType<typeof setTimeout>;
  curseTimer?: ReturnType<typeof setTimeout>;
  rollingLock: boolean;
  activeDistraction: ActiveDistraction | null;
  pendingCurseDraft: PendingCurseDraft | null;
  lastCallout: string | null;
  defendingChampName: string | null;
  frameGoldenPinId: number | null;
  goldenPinId: number | null;
}

const ALL_PINS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const CURSE_DRAFT_MS = 12_000;

/**
 * Picks a Golden Money Pin (+20 bonus) for the frame so both players face the same pin slot.
 * Guaranteed on odd frames (Rounds 2, 4, 6, 8, 10) and 40% chance on other frames.
 */
function pickGoldenPinForFrame(frameIdx: number): number | null {
  if (frameIdx % 2 === 1 || Math.random() < 0.4) {
    // Prefer exciting pins (avoid head pin 0 only rarely; any of 1..9 or 0 works)
    return 1 + Math.floor(Math.random() * 9);
  }
  return null;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function emptyFrames(count: number): FrameScore[] {
  return Array.from({ length: count }, () => ({
    rolls: [],
    cumulativeScore: null,
    isStrike: false,
    isSpare: false,
    isSplit: false,
  }));
}

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, { roomId: string; playerId: string }>();

  constructor(private io: Server) {}

  private toPublicState(room: InternalRoom): RoomState {
    const now = Date.now();
    return {
      roomId: room.roomId,
      maxPlayers: room.maxPlayers,
      matchType: room.matchType,
      gameMode: room.gameMode,
      alleyTheme: room.alleyTheme,
      totalRounds: room.totalRounds,
      phase: room.phase,
      currentPlayerIndex: room.currentPlayerIndex,
      currentFrame: room.currentFrame,
      currentRollInFrame: room.currentRollInFrame,
      standingPinIds: [...room.standingPinIds],
      activeModifier: pickRoundModifier(room.currentFrame, room.gameMode),
      turnDeadlineMs: room.turnDeadlineMs,
      players: room.players.map((p) => ({
        id: p.id, name: p.name, isBot: p.isBot, connected: p.connected,
        ball: p.ball, frames: p.frames, totalScore: p.totalScore,
        streak: p.streak, maxScore: p.maxScore, hearts: p.hearts,
        distractionsLeft: p.distractionsLeft, calledShot: p.calledShot,
        activeCurse: p.activeCurse, bonusPoints: p.bonusPoints,
      })),
      winnerId: room.winnerId,
      isTieBreaker: room.isTieBreaker,
      rematchVotes: Array.from(room.rematchVotes),
      activeDistraction: room.activeDistraction && room.activeDistraction.expiresAtMs > now ? room.activeDistraction : null,
      pendingCurseDraft: room.pendingCurseDraft,
      lastCallout: room.lastCallout,
      defendingChampName: room.defendingChampName,
      goldenPinId: room.goldenPinId,
    };
  }

  private emitRoomState(room: InternalRoom) {
    this.io.to(room.roomId).emit('room_state', this.toPublicState(room));
  }

  private recomputeScores(room: InternalRoom) {
    for (const p of room.players) {
      const calc = calculateFrames(p.rawFrames, room.totalRounds);
      p.frames = calc.frames;
      p.totalScore = calc.totalScore + p.bonusPoints;
      p.streak = calc.streak;
      p.maxScore = calc.maxScore + p.bonusPoints;
    }
  }

  private makePlayer(opts: {
    id: string; name: string; isBot: boolean; ball: BallConfig;
    token: string; socketId: string | null; totalRounds: number;
  }): InternalPlayer {
    return {
      id: opts.id,
      name: opts.name.trim().slice(0, 16) || 'Player',
      isBot: opts.isBot,
      connected: true,
      ball: opts.ball,
      token: opts.token,
      socketId: opts.socketId,
      rawFrames: emptyFrames(opts.totalRounds),
      frames: emptyFrames(opts.totalRounds),
      totalScore: 0, streak: 0, maxScore: opts.totalRounds * 30,
      hearts: 3, distractionsLeft: 1, calledShot: null,
      activeCurse: null, bonusPoints: 0,
    };
  }

  createRoom(opts: {
    socketId: string; playerName: string; playerToken: string; ball: BallConfig;
    matchType: MatchType; gameMode: GameMode; alleyTheme?: AlleyThemeId;
    totalRounds: number; botDifficulty?: BotDifficulty;
    maxPlayers?: number;
    secondPlayer?: { socketId: string | null; playerName: string; playerToken: string; ball: BallConfig; isBot?: boolean };
  }): { room: RoomState; playerId: string } {
    let roomId = makeRoomCode();
    while (this.rooms.has(roomId)) roomId = makeRoomCode();

    const totalRounds = opts.gameMode === 'knockout' ? 10 : opts.totalRounds;
    const requestedPlayers = Number.isInteger(opts.maxPlayers) ? opts.maxPlayers! : 2;
    const maxPlayers = opts.matchType === 'friend' || opts.matchType === 'local'
      ? Math.max(2, Math.min(MAX_MATCH_PLAYERS, requestedPlayers)) : 2;
    const players: InternalPlayer[] = [
      this.makePlayer({
        id: 'p1', name: opts.playerName || 'Player 1', isBot: false,
        ball: opts.ball, token: opts.playerToken, socketId: opts.socketId, totalRounds,
      }),
    ];

    if (opts.matchType === 'bot') {
      const diff = opts.botDifficulty ?? 'pro';
      const botColor = BALL_COLORS.find((c) => c.hex !== opts.ball.color)?.hex ?? '#a855f7';
      players.push(this.makePlayer({
        id: 'p2', name: diff === 'sharpshooter' ? 'Ace Bot' : diff === 'pro' ? 'Pro Bot' : 'Rookie Bot',
        isBot: true,
        ball: { color: botColor, engraving: 'AI', finish: 'neon', trail: diff === 'sharpshooter' ? 'lightning' : 'ice', celebration: 'dab', headwear: 'cap' },
        token: 'bot', socketId: null, totalRounds,
      }));
    } else if (opts.matchType === 'local') {
      const otherColors = BALL_COLORS.filter((color) => color.hex !== opts.ball.color);
      for (let seat = 2; seat <= maxPlayers; seat++) {
        players.push(this.makePlayer({
          id: `p${seat}`, name: `Player ${seat}`, isBot: false,
          ball: { color: otherColors[(seat - 2) % otherColors.length].hex, engraving: `P${seat}`, finish: 'glossy', trail: 'flame', celebration: 'moonwalk' },
          token: `${opts.playerToken}-p${seat}`, socketId: opts.socketId, totalRounds,
        }));
      }
    } else if (opts.secondPlayer) {
      players.push(this.makePlayer({
        id: 'p2', name: opts.secondPlayer.playerName || 'Player 2',
        isBot: Boolean(opts.secondPlayer.isBot), ball: opts.secondPlayer.ball,
        token: opts.secondPlayer.playerToken, socketId: opts.secondPlayer.socketId, totalRounds,
      }));
    }

    const room: InternalRoom = {
      roomId, maxPlayers, matchType: opts.matchType, gameMode: opts.gameMode,
      alleyTheme: opts.alleyTheme ?? 'neon', totalRounds, baseRounds: totalRounds,
      botDifficulty: opts.botDifficulty ?? 'pro',
      phase: players.length === maxPlayers ? 'aiming' : 'waiting',
      currentPlayerIndex: 0, currentFrame: 0, currentRollInFrame: 0,
      standingPinIds: [...ALL_PINS], players, winnerId: null, isTieBreaker: false,
      tieBreakerPlayerIds: null,
      rematchVotes: new Set(), turnDeadlineMs: null, rollingLock: false,
      activeDistraction: null, pendingCurseDraft: null, lastCallout: null, defendingChampName: null,
      frameGoldenPinId: pickGoldenPinForFrame(0),
      goldenPinId: null,
    };

    room.goldenPinId = room.frameGoldenPinId;
    this.rooms.set(roomId, room);
    this.socketToRoom.set(opts.socketId, { roomId, playerId: 'p1' });
    this.io.sockets.sockets.get(opts.socketId)?.join(roomId);
    if (opts.secondPlayer?.socketId) {
      this.socketToRoom.set(opts.secondPlayer.socketId, { roomId, playerId: 'p2' });
      this.io.sockets.sockets.get(opts.secondPlayer.socketId)?.join(roomId);
    }
    if (room.phase === 'aiming') this.scheduleTurn(room);
    this.emitRoomState(room);
    return { room: this.toPublicState(room), playerId: 'p1' };
  }

  joinFriendRoom(opts: {
    roomId: string; socketId: string; playerName: string; playerToken: string; ball: BallConfig;
  }): { ok: true; room: RoomState; playerId: string } | { ok: false; error: string } {
    const code = opts.roomId.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found. Check the code or ask your friend for a new link.' };

    const existing = room.players.find((p) => p.token === opts.playerToken && !p.isBot);
    if (existing) {
      if (existing.disconnectTimer) clearTimeout(existing.disconnectTimer);
      existing.disconnectTimer = undefined;
      existing.socketId = opts.socketId;
      existing.connected = true;
      this.socketToRoom.set(opts.socketId, { roomId: code, playerId: existing.id });
      this.io.sockets.sockets.get(opts.socketId)?.join(code);
      this.emitRoomState(room);
      return { ok: true, room: this.toPublicState(room), playerId: existing.id };
    }
    if (room.matchType !== 'friend' || room.phase !== 'waiting') return { ok: false, error: 'This match has already started.' };
    if (room.players.length >= room.maxPlayers) return { ok: false, error: `This lane is already full (${room.maxPlayers}/${room.maxPlayers} players).` };

    const playerId = `p${room.players.length + 1}`;
    room.players.push(this.makePlayer({
      id: playerId, name: opts.playerName || `Player ${room.players.length + 1}`, isBot: false,
      ball: opts.ball, token: opts.playerToken, socketId: opts.socketId, totalRounds: room.totalRounds,
    }));
    if (room.players.length === room.maxPlayers) room.phase = 'aiming';
    this.socketToRoom.set(opts.socketId, { roomId: code, playerId });
    this.io.sockets.sockets.get(opts.socketId)?.join(code);
    if (room.phase === 'aiming') this.scheduleTurn(room);
    this.emitRoomState(room);
    return { ok: true, room: this.toPublicState(room), playerId };
  }

  startFriendRoom(socketId: string): { ok: boolean; error?: string } {
    const link = this.socketToRoom.get(socketId);
    const room = link && this.rooms.get(link.roomId);
    if (!room || room.matchType !== 'friend' || link?.playerId !== 'p1' || room.phase !== 'waiting') {
      return { ok: false, error: 'Only the host can start a waiting friend room.' };
    }
    if (room.players.length < 2) return { ok: false, error: 'Invite at least one more player.' };
    room.phase = 'aiming';
    this.scheduleTurn(room);
    this.emitRoomState(room);
    return { ok: true };
  }

  private scheduleTurn(room: InternalRoom) {
    this.clearTimers(room);
    if (room.phase !== 'aiming') { room.turnDeadlineMs = null; return; }
    const activePlayer = room.players[room.currentPlayerIndex];
    if (!activePlayer) return;

    if (activePlayer.isBot) {
      room.turnDeadlineMs = null;
      room.botTimer = setTimeout(() => {
        const botThrow = computeBotThrow(room.standingPinIds, room.botDifficulty);
        void this.executeThrow(room, activePlayer, botThrow);
      }, 1150);
      return;
    }

    room.turnDeadlineMs = Date.now() + TURN_TIMEOUT_MS;
    room.turnTimer = setTimeout(() => {
      if (room.phase === 'aiming' && !room.rollingLock) {
        void this.executeThrow(room, activePlayer, { laneX: 0, angleDeg: (Math.random() - 0.5) * 8, speed: 7.2, spin: 0 });
      }
    }, TURN_TIMEOUT_MS);
  }

  private clearTimers(room: InternalRoom) {
    if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = undefined; }
    if (room.botTimer) { clearTimeout(room.botTimer); room.botTimer = undefined; }
    if (room.curseTimer) { clearTimeout(room.curseTimer); room.curseTimer = undefined; }
  }

  handleAimUpdate(socketId: string, update: LiveAimUpdate) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'aiming' || room.matchType === 'local') return;
    const active = room.players[room.currentPlayerIndex];
    if (!active || active.id !== link.playerId) return;
    this.io.to(room.roomId).emit('opponent_aim', {
      playerId: active.id,
      laneX: Math.max(-0.42, Math.min(0.42, Number(update.laneX) || 0)),
      spin: Math.max(-0.85, Math.min(0.85, Number(update.spin) || 0)),
      speed: Math.max(5.0, Math.min(13.5, Number(update.speed) || 10.2)),
    });
  }

  handleDistraction(socketId: string, type: DistractionType) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'aiming' || room.matchType === 'local') return;
    const sender = room.players.find((p) => p.id === link.playerId);
    const active = room.players[room.currentPlayerIndex];
    if (!sender || !active || sender.id === active.id || sender.distractionsLeft <= 0) return;

    sender.distractionsLeft -= 1;
    room.activeDistraction = { type, fromPlayerId: sender.id, fromName: sender.name, expiresAtMs: Date.now() + 2600 };
    this.emitRoomState(room);
  }

  handleCallShot(socketId: string, shot: CalledShotType) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'aiming') return;
    const active = room.players[room.currentPlayerIndex];
    if (!active || (room.matchType !== 'local' && active.id !== link.playerId)) return;
    if (shot === 'strike' && room.currentRollInFrame !== 0) return;
    if (shot === 'spare' && room.currentRollInFrame !== 1) return;

    active.calledShot = active.calledShot === shot ? null : shot;
    room.lastCallout = active.calledShot ? `${active.name.toUpperCase()} CALLED ${active.calledShot.toUpperCase()}!` : null;
    this.emitRoomState(room);
  }

  handleSelectCurse(socketId: string, curseId: CurseId) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'curse_draft' || !room.pendingCurseDraft) return;
    if (room.matchType !== 'local' && room.pendingCurseDraft.chooserId !== link.playerId) return;
    this.applyCurseChoice(room, curseId);
  }

  private applyCurseChoice(room: InternalRoom, curseId: CurseId) {
    if (!room.pendingCurseDraft) return;
    this.clearTimers(room);
    const target = room.players.find((p) => p.id === room.pendingCurseDraft!.targetId);
    const picked = room.pendingCurseDraft.options.find((o) => o.id === curseId);
    if (target && picked) {
      target.activeCurse = curseId;
      room.lastCallout = `${target.name.toUpperCase()} CURSED: ${picked.name.toUpperCase()}!`;
    }
    room.pendingCurseDraft = null;
    room.currentFrame += 1;
    room.currentPlayerIndex = 0;
    room.currentRollInFrame = 0;
    room.standingPinIds = [...ALL_PINS];
    room.frameGoldenPinId = pickGoldenPinForFrame(room.currentFrame);
    room.goldenPinId = room.frameGoldenPinId;
    for (const p of room.players) { p.distractionsLeft = 1; p.calledShot = null; }
    room.phase = 'aiming';
    room.rollingLock = false;
    this.scheduleTurn(room);
    this.emitRoomState(room);
  }

  async handleThrow(socketId: string, input: ThrowInput) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'aiming' || room.rollingLock) return;
    const activePlayer = room.players[room.currentPlayerIndex];
    if (!activePlayer || (room.matchType !== 'local' && activePlayer.id !== link.playerId)) return;
    await this.executeThrow(room, activePlayer, input);
  }

  private async executeThrow(room: InternalRoom, player: InternalPlayer, input: ThrowInput) {
    if (room.rollingLock || room.phase !== 'aiming') return;
    room.rollingLock = true;
    this.clearTimers(room);
    room.phase = 'rolling';
    room.turnDeadlineMs = null;
    room.activeDistraction = null;
    this.emitRoomState(room);

    const modifier = pickRoundModifier(room.currentFrame, room.gameMode);
    const activeCurse = player.activeCurse;
    const sim = await simulateThrow(input, room.standingPinIds, modifier.id, activeCurse);

    const isFoul = Boolean(input.isFoul);
    const scoredPins = isFoul ? 0 : sim.knockedThisRoll;
    const nextStanding = isFoul ? [...room.standingPinIds] : sim.remainingPinIds;
    const frameIdx = room.currentFrame;
    const rollIdx = room.currentRollInFrame;
    const frameObj = player.rawFrames[frameIdx];
    const isFinalFrame = frameIdx === room.totalRounds - 1;

    frameObj.rolls.push(scoredPins);
    if (modifier.id !== 'normal') frameObj.modifier = modifier.id;

    const totalInFrame = frameObj.rolls.reduce((a, b) => a + b, 0);
    let outcome: ThrowOutcome = 'open';
    if (isFoul) outcome = 'foul';
    else if (sim.isGutter) outcome = 'gutter';
    else if (rollIdx === 0 && scoredPins === 10) { frameObj.isStrike = true; outcome = 'strike'; }
    else if (isFinalFrame && scoredPins === 10 && nextStanding.length === 0) outcome = 'strike';
    else if (nextStanding.length === 0) { if (rollIdx === 1) frameObj.isSpare = true; outcome = 'spare'; }
    else if (rollIdx === 0 && detectSplit(nextStanding)) { frameObj.isSplit = true; outcome = 'split'; }

    const calledShot: CalledShotType = player.calledShot;
    let calledShotHit = false;
    if (calledShot) {
      if ((calledShot === 'strike' && outcome === 'strike') || (calledShot === 'spare' && outcome === 'spare')) {
        calledShotHit = true;
        player.bonusPoints += 15;
      }
      player.calledShot = null;
    }

    const activeGoldenPinId = room.goldenPinId;
    let goldenPinHit = false;
    if (activeGoldenPinId !== null && !isFoul && !nextStanding.includes(activeGoldenPinId)) {
      goldenPinHit = true;
      player.bonusPoints += 20;
      room.goldenPinId = null;
    }

    this.recomputeScores(room);

    let announcerCallout: string | null = null;
    if (calledShotHit) announcerCallout = 'CLUTCH CALL! +15 BONUS!';
    else if (calledShot && !calledShotHit) announcerCallout = 'CHOKE ALERT! CALLED & MISSED!';
    else if (outcome === 'strike') announcerCallout = player.streak >= 3 ? `TURKEY! ${player.streak} IN A ROW!` : player.streak === 2 ? 'DOUBLE! ON FIRE!' : 'BOOM! STRIKE!';
    else if (outcome === 'spare') announcerCallout = 'CLEAN PICKUP! SPARE!';
    else if (outcome === 'split') announcerCallout = (nextStanding.includes(6) && nextStanding.includes(9) && nextStanding.length === 2) ? 'OH! THE 7–10 SPLIT!' : 'TOUGH SPLIT!';
    else if (outcome === 'gutter') announcerCallout = 'GUTTER?! NO WAY!';
    else if (outcome === 'foul') announcerCallout = 'OVER THE LINE! FOUL!';
    if (goldenPinHit) {
      announcerCallout = announcerCallout ? `GOLD PIN +20! ${announcerCallout}` : 'GOLDEN PIN! +20 BONUS!';
    }
    room.lastCallout = announcerCallout;

    const result: ThrowResult = {
      playerId: player.id, frameIndex: frameIdx, rollIndex: rollIdx,
      knockedThisRoll: scoredPins, standingPinIds: nextStanding, totalKnockedInFrame: totalInFrame,
      outcome, frames: sim.frames, modifier: modifier.id, curse: activeCurse,
      ballRadius: sim.ballRadius, pinScale: sim.pinScale, isFoul,
      calledShot, calledShotHit, announcerCallout,
      goldenPinId: activeGoldenPinId, goldenPinHit,
    };

    this.io.to(room.roomId).emit('throw_result', result);

    const lastSimMs = (sim.frames[sim.frames.length - 1]?.t ?? 2.2) * 1000;
    const hasReplay = !isFoul && (outcome === 'strike' || outcome === 'split');
    const hasCeleb = outcome === 'strike' || outcome === 'spare';
    const simDurationMs = isFoul ? 2200 : hasReplay ? Math.min(11800, Math.max(7000, lastSimMs + 6850)) : hasCeleb ? Math.min(9200, Math.max(5500, lastSimMs + 4550)) : Math.min(7400, Math.max(3900, lastSimMs + 2750));

    setTimeout(() => {
      if (!this.rooms.has(room.roomId)) return;
      this.advanceAfterRoll(room, player, nextStanding);
    }, simDurationMs);
  }

  private advanceAfterRoll(room: InternalRoom, player: InternalPlayer, remainingPinIds: number[]) {
    const frameIdx = room.currentFrame;
    const frameObj = player.rawFrames[frameIdx];
    if (!isFrameComplete(frameObj, room.totalRounds, frameIdx)) {
      room.currentRollInFrame += 1;
      room.standingPinIds = remainingPinIds.length === 0 ? [...ALL_PINS] : remainingPinIds;
      room.phase = 'aiming';
      room.rollingLock = false;
      this.scheduleTurn(room);
      this.emitRoomState(room);
      return;
    }

    player.activeCurse = null;
    player.calledShot = null;
    room.currentRollInFrame = 0;
    room.standingPinIds = [...ALL_PINS];

    const canBowl = (p: InternalPlayer) =>
      (room.gameMode !== 'knockout' || p.hearts > 0) &&
      (!room.tieBreakerPlayerIds || room.tieBreakerPlayerIds.has(p.id));
    const firstEligibleIndex = () => room.players.findIndex(canBowl);

    const nextPlayerIndex = room.players.findIndex((p, index) =>
      index > room.currentPlayerIndex && canBowl(p)
    );
    if (nextPlayerIndex !== -1) {
      room.currentPlayerIndex = nextPlayerIndex;
      room.goldenPinId = room.frameGoldenPinId;
      room.phase = 'aiming';
      room.rollingLock = false;
      this.scheduleTurn(room);
      this.emitRoomState(room);
      return;
    }

    if (room.gameMode === 'knockout' && !room.isTieBreaker) {
      const contenders = room.players.filter(canBowl);
      const pinsThisFrame = (p: InternalPlayer) => p.rawFrames[frameIdx]?.rolls.reduce((a, b) => a + b, 0) ?? 0;
      const fewestPins = Math.min(...contenders.map(pinsThisFrame));
      const lowest = contenders.filter((p) => pinsThisFrame(p) === fewestPins);
      if (lowest.length === 1) {
        lowest[0].hearts = Math.max(0, lowest[0].hearts - 1);
        room.lastCallout = `${lowest[0].name.toUpperCase()} LOST A HEART!`;
      } else room.lastCallout = 'TIED LOW ROUND! NO HEARTS LOST!';

      const survivors = room.players.filter((p) => p.hearts > 0);
      if (survivors.length === 1) {
        const winner = survivors[0];
        room.phase = 'finished'; room.rollingLock = false; room.turnDeadlineMs = null;
        room.winnerId = winner.id; room.defendingChampName = winner.name;
        room.lastCallout = `KNOCKOUT! ${winner.name.toUpperCase()} WINS!`;
        this.emitRoomState(room);
        return;
      }
    }

    if (room.gameMode === 'curse_draft' && room.currentFrame + 1 < room.totalRounds) {
      // Compare raw knocked pins + bonusPoints so un-resolved strikes/spares (where cumulativeScore is still null!)
      // accurately determine who is leading & who is trailing!
      const rawScore = (pl: InternalPlayer) =>
        pl.rawFrames.reduce((sum, f) => sum + f.rolls.reduce((a, b) => a + b, 0), 0) + pl.bonusPoints;
      const ordered = [...room.players].sort((a, b) => rawScore(a) - rawScore(b));
      const lowestScore = rawScore(ordered[0]);
      const trailing = ordered.filter((p) => rawScore(p) === lowestScore);
      const chooser = trailing[room.currentFrame % trailing.length];
      const leaders = ordered.filter((p) => p.id !== chooser.id);
      const highestScore = rawScore(leaders[leaders.length - 1]);
      const leading = leaders.filter((p) => rawScore(p) === highestScore);
      const target = leading[room.currentFrame % leading.length];
      const options = pickRandomCurseOptions(3);
      room.pendingCurseDraft = { chooserId: chooser.id, targetId: target.id, options, deadlineMs: Date.now() + CURSE_DRAFT_MS };
      room.phase = 'curse_draft'; room.rollingLock = false; room.turnDeadlineMs = null;
      room.lastCallout = `CURSE DRAFT! ${chooser.name.toUpperCase()} PICKS!`;
      this.emitRoomState(room);
      if (chooser.isBot) {
        const botPick = options[Math.floor(Math.random() * options.length)];
        room.botTimer = setTimeout(() => this.applyCurseChoice(room, botPick.id), 1600);
      } else {
        room.curseTimer = setTimeout(() => {
          if (room.phase === 'curse_draft' && room.pendingCurseDraft) {
            this.applyCurseChoice(room, options[0].id);
          }
        }, CURSE_DRAFT_MS);
      }
      return;
    }

    if (room.currentFrame + 1 < room.totalRounds) {
      room.currentFrame += 1; room.currentPlayerIndex = firstEligibleIndex();
      room.frameGoldenPinId = pickGoldenPinForFrame(room.currentFrame);
      room.goldenPinId = room.frameGoldenPinId;
      for (const p of room.players) { p.distractionsLeft = 1; p.calledShot = null; }
      room.phase = 'aiming'; room.rollingLock = false;
      this.scheduleTurn(room);
      this.emitRoomState(room);
      return;
    }

    const eligible = room.players.filter(canBowl);
    const topScore = Math.max(...eligible.map((p) => p.totalScore));
    const tiedLeaders = eligible.filter((p) => p.totalScore === topScore);
    if (tiedLeaders.length > 1) {
      room.isTieBreaker = true; room.totalRounds += 1; room.lastCallout = 'SUDDEN DEATH TIEBREAKER!';
      room.tieBreakerPlayerIds = new Set(tiedLeaders.map((p) => p.id));
      for (const p of room.players) { p.distractionsLeft = 1; p.rawFrames.push({ rolls: [], cumulativeScore: null, isStrike: false, isSpare: false, isSplit: false }); }
      this.recomputeScores(room);
      room.currentFrame += 1; room.currentPlayerIndex = firstEligibleIndex();
      room.frameGoldenPinId = pickGoldenPinForFrame(room.currentFrame);
      room.goldenPinId = room.frameGoldenPinId;
      room.phase = 'aiming'; room.rollingLock = false;
      this.scheduleTurn(room); this.emitRoomState(room);
      return;
    }

    const winner = eligible.reduce((best, p) => p.totalScore > best.totalScore ? p : best);
    room.phase = 'finished'; room.rollingLock = false; room.turnDeadlineMs = null;
    room.winnerId = winner?.id ?? null; room.defendingChampName = winner?.name ?? null;
    this.emitRoomState(room);
  }

  sendEmote(socketId: string, emoji: string, text?: string) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    const player = room?.players.find((p) => p.id === link.playerId);
    if (!room || !player) return;
    const payload: EmotePayload = { playerId: player.id, playerName: player.name, emoji, text };
    this.io.to(room.roomId).emit('emote', payload);
  }

  voteRematch(socketId: string) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    const room = this.rooms.get(link.roomId);
    if (!room || room.phase !== 'finished') return;
    room.rematchVotes.add(link.playerId);
    const needed = room.matchType === 'local' ? 1 : room.players.filter((p) => !p.isBot).length;
    if (room.rematchVotes.size >= needed) {
      room.totalRounds = room.baseRounds; room.isTieBreaker = false; room.tieBreakerPlayerIds = null; room.winnerId = null;
      room.currentFrame = 0; room.currentRollInFrame = 0; room.currentPlayerIndex = 0;
      room.standingPinIds = [...ALL_PINS]; room.rematchVotes.clear();
      room.pendingCurseDraft = null; room.activeDistraction = null; room.lastCallout = 'REMATCH! BOWL!';
      room.frameGoldenPinId = pickGoldenPinForFrame(0);
      room.goldenPinId = room.frameGoldenPinId;
      room.phase = 'aiming'; room.rollingLock = false;
      for (const p of room.players) {
        p.rawFrames = emptyFrames(room.totalRounds); p.hearts = 3;
        p.distractionsLeft = 1; p.calledShot = null; p.activeCurse = null; p.bonusPoints = 0;
      }
      this.recomputeScores(room);
      this.scheduleTurn(room);
    }
    this.emitRoomState(room);
  }

  handleDisconnect(socketId: string) {
    const link = this.socketToRoom.get(socketId);
    if (!link) return;
    this.socketToRoom.delete(socketId);
    const room = this.rooms.get(link.roomId);
    const player = room?.players.find((p) => p.id === link.playerId);
    if (!room || !player) return;
    player.connected = false; player.socketId = null;
    this.emitRoomState(room);
    player.disconnectTimer = setTimeout(() => {
      if (!room.players.some((p) => !p.isBot && p.connected)) {
        this.clearTimers(room);
        this.rooms.delete(room.roomId);
      }
    }, RECONNECT_GRACE_MS);
  }
}
