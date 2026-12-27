import * as THREE from 'three';
import { BALL_RADIUS } from '@bowling-duo/shared';
import { BALL_HOLE_SPECS } from './ballHoles';

export interface FPPBowlerRig {
  root: THREE.Group;
  ballLocalTarget: THREE.Vector3;
  setAppearance: (jerseyHex: string) => void;
  update: (opts: {
    camera: THREE.PerspectiveCamera;
    visible: boolean;
    timeSec: number;
    ballScale: number;
    spin: number;
    isThrowing: boolean;
    throwElapsedSec: number;
    mood: 'idle' | 'cheer' | 'boo';
    outBallWorldPos: THREE.Vector3;
    outBallWorldQuat: THREE.Quaternion;
  }) => void;
  dispose: () => void;
}

const UP_Y = new THREE.Vector3(0, 1, 0);

function easeSmooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function easeOutBack(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Places a unit-length bone mesh cleanly between points A and B without flipping or twisting.
 */
function alignBone(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, thickness = 1) {
  const dir = _tmpDir.subVectors(b, a);
  const len = Math.max(0.001, dir.length());
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  dir.divideScalar(len);
  mesh.quaternion.setFromUnitVectors(UP_Y, dir);
  mesh.scale.set(thickness, len, thickness);
}

/**
 * Exact constant-length 2-bone analytical IK solver.
 * Guarantees phalanges NEVER stretch or shrink like rubber during grip -> release transitions!
 * `bendHint` points toward the back of the hand (dorsal knuckle direction).
 */
function solveTwoBoneIK(
  root: THREE.Vector3,
  target: THREE.Vector3,
  len1: number,
  len2: number,
  bendHint: THREE.Vector3,
  outMid: THREE.Vector3,
  outEnd: THREE.Vector3
) {
  const toTarget = new THREE.Vector3().subVectors(target, root);
  const rawDist = toTarget.length();
  const maxDist = Math.max(0.002, (len1 + len2) * 0.996);
  const minDist = Math.abs(len1 - len2) + 0.003;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));

  const dir = rawDist > 1e-5 ? toTarget.divideScalar(rawDist) : new THREE.Vector3(0, 1, 0);

  // Project bendHint perpendicular to dir so the knuckle always bends anatomically outward
  const bendDir = bendHint.clone().addScaledVector(dir, -bendHint.dot(dir));
  if (bendDir.lengthSq() < 1e-6) {
    bendDir.set(0, 1, 0);
  }
  bendDir.normalize();

  // Law of cosines for exact elbow/PIP joint height
  const cosAngle = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const along = len1 * clampedCos;
  const perp = Math.sqrt(Math.max(0, len1 * len1 - along * along));

  outMid.copy(root).addScaledVector(dir, along).addScaledVector(bendDir, perp);
  outEnd.copy(root).addScaledVector(dir, dist);
}

const _tmpDir = new THREE.Vector3();
const _tmpBasisX = new THREE.Vector3();
const _tmpBasisY = new THREE.Vector3();
const _tmpBasisZ = new THREE.Vector3();
const _tmpMat4 = new THREE.Matrix4();

interface AnatomicalFinger {
  lProx: number;
  lMid: number;
  lDist: number;
  mcpMesh: THREE.Mesh;
  proxBone: THREE.Mesh;
  pipJoint: THREE.Mesh;
  midBone: THREE.Mesh;
  dipJoint: THREE.Mesh;
  distBone: THREE.Mesh;
  tipPad: THREE.Mesh;
  nail: THREE.Mesh;
  metacarpal: THREE.Mesh | null;
  /** Solve 3-segment finger from knuckle (mcp) to fingertip entering along -entryDir */
  solveToTarget: (
    wristOrigin: THREE.Vector3,
    mcp: THREE.Vector3,
    tip: THREE.Vector3,
    entryOutwardDir: THREE.Vector3,
    dorsalHint: THREE.Vector3
  ) => void;
}

