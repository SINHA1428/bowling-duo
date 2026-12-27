import * as THREE from 'three';
import { BALL_RADIUS } from '@bowling-duo/shared';

const RETURN_X = 0.98;
const RAIL_START_Z = -19.05;
const CRADLE_Z = 1.55;

export const BALL_RETURN_DURATION = 2.35;

/** Visible return rails and a pickup cradle beside the active lane. */
export function createBallReturnRig() {
  const group = new THREE.Group();
  group.name = 'Ball return';
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const housing = new THREE.MeshStandardMaterial({ color: '#263541', metalness: 0.38, roughness: 0.57 });
  const metal = new THREE.MeshStandardMaterial({ color: '#aab7c1', metalness: 0.78, roughness: 0.28 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#18252d', roughness: 0.9 });
  const accent = new THREE.MeshStandardMaterial({ color: '#e6c889', emissive: '#9a7442', emissiveIntensity: 0.24 });

  function box(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    geometries.add(geometry);
    materials.add(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  const length = CRADLE_Z - RAIL_START_Z;
  const centerZ = (RAIL_START_Z + CRADLE_Z) / 2;
  // The low steel channel sits in the narrow space between gutter and spectator rail.
  box(0.30, 0.07, length, RETURN_X, -0.055, centerZ, housing);
  box(0.19, 0.012, length - 0.08, RETURN_X, -0.013, centerZ, rubber);
  for (const side of [-1, 1]) {
    box(0.018, 0.034, length, RETURN_X + side * 0.105, 0.05, centerZ, metal);
  }
  // A raised machine mouth makes it clear where the ball emerges from the pit.
  box(0.38, 0.32, 0.52, RETURN_X, 0.08, RAIL_START_Z - 0.09, housing);
  box(0.27, 0.18, 0.025, RETURN_X, 0.09, RAIL_START_Z + 0.185, rubber);
  box(0.37, 0.035, 0.52, RETURN_X, 0.26, RAIL_START_Z - 0.09, metal);

  // Small padded stop at the bowler's end; the ball remains here until pickup.
  box(0.40, 0.14, 0.95, RETURN_X, -0.03, CRADLE_Z + 0.04, housing);
  box(0.29, 0.018, 0.80, RETURN_X, 0.05, CRADLE_Z + 0.04, rubber);
  for (const side of [-1, 1]) {
    box(0.025, 0.065, 0.87, RETURN_X + side * 0.15, 0.09, CRADLE_Z + 0.04, metal);
  }
  box(0.35, 0.11, 0.075, RETURN_X, 0.11, CRADLE_Z + 0.47, rubber);
  box(0.29, 0.016, 0.045, RETURN_X, 0.14, CRADLE_Z + 0.42, accent);

  const ballPosition = new THREE.Vector3();
  return {
    group,
    /** Ball travels through the pit intake, rolls down the rail, then settles in the cradle. */
    update(progress01: number, ball: THREE.Mesh, ballRadius = BALL_RADIUS) {
      const progress = THREE.MathUtils.clamp(progress01, 0, 1);
      const radius = ballRadius;
      if (progress < 0.12) {
        const t = progress / 0.12;
        // The pickup mechanism lifts the ball from the recessed pit.
        ballPosition.set(
          THREE.MathUtils.lerp(0.30, RETURN_X, t),
          THREE.MathUtils.lerp(-0.31, 0.09 + radius, t),
          THREE.MathUtils.lerp(-20.12, RAIL_START_Z, t)
        );
      } else if (progress < 0.90) {
        const t = (progress - 0.12) / 0.78;
        ballPosition.set(RETURN_X, 0.09 + radius, THREE.MathUtils.lerp(RAIL_START_Z, CRADLE_Z, t));
      } else {
        const t = (progress - 0.90) / 0.10;
        const ease = 1 - (1 - t) * (1 - t);
        ballPosition.set(RETURN_X, THREE.MathUtils.lerp(0.09 + radius, 0.15 + radius, ease), CRADLE_Z);
      }
      ball.position.copy(ballPosition);
      ball.rotation.set(-Math.max(0, ballPosition.z - RAIL_START_Z) / Math.max(radius, 0.06), 0, 0);
      return ballPosition;
    },
    dispose() {
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
    },
  };
}

export type BallReturnRig = ReturnType<typeof createBallReturnRig>;
