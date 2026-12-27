import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import type {
  CalledShotType,
  CurseId,
  DistractionType,
  JoinRoomPayload,
  LiveAimUpdate,
  ThrowInput,
} from '@bowling-duo/shared';
import { ensureRapierReady } from './physics/laneSim.js';
import { RoomManager } from './rooms/RoomManager.js';
import { MatchmakingQueue } from './matchmaking/Queue.js';

const PORT = Number(process.env.PORT ?? 4000);
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN ?? 'http://localhost:5173').replace(/\/$/, '');
const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.get('/', (_req, res) => {
  res.type('html').send(`<html><body style="font-family:sans-serif;background:#020617;color:#f8fafc;padding:40px"><h2>Bowling Duo Server is running</h2><p>Open the game client at <a href="${CLIENT_ORIGIN}" style="color:#22d3ee">${CLIENT_ORIGIN}</a></p></body></html>`);
});
app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'bowling-duo-server' });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: CLIENT_ORIGIN, methods: ['GET', 'POST'] } });

const roomManager = new RoomManager(io);
const queue = new MatchmakingQueue(roomManager);

io.on('connection', (socket) => {
  socket.on('create_room', (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
    queue.remove(socket.id);
    const created = roomManager.createRoom({
      socketId: socket.id,
      playerName: payload.playerName,
      playerToken: payload.playerToken,
      ball: payload.ball,
      matchType: payload.matchType,
      gameMode: payload.gameMode,
      alleyTheme: payload.alleyTheme,
      totalRounds: payload.totalRounds,
      maxPlayers: payload.maxPlayers,
      botDifficulty: payload.botDifficulty,
    });
    ack?.({ ok: true, roomId: created.room.roomId, playerId: created.playerId, room: created.room });
  });

  socket.on('join_friend_room', (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
    queue.remove(socket.id);
    if (!payload.roomId) {
      ack?.({ ok: false, error: 'Missing room code' });
      return;
    }
    const res = roomManager.joinFriendRoom({
      roomId: payload.roomId,
      socketId: socket.id,
      playerName: payload.playerName,
      playerToken: payload.playerToken,
      ball: payload.ball,
    });
    ack?.(res);
  });

  socket.on('start_friend_room', (ack?: (res: unknown) => void) => {
    ack?.(roomManager.startFriendRoom(socket.id));
  });

  socket.on('join_random_queue', (payload: JoinRoomPayload, ack?: (res: unknown) => void) => {
    const result = queue.enqueue({
      socketId: socket.id,
      playerName: payload.playerName,
      playerToken: payload.playerToken,
      ball: payload.ball,
      gameMode: payload.gameMode,
      totalRounds: payload.totalRounds,
      joinedAt: Date.now(),
    });
    if (result.matched) {
      io.to(result.roomId!).emit('queue_matched', { roomId: result.roomId });
      ack?.({ ok: true, matched: true, roomId: result.roomId, playerId: result.playerId });
    } else {
      ack?.({ ok: true, matched: false, queueSize: queue.size() });
    }
  });

  socket.on('leave_random_queue', () => queue.remove(socket.id));
  socket.on('submit_throw', (input: ThrowInput) => { void roomManager.handleThrow(socket.id, input); });
  socket.on('aim_update', (update: LiveAimUpdate) => roomManager.handleAimUpdate(socket.id, update));
  socket.on('trigger_distraction', (p: { type: DistractionType }) => roomManager.handleDistraction(socket.id, p.type));
  socket.on('call_shot', (p: { shot: CalledShotType }) => roomManager.handleCallShot(socket.id, p.shot));
  socket.on('select_curse', (p: { curseId: CurseId }) => roomManager.handleSelectCurse(socket.id, p.curseId));
  socket.on('send_emote', (p: { emoji: string; text?: string }) => roomManager.sendEmote(socket.id, p.emoji, p.text));
  socket.on('vote_rematch', () => roomManager.voteRematch(socket.id));
  socket.on('disconnect', () => { queue.remove(socket.id); roomManager.handleDisconnect(socket.id); });
});

await ensureRapierReady();
server.listen(PORT, () => console.log(`Bowling Duo server listening on port ${PORT}; allowed client origin: ${CLIENT_ORIGIN}`));