function createAnatomicalFinger(
  parent: THREE.Group,
  opts: {
    lProx: number;
    lMid: number;
    lDist: number;
    rProx: number;
    rMid: number;
    rDist: number;
    skinMat: THREE.Material;
    jointMat: THREE.Material;
    nailMat: THREE.Material;
    hasMetacarpal?: boolean;
  }
): AnatomicalFinger {
  const mkBone = (rTop: number, rBot: number, mat: THREE.Material) => {
    // Tapered smooth cylinder unit height = 1
    const g = new THREE.CylinderGeometry(rTop, rBot, 1, 12);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const mkJoint = (r: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const metacarpal = opts.hasMetacarpal
    ? mkBone(opts.rProx * 0.92, opts.rProx * 1.15, opts.jointMat)
    : null;
  const mcpMesh = mkJoint(opts.rProx * 1.04, opts.jointMat);
  const proxBone = mkBone(opts.rMid * 1.02, opts.rProx, opts.skinMat);
  const pipJoint = mkJoint(opts.rMid * 1.02, opts.jointMat);
  const midBone = mkBone(opts.rDist * 1.02, opts.rMid, opts.skinMat);
  const dipJoint = mkJoint(opts.rDist * 1.01, opts.jointMat);
  const distBone = mkBone(opts.rDist * 0.86, opts.rDist, opts.skinMat);

  // Smooth rounded fleshy fingertip pad
  const tipPad = new THREE.Mesh(new THREE.SphereGeometry(opts.rDist * 0.88, 12, 10), opts.skinMat);
  tipPad.scale.set(1.0, 1.12, 0.92);
  parent.add(tipPad);

  // Flush oval curved fingernail aligned precisely on the dorsal surface normal!
  const nailGeo = new THREE.SphereGeometry(opts.rDist * 0.72, 12, 8);
  nailGeo.scale(0.95, 1.28, 0.24);
  const nail = new THREE.Mesh(nailGeo, opts.nailMat);
  parent.add(nail);

  const pip = new THREE.Vector3();
  const dip = new THREE.Vector3();
  const actualTip = new THREE.Vector3();

  return {
    lProx: opts.lProx,
    lMid: opts.lMid,
    lDist: opts.lDist,
    mcpMesh,
    proxBone,
    pipJoint,
    midBone,
    dipJoint,
    distBone,
    tipPad,
    nail,
    metacarpal,
    solveToTarget(wristOrigin, mcp, tip, entryOutwardDir, dorsalHint) {
      // Position distal interphalangeal joint (DIP) back along outward hole normal so the
      // distal phalanx & tip enter STRAIGHT down the hole axis with zero sidewall clipping!
      const dipTarget = tip.clone().addScaledVector(entryOutwardDir, opts.lDist);
      const midTarget = dipTarget.clone();

      solveTwoBoneIK(mcp, midTarget, opts.lProx, opts.lMid, dorsalHint, pip, dip);
      actualTip.copy(dip).addScaledVector(entryOutwardDir, -opts.lDist);

      if (metacarpal) {
        alignBone(metacarpal, wristOrigin, mcp);
      }
      mcpMesh.position.copy(mcp);
      pipJoint.position.copy(pip);
      dipJoint.position.copy(dip);

      alignBone(proxBone, mcp, pip);
      alignBone(midBone, pip, dip);
      alignBone(distBone, dip, actualTip);

      // Tip pad seated naturally at actual fingertip
      tipPad.position.copy(actualTip);
      _tmpBasisY.subVectors(actualTip, dip).normalize(); // axis along distal bone toward tip
      // Project dorsalHint orthogonal to distal bone axis so nail sits FLUSH on top of fingertip!
      _tmpBasisZ.copy(dorsalHint).addScaledVector(_tmpBasisY, -dorsalHint.dot(_tmpBasisY));
      if (_tmpBasisZ.lengthSq() < 1e-6) {
        _tmpBasisZ.set(0, 1, 0);
      }
      _tmpBasisZ.normalize();
      _tmpBasisX.crossVectors(_tmpBasisY, _tmpBasisZ).normalize();
      _tmpBasisZ.crossVectors(_tmpBasisX, _tmpBasisY).normalize();
      _tmpMat4.makeBasis(_tmpBasisX, _tmpBasisY, _tmpBasisZ);

      tipPad.quaternion.setFromRotationMatrix(_tmpMat4);

      // Seat curved fingernail right on the dorsal face (+_tmpBasisZ) slightly back from the tip edge
      nail.position
        .copy(dip)
        .addScaledVector(_tmpBasisY, opts.lDist * 0.62)
        .addScaledVector(_tmpBasisZ, opts.rDist * 0.72);
      nail.quaternion.setFromRotationMatrix(_tmpMat4);
    },
  };
}

export function createFPPBowlerRig(initialJerseyHex: string): FPPBowlerRig {
  const root = new THREE.Group();
  root.visible = false;

  // Soft close-up fill light so hand contours, tendons, knuckles & nails read smoothly like real skin
  const handFillLight = new THREE.PointLight('#ffe8d6', 0.85, 1.35, 1.8);
  handFillLight.position.set(0.18, 0.08, -0.18);
  root.add(handFillLight);

  // Cohesive realistic human skin shading (NO harsh peach-sausage-on-black-glove breaks!)
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#e3ac86',
    roughness: 0.48,
    metalness: 0.02,
  });
  const jointSkinMat = new THREE.MeshStandardMaterial({
    color: '#d89e77',
    roughness: 0.56,
    metalness: 0.02,
  });
  const nailMat = new THREE.MeshStandardMaterial({
    color: '#f4e1d4',
    roughness: 0.24,
    metalness: 0.06,
  });
  const braceMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.45,
    metalness: 0.16,
  });
  const strapGlowMat = new THREE.MeshStandardMaterial({
    color: '#22d3ee',
    emissive: '#0891b2',
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });
  const buckleMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.22,
    metalness: 0.88,
  });
  const jerseyMat = new THREE.MeshStandardMaterial({
    color: initialJerseyHex,
    roughness: 0.48,
  });

  const ballLocalTarget = new THREE.Vector3(0.055, -0.195, -0.44);

  // -------------------------------------------------------------------
  // RIGHT (THROWING) HAND — Natural sculpted human hand + wrist brace
  // -------------------------------------------------------------------
  const rightGroup = new THREE.Group();
  root.add(rightGroup);

  const rForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.049, 1, 16), skinMat);
  const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.060, 1, 16), jerseyMat);
  const rBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.041, 0.072, 18), braceMat);
  const rStrap = new THREE.Mesh(new THREE.TorusGeometry(0.040, 0.0052, 8, 22), strapGlowMat);
  const rBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.015, 0.012), buckleMat);
  rightGroup.add(rForearm, rSleeve, rBrace, rStrap, rBuckle);

  // Sculpted organic palm core + thenar (thumb) muscle pad + hypothenar (pinky) pad
  const rPalmCore = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 12), skinMat);
  rPalmCore.scale.set(1.06, 0.42, 1.16);
  const rThenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), skinMat);
  rThenarPad.scale.set(0.95, 0.72, 1.35);
  const rHypoPad = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), jointSkinMat);
  rHypoPad.scale.set(0.85, 0.65, 1.45);
  rightGroup.add(rPalmCore, rThenarPad, rHypoPad);

  // Pro athletic adult right-hand 5 anatomical fingers (real fixed bone lengths in meters!)
  const rIndex = createAnatomicalFinger(rightGroup, {
    lProx: 0.042, lMid: 0.026, lDist: 0.020,
    rProx: 0.0094, rMid: 0.0082, rDist: 0.0074,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const rMiddle = createAnatomicalFinger(rightGroup, {
    lProx: 0.048, lMid: 0.030, lDist: 0.022,
    rProx: 0.0100, rMid: 0.0088, rDist: 0.0078,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const rRing = createAnatomicalFinger(rightGroup, {
    lProx: 0.045, lMid: 0.028, lDist: 0.021,
    rProx: 0.0095, rMid: 0.0083, rDist: 0.0075,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const rPinky = createAnatomicalFinger(rightGroup, {
    lProx: 0.035, lMid: 0.022, lDist: 0.018,
    rProx: 0.0080, rMid: 0.0070, rDist: 0.0063,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const rThumb = createAnatomicalFinger(rightGroup, {
    lProx: 0.036, lMid: 0.028, lDist: 0.022,
    rProx: 0.0118, rMid: 0.0104, rDist: 0.0094,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: false,
  });

  // -------------------------------------------------------------------
  // LEFT (SUPPORT) HAND — Softly cradling left cheek of bowling ball
  // -------------------------------------------------------------------
  const leftGroup = new THREE.Group();
  root.add(leftGroup);

  const lForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.047, 1, 16), skinMat);
  const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.058, 1, 16), jerseyMat);
  const lWristband = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.039, 0.038, 16), jerseyMat);
  const lPalmCore = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), skinMat);
  lPalmCore.scale.set(1.02, 0.42, 1.12);
  const lThenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), jointSkinMat);
  lThenarPad.scale.set(0.9, 0.7, 1.3);
  leftGroup.add(lForearm, lSleeve, lWristband, lPalmCore, lThenarPad);

  const lIndex = createAnatomicalFinger(leftGroup, {
    lProx: 0.040, lMid: 0.025, lDist: 0.019,
    rProx: 0.0088, rMid: 0.0078, rDist: 0.0070,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const lMiddle = createAnatomicalFinger(leftGroup, {
    lProx: 0.046, lMid: 0.028, lDist: 0.021,
    rProx: 0.0094, rMid: 0.0082, rDist: 0.0074,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const lRing = createAnatomicalFinger(leftGroup, {
    lProx: 0.043, lMid: 0.026, lDist: 0.020,
    rProx: 0.0090, rMid: 0.0078, rDist: 0.0070,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const lPinky = createAnatomicalFinger(leftGroup, {
    lProx: 0.034, lMid: 0.021, lDist: 0.017,
    rProx: 0.0078, rMid: 0.0068, rDist: 0.0060,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: true,
  });
  const lThumb = createAnatomicalFinger(leftGroup, {
    lProx: 0.034, lMid: 0.026, lDist: 0.020,
    rProx: 0.0110, rMid: 0.0096, rDist: 0.0086,
    skinMat, jointMat: jointSkinMat, nailMat, hasMetacarpal: false,
  });

  const middleHoleSpec = BALL_HOLE_SPECS.find((h) => h.id === 'middle')!;
  const ringHoleSpec = BALL_HOLE_SPECS.find((h) => h.id === 'ring')!;
  const thumbHoleSpec = BALL_HOLE_SPECS.find((h) => h.id === 'thumb')!;

  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();

  return {
    root,
    ballLocalTarget,
    setAppearance(jerseyHex: string) {
      jerseyMat.color.set(jerseyHex);
    },
    update({
      camera,
      visible,
      timeSec,
      ballScale,
      spin,
      isThrowing,
      throwElapsedSec,
      mood,
      outBallWorldPos,
      outBallWorldQuat,
    }) {
      root.visible = visible;
      if (!visible) return;

      root.position.copy(camera.position);
      root.quaternion.copy(camera.quaternion);
      root.updateMatrixWorld(true);

      const R = BALL_RADIUS * ballScale;
      const breatheX = Math.sin(timeSec * 1.35) * 0.006;
      const breatheY = Math.sin(timeSec * 2.15) * 0.005;

      // Position ball right in natural athletic sightline so holes + engraving + real hand frame cleanly
      const ballLocal = new THREE.Vector3(0.055 + breatheX, -0.195 + breatheY, -0.44);
      const ballTilt = new THREE.Euler(-0.36, -0.10 - spin * 0.14, spin * 0.10);

      let thumbSlide = 0;   // 0 = deep inside thumb hole, 1 = slid straight out along normal
      let fingerSlide = 0;  // 0 = deep inside finger holes, 1 = lifted cleanly out along normal
      let leftDetach = 0;
      let handOpen = 0;
      let wristSupinate = 0;

      if (mood === 'cheer') {
        thumbSlide = 1;
        fingerSlide = 1;
        leftDetach = 1;
        handOpen = 1;
      } else if (isThrowing) {
        if (throwElapsedSec < 0.13) {
          // Pushaway forward
          const p = easeSmooth(throwElapsedSec / 0.13);
          ballLocal.set(
            THREE.MathUtils.lerp(0.055, 0.08, p),
            THREE.MathUtils.lerp(-0.195, -0.22, p),
            THREE.MathUtils.lerp(-0.44, -0.58, p)
          );
          leftDetach = p * 0.9;
        } else if (throwElapsedSec < 0.27) {
          // Pendulum downswing into backswing (grip remains solidly seated in all 3 holes!)
          const p = easeSmooth((throwElapsedSec - 0.13) / 0.14);
          ballLocal.set(
            THREE.MathUtils.lerp(0.08, 0.19, p),
            THREE.MathUtils.lerp(-0.22, -0.44, p),
            THREE.MathUtils.lerp(-0.58, -0.34, p)
          );
          ballTilt.x = THREE.MathUtils.lerp(-0.36, -0.66, p);
          leftDetach = 1;
        } else if (throwElapsedSec < 0.44) {
          // Crisp authentic thumb-first exit -> middle/ring spin whip!
          const p = easeSmooth((throwElapsedSec - 0.27) / 0.17);
          ballLocal.set(
            THREE.MathUtils.lerp(0.19, 0.11, p),
            THREE.MathUtils.lerp(-0.44, -0.27, p),
            THREE.MathUtils.lerp(-0.34, -0.66, p)
          );
          thumbSlide = easeSmooth(Math.min(1, p / 0.42));
          fingerSlide = easeSmooth(Math.max(0, (p - 0.30) / 0.62));
          wristSupinate = spin * p * 0.55;
          leftDetach = 1;
          handOpen = easeOutBack(Math.max(0, (p - 0.25) / 0.75));
        } else {
          // Open follow-through pose watching ball travel down the lane
          const p = Math.min(1, (throwElapsedSec - 0.44) / 0.45);
          ballLocal.set(0.11, -0.24 - p * 0.10, -0.66);
          thumbSlide = 1;
          fingerSlide = 1;
          leftDetach = 1;
          handOpen = 1;
          wristSupinate = spin * 0.55;
        }
      }

      ballLocalTarget.copy(ballLocal);
      const ballQuatLocal = tmpQuat.setFromEuler(ballTilt).clone();

      outBallWorldPos.copy(ballLocal).applyQuaternion(camera.quaternion).add(camera.position);
      outBallWorldQuat.copy(camera.quaternion).multiply(ballQuatLocal);

      const ballSurfacePoint = (dir: THREE.Vector3, radialOffset: number) =>
        dir
          .clone()
          .multiplyScalar(R + radialOffset)
          .applyQuaternion(ballQuatLocal)
          .add(ballLocal);

      const ballWorldDir = (dir: THREE.Vector3) =>
        dir.clone().applyQuaternion(ballQuatLocal).normalize();

      // ------------------------------------------------------------------
      // 1. RIGHT THROWING HAND FRAME (anchored naturally behind ball!)
      // ------------------------------------------------------------------
      const wristPos = ballLocal.clone().add(
        new THREE.Vector3(
          0.024 + handOpen * 0.042,
          -0.062 - handOpen * 0.032,
          0.168 + handOpen * 0.10
        )
      );
      const palmPos = ballLocal.clone().add(
        new THREE.Vector3(
          0.012 + handOpen * 0.046,
          -0.018 + handOpen * 0.024,
          0.128 + handOpen * 0.055
        )
      );

      if (mood === 'cheer') {
        const b = Math.abs(Math.sin(timeSec * 9.5)) * 0.07;
        wristPos.set(0.24, -0.14 + b, -0.34);
        palmPos.set(0.21, -0.05 + b, -0.37);
      } else if (mood === 'boo') {
        wristPos.set(0.22, -0.24, -0.30);
        palmPos.set(0.18, -0.16, -0.35);
      }

      const rShoulder = new THREE.Vector3(0.32, -0.37, 0.09);
      const rMidArm = rShoulder.clone().lerp(wristPos, 0.36);
      alignBone(rSleeve, rShoulder, rMidArm);
      alignBone(rForearm, rMidArm, wristPos);

      const wristAxis = palmPos.clone().sub(wristPos).normalize();
      rBrace.position.copy(wristPos).addScaledVector(wristAxis, 0.008);
      rBrace.quaternion.setFromUnitVectors(UP_Y, wristAxis);
      rStrap.position.copy(rBrace.position).addScaledVector(wristAxis, 0.018);
      rStrap.quaternion.copy(rBrace.quaternion);
      rStrap.rotateX(Math.PI / 2);
      rBuckle.position.copy(rStrap.position).add(new THREE.Vector3(0.025, 0.032, 0.006));
      rBuckle.quaternion.copy(rBrace.quaternion);

      // Build stable right-hand coordinate basis (+Z = dorsal/back of hand toward camera, +Y = up toward knuckles)
      const handFwd = wristAxis.clone();
      const handDorsal = new THREE.Vector3(0, 0.35, 1).normalize();
      handDorsal.addScaledVector(handFwd, -handDorsal.dot(handFwd)).normalize();
      const handRight = new THREE.Vector3().crossVectors(handFwd, handDorsal).normalize();
      // Apply wrist supination for hook spin follow-through
      tmpEuler.set(0, 0, wristSupinate);
      const supQ = new THREE.Quaternion().setFromAxisAngle(handFwd, wristSupinate);
      handDorsal.applyQuaternion(supQ);
      handRight.applyQuaternion(supQ);

      const handZ = new THREE.Vector3().crossVectors(handRight, handDorsal).normalize();
      const handMat = new THREE.Matrix4().makeBasis(handRight, handDorsal, handZ);
      rPalmCore.position.copy(palmPos);
      rPalmCore.quaternion.setFromRotationMatrix(handMat);

      const ptOnHand = (x: number, y: number, z: number) =>
        palmPos
          .clone()
          .addScaledVector(handRight, x)
          .addScaledVector(handDorsal, y)
          .addScaledVector(handFwd, z);

      // Organic palm pads
      rThenarPad.position.copy(ptOnHand(-0.028, -0.008, -0.012));
      rThenarPad.quaternion.copy(rPalmCore.quaternion);
      rHypoPad.position.copy(ptOnHand(0.030, -0.005, -0.014));
      rHypoPad.quaternion.copy(rPalmCore.quaternion);

      // Curved anatomical metacarpal knuckle arch (middle highest, pinky lowest!)
      const kIdx = ptOnHand(-0.036, 0.006, 0.032);
      const kMid = ptOnHand(-0.014, 0.008, 0.038);
      const kRng = ptOnHand(0.012, 0.006, 0.035);
      const kPnk = ptOnHand(0.034, 0.002, 0.026);
      const kThm = ptOnHand(-0.034, -0.012, -0.018);

      // Middle finger -> enters straight down cyan middle hole normal, then slides OUT cleanly along +normal!
      const mNormal = ballWorldDir(middleHoleSpec.dir);
      const mHoleDepth = -0.013 + fingerSlide * 0.072; // Straight axial withdrawal!
      const mTipGrip = ballSurfacePoint(middleHoleSpec.dir, mHoleDepth);
      const mTipRelease = kMid.clone().addScaledVector(handFwd, 0.078).addScaledVector(handDorsal, -0.01);
      const mTip = mTipGrip.lerp(mTipRelease, fingerSlide * 0.55);
      rMiddle.solveToTarget(
        wristPos,
        kMid,
        mTip,
        mNormal.clone().lerp(handDorsal, fingerSlide * 0.7).normalize(),
        handDorsal
      );

      // Ring finger -> enters straight down cyan ring hole normal, then slides OUT cleanly along +normal!
      const rNormal = ballWorldDir(ringHoleSpec.dir);
      const rHoleDepth = -0.013 + fingerSlide * 0.070;
      const rTipGrip = ballSurfacePoint(ringHoleSpec.dir, rHoleDepth);
      const rTipRelease = kRng.clone().addScaledVector(handFwd, 0.074).addScaledVector(handDorsal, -0.008);
      const rTip = rTipGrip.lerp(rTipRelease, fingerSlide * 0.55);
      rRing.solveToTarget(
        wristPos,
        kRng,
        rTip,
        rNormal.clone().lerp(handDorsal, fingerSlide * 0.7).normalize(),
        handDorsal
      );

      // Thumb -> enters straight down amber thumb hole normal, SLIDES OUT FIRST!
      const tNormal = ballWorldDir(thumbHoleSpec.dir);
      const tHoleDepth = -0.016 + thumbSlide * 0.068;
      const tTipGrip = ballSurfacePoint(thumbHoleSpec.dir, tHoleDepth);
      const tTipRelease = kThm.clone().addScaledVector(handRight, -0.055).addScaledVector(handFwd, 0.025);
      const tTip = tTipGrip.lerp(tTipRelease, thumbSlide * 0.72);
      const thumbDorsal = handRight.clone().negate().addScaledVector(handDorsal, 0.55).normalize();
      rThumb.solveToTarget(
        wristPos,
        kThm,
        tTip,
        tNormal.clone().lerp(thumbDorsal, thumbSlide * 0.7).normalize(),
        thumbDorsal
      );

      // Index finger -> hugs smoothly along curved left-upper shell surface (zero piercing!)
      const idxSurfDir = new THREE.Vector3(-0.54, 0.58, 0.61).normalize();
      const idxTip = ballSurfacePoint(idxSurfDir, 0.007 + fingerSlide * 0.045);
      rIndex.solveToTarget(wristPos, kIdx, idxTip, ballWorldDir(idxSurfDir), handDorsal);

      // Pinky finger -> hugs smoothly along curved right-upper shell surface
      const pnkSurfDir = new THREE.Vector3(0.52, 0.50, 0.69).normalize();
      const pnkTip = ballSurfacePoint(pnkSurfDir, 0.007 + fingerSlide * 0.045);
      rPinky.solveToTarget(wristPos, kPnk, pnkTip, ballWorldDir(pnkSurfDir), handDorsal);

      // ------------------------------------------------------------------
      // 2. LEFT SUPPORT HAND — Anatomically curved off-hand cradling left cheek
      // ------------------------------------------------------------------
      const lBasePalm = ballLocal.clone().add(new THREE.Vector3(-0.112, -0.036, 0.030));
      const lRelaxedPalm = new THREE.Vector3(-0.26, -0.34, -0.26);
      const lPalmPos = lBasePalm.clone().lerp(lRelaxedPalm, leftDetach);
      if (mood === 'cheer') {
        lPalmPos.set(-0.23, -0.05 + Math.cos(timeSec * 9.5) * 0.07, -0.37);
      }

      const lWristPos = lPalmPos.clone().add(new THREE.Vector3(-0.068, -0.046, 0.072));
      const lShoulder = new THREE.Vector3(-0.34, -0.40, 0.09);
      const lMidArm = lShoulder.clone().lerp(lWristPos, 0.36);

      alignBone(lSleeve, lShoulder, lMidArm);
      alignBone(lForearm, lMidArm, lWristPos);

      const lFwd = lPalmPos.clone().sub(lWristPos).normalize();
      lWristband.position.copy(lWristPos);
      lWristband.quaternion.setFromUnitVectors(UP_Y, lFwd);

      const lDorsal = ballLocal.clone().sub(lPalmPos).normalize().negate();
      lDorsal.addScaledVector(lFwd, -lDorsal.dot(lFwd)).normalize();
      const lRight = new THREE.Vector3().crossVectors(lFwd, lDorsal).normalize();
      lPalmCore.position.copy(lPalmPos);
      const lZ = new THREE.Vector3().crossVectors(lRight, lDorsal).normalize();
      lPalmCore.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(lRight, lDorsal, lZ));

      const ptOnL = (x: number, y: number, z: number) =>
        lPalmPos
          .clone()
          .addScaledVector(lRight, x)
          .addScaledVector(lDorsal, y)
          .addScaledVector(lFwd, z);

      lThenarPad.position.copy(ptOnL(0.024, -0.006, -0.01));
      lThenarPad.quaternion.copy(lPalmCore.quaternion);

      const lkI = ptOnL(0.028, 0.004, 0.030);
      const lkM = ptOnL(0.010, 0.006, 0.036);
      const lkR = ptOnL(-0.012, 0.004, 0.033);
      const lkP = ptOnL(-0.030, 0.000, 0.024);
      const lkT = ptOnL(0.028, -0.008, -0.015);

      const lTarget = (dir: THREE.Vector3, detachPos: THREE.Vector3) =>
        ballSurfacePoint(dir.clone().normalize(), 0.007).lerp(detachPos, leftDetach);

      const liD = new THREE.Vector3(-0.62, 0.36, -0.18).normalize();
      lIndex.solveToTarget(lWristPos, lkI, lTarget(liD, lkI.clone().addScaledVector(lFwd, 0.065)), ballWorldDir(liD), lDorsal);

      const lmD = new THREE.Vector3(-0.76, 0.14, -0.24).normalize();
      lMiddle.solveToTarget(lWristPos, lkM, lTarget(lmD, lkM.clone().addScaledVector(lFwd, 0.072)), ballWorldDir(lmD), lDorsal);

      const lrD = new THREE.Vector3(-0.79, -0.14, -0.20).normalize();
      lRing.solveToTarget(lWristPos, lkR, lTarget(lrD, lkR.clone().addScaledVector(lFwd, 0.068)), ballWorldDir(lrD), lDorsal);

      const lpD = new THREE.Vector3(-0.72, -0.36, -0.08).normalize();
      lPinky.solveToTarget(lWristPos, lkP, lTarget(lpD, lkP.clone().addScaledVector(lFwd, 0.056)), ballWorldDir(lpD), lDorsal);

      const ltD = new THREE.Vector3(-0.48, 0.44, 0.48).normalize();
      lThumb.solveToTarget(lWristPos, lkT, lTarget(ltD, lkT.clone().addScaledVector(lRight, 0.045)), ballWorldDir(ltD), lDorsal);
    },
    dispose() {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      handFillLight.dispose();
    },
  };
}