import { getAlleyTheme, type RoomState } from '@bowling-duo/shared';

export function downloadHighlightCard(room: RoomState, headline?: string): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = room.players.length > 2 ? 850 : 540;
  const ctx = canvas.getContext('2d')!;
  const theme = getAlleyTheme(room.alleyTheme);

  const bg = ctx.createLinearGradient(0, 0, 1080, canvas.height);
  bg.addColorStop(0, theme.bgHex);
  bg.addColorStop(0.55, '#0f172a');
  bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, canvas.height);

  // Glowing border frame
  ctx.strokeStyle = theme.neonPrimary;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 1044, canvas.height - 36);

  // Title header
  ctx.fillStyle = theme.neonPrimary;
  ctx.font = '900 28px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`BOWLING DUO  ·  ${theme.name.toUpperCase()}`, 540, 76);

  const [p1, p2] = room.players;
  const winner = room.players.find((p) => p.id === room.winnerId) ?? p1;
  const banner = headline ?? (winner ? `${winner.name.toUpperCase()} WINS!` : 'MATCH COMPLETE');

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 48px system-ui, sans-serif';
  ctx.fillText(banner, 540, 144);

  const drawPlayerCard = (p: typeof p1, xCenter: number, isChamp: boolean) => {
    if (!p) return;
    ctx.fillStyle = isChamp ? 'rgba(250, 204, 21, 0.14)' : 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(xCenter - 210, 190, 420, 235);
    ctx.strokeStyle = isChamp ? '#facc15' : 'rgba(255,255,255,0.2)';
    ctx.lineWidth = isChamp ? 4 : 2;
    ctx.strokeRect(xCenter - 210, 190, 420, 235);

    // Ball badge
    ctx.fillStyle = p.ball.color;
    ctx.beginPath();
    ctx.arc(xCenter, 254, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.fillText((p.ball.engraving || 'BD').slice(0, 2), xCenter, 265);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillText(p.name, xCenter, 336);

    ctx.fillStyle = isChamp ? '#facc15' : '#38bdf8';
    ctx.font = '900 58px system-ui, sans-serif';
    ctx.fillText(String(p.totalScore), xCenter, 402);
  };

  if (room.players.length <= 2) {
    drawPlayerCard(p1, 290, Boolean(p1 && winner?.id === p1.id));
    if (p2) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '900 34px system-ui, sans-serif';
      ctx.fillText('VS', 540, 315);
      drawPlayerCard(p2, 790, Boolean(winner?.id === p2.id));
    }
  } else {
    const sorted = [...room.players].sort((a, b) =>
      room.gameMode === 'knockout'
        ? (b.hearts > 0 ? 1 : 0) - (a.hearts > 0 ? 1 : 0) || b.totalScore - a.totalScore
        : b.totalScore - a.totalScore
    );
    sorted.forEach((p, index) => {
      const x = 60 + (index % 2) * 490;
      const y = 180 + Math.floor(index / 2) * 190;
      const champion = p.id === winner?.id;
      ctx.fillStyle = champion ? 'rgba(250, 204, 21, 0.14)' : 'rgba(15, 23, 42, 0.78)';
      ctx.fillRect(x, y, 470, 170);
      ctx.strokeStyle = champion ? '#facc15' : '#475569';
      ctx.lineWidth = champion ? 4 : 2;
      ctx.strokeRect(x, y, 470, 170);
      ctx.fillStyle = p.ball.color;
      ctx.beginPath(); ctx.arc(x + 50, y + 52, 30, 0, Math.PI * 2); ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 29px system-ui, sans-serif';
      ctx.fillText(`${index + 1}. ${p.name}`, x + 96, y + 60);
      ctx.fillStyle = champion ? '#facc15' : '#38bdf8';
      ctx.font = '900 57px system-ui, sans-serif';
      ctx.fillText(String(p.totalScore), x + 96, y + 133);
    });
  }

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Room ${room.roomId}  ·  ${room.totalRounds} Rounds  ·  ${room.gameMode.toUpperCase()}`, 540, canvas.height - 58);

  const link = document.createElement('a');
  link.download = `bowling-duo-${room.roomId}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
