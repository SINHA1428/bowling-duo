import RAPIER from '@dimforge/rapier3d-compat';
import {
  BOWLING_PHYSICS,
  BALL_RADIUS,
  getLaneFrictionForces,
  GIANT_BALL_RADIUS,
  GUTTER_WIDTH,
  HEAD_PIN_Z,
  LANE_HALF_WIDTH,
  PIN_COLLIDER_PARTS,
  PIN_HEIGHT,
  PIN_POSITIONS,
  type CurseId,
  type PartyModifierId,
  type PinPose,
  type SimFrame,
  type ThrowInput,
  isPinKnocked,
} from '@bowling-duo/shared';

let rapierReady = false;

export async function ensureRapierReady(): Promise<void> {
  if (!rapierReady) {
    await RAPIER.init();
    rapierReady = true;
  }
}

export async function simulateThrow(
  input: ThrowInput,
  standingPinIds: number[],
  modifier: PartyModifierId,
  curse: CurseId | null = null
): Promise<{
  frames: SimFrame[];
  remainingPinIds: number[];
  knockedThisRoll: number;
  isGutter: boolean;
  ballRadius: number;
  pinScale: number;
}> {
  await ensureRapierReady();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = BOWLING_PHYSICS.timestep;

  const laneBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.1, -9.5));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(LANE_HALF_WIDTH, 0.1, 13.0)
      .setFriction(curse === 'oil_flood' ? 0.015 : 0.03)
      .setRestitution(0.05),
    laneBody
  );

  const gutterOffset = LANE_HALF_WIDTH + GUTTER_WIDTH / 2;
  for (const side of [-1, 1]) {
    const gFloor = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(side * gutterOffset, -0.18, -9.5)
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(GUTTER_WIDTH / 2 + 0.04, 0.08, 13.0).setFriction(0.08).setRestitution(0.05),
      gFloor
    );

    const outerWallX = side * (LANE_HALF_WIDTH + GUTTER_WIDTH + 0.05);
    const gWall = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(outerWallX, 0.15, -9.5)
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.05, 0.35, 13.0).setRestitution(0.2), gWall);
  }

  if (modifier === 'bumpers') {
    for (const side of [-1, 1]) {
      const bWall = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(side * (LANE_HALF_WIDTH + 0.025), 0.12, -9.0)
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.025, 0.16, 9.6).setRestitution(0.88).setFriction(0.02),
        bWall
      );
    }
  }

  const backWall = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.4, -20.6));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1.5, 0.8, 0.15).setRestitution(0.2), backWall);

  const pinScale = curse === 'tiny_pins' ? 0.68 : 1.0;
  const effPinHeight = PIN_HEIGHT * pinScale;
  const pinRestitution = modifier === 'turbo_pins'
    ? BOWLING_PHYSICS.turboPinRestitution
    : BOWLING_PHYSICS.pinRestitution;
  const basePinDensity = modifier === 'light_pins'
    ? BOWLING_PHYSICS.lightPinDensity
    : BOWLING_PHYSICS.standardPinDensity;

  const pinBodies: Array<{ id: number; body: RAPIER.RigidBody }> = [];
  for (const id of standingPinIds) {
    const pos = PIN_POSITIONS[id];
    if (!pos) continue;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, effPinHeight / 2 + BOWLING_PHYSICS.pinLaneClearance, pos.z)
      .setCcdEnabled(true)
      .setLinearDamping(BOWLING_PHYSICS.pinLinearDamping)
      .setAngularDamping(BOWLING_PHYSICS.pinAngularDamping);
    const body = world.createRigidBody(bodyDesc);

    for (const part of PIN_COLLIDER_PARTS) {
      const col = RAPIER.ColliderDesc.cylinder(part.halfHeight * pinScale, part.radius * pinScale)
        .setTranslation(0, part.localY * pinScale, 0)
        .setDensity(basePinDensity * part.densityScale)
        .setFriction(part.friction)
        .setRestitution(pinRestitution);
      world.createCollider(col, body);
    }

    pinBodies.push({ id, body });
  }

  const isGiant = modifier === 'giant_ball' || curse === 'giant_ball';
  const ballRadius = isGiant ? GIANT_BALL_RADIUS : BALL_RADIUS;
  const minLaneX = Math.max(BOWLING_PHYSICS.minLaneX, -LANE_HALF_WIDTH + ballRadius * 0.6);
  const maxLaneX = Math.min(BOWLING_PHYSICS.maxLaneX, LANE_HALF_WIDTH - ballRadius * 0.6);
  const clampedLaneX = Math.max(minLaneX, Math.min(maxLaneX, input.laneX));
  const clampedSpeed = Math.max(BOWLING_PHYSICS.minSpeed, Math.min(BOWLING_PHYSICS.maxSpeed, input.speed));
  const clampedAngle = Math.max(-BOWLING_PHYSICS.maxAngleDeg, Math.min(BOWLING_PHYSICS.maxAngleDeg, input.angleDeg));
  const rad = (clampedAngle * Math.PI) / 180;
  const clampedSpin = Math.max(-BOWLING_PHYSICS.maxSpin, Math.min(BOWLING_PHYSICS.maxSpin, input.spin));

  const ballDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(clampedLaneX, ballRadius + BOWLING_PHYSICS.ballLaneClearance, 0.55)
    .setCcdEnabled(true)
    .setLinearDamping(BOWLING_PHYSICS.ballLinearDamping)
    .setAngularDamping(BOWLING_PHYSICS.ballAngularDamping);
  const ballBody = world.createRigidBody(ballDesc);
  world.createCollider(
    RAPIER.ColliderDesc.ball(ballRadius)
      .setDensity(isGiant ? BOWLING_PHYSICS.giantBallDensity : BOWLING_PHYSICS.ballDensity)
      .setFriction(0.04)
      .setRestitution(BOWLING_PHYSICS.ballRestitution),
    ballBody
  );

  const vx = Math.sin(rad) * clampedSpeed;
  const vz = -Math.cos(rad) * clampedSpeed;
  // Start in rolling contact with the lane, matching the visible ball instead
  // of dropping it from the air and adding an artificial first bounce.
  ballBody.setLinvel({ x: vx, y: 0, z: vz }, true);
  ballBody.setAngvel({ x: -clampedSpeed / ballRadius, y: clampedSpin * 12, z: -clampedSpin * 10 }, true);

  const frames: SimFrame[] = [];
  let calmSteps = 0;
  let enteredGutter = false;
  let hitAnyPin = false;

  for (let step = 0; step < BOWLING_PHYSICS.maxSteps; step++) {
    const bPos = ballBody.translation();
    const bVel = ballBody.linvel();

    const onLaneWood =
      Math.abs(bPos.x) <= LANE_HALF_WIDTH &&
      bPos.y >= ballRadius * 0.6 &&
      bPos.y <= ballRadius + BOWLING_PHYSICS.groundContactTolerance &&
      bPos.z > HEAD_PIN_Z - 0.5;
    if (onLaneWood && bVel.z < -1.0) {
      const { hookAccelX, dryDrag } = getLaneFrictionForces(bPos.x, bPos.z, clampedSpin, curse);
      const mass = ballBody.mass();
      const impX = Math.abs(clampedSpin) > 0.02 ? hookAccelX * mass * world.timestep : 0;
      const impZ = dryDrag * Math.abs(bVel.z) * 0.06 * mass * world.timestep;
      if (impX !== 0 || impZ !== 0) {
        ballBody.applyImpulse({ x: impX, y: 0, z: impZ }, true);
      }
    }

    world.step();

    const steppedBallPos = ballBody.translation();
    const steppedBallVel = ballBody.linvel();
    if (steppedBallPos.z > HEAD_PIN_Z + 0.2 && Math.abs(steppedBallPos.x) > LANE_HALF_WIDTH + 0.03) {
      enteredGutter = true;
    }

    if (step % BOWLING_PHYSICS.sampleEverySteps === 0) {
      const bp = ballBody.translation();
      const br = ballBody.rotation();
      const pins: PinPose[] = pinBodies.map(({ id, body }) => {
        const p = body.translation();
        const r = body.rotation();
        const knocked = isPinKnocked(p, r, effPinHeight);
        if (knocked) hitAnyPin = true;
        return {
          id,
          x: Number(p.x.toFixed(4)),
          y: Number(p.y.toFixed(4)),
          z: Number(p.z.toFixed(4)),
          qx: Number(r.x.toFixed(4)),
          qy: Number(r.y.toFixed(4)),
          qz: Number(r.z.toFixed(4)),
          qw: Number(r.w.toFixed(4)),
          knocked,
        };
      });

      frames.push({
        t: Number(((step + 1) * world.timestep).toFixed(3)),
        ball: {
          x: Number(bp.x.toFixed(4)),
          y: Number(bp.y.toFixed(4)),
          z: Number(bp.z.toFixed(4)),
          qx: Number(br.x.toFixed(4)),
          qy: Number(br.y.toFixed(4)),
          qz: Number(br.z.toFixed(4)),
          qw: Number(br.w.toFixed(4)),
        },
        pins,
      });
    }

    const ballPastDeck = steppedBallPos.z < -19.8 || (Math.abs(steppedBallVel.z) < 0.15 && Math.abs(steppedBallVel.x) < 0.15);
    let pinsCalm = true;
    for (const { body } of pinBodies) {
      const pv = body.linvel();
      const pa = body.angvel();
      if (
        pv.x * pv.x + pv.y * pv.y + pv.z * pv.z + pa.x * pa.x + pa.z * pa.z >
        BOWLING_PHYSICS.pinCalmSpeedSquared
      ) {
        pinsCalm = false;
        break;
      }
    }
    if (step > BOWLING_PHYSICS.minSettleSteps && ballPastDeck && pinsCalm) {
      calmSteps++;
      if (calmSteps > BOWLING_PHYSICS.calmStepsRequired) break;
    } else {
      calmSteps = 0;
    }
  }

  const remainingPinIds = pinBodies
    .filter(({ body }) => !isPinKnocked(body.translation(), body.rotation(), effPinHeight))
    .map(({ id }) => id);
  const knockedThisRoll = standingPinIds.length - remainingPinIds.length;
  const isGutter = enteredGutter && knockedThisRoll === 0 && !hitAnyPin;

  world.free();
  return { frames, remainingPinIds, knockedThisRoll, isGutter, ballRadius, pinScale };
}
