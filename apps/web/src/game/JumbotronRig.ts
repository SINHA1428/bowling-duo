import * as THREE from 'three';
import { HEAD_PIN_Z, type PlayerState } from '@bowling-duo/shared';

export interface JumbotronRig {
  group: THREE.Group;
  updateState: (opts: {
    players: PlayerState[];
    activeIdx: number;
    callout: string | null;
    isReplay: boolean;
    distractionText: string | null;
    accentColor: string;
    isKnockout: boolean;
  }) => void;
  dispose: () => void;
}

export function createJumbotronRig(): JumbotronRig {
  const group = new THREE.Group();
  group.position.set(0, 2.75, HEAD_PIN_Z - 1.55);

  const frameMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.78 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.8 });

  // Overhead suspension truss rods
  for (const side of [-1, 1]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 8), steelMat);
    rod.position.set(side * 1.15, 1.45, 0);
    group.add(rod);
  }

  // Housing chassis
  const casing = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.24, 0.24), frameMat);
  group.add(casing);

  // Live Canvas Texture
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const screenMat = new THREE.MeshBasicMaterial({ map: tex });
  const frontScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.68, 1.08), screenMat);
  frontScreen.position.z = 0.125;
  group.add(frontScreen);

  const backScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.68, 1.08), screenMat);
  backScreen.rotation.y = Math.PI;
  backScreen.position.z = -0.125;
  group.add(backScreen);

  let lastSignature = '';

  return {
    group,
    updateState({ players, activeIdx, callout, isReplay, distractionText, accentColor, isKnockout }) {
      const sig = `${players.map((p) => `${p.id}:${p.name}:${p.totalScore}:${p.hearts}:${p.ball.color}`).join('|')}|${activeIdx}|${callout ?? ''}|${isReplay ? 1 : 0}|${distractionText ?? ''}|${accentColor}|${isKnockout ? 1 : 0}`;
      if (sig === lastSignature) return;
      lastSignature = sig;

      ctx.fillStyle = '#050914';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Glowing border
      ctx.strokeStyle = distractionText ? '#ef4444' : isReplay ? '#f43f5e' : accentColor;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

      // If giant distraction MISS! or Replay banner active, dominate screen
      if (distractionText) {
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(14, 14, canvas.width - 28, canvas.height - 28);
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 120px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(distractionText, canvas.width / 2, canvas.height / 2 + 6);
        tex.needsUpdate = true;
        return;
      }

      // Header ticker
      ctx.fillStyle = isReplay ? '#e11d48' : '#0f172a';
      ctx.fillRect(14, 14, canvas.width - 28, 56);
      ctx.fillStyle = isReplay ? '#ffffff' : accentColor;
      ctx.font = '900 28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isReplay ? '● LIVE SLOW-MO REPLAY' : callout ? callout.slice(0, 32) : 'BOWLING DUO ARENA',
        canvas.width / 2,
        42
      );

      // Player score columns
      const drawCol = (p: PlayerState | undefined, x: number, active: boolean) => {
        if (!p) return;
        ctx.fillStyle = active ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255,255,255,0.04)';
        ctx.fillRect(x - 165, 92, 330, 198);

        ctx.fillStyle = p.ball.color;
        ctx.beginPath();
        ctx.arc(x - 115, 148, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 24px system-ui, sans-serif';
        ctx.fillText((p.ball.engraving || 'BD').slice(0, 2), x - 115, 150);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 32px system-ui, sans-serif';
        ctx.fillText(p.name.slice(0, 10), x - 72, 148);

        if (isKnockout) {
          ctx.fillStyle = '#fb7185';
          ctx.font = '700 24px system-ui, sans-serif';
          ctx.fillText('♥'.repeat(p.hearts) + '♡'.repeat(Math.max(0, 3 - p.hearts)), x - 72, 186);
        }

        ctx.textAlign = 'center';
        ctx.fillStyle = active ? '#38bdf8' : '#e2e8f0';
        ctx.font = '900 78px system-ui, sans-serif';
        ctx.fillText(String(p.totalScore), x, 244);
      };

      if (players.length <= 2) {
        drawCol(players[0], 205, activeIdx === 0);
        drawCol(players[1], 563, activeIdx === 1);
      } else {
        players.forEach((p, index) => {
          const col = index % 3;
          const row = Math.floor(index / 3);
          const x = 33 + col * 239;
          const y = 82 + row * 107;
          ctx.fillStyle = index === activeIdx ? 'rgba(56, 189, 248, 0.2)' : 'rgba(255,255,255,0.05)';
          ctx.fillRect(x, y, 224, 99);
          ctx.strokeStyle = index === activeIdx ? accentColor : '#334155';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, 224, 99);
          ctx.fillStyle = p.ball.color;
          ctx.beginPath(); ctx.arc(x + 24, y + 28, 15, 0, Math.PI * 2); ctx.fill();
          ctx.textAlign = 'left';
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 20px system-ui, sans-serif';
          ctx.fillText(p.name.slice(0, 11), x + 48, y + 35);
          ctx.font = '900 40px system-ui, sans-serif';
          ctx.fillText(String(p.totalScore), x + 12, y + 82);
          if (isKnockout) {
            ctx.fillStyle = '#fb7185';
            ctx.font = 'bold 19px system-ui, sans-serif';
            ctx.fillText('♥'.repeat(p.hearts), x + 100, y + 78);
          }
        });
      }

      tex.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      screenMat.dispose();
      frameMat.dispose();
      steelMat.dispose();
    },
  };
}
