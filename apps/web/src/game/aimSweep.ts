import {
  BOWLING_PHYSICS,
  getLaneFrictionForces,
  HEAD_PIN_Z,
  LANE_HALF_WIDTH,
  type CurseId,
} from '@bowling-duo/shared';

export type GuideMode = 'sweep' | 'none' | 'spin_half';

const SWEEP_SPAN_X = LANE_HALF_WIDTH + 0.08;
const RELEASE_Z = 0.55;
const GUIDE_PREVIEW_DISTANCE = 6.4;

export interface AimGuidePoint {
  x: number;
  z: number;
}

export function getSweepTargetX(nowMs: number, fastSweep = false): number {
  const rate = fastSweep ? 2.15 : 1.38;
  return Math.sin((nowMs / 1000) * rate) * SWEEP_SPAN_X;
}

export function getSweepAngleDeg(nowMs: number, laneX: number, fastSweep = false): number {
  const targetX = getSweepTargetX(nowMs, fastSweep);
  const dx = targetX - laneX;
  const dz = Math.abs(HEAD_PIN_Z - RELEASE_Z);
  return (Math.atan2(dx, dz) * 180) / Math.PI;
}

/** Short preview of the same launch vector and early lane friction used by the throw simulation. */
export function getAimGuidePath(
  laneX: number,
  angleDeg: number,
  speed: number,
  spin: number,
  curse: CurseId | null = null
): AimGuidePoint[] {
  const dt = BOWLING_PHYSICS.timestep;
  const launchSpeed = clamp(speed, BOWLING_PHYSICS.minSpeed, BOWLING_PHYSICS.maxSpeed);
  const launchSpin = clamp(spin, -BOWLING_PHYSICS.maxSpin, BOWLING_PHYSICS.maxSpin);
  const angleRad = (clamp(angleDeg, -BOWLING_PHYSICS.maxAngleDeg, BOWLING_PHYSICS.maxAngleDeg) * Math.PI) / 180;
  let x = laneX;
  let z = RELEASE_Z;
  let vx = Math.sin(angleRad) * launchSpeed;
  let vz = -Math.cos(angleRad) * launchSpeed;
  const path: AimGuidePoint[] = [{ x, z }];
  const stepCount = Math.ceil(GUIDE_PREVIEW_DISTANCE / (launchSpeed * dt));

  for (let step = 1; step <= stepCount; step++) {
    const { hookAccelX, dryDrag } = getLaneFrictionForces(x, z, launchSpin, curse);
    if (Math.abs(launchSpin) > 0.02) vx += hookAccelX * dt;
    vz += dryDrag * Math.abs(vz) * 0.06 * dt;
    x += vx * dt;
    z += vz * dt;

    if (step % 4 === 0 || step === stepCount) path.push({ x, z });
  }

  return path;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
