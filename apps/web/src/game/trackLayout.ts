/** The room's seat limit fixes the alley layout before everyone joins. */
export function getTrackCount(maxPlayers: number): 1 | 2 | 4 {
  return maxPlayers <= 2 ? 1 : maxPlayers <= 4 ? 2 : 4;
}

export function getTrackCenters(maxPlayers: number): number[] {
  const count = getTrackCount(maxPlayers);
  const spacing = 2.12;
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spacing);
}

/** Pairs share a track where possible; six players occupy all four tracks. */
export function getPlayerTrackIndex(playerIndex: number, maxPlayers: number): number {
  if (playerIndex < 0) return 0;
  const count = getTrackCount(maxPlayers);
  if (count === 1) return 0;
  if (count === 2) return Math.min(1, Math.floor(playerIndex / 2));
  if (maxPlayers === 5) return [0, 0, 1, 2, 3][playerIndex] ?? 3;
  return [0, 0, 1, 1, 2, 3][playerIndex] ?? 3;
}
