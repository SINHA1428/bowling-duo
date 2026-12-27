import RAPIER from '@dimforge/rapier3d-compat';
import {
  BALL_RADIUS,
  BOWLING_PHYSICS,
  getLaneFrictionForces,
  GIANT_BALL_RADIUS,
  GUTTER_WIDTH,
  HEAD_PIN_Z,
  isPinKnocked,
  LANE_HALF_WIDTH,
  PIN_COLLIDER_PARTS,
  PIN_HEIGHT,
  PIN_POSITIONS,
  type CurseId,
  type PartyModifierId,
  type PinPose,
  type SimFrame,
  type ThrowInput,
} from '@bowling-duo/shared';

let ready = false;

export async function simulatePracticeThrow(
  input: ThrowInput,
  standingPinIds: number[],
  modifier: PartyModifierId = 'normal',
  curse: CurseId | null = null
): Promise<{
  frames: SimFrame[];
  remainingPinIds: number[];
  isGutter: boolean;
  ballRadius: number;
  pinScale: number;
}> {
  if (!ready) {
    await RAPIER.init();
    ready = true;
  }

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
    const gutterFloor = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(side * gutterOffset, -0.18, -9.5)
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(GUTTER_WIDTH / 2 + 0.04, 0.08, 13.0)
        .setFriction(0.08)
        .setRestitution(0.05),
      gutterFloor
    );

    const gutterWall = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(
        side * (LANE_HALF_WIDTH + GUTTER_WIDTH + 0.05),
        0.15,
        -9.5
      )
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.05, 0.35, 13.0).setRestitution(0.2),
      gutterWall
    );
  }

  // Keep practice and online matches on the same bumper geometry and response.
  if (modifier === 'bumpers') {
    for (const side of [-1, 1]) {
      const bumper = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(side * (LANE_HALF_WIDTH + 0.025), 0.12, -9.0)
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.025, 0.16, 9.6).setRestitution(0.88).setFriction(0.02),
        bumper
      );
    }
  }

  const backWall = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.4, -20.6));
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(1.5, 0.8, 0.15).setRestitution(0.2),
    backWall
  );

  const pinScale = curse === 'tiny_pins' ? 0.68 : 1.0;
  const pinHeight = PIN_HEIGHT * pinScale;
  const pinRestitution = modifier === 'turbo_pins'
    ? BOWLING_PHYSICS.turboPinRestitution
    : BOWLING_PHYSICS.pinRestitution;
  const pinDensity = modifier === 'light_pins'
    ? BOWLING_PHYSICS.lightPinDensity
    : BOWLING_PHYSICS.standardPinDensity;

  const pinBodies: Array<{ id: number; body: RAPIER.RigidBody }> = [];
  for (const id of standingPinIds) {
    const pinPosition = PIN_POSITIONS[id];
    if (!pinPosition) continue;

    const pinBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(
          pinPosition.x,
          pinHeight / 2 + BOWLING_PHYSICS.pinLaneClearance,
          pinPosition.z
        )
        .setCcdEnabled(true)
        .setLinearDamping(BOWLING_PHYSICS.pinLinearDamping)
        .setAngularDamping(BOWLING_PHYSICS.pinAngularDamping)
    );
    for (const part of PIN_COLLIDER_PARTS) {
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(part.halfHeight * pinScale, part.radius * pinScale)
          .setTranslation(0, part.localY * pinScale, 0)
          .setDensity(pinDensity * part.densityScale)
          .setFriction(part.friction)
          .setRestitution(pinRestitution),
        pinBody
      );
    }
    pinBodies.push({ id, body: pinBody });
  }

  const isGiant = modifier === 'giant_ball' || curse === 'giant_ball';
  const ballRadius = isGiant ? GIANT_BALL_RADIUS : BALL_RADIUS;
  const minLaneX = Math.max(BOWLING_PHYSICS.minLaneX, -LANE_HALF_WIDTH + ballRadius * 0.6);
  const maxLaneX = Math.min(BOWLING_PHYSICS.maxLaneX, LANE_HALF_WIDTH - ballRadius * 0.6);
  const laneX = Math.max(minLaneX, Math.min(maxLaneX, input.laneX));
  const speed = Math.max(BOWLING_PHYSICS.minSpeed, Math.min(BOWLING_PHYSICS.maxSpeed, input.speed));
  const angleDeg = Math.max(
    -BOWLING_PHYSICS.maxAngleDeg,
    Math.min(BOWLING_PHYSICS.maxAngleDeg, input.angleDeg)
  );
  const spin = Math.max(-BOWLING_PHYSICS.maxSpin, Math.min(BOWLING_PHYSICS.maxSpin, input.spin));

  const ballBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(laneX, ballRadius + BOWLING_PHYSICS.ballLaneClearance, 0.55)
      .setCcdEnabled(true)
      .setLinearDamping(BOWLING_PHYSICS.ballLinearDamping)
      .setAngularDamping(BOWLING_PHYSICS.ballAngularDamping)
  );
  world.createCollider(
    RAPIER.ColliderDesc.ball(ballRadius)
      .setDensity(isGiant ? BOWLING_PHYSICS.giantBallDensity : BOWLING_PHYSICS.ballDensity)
      .setFriction(0.04)
      .setRestitution(BOWLING_PHYSICS.ballRestitution),
    ballBody
  );

  const angle = (angleDeg * Math.PI) / 180;
  const velocityX = Math.sin(angle) * speed;
  const velocityZ = -Math.cos(angle) * speed;
  // The visible ball begins on the lane, so the simulated ball does too.
  ballBody.setLinvel({ x: velocityX, y: 0, z: velocityZ }, true);
  ballBody.setAngvel({ x: -speed / ballRadius, y: spin * 12, z: -spin * 10 }, true);

  const frames: SimFrame[] = [];
  let enteredGutter = false;
  let hitAnyPin = false;
  let calmSteps = 0;

  for (let step = 0; step < BOWLING_PHYSICS.maxSteps; step++) {
    const ballPosition = ballBody.translation();
    const ballVelocity = ballBody.linvel();
    const isOnWood =
      Math.abs(ballPosition.x) <= LANE_HALF_WIDTH &&
      ballPosition.y >= ballRadius * 0.6 &&
      ballPosition.y <= ballRadius + BOWLING_PHYSICS.groundContactTolerance &&
      ballPosition.z > HEAD_PIN_Z - 0.5 &&
      ballVelocity.z < -1;

    if (isOnWood) {
      const { hookAccelX, dryDrag } = getLaneFrictionForces(ballPosition.x, ballPosition.z, spin, curse);
      const mass = ballBody.mass();
      const impulseX = Math.abs(spin) > 0.02 ? hookAccelX * mass * world.timestep : 0;
      const impulseZ = dryDrag * Math.abs(ballVelocity.z) * 0.06 * mass * world.timestep;
      if (impulseX !== 0 || impulseZ !== 0) {
        ballBody.applyImpulse({ x: impulseX, y: 0, z: impulseZ }, true);
      }
    }

    world.step();

    const steppedBallPosition = ballBody.translation();
    const steppedBallVelocity = ballBody.linvel();
    if (
      steppedBallPosition.z > HEAD_PIN_Z + 0.2 &&
      Math.abs(steppedBallPosition.x) > LANE_HALF_WIDTH + 0.03
    ) {
      enteredGutter = true;
    }

    if (step % BOWLING_PHYSICS.sampleEverySteps === 0) {
      const ballRotation = ballBody.rotation();
      const pins: PinPose[] = pinBodies.map(({ id, body }) => {
        const position = body.translation();
        const rotation = body.rotation();
        const knocked = isPinKnocked(position, rotation, pinHeight);
        if (knocked) hitAnyPin = true;
        return {
          id,
          x: Number(position.x.toFixed(4)),
          y: Number(position.y.toFixed(4)),
          z: Number(position.z.toFixed(4)),
          qx: Number(rotation.x.toFixed(4)),
          qy: Number(rotation.y.toFixed(4)),
          qz: Number(rotation.z.toFixed(4)),
          qw: Number(rotation.w.toFixed(4)),
          knocked,
        };
      });

      frames.push({
        t: Number(((step + 1) * world.timestep).toFixed(3)),
        ball: {
          x: Number(steppedBallPosition.x.toFixed(4)),
          y: Number(steppedBallPosition.y.toFixed(4)),
          z: Number(steppedBallPosition.z.toFixed(4)),
          qx: Number(ballRotation.x.toFixed(4)),
          qy: Number(ballRotation.y.toFixed(4)),
          qz: Number(ballRotation.z.toFixed(4)),
          qw: Number(ballRotation.w.toFixed(4)),
        },
        pins,
      });
    }

    const ballPastDeck =
      steppedBallPosition.z < -19.8 ||
      (Math.abs(steppedBallVelocity.z) < 0.15 && Math.abs(steppedBallVelocity.x) < 0.15);
    let pinsCalm = true;
    for (const { body } of pinBodies) {
      const pinVelocity = body.linvel();
      const pinAngularVelocity = body.angvel();
      const movementSquared =
        pinVelocity.x * pinVelocity.x +
        pinVelocity.y * pinVelocity.y +
        pinVelocity.z * pinVelocity.z +
        pinAngularVelocity.x * pinAngularVelocity.x +
        pinAngularVelocity.z * pinAngularVelocity.z;
      if (movementSquared > BOWLING_PHYSICS.pinCalmSpeedSquared) {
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
    .filter(({ body }) => !isPinKnocked(body.translation(), body.rotation(), pinHeight))
    .map(({ id }) => id);
  const knockedThisRoll = standingPinIds.length - remainingPinIds.length;
  const isGutter = enteredGutter && knockedThisRoll === 0 && !hitAnyPin;

  world.free();
  return { frames, remainingPinIds, isGutter, ballRadius, pinScale };
}
