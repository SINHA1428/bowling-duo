import * as THREE from 'three';
import type { BallConfig } from '@bowling-duo/shared';

export function createBallTexture(config: BallConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const base = config.color || '#ef4444';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle urethane depth shading gradient
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (config.finish === 'galaxy') {
    for (let i = 0; i < 160; i++) {
      const x = (i * 193) % 1024;
      const y = (i * 97) % 512;
      const r = (i % 3) + 0.8;
      ctx.fillStyle = i % 4 === 0 ? 'rgba(167, 243, 208, 0.88)' : 'rgba(255,255,255,0.78)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(0, 140);
    ctx.bezierCurveTo(320, 40, 700, 420, 1024, 210);
    ctx.stroke();
  } else if (config.finish === 'neon') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillRect(0, 212, canvas.width, 12);
    ctx.fillRect(0, 288, canvas.width, 12);
  } else if (config.finish === 'glossy') {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 44;
    ctx.beginPath();
    ctx.arc(512, 256, 190, 0, Math.PI * 1.4);
    ctx.stroke();
  }

  // 2-letter custom engraving stamped on opposite sides (leaves clean top-front zone for 3D finger holes)
  const letters = (config.engraving || 'BD').toUpperCase().slice(0, 2);
  const stampPositions = [110, 560];
  for (const cx of stampPositions) {
    ctx.save();
    ctx.translate(cx, 256);

    ctx.strokeStyle = 'rgba(255,255,255,0.48)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '900 72px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillText(letters, 3, 4);

    ctx.fillStyle = '#fef08a';
    ctx.fillText(letters, 0, 0);

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}