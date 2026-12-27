export interface RivalryRecord {
  opponent: string;
  wins: number;
  losses: number;
  streak: number;
}

const KEY = 'bowling_duo_rivalries_v1';

function loadAll(): Record<string, RivalryRecord> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, RivalryRecord>) : {};
  } catch {
    return {};
  }
}

export function getRivalry(opponentName: string): RivalryRecord | null {
  const key = opponentName.trim().toLowerCase();
  return loadAll()[key] ?? null;
}

export function recordMatchResult(opponentName: string, iWon: boolean): RivalryRecord {
  const all = loadAll();
  const key = opponentName.trim().toLowerCase();
  const prev = all[key] ?? { opponent: opponentName.trim(), wins: 0, losses: 0, streak: 0 };
  const next: RivalryRecord = {
    opponent: opponentName.trim(),
    wins: prev.wins + (iWon ? 1 : 0),
    losses: prev.losses + (iWon ? 0 : 1),
    streak: iWon ? Math.max(1, prev.streak + 1) : Math.min(-1, prev.streak - 1),
  };
  all[key] = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
  return next;
}