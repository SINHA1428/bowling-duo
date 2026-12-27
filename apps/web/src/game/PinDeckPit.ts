import * as THREE from 'three';
import { GUTTER_WIDTH, LANE_WIDTH, PIN_DECK_END_Z } from '@bowling-duo/shared';

export const PIT_HALF_WIDTH = LANE_WIDTH / 2 + GUTTER_WIDTH + 0.04;
export const PIT_BACK_Z = -20.65;

/** Presentation only: the server's shot and scoring remain authoritative. */
export function getPitDrop(z: number): number {
  const t = THREE.MathUtils.clamp((PIN_DECK_END_Z - z) / 0.48, 0, 1);
  return 0.42 * t * t * (3 - 2 * t);
}

/** An open pit behind the rack, with a cushion at the simulation's backstop. */
export function createPinDeckPit() {
  const group = new THREE.Group();
  group.name = 'Pin deck collection pit';
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const steel = new THREE.MeshStandardMaterial({ color: '#a4adb5', roughness: 0.48, metalness: 0.55 });
  const shell = new THREE.MeshStandardMaterial({ color: '#55616b', roughness: 0.65, metalness: 0.22 });
  const rubber = new THREE.MeshStandardMaterial({
    color: '#46505a', roughness: 0.94, emissive: '#25303b', emissiveIntensity: 0.22,
  });
  const seam = new THREE.MeshStandardMaterial({ color: '#252f37', roughness: 0.9 });
  const warmLight = new THREE.MeshBasicMaterial({ color: '#fff0ce' });

  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    geometries.add(geometry);
    materials.add(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  const width = PIT_HALF_WIDTH * 2;
  const depth = PIN_DECK_END_Z - PIT_BACK_Z;
  const centerZ = (PIN_DECK_END_Z + PIT_BACK_Z) / 2;

  // A visible step down from the wooden pin deck into the rubber pit carpet.
  box(width, 0.10, depth, 0, -0.49, centerZ, shell);
  box(width - 0.06, 0.025, depth - 0.04, 0, -0.4275, centerZ, rubber);
  box(LANE_WIDTH, 0.12, 0.045, 0, -0.06, PIN_DECK_END_Z + 0.0225, steel);
  for (let i = 0; i < 7; i++) {
    box(width - 0.09, 0.008, 0.012, 0, -0.411, PIN_DECK_END_Z - 0.09 - i * 0.1, seam);
  }

  // The front face of the padded cushion matches the existing z=-20.45 collider.
  box(width, 1.06, 0.16, 0, 0.11, -20.53, rubber);
  for (let i = -4; i <= 4; i++) {
    box(0.009, 0.96, 0.008, i * 0.17, 0.11, -20.446, seam);
  }
  box(width + 0.08, 0.06, 0.20, 0, 0.67, -20.53, steel);

  // Side kickbacks enclose the pit without covering the pin triangle.
  for (const side of [-1, 1]) {
    const x = side * (PIT_HALF_WIDTH + 0.045);
    box(0.09, 1.84, 1.48, x, 0.48, -19.96, shell);
    box(0.018, 0.62, 1.39, x - side * 0.053, 0.05, -19.94, steel);
    box(0.11, 0.045, 1.48, x, 1.42, -19.96, steel);
  }

  // Shallow service panel and roof; the central opening stays open to view.
  box(width + 0.18, 0.07, 1.55, 0, 1.46, -19.94, shell);
  box(width - 0.08, 0.19, 0.03, 0, 1.10, -20.36, steel);
  for (let i = -5; i <= 5; i++) {
    box(0.075, 0.014, 0.012, i * 0.12, 1.10, -20.337, seam);
  }
  box(width - 0.16, 0.025, 0.055, 0, 1.39, -19.33, warmLight);
  const workLight = new THREE.PointLight('#fff0d6', 1.8, 3.4, 1.5);
  workLight.position.set(0, 0.95, -19.72);
  group.add(workLight);

  // A small protected side opening suggests the ball pickup/return machinery.
  box(0.025, 0.31, 0.36, PIT_HALF_WIDTH - 0.011, -0.21, -20.14, seam);
  box(0.035, 0.035, 0.39, PIT_HALF_WIDTH - 0.03, -0.04, -20.14, steel);

  return {
    group,
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}
