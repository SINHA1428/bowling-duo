import * as THREE from 'three';
import type { BallTrailId } from '@bowling-duo/shared';

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; maxLife: number;
  baseScale: number;
  color: THREE.Color;
}

export interface BallTrailFX {
  group: THREE.Group;
  emitAt: (pos: THREE.Vector3, trail: BallTrailId, count?: number, intense?: boolean) => void;
  burstStrike: (pos: THREE.Vector3, trail: BallTrailId) => void;
  update: (dt: number) => void;
  clear: () => void;
  dispose: () => void;
}

const MAX_PARTICLES = 220;

function pickTrailColor(trail: BallTrailId): number {
  if (trail === 'flame') return [0xff6b00, 0xff2a00, 0xffe066][Math.floor(Math.random() * 3)];
  if (trail === 'ice') return [0x38bdf8, 0xe0f2fe, 0x06b6d4][Math.floor(Math.random() * 3)];
  if (trail === 'lightning') return [0xfef08a, 0x60a5fa, 0xe879f9][Math.floor(Math.random() * 3)];
  if (trail === 'confetti') return [0xf43f5e, 0x22d3ee, 0xfacc15, 0x4ade80, 0xc084fc][Math.floor(Math.random() * 5)];
  return 0xffffff;
}

export function createBallTrailFX(): BallTrailFX {
  const group = new THREE.Group();
  const particles: Particle[] = [];

  // Smooth glowing sphere particles — visible from BOTH 3P and FPP angles!
  const geo = new THREE.OctahedronGeometry(0.052, 1);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
  // CRITICAL: disable frustum culling because particles spawn anywhere along the 20m lane!
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // Pre-initialize instanceColor buffer so WebGL always binds it cleanly
  const defaultColor = new THREE.Color(0xffffff);
  const dummy = new THREE.Object3D();
  dummy.position.set(0, -100, 0);
  dummy.scale.setScalar(0.001);
  dummy.updateMatrix();
  for (let i = 0; i < MAX_PARTICLES; i++) {
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, defaultColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  const hideAll = () => {
    dummy.position.set(0, -100, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) mesh.setMatrixAt(i, dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    emitAt(pos, trail, count = 4, intense = false) {
      if (trail === 'none') return;
      for (let i = 0; i < count; i++) {
        if (particles.length >= MAX_PARTICLES) particles.shift();
        const spread = intense ? 0.19 : 0.13;
        particles.push({
          x: pos.x + (Math.random() - 0.5) * spread,
          y: Math.max(0.05, pos.y + (Math.random() - 0.45) * 0.12),
          z: pos.z + 0.08 + Math.random() * 0.08,
          vx: (Math.random() - 0.5) * (trail === 'lightning' ? 0.95 : 0.42),
          vy: trail === 'flame' ? 0.65 + Math.random() * 0.85 : trail === 'lightning' ? 0.4 + Math.random() * 0.6 : 0.25 + Math.random() * 0.4,
          vz: 0.28 + Math.random() * 0.45,
          life: 0,
          maxLife: trail === 'lightning' ? 0.34 : trail === 'flame' ? 0.62 : 0.72,
          baseScale: intense ? 1.45 : 1.05,
          color: new THREE.Color(pickTrailColor(trail)),
        });
      }
    },
    burstStrike(pos, trail) {
      const fxTrail = trail === 'none' ? 'confetti' : trail;
      for (let i = 0; i < 65; i++) {
        if (particles.length >= MAX_PARTICLES) particles.shift();
        const angle = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 2.8;
        particles.push({
          x: pos.x + (Math.random() - 0.5) * 0.25,
          y: 0.28,
          z: pos.z + (Math.random() - 0.5) * 0.25,
          vx: Math.cos(angle) * spd,
          vy: 1.8 + Math.random() * 2.8,
          vz: Math.sin(angle) * spd,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.45,
          baseScale: 1.65,
          color: new THREE.Color(pickTrailColor(fxTrail)),
        });
      }
    },
    update(dt) {
      if (particles.length === 0) return;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 1.65 * dt;
      }
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = particles[i];
        if (!p) {
          dummy.position.set(0, -100, 0);
          dummy.scale.setScalar(0.001);
        } else {
          const s = Math.max(0.06, (1 - p.life / p.maxLife) * p.baseScale);
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(p.life * 6, p.life * 5, 0);
          dummy.scale.setScalar(s);
          mesh.setColorAt(i, p.color);
        }
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (particles.length === 0) hideAll();
    },
    clear() {
      particles.length = 0;
      hideAll();
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}