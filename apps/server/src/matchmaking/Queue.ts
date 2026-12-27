import type { BallConfig, GameMode, RoundPreset } from '@bowling-duo/shared';
import type { RoomManager } from '../rooms/RoomManager.js';

export interface QueueEntry {
  socketId: string;
  playerName: string;
  playerToken: string;
  ball: BallConfig;
  gameMode: GameMode;
  totalRounds: RoundPreset;
  joinedAt: number;
}

export class MatchmakingQueue {
  private waiting: QueueEntry[] = [];

  constructor(private roomManager: RoomManager) {}

  enqueue(entry: QueueEntry): { matched: boolean; roomId?: string; playerId?: string } {
    this.remove(entry.socketId);

    let idx = this.waiting.findIndex((w) => w.gameMode === entry.gameMode);
    if (idx === -1 && this.waiting.length > 0) {
      idx = 0;
    }

    if (idx !== -1) {
      const opponent = this.waiting.splice(idx, 1)[0];
      const { room } = this.roomManager.createRoom({
        socketId: opponent.socketId,
        playerName: opponent.playerName,
        playerToken: opponent.playerToken,
        ball: opponent.ball,
        matchType: 'random',
        gameMode: opponent.gameMode,
        totalRounds: opponent.totalRounds,
        secondPlayer: {
          socketId: entry.socketId,
          playerName: entry.playerName,
          playerToken: entry.playerToken,
          ball: entry.ball,
        },
      });
      return { matched: true, roomId: room.roomId, playerId: 'p2' };
    }

    this.waiting.push(entry);
    return { matched: false };
  }

  remove(socketId: string) {
    this.waiting = this.waiting.filter((w) => w.socketId !== socketId);
  }

  size(): number {
    return this.waiting.length;
  }
}