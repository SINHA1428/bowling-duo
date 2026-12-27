import * as THREE from 'three';
import { HEAD_PIN_Z } from '@bowling-duo/shared';

export interface ConfettiCannonsRig {
  group: THREE.Group;
  fire: (opts?: { golden?: boolean }) => void;
  update: (dt: number) => void;
  clear: () => void;
  dispose: () => void;
}

const MAX_CONFETTI = 160;
const GRAVITY = 6.8;

const PARTY_COLORS = [0xfacc15, 0x22d3ee, 0xf472b6, 0x34d399, 0xfb923c, 0xc084fc, 0xffffff];
const GOLD_COLORS = [0xfde047, 0xfacc15, 0xf59e0b, 0xfffbeb, 0xfbbf24, 0xfef08a];

export function createConfettiCannons(): ConfettiCannonsRig {
  const group = new THREE.Group();

  const geo = new THREE.PlaneGeometry(0.11, 0.055);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.96,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, MAX_CONFETTI);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // Two subtle angled cannon barrels perched above the pinsetter hood corners
  const barrelGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.34, 8);
  const barrelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.8 });
  const rimGeo = new THREE.TorusGeometry(0.065, 0.012, 6, 12);
  const rimMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
  for (const side of [-1, 1]) {
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.position.set(side * 1.18, 1.48, HEAD_PIN_Z - 1.72);
    barrel.rotation.set(0.55, 0, side * 0.42);
    group.add(barrel);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(side * 1.11, 1.62, HEAD_PIN_Z - 1.62);
    rim.rotation.set(Math.PI / 2 + 0.55, 0, side * 0.42);
    group.add(rim);
  }

  // Per-particle flat typed arrays (zero allocations per frame)
  const px = new Float32Array(MAX_CONFETTI);
  const py = new Float32Array(MAX_CONFETTI);
  const pz = new Float32Array(MAX_CONFETTI);
  const vx = new Float32Array(MAX_CONFETTI);
  const vy = new Float32Array(MAX_CONFETTI);
  const vz = new Float32Array(MAX_CONFETTI);
  const rx = new Float32Array(MAX_CONFETTI);
  const ry = new Float32Array(MAX_CONFETTI);
  const rz = new Float32Array(MAX_CONFETTI);
  const vrx = new Float32Array(MAX_CONFETTI);
  const vry = new Float32Array(MAX_CONFETTI);
  const life = new Float32Array(MAX_CONFETTI);
  const maxLife = new Float32Array(MAX_CONFETTI);

  const tmpObj = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // Pre-initialize instanceColor & hide all particles off-screen
  tmpObj.scale.setScalar(0);
  tmpObj.updateMatrix();
  tmpColor.setHex(0xffffff);
  for (let i = 0; i < MAX_CONFETTI; i++) {
    mesh.setMatrixAt(i, tmpObj.matrix);
    mesh.setColorAt(i, tmpColor);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);

  let activeCount = 0;

  return {
    group,
    fire(opts) {
      const palette = opts?.golden ? GOLD_COLORS : PARTY_COLORS;
      const count = MAX_CONFETTI;
      for (let i = 0; i < count; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        px[i] = side * 1.11 + (Math.random() - 0.5) * 0.12;
        py[i] = 1.62 + Math.random() * 0.12;
        pz[i] = HEAD_PIN_Z - 1.62;

        // Shoot diagonally inward & forward over the pin deck and lane
        vx[i] = -side * (1.2 + Math.random() * 2.4) + (Math.random() - 0.5) * 0.8;
        vy[i] = 3.2 + Math.random() * 3.1;
        vz[i] = 2.6 + Math.random() * 4.4;

        rx[i] = Math.random() * Math.PI * 2;
        ry[i] = Math.random() * Math.PI * 2;
        rz[i] = Math.random() * Math.PI * 2;
        vrx[i] = (Math.random() - 0.5) * 14;
        vry[i] = (Math.random() - 0.5) * 14;

        maxLife[i] = 1.9 + Math.random() * 1.4;
        life[i] = maxLife[i];

        tmpColor.setHex(palette[i % palette.length]);
        mesh.setColorAt(i, tmpColor);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      activeCount = count;
    },
    update(dt: number) {
      if (activeCount === 0) return;
      let stillAlive = 0;
      const drag = Math.exp(-1.15 * dt);

      for (let i = 0; i < MAX_CONFETTI; i++) {
        if (life[i] <= 0) {
          tmpObj.scale.setScalar(0);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          continue;
        }
        life[i] -= dt;
        if (life[i] <= 0) {
          tmpObj.scale.setScalar(0);
          tmpObj.updateMatrix();
          mesh.setMatrixAt(i, tmpObj.matrix);
          continue;
        }
        stillAlive++;

        vx[i] *= drag;
        vz[i] *= drag;
        vy[i] = (vy[i] - GRAVITY * dt) * Math.exp(-0.35 * dt);

        // Gentle side-to-side flutter drift
        px[i] += (vx[i] + Math.sin(life[i] * 7 + i) * 0.45) * dt;
        py[i] += vy[i] * dt;
        pz[i] += vz[i] * dt;

        if (py[i] < 0.02) {
          py[i] = 0.02;
          vy[i] *= -0.15;
          vx[i] *= 0.6;
          vz[i] *= 0.6;
        }

        rx[i] += vrx[i] * dt;
        ry[i] += vry[i] * dt;

        const fade = Math.min(1, life[i] / 0.45);
        tmpObj.position.set(px[i], py[i], pz[i]);
        tmpObj.rotation.set(rx[i], ry[i], rz[i]);
        tmpObj.scale.setScalar(fade * (0.85 + (i % 3) * 0.18));
        tmpObj.updateMatrix();
        mesh.setMatrixAt(i, tmpObj.matrix);
      }

      activeCount = stillAlive;
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() {
      if (activeCount === 0) return;
      activeCount = 0;
      tmpObj.scale.setScalar(0);
      tmpObj.updateMatrix();
      for (let i = 0; i < MAX_CONFETTI; i++) {
        life[i] = 0;
        mesh.setMatrixAt(i, tmpObj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      barrelGeo.dispose();
      barrelMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
    },
  };
}
