import * as THREE from 'three';

export interface BowlerCharacterRig {
  root: THREE.Group;
  eyeAnchor: THREE.Object3D;
  handAnchor: THREE.Object3D;
  setAppearance: (jerseyHex: string, initials: string) => void;
  setFirstPerson: (enabled: boolean) => void;
  setDrip: (opts: { headwear?: 'headband' | 'cap' | 'none'; hasCrown?: boolean; celebration?: 'jump' | 'moonwalk' | 'backflip' | 'dab' | 'bow' }) => void;
  updateAiming: (laneX: number, targetAngleDeg: number, timeSec: number, ballScale?: number) => void;
  updateThrowing: (
    laneX: number,
    targetAngleDeg: number,
    elapsedSec: number,
    isFoul: boolean,
    spin?: number,
    ballZ?: number
  ) => void;
  updateReaction: (reaction: 'idle' | 'cheer' | 'boo', timeSec: number, laneX?: number, ballScale?: number) => void;
}

interface FingerRig {
  base: THREE.Group;
  tip: THREE.Group;
  baseSpreadZ: number;
  basePitchX: number;
  isThumb?: boolean;
}

interface HandRig {
  wrist: THREE.Group;
  palm: THREE.Mesh;
  fingers: FingerRig[];
  /**
   * pose:
   *  - 'grip_ball': wraps all 5 fingers snugly around the bowling ball surface
   *  - 'release': snaps fingers open & splayed outward on ball release
   *  - 'support': relaxed cupped support hand for off-hand cradling
   *  - 'fist': clenched victory fist for cheering
   *  - 'open': natural relaxed open hand
   */
  setPose: (pose: 'grip_ball' | 'release' | 'support' | 'fist' | 'open', blend01?: number) => void;
}

function createJerseyTexture(hex: string, initials: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, hex);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Breathable athletic micro-mesh weave
  ctx.fillStyle = 'rgba(255,255,255,0.038)';
  for (let y = 0; y < 512; y += 6) {
    for (let x = (y % 12 === 0 ? 0 : 3); x < 512; x += 6) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Sporty side racing stripes
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillRect(0, 0, 22, 512);
  ctx.fillRect(490, 0, 22, 512);
  ctx.fillStyle = 'rgba(56,189,248,0.7)';
  ctx.fillRect(26, 0, 10, 512);
  ctx.fillRect(476, 0, 10, 512);

  // Bold, graphic team panels give the bowler a cleaner anime sports silhouette.
  ctx.fillStyle = 'rgba(248,250,252,0.92)';
  ctx.beginPath();
  ctx.moveTo(126, 82);
  ctx.lineTo(188, 82);
  ctx.lineTo(268, 188);
  ctx.lineTo(206, 188);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.moveTo(188, 82);
  ctx.lineTo(218, 82);
  ctx.lineTo(298, 188);
  ctx.lineTo(268, 188);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ec4899';
  ctx.beginPath();
  ctx.moveTo(316, 82);
  ctx.lineTo(346, 82);
  ctx.lineTo(286, 154);
  ctx.lineTo(256, 154);
  ctx.closePath();
  ctx.fill();

  // Collar trim & stitched yoke seam
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 96, 512, 5);

  // Crisp 2-letter custom initials on back (facing +Z camera)
  const text = (initials || 'BD').toUpperCase().slice(0, 2);
  const stampX = 256;
  ctx.font = '900 132px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(9, 13, 22, 0.85)';
  ctx.strokeText(text, stampX, 248);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(text, stampX, 244);

  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
  ctx.fillText('PRO TOUR', stampX, 344);

  // Lower hem seam
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 472, 512, 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createBowlerFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Warm, softly shaded base with simplified anime facial markings.
  ctx.fillStyle = '#f2c29f';
  ctx.fillRect(0, 0, 512, 256);

  // Soft facial contour shading
  const shade = ctx.createLinearGradient(0, 0, 0, 256);
  shade.addColorStop(0, 'rgba(31,41,55,0.08)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0.12)');
  shade.addColorStop(1, 'rgba(114,55,48,0.18)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 512, 256);

  // Face features centered at u = 0.5 (x = 256), facing local -Z
  const cx = 256;

  // Rosy cheek marks stay readable at the small in-game character scale.
  ctx.fillStyle = 'rgba(236, 72, 153, 0.24)';
  ctx.beginPath();
  ctx.ellipse(cx - 55, 145, 25, 10, -0.12, 0, Math.PI * 2);
  ctx.ellipse(cx + 55, 145, 25, 10, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Bold tapered brows frame the larger modeled eyes.
  ctx.strokeStyle = '#172033';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 73, 101);
  ctx.quadraticCurveTo(cx - 48, 86, cx - 22, 98);
  ctx.moveTo(cx + 22, 98);
  ctx.quadraticCurveTo(cx + 48, 86, cx + 73, 101);
  ctx.stroke();

  // Small cel-shaded nose cue; eyes and mouth are separate animated pieces.
  ctx.strokeStyle = 'rgba(126, 73, 61, 0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, 129);
  ctx.lineTo(cx - 4, 147);
  ctx.quadraticCurveTo(cx, 150, cx + 5, 146);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function easeSmooth(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Builds an articulated 5-finger human hand (2 phalanx segments per finger + thumb).
 * Local axes at wrist origin:
 *  - -Y points out toward fingertips
 *  - -Z points forward (ball palm faces -Z / +Y cup when bowling!)
 */
function buildArticulatedHand(
  side: 'left' | 'right',
  skinMat: THREE.Material,
  palmMat: THREE.Material,
  accentMat: THREE.Material,
  isGloved: boolean
): HandRig {
  const sign = side === 'right' ? 1 : -1;
  const wrist = new THREE.Group();

  // Rounded athletic palm body
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.078, 0.030), palmMat);
  palm.position.set(0, -0.042, 0);
  palm.castShadow = true;
  wrist.add(palm);

  // Knuckle ridge bar for realistic palm contour
  const knuckles = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.056, 4, 8), isGloved ? accentMat : skinMat);
  knuckles.rotation.z = Math.PI / 2;
  knuckles.position.set(0, -0.078, -0.002);
  wrist.add(knuckles);

  // 4 fingers (Index -> Middle -> Ring -> Pinky) across the knuckle line
  const fingerSpecs: Array<{ x: number; len1: number; len2: number; r: number; spreadZ: number }> = [
    { x: -sign * 0.027, len1: 0.040, len2: 0.032, r: 0.0095, spreadZ: -sign * 0.08 }, // Index
    { x: -sign * 0.009, len1: 0.046, len2: 0.036, r: 0.0100, spreadZ: -sign * 0.02 }, // Middle
    { x: sign * 0.009, len1: 0.043, len2: 0.034, r: 0.0095, spreadZ: sign * 0.04 },   // Ring
    { x: sign * 0.027, len1: 0.035, len2: 0.027, r: 0.0085, spreadZ: sign * 0.11 },   // Pinky
  ];

  const fingers: FingerRig[] = [];

  for (const spec of fingerSpecs) {
    const base = new THREE.Group();
    base.position.set(spec.x, -0.080, 0);
    base.rotation.z = spec.spreadZ;
    wrist.add(base);

    const prox = new THREE.Mesh(new THREE.CapsuleGeometry(spec.r, spec.len1 * 0.72, 4, 8), palmMat);
    prox.position.set(0, -spec.len1 * 0.5, 0);
    base.add(prox);

    const tip = new THREE.Group();
    tip.position.set(0, -spec.len1, 0);
    base.add(tip);

    // Fingertips show skin (realistic fingerless-tip bowling grip / clear visibility!)
    const dist = new THREE.Mesh(
      new THREE.CapsuleGeometry(spec.r * 0.88, spec.len2 * 0.72, 4, 8),
      skinMat
    );
    dist.position.set(0, -spec.len2 * 0.5, 0);
    tip.add(dist);

    fingers.push({
      base,
      tip,
      baseSpreadZ: spec.spreadZ,
      basePitchX: 0,
    });
  }

  // Articulated Opposable Thumb mounted on inner palm edge
  const thumbBase = new THREE.Group();
  thumbBase.position.set(-sign * 0.038, -0.038, -0.010);
  thumbBase.rotation.set(-0.35, 0, -sign * 0.72);
  wrist.add(thumbBase);

  const thumbProx = new THREE.Mesh(new THREE.CapsuleGeometry(0.0115, 0.032, 4, 8), palmMat);
  thumbProx.position.set(0, -0.022, 0);
  thumbBase.add(thumbProx);

  const thumbTip = new THREE.Group();
  thumbTip.position.set(0, -0.042, 0);
  thumbBase.add(thumbTip);

  const thumbDist = new THREE.Mesh(new THREE.CapsuleGeometry(0.0102, 0.026, 4, 8), skinMat);
  thumbDist.position.set(0, -0.018, 0);
  thumbTip.add(thumbDist);

  fingers.push({
    base: thumbBase,
    tip: thumbTip,
    baseSpreadZ: -sign * 0.72,
    basePitchX: -0.35,
    isThumb: true,
  });

  const poseMap = {
    grip_ball: { fBaseX: -0.82, fTipX: -0.68, spreadMul: 1.8, thumbBaseX: -0.92, thumbTipX: -0.58 },
    release: { fBaseX: 0.16, fTipX: 0.08, spreadMul: 2.3, thumbBaseX: 0.12, thumbTipX: 0.05 },
    support: { fBaseX: -0.45, fTipX: -0.38, spreadMul: 1.5, thumbBaseX: -0.52, thumbTipX: -0.35 },
    fist: { fBaseX: -1.42, fTipX: -1.48, spreadMul: 0.35, thumbBaseX: -1.18, thumbTipX: -1.05 },
    open: { fBaseX: -0.18, fTipX: -0.14, spreadMul: 1.2, thumbBaseX: -0.25, thumbTipX: -0.15 },
  };

  return {
    wrist,
    palm,
    fingers,
    setPose(pose, blend01 = 1) {
      const target = poseMap[pose];
      const b = Math.max(0, Math.min(1, blend01));
      for (const f of fingers) {
        if (f.isThumb) {
          f.base.rotation.x = THREE.MathUtils.lerp(f.base.rotation.x, target.thumbBaseX, b);
          f.tip.rotation.x = THREE.MathUtils.lerp(f.tip.rotation.x, target.thumbTipX, b);
        } else {
          f.base.rotation.x = THREE.MathUtils.lerp(f.base.rotation.x, target.fBaseX, b);
          f.tip.rotation.x = THREE.MathUtils.lerp(f.tip.rotation.x, target.fTipX, b);
          f.base.rotation.z = THREE.MathUtils.lerp(
            f.base.rotation.z,
            f.baseSpreadZ * target.spreadMul,
            b
          );
        }
      }
    },
  };
}

export function createBowlerCharacter(initialColor: string, initialLetters = 'BD'): BowlerCharacterRig {
  const root = new THREE.Group();
  const START_Z = 1.55;
  root.position.set(0, 0, START_Z);
  root.scale.setScalar(1.03);

  // Soft ground contact shadow disc beneath feet
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 24),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.36, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  root.add(contactShadow);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.86, 0);
  root.add(pelvis);

  const skinMat = new THREE.MeshStandardMaterial({ color: '#f2c29f', roughness: 0.5, metalness: 0.01 });
  const faceTex = createBowlerFaceTexture();
  const headFaceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.50, metalness: 0.02 });
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: createJerseyTexture(initialColor, initialLetters),
    roughness: 0.44,
    metalness: 0.06,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: initialColor, roughness: 0.45 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.72 });
  const beltMat = new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.38, metalness: 0.3 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.85 });
  const shoeUpperMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42 });
  const slideSoleMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25 });
  const tractionSoleMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
  const shoeAccentMat = new THREE.MeshStandardMaterial({ color: initialColor, roughness: 0.4 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#111b38', roughness: 0.72 });
  const hairAccentMat = new THREE.MeshStandardMaterial({
    color: '#22d3ee',
    emissive: '#0e7490',
    emissiveIntensity: 0.18,
    roughness: 0.42,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.48, metalness: 0.14 });
  const strapMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.25,
  });
  const eyelidMat = new THREE.MeshStandardMaterial({ color: '#f2c29f', roughness: 0.5 });

  // Pelvis / Belt
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.138, 0.14, 16), pantsMat);
  hips.scale.set(1.08, 1, 0.78);
  hips.position.y = 0.01;
  hips.castShadow = true;
  pelvis.add(hips);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.150, 0.036, 16), beltMat);
  belt.scale.set(1.08, 1, 0.79);
  belt.position.y = 0.068;
  pelvis.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.038, 0.02), buckleMat);
  buckle.position.set(0, 0.068, -0.12);
  pelvis.add(buckle);

  // Upper Body / Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.06, 0);
  pelvis.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.145, 0.50, 20), jerseyMat);
  torso.position.set(0, 0.25, 0);
  torso.scale.set(1.08, 1, 0.72);
  torso.rotation.y = Math.PI; // Initials face +Z camera
  torso.castShadow = true;
  torsoGroup.add(torso);

  const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.36, 8, 14), sleeveMat);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, 0.46, 0);
  shoulders.castShadow = true;
  torsoGroup.add(shoulders);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.016, 8, 20), beltMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.515, 0);
  torsoGroup.add(collar);

  // Subtle sculpted chest/pectoral depth & polo placket
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.21, 6, 12), sleeveMat);
  chest.rotation.z = Math.PI / 2;
  chest.position.set(0, 0.37, -0.075);
  chest.scale.set(1, 1, 0.65);
  torsoGroup.add(chest);

  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.018), beltMat);
  placket.position.set(0, 0.43, -0.142);
  torsoGroup.add(placket);

  // Anime-styled head with layered eyes, expressive lids, and a larger hair silhouette.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.54, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.064, 0.11, 14), skinMat);
  neck.position.set(0, 0.03, 0);
  headGroup.add(neck);

  const headGeo = new THREE.SphereGeometry(0.132, 24, 20);
  headGeo.rotateY(Math.PI / 2); // u=0.5 face points forward along local -Z
  const head = new THREE.Mesh(headGeo, headFaceMat);
  head.position.set(0, 0.175, 0);
  head.scale.set(0.9, 1.06, 0.96);
  head.castShadow = true;
  headGroup.add(head);
  const eyeAnchor = new THREE.Object3D();
  // Place the POV just in front of the face surface so the head does not occlude it.
  eyeAnchor.position.set(0, 0.195, -0.15);
  headGroup.add(eyeAnchor);

  // Layered sclera, bright irises, pupils, and catchlights give the face a clear anime read.
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#fffaf6', roughness: 0.26 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: '#22c8e8',
    emissive: '#075985',
    emissiveIntensity: 0.22,
    roughness: 0.28,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#081326' });
  const eyeShineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const eyeGeometry = new THREE.SphereGeometry(1, 18, 14);
  const irisGroups: Array<{ group: THREE.Group; baseX: number }> = [];
  for (const dir of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    const eyeX = dir * 0.043;
    eyeGroup.position.set(eyeX, 0.181, -0.119);
    headGroup.add(eyeGroup);

    const sclera = new THREE.Mesh(eyeGeometry, scleraMat);
    sclera.scale.set(0.027, 0.033, 0.009);
    eyeGroup.add(sclera);

    const irisGroup = new THREE.Group();
    irisGroup.position.set(0, 0, -0.008);
    eyeGroup.add(irisGroup);
    const iris = new THREE.Mesh(eyeGeometry, irisMat);
    iris.scale.set(0.0155, 0.021, 0.0055);
    irisGroup.add(iris);

    const pupil = new THREE.Mesh(eyeGeometry, pupilMat);
    pupil.scale.set(0.0068, 0.013, 0.0035);
    pupil.position.set(0, -0.001, -0.0045);
    irisGroup.add(pupil);

    const largeGlint = new THREE.Mesh(eyeGeometry, eyeShineMat);
    largeGlint.scale.set(0.0048, 0.0065, 0.0025);
    largeGlint.position.set(-0.004, 0.008, -0.006);
    irisGroup.add(largeGlint);
    const smallGlint = new THREE.Mesh(eyeGeometry, eyeShineMat);
    smallGlint.scale.set(0.0025, 0.003, 0.0015);
    smallGlint.position.set(0.005, -0.006, -0.006);
    irisGroup.add(smallGlint);
    irisGroups.push({ group: irisGroup, baseX: 0 });
  }

  // Blinking lids cover the larger eyes briefly; the rest position is nearly invisible.
  const eyelidGeo = new THREE.BoxGeometry(0.052, 0.036, 0.009);
  const eyelids: THREE.Mesh[] = [];
  for (const dir of [-1, 1]) {
    const lid = new THREE.Mesh(eyelidGeo, eyelidMat);
    lid.position.set(dir * 0.043, 0.181, -0.139);
    lid.scale.y = 0.01;
    headGroup.add(lid);
    eyelids.push(lid);
  }

  const smileCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.022, 0.108, -0.108),
    new THREE.Vector3(0, 0.096, -0.115),
    new THREE.Vector3(0.022, 0.108, -0.108)
  );
  const smileLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(smileCurve.getPoints(12)),
    new THREE.LineBasicMaterial({ color: '#8b3a4c' })
  );
  headGroup.add(smileLine);
  const frownCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.022, 0.108, -0.108),
    new THREE.Vector3(0, 0.121, -0.115),
    new THREE.Vector3(0.022, 0.108, -0.108)
  );
  const frownLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(frownCurve.getPoints(12)),
    new THREE.LineBasicMaterial({ color: '#8b3a4c' })
  );
  frownLine.visible = false;
  headGroup.add(frownLine);
  const openMouth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#632b3d', roughness: 0.65 })
  );
  openMouth.position.set(0, 0.105, -0.114);
  openMouth.scale.set(0.018, 0.014, 0.004);
  openMouth.visible = false;
  headGroup.add(openMouth);
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshStandardMaterial({ color: '#f4729a', roughness: 0.62 })
  );
  tongue.position.set(0, 0.099, -0.118);
  tongue.scale.set(0.009, 0.004, 0.002);
  tongue.visible = false;
  headGroup.add(tongue);

  // Sculpted nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 8), skinMat);
  nose.rotation.x = -Math.PI / 2.2;
  nose.position.set(0, 0.165, -0.125);
  headGroup.add(nose);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.026, 10, 8);
  for (const dir of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(dir * 0.118, 0.17, 0.005);
    ear.scale.set(0.55, 1.15, 0.75);
    headGroup.add(ear);
  }

  // Dark navy hair cap, swept anime spikes, and a signature cyan forelock.
  const hairGroup = new THREE.Group();
  headGroup.add(hairGroup);
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.139, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairTop.position.set(0, 0.19, 0.015);
  hairTop.rotation.x = 0.22;
  hairTop.scale.set(0.95, 1.02, 1.0);
  hairGroup.add(hairTop);

  const hairBack = new THREE.Mesh(
    new THREE.CylinderGeometry(0.122, 0.105, 0.11, 16, 1, false, Math.PI * 0.15, Math.PI * 0.7),
    hairMat
  );
  hairBack.position.set(0, 0.135, 0.02);
  hairGroup.add(hairBack);

  const fringeGroup = new THREE.Group();
  hairGroup.add(fringeGroup);
  const hairLocks: Array<{
    x: number;
    y: number;
    z: number;
    radius: number;
    height: number;
    rotX: number;
    rotZ: number;
    accent?: boolean;
  }> = [
    { x: 0, y: 0.245, z: -0.018, radius: 0.058, height: 0.205, rotX: -0.62, rotZ: 0 },
    { x: -0.074, y: 0.236, z: 0.005, radius: 0.051, height: 0.17, rotX: -0.28, rotZ: 0.52 },
    { x: 0.074, y: 0.236, z: 0.005, radius: 0.051, height: 0.17, rotX: -0.28, rotZ: -0.52 },
    { x: -0.108, y: 0.19, z: 0.01, radius: 0.042, height: 0.145, rotX: 0.06, rotZ: 0.92 },
    { x: 0.108, y: 0.19, z: 0.01, radius: 0.042, height: 0.145, rotX: 0.06, rotZ: -0.92 },
    { x: -0.055, y: 0.258, z: -0.052, radius: 0.031, height: 0.165, rotX: -0.72, rotZ: 0.18, accent: true },
  ];
  for (const lock of hairLocks) {
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(lock.radius, lock.height, 6),
      lock.accent ? hairAccentMat : hairMat
    );
    spike.position.set(lock.x, lock.y, lock.z);
    spike.rotation.set(lock.rotX, 0, lock.rotZ);
    spike.castShadow = true;
    fringeGroup.add(spike);
  }

  const capGroup = new THREE.Group();
  const capCrown = new THREE.Mesh(new THREE.SphereGeometry(0.144, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54), sleeveMat);
  capCrown.position.set(0, 0.195, 0.008);
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.12), beltMat);
  capBrim.position.set(0, 0.215, -0.13);
  capGroup.add(capCrown, capBrim);
  capGroup.visible = false;
  headGroup.add(capGroup);

  // Golden floating Rematch Crown above defending champion
  const crownGroup = new THREE.Group();
  crownGroup.position.set(0, 0.37, 0);
  const crownMat = new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.2 });
  const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 8, 16), crownMat);
  crownBand.rotation.x = Math.PI / 2;
  crownGroup.add(crownBand);
  for (let ci = 0; ci < 5; ci++) {
    const a = (ci / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.075, 4), crownMat);
    spike.position.set(Math.cos(a) * 0.08, 0.04, Math.sin(a) * 0.08);
    crownGroup.add(spike);
  }
  crownGroup.visible = false;
  headGroup.add(crownGroup);

  let activeCelebration: 'jump' | 'moonwalk' | 'backflip' | 'dab' | 'bow' = 'jump';
  let aimYaw = 0;
  let reactionYaw = 0;
  let lastFacingUpdate = Number.NaN;

  const faceTowardReaction = (targetOffset: number, timeSec: number) => {
    const elapsed = Number.isFinite(lastFacingUpdate) ? timeSec - lastFacingUpdate : 1 / 60;
    const delta = THREE.MathUtils.clamp(elapsed, 1 / 120, 0.1);
    reactionYaw = THREE.MathUtils.lerp(reactionYaw, targetOffset, 1 - Math.exp(-delta * 9));
    lastFacingUpdate = timeSec;
    root.rotation.set(0, aimYaw + reactionYaw, 0);
  };

  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.129, 0.017, 8, 24), shoeAccentMat);
  headband.rotation.x = Math.PI / 2;
  headband.scale.set(0.95, 1.03, 1);
  headband.position.set(0, 0.215, 0.005);
  headGroup.add(headband);

  // Articulated Arms with 5-fingered Hands
  const buildArm = (xOffset: number, side: 'left' | 'right') => {
    const isThrowing = side === 'right';
    const shoulder = new THREE.Group();
    shoulder.position.set(xOffset, 0.455, 0);
    torsoGroup.add(shoulder);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.20, 6, 12), sleeveMat);
    upper.position.set(0, -0.12, 0);
    upper.castShadow = true;
    shoulder.add(upper);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.047, 0.032, 12), beltMat);
    cuff.position.set(0, -0.165, 0);
    shoulder.add(cuff);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.25, 0);
    shoulder.add(elbow);

    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.19, 6, 12), skinMat);
    fore.position.set(0, -0.115, 0);
    fore.castShadow = true;
    elbow.add(fore);

    if (isThrowing) {
      const brace = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.040, 0.075, 12), gloveMat);
      brace.position.set(0, -0.182, 0);
      elbow.add(brace);

      const braceStrap = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.014, 12), strapMat);
      braceStrap.position.set(0, -0.172, 0);
      elbow.add(braceStrap);
    } else {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.042, 0.036, 12), shoeAccentMat);
      band.position.set(0, -0.188, 0);
      elbow.add(band);
    }

    const hand = buildArticulatedHand(
      side,
      skinMat,
      skinMat,
      strapMat,
      false
    );
    hand.wrist.position.set(0, -0.215, 0);
    elbow.add(hand.wrist);

    return { shoulder, elbow, hand };
  };

  const leftArm = buildArm(-0.255, 'left');
  const rightArm = buildArm(0.255, 'right');

  // Anchor right at the cupped center of the palm & wrapped 5 fingers so the ball sits gripped snugly inside!
  const handAnchor = new THREE.Object3D();
  handAnchor.position.set(0, -0.092, -0.105);
  rightArm.hand.wrist.add(handAnchor);

  // Articulated Legs + Ankles + Pro Bowling Shoes
  const buildLeg = (xOffset: number, isSlideFoot: boolean) => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, -0.02, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.30, 8, 12), pantsMat);
    thigh.position.set(0, -0.19, 0);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.395, 0);
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.31, 8, 12), pantsMat);
    calf.position.set(0, -0.195, 0);
    calf.castShadow = true;
    knee.add(calf);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.385, 0);
    knee.add(ankle);

    const shoeBody = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.068, 0.19), shoeUpperMat);
    shoeBody.position.set(0, -0.02, -0.036);
    shoeBody.castShadow = true;
    ankle.add(shoeBody);

    // Rounded athletic toe box
    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.054, 12, 10), shoeUpperMat);
    toeCap.scale.set(1, 0.62, 1.15);
    toeCap.position.set(0, -0.022, -0.125);
    toeCap.castShadow = true;
    ankle.add(toeCap);

    // Heel collar counter & tongue
    const heelCounter = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.048, 0.055), shoeAccentMat);
    heelCounter.position.set(0, 0.002, 0.038);
    ankle.add(heelCounter);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.022, 0.14), shoeAccentMat);
    stripe.position.set(0, -0.018, -0.042);
    ankle.add(stripe);

    // Crisp bowling shoe laces
    for (let li = 0; li < 3; li++) {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.009, 0.012), beltMat);
      lace.position.set(0, 0.016, -0.025 - li * 0.026);
      ankle.add(lace);
    }

    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.112, 0.018, 0.236),
      isSlideFoot ? slideSoleMat : tractionSoleMat
    );
    sole.position.set(0, -0.058, -0.052);
    ankle.add(sole);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-0.108, true);
  const rightLeg = buildLeg(0.108, false);

  const updateBlink = (timeSec: number) => {
    const cycle = timeSec % 3.6;
    const blinking = cycle > 3.44;
    const scaleY = blinking ? Math.sin(((cycle - 3.44) / 0.16) * Math.PI) : 0.01;
    eyelids[0].scale.y = Math.max(0.01, scaleY);
    eyelids[1].scale.y = Math.max(0.01, scaleY);
  };

  const updateGaze = (targetAngleDeg: number, timeSec: number) => {
    const track = THREE.MathUtils.clamp(targetAngleDeg / 18, -1, 1) * 0.006;
    irisGroups.forEach(({ group, baseX }, index) => {
      group.position.x = baseX + track + Math.sin(timeSec * 0.9 + index * 0.25) * 0.0012;
      group.position.y = Math.sin(timeSec * 0.65 + index * 0.3) * 0.001;
    });
  };

  const updateHairMotion = (timeSec: number, energy: number) => {
    const followThrough = Math.sin(timeSec * 7.4) * energy;
    hairGroup.rotation.x = Math.sin(timeSec * 4.6) * 0.025 - followThrough * 0.065;
    hairGroup.rotation.z = Math.sin(timeSec * 3.2) * 0.025 + followThrough * 0.11;
  };

  const setFaceExpression = (expression: 'smile' | 'cheer' | 'boo', timeSec: number) => {
    smileLine.visible = expression === 'smile';
    frownLine.visible = expression === 'boo';
    openMouth.visible = expression === 'cheer';
    tongue.visible = expression === 'cheer';
    if (expression === 'cheer') {
      const excitedOpen = 0.011 + Math.abs(Math.sin(timeSec * 8.5)) * 0.006;
      openMouth.scale.y = excitedOpen;
      tongue.scale.y = 0.003 + Math.min(1, excitedOpen / 0.017) * 0.002;
    }
  };

  return {
    root,
    eyeAnchor,
    handAnchor,
    setFirstPerson(enabled: boolean) {
      root.visible = !enabled;
    },
    setDrip(opts) {
      const hw = opts.headwear ?? 'headband';
      headband.visible = hw === 'headband';
      capGroup.visible = hw === 'cap';
      fringeGroup.visible = hw !== 'cap';
      crownGroup.visible = Boolean(opts.hasCrown);
      if (opts.celebration) activeCelebration = opts.celebration;
    },
    setAppearance(jerseyHex: string, initials: string) {
      const old = jerseyMat.map;
      jerseyMat.map = createJerseyTexture(jerseyHex, initials);
      jerseyMat.needsUpdate = true;
      sleeveMat.color.set(jerseyHex);
      shoeAccentMat.color.set(jerseyHex);
      old?.dispose();
    },
    updateAiming(laneX: number, targetAngleDeg: number, timeSec: number, ballScale = 1) {
      root.position.set(laneX - 0.16, 0, START_Z);
      aimYaw = (-targetAngleDeg * Math.PI) / 180;
      faceTowardReaction(0, timeSec);
      updateBlink(timeSec);
      updateGaze(targetAngleDeg, timeSec);
      updateHairMotion(timeSec, 0.18);
      setFaceExpression('smile', timeSec);

      // Adjust palm anchor subtly when Mega Ball modifier is active so fingers don't disappear inside ball
      const ballSettle = Math.sin(timeSec * 2.6) * 0.006;
      handAnchor.position.set(0, -0.092 + ballSettle, -0.105 * ballScale);

      const breathe = Math.sin(timeSec * 2.2);
      const shift = Math.sin(timeSec * 0.95);
      const settle = Math.sin(timeSec * 1.9 + 0.45);
      pelvis.position.set(shift * 0.018, 0.86 + breathe * 0.014 + Math.max(0, settle) * 0.004, 0);
      pelvis.rotation.set(0, 0, shift * 0.035);
      rightArm.hand.wrist.rotation.set(0, 0, 0);
      leftArm.hand.wrist.rotation.set(0, 0, 0);
      torsoGroup.rotation.set(-0.12 - breathe * 0.018, Math.sin(timeSec * 1.15) * 0.045, -shift * 0.035);
      headGroup.rotation.set(0.08 + Math.sin(timeSec * 0.72) * 0.035, (-targetAngleDeg * Math.PI) / 360 + Math.sin(timeSec * 0.7) * 0.07, Math.sin(timeSec * 0.58) * 0.055);

      // Right hand firmly grips bowling ball waist-high; left off-hand steadies ball from the side
      rightArm.shoulder.rotation.set(0.42 + breathe * 0.025, -0.12, -0.08 - shift * 0.025);
      rightArm.elbow.rotation.set(0.82 + settle * 0.035, 0.08, 0);
      rightArm.hand.wrist.rotation.set(0.28, 0.18, 0);
      rightArm.hand.setPose('grip_ball', 0.25);

      // A small, relaxed off-hand pat gives the waiting pose a readable, human rhythm.
      leftArm.shoulder.rotation.set(0.46 + settle * 0.055, -0.45, 0.22 + settle * 0.045);
      leftArm.elbow.rotation.set(0.88 + settle * 0.05, -0.15, 0);
      leftArm.hand.wrist.rotation.set(0.15, 0.35, -0.2);
      leftArm.hand.setPose('support', 0.25);

      leftLeg.hip.rotation.set(0.08 + breathe * 0.035, 0, 0);
      leftLeg.knee.rotation.set(-0.08 - Math.max(0, settle) * 0.025, 0, 0);
      leftLeg.ankle.rotation.set(Math.max(0, Math.sin(timeSec * 1.55 - 0.8)) * 0.035, 0, 0);
      rightLeg.hip.rotation.set(-0.06, 0, 0);
      rightLeg.knee.rotation.set(-0.06, 0, 0);
      rightLeg.ankle.rotation.set(0, 0, 0);
    },
    updateThrowing(
      laneX: number,
      targetAngleDeg: number,
      elapsedSec: number,
      isFoul: boolean,
      spin = 0,
      ballZ = 0
    ) {
      const releaseZ = isFoul ? -0.18 : 0.62;
      const walkDuration = 0.34;
      const walkT = Math.min(1, elapsedSec / walkDuration);
      const z = THREE.MathUtils.lerp(START_Z, releaseZ, easeSmooth(walkT));
      root.position.set(laneX - 0.16, 0, z);
      aimYaw = (-targetAngleDeg * Math.PI) / 180;
      reactionYaw = 0;
      lastFacingUpdate = Number.NaN;
      root.rotation.set(0, aimYaw, 0);
      updateBlink(elapsedSec);
      updateGaze(targetAngleDeg, elapsedSec);
      updateHairMotion(elapsedSec, Math.sin(Math.min(1, elapsedSec / 0.38) * Math.PI));
      setFaceExpression('smile', elapsedSec);

      if (elapsedSec < 0.09) {
        // Step 1: Pushaway — right hand keeps tight grip, off-hand separates cleanly
        const p = easeSmooth(elapsedSec / 0.09);
        pelvis.position.set(0, THREE.MathUtils.lerp(0.86, 0.82, p), 0);
        pelvis.rotation.set(0, -0.04 * p, 0);
        torsoGroup.rotation.set(THREE.MathUtils.lerp(-0.12, -0.22, p), -0.08 * p, 0);
        rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(0.42, 0.66, p), 0, -0.08);
        rightArm.elbow.rotation.set(THREE.MathUtils.lerp(0.82, 0.22, p), 0, 0);
        rightArm.hand.wrist.rotation.set(0.2, 0, 0);
        rightArm.hand.setPose('grip_ball', 0.45);
        leftArm.shoulder.rotation.set(0.32, 0, 0.35 * p);
        leftArm.elbow.rotation.set(0.42, 0, 0);
        leftArm.hand.setPose('open', 0.3);
        rightLeg.hip.rotation.set(0.40 * p, 0, 0);
        rightLeg.knee.rotation.set(-0.30 * p, 0, 0);
        leftLeg.hip.rotation.set(-0.28 * p, 0, 0);
        leftLeg.knee.rotation.set(-0.18 * p, 0, 0);
      } else if (elapsedSec < 0.21) {
        // Step 2 & 3: Athletic coil + deep downswing into high backswing apex (fingers gripping!)
        const p = easeSmooth((elapsedSec - 0.09) / 0.12);
        pelvis.position.set(0, THREE.MathUtils.lerp(0.82, 0.77, p), 0);
        torsoGroup.rotation.set(THREE.MathUtils.lerp(-0.22, -0.35, p), THREE.MathUtils.lerp(-0.08, 0.18, p), 0);
        rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(0.66, -1.48, p), 0, -0.10);
        rightArm.elbow.rotation.set(THREE.MathUtils.lerp(0.22, 0.08, p), 0, 0);
        rightArm.hand.wrist.rotation.set(0.15, -spin * 0.45, 0);
        rightArm.hand.setPose('grip_ball', 0.5);
        leftArm.shoulder.rotation.set(0.3, 0, THREE.MathUtils.lerp(0.35, 0.78, p));
        leftArm.elbow.rotation.set(0.2, 0, 0);
        leftArm.hand.setPose('open', 0.3);
        leftLeg.hip.rotation.set(THREE.MathUtils.lerp(-0.28, 0.54, p), 0, 0);
        leftLeg.knee.rotation.set(THREE.MathUtils.lerp(-0.18, -0.44, p), 0, 0);
        rightLeg.hip.rotation.set(THREE.MathUtils.lerp(0.40, -0.48, p), 0, 0);
        rightLeg.knee.rotation.set(-0.26, 0, 0);
      } else if (elapsedSec < 0.38) {
        // Step 4: Slide lunge + explosive pendulum whip + hook wrist snap + FINGERS OPEN ON RELEASE!
        const p = easeSmooth((elapsedSec - 0.21) / 0.17);
        pelvis.position.set(0, THREE.MathUtils.lerp(0.77, 0.71, p), 0);
        torsoGroup.rotation.set(-0.37, THREE.MathUtils.lerp(0.18, -0.06, p), 0);
        headGroup.rotation.set(0.26, 0, 0);
        rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(-1.48, 2.08, p), 0, -0.04);
        rightArm.elbow.rotation.set(THREE.MathUtils.lerp(0.08, 0.34, p), 0, 0);
        // Simulate real bowler hook spin supination as wrist releases
        rightArm.hand.wrist.rotation.set(
          THREE.MathUtils.lerp(0.15, -0.25, p),
          THREE.MathUtils.lerp(0, -spin * 0.9, p),
          THREE.MathUtils.lerp(0, spin * 0.35, p)
        );
        // Smooth visible finger release right at midpoint!
        rightArm.hand.setPose(p > 0.42 ? 'release' : 'grip_ball', 0.42);
        leftArm.shoulder.rotation.set(THREE.MathUtils.lerp(0.3, -0.44, p), 0, 0.94);
        leftArm.elbow.rotation.set(0.22, 0, 0);
        leftArm.hand.setPose('open', 0.35);
        leftLeg.hip.rotation.set(0.76, 0, 0);
        leftLeg.knee.rotation.set(-0.78, 0, 0);
        leftLeg.ankle.rotation.set(0.08, 0, 0);
        rightLeg.hip.rotation.set(-0.70, -0.18, -0.20);
        rightLeg.knee.rotation.set(-0.28, 0, 0);
      } else {
        // Hold the slide lunge and track the ball with the head and shoulders.
        const watchingTension = ballZ < -9 ? 1.0 : 0.45;
        const english = Math.sin(elapsedSec * 7.5) * 0.045 * watchingTension;
        const leanSpin = spin * 0.14 * watchingTension;
        const pinFocus = THREE.MathUtils.clamp((-ballZ - 3) / 10, 0, 1);
        pelvis.position.set(0, 0.74 + english * 0.18, 0);
        pelvis.rotation.set(0, leanSpin * 0.2, -english * 0.3);
        torsoGroup.rotation.set(-0.3 - pinFocus * 0.08, -0.04 + leanSpin, leanSpin * 0.7);
        headGroup.rotation.set(0.2 + pinFocus * 0.035, leanSpin * 0.55, -leanSpin * 0.18);
        rightArm.shoulder.rotation.set(2.08 + english, 0, -0.03);
        rightArm.elbow.rotation.set(0.28 + pinFocus * 0.08, 0, 0);
        rightArm.hand.wrist.rotation.set(-0.18, -spin * 0.65, 0);
        rightArm.hand.setPose('release', 0.22);
        leftArm.shoulder.rotation.set(-0.32 - pinFocus * 0.12, 0, 0.8 + english * 0.4);
        leftArm.elbow.rotation.set(0.38, 0, 0);
        leftArm.hand.setPose('open', 0.24);
        leftLeg.hip.rotation.set(0.54, 0, 0);
        leftLeg.knee.rotation.set(-0.56, 0, 0);
        leftLeg.ankle.rotation.set(0.08, 0, 0);
        rightLeg.hip.rotation.set(-0.5, -0.14, -0.12);
        rightLeg.knee.rotation.set(-0.2, 0, 0);
      }
    },
    updateReaction(reaction: 'idle' | 'cheer' | 'boo', timeSec: number, laneX?: number, ballScale = 1) {
      if (laneX !== undefined) {
        root.position.set(laneX - 0.16, 0, START_Z);
        handAnchor.position.set(0, -0.092, -0.105 * ballScale);
      }
      faceTowardReaction(reaction === 'idle' ? 0 : Math.PI, timeSec);
      updateBlink(timeSec);
      updateGaze(0, timeSec);
      updateHairMotion(timeSec, reaction === 'cheer' ? 0.9 : reaction === 'boo' ? 0.32 : 0.18);
      setFaceExpression(reaction === 'cheer' ? 'cheer' : reaction === 'boo' ? 'boo' : 'smile', timeSec);
      crownGroup.rotation.y = timeSec * 1.4;
      if (reaction === 'cheer') {
        // Reset baseline joints before applying active signature strike dance
        pelvis.rotation.set(0, 0, 0);
        torsoGroup.rotation.set(0, 0, 0);
        headGroup.rotation.set(0, 0, 0);
        leftLeg.hip.rotation.set(0, 0, 0); leftLeg.knee.rotation.set(0, 0, 0);
        rightLeg.hip.rotation.set(0, 0, 0); rightLeg.knee.rotation.set(0, 0, 0);
        rightArm.elbow.rotation.set(0.3, 0, 0); leftArm.elbow.rotation.set(0.3, 0, 0);
        if (activeCelebration === 'backflip') {
          const flip = (timeSec * 3.4) % (Math.PI * 2);
          pelvis.position.set(0, 0.86 + Math.abs(Math.sin(flip * 0.5)) * 0.58, 0);
          pelvis.rotation.set(-flip, 0.3, 0);
          torsoGroup.rotation.set(0.2, 0, 0);
          rightArm.shoulder.rotation.set(2.3, 0, -0.35);
          leftArm.shoulder.rotation.set(2.3, 0, 0.35);
        } else if (activeCelebration === 'moonwalk') {
          const stride = Math.sin(timeSec * 8.0);
          pelvis.position.set(stride * 0.22, 0.86 + Math.abs(Math.cos(timeSec * 8.0)) * 0.03, Math.sin(timeSec * 2.8) * 0.14);
          pelvis.rotation.set(0, Math.PI * 0.42, 0);
          torsoGroup.rotation.set(-0.08, Math.sin(timeSec * 4) * 0.25, 0);
          leftLeg.hip.rotation.set(stride * 0.55, 0, 0);
          rightLeg.hip.rotation.set(-stride * 0.55, 0, 0);
          rightArm.shoulder.rotation.set(0.8, 0, -0.5);
          leftArm.shoulder.rotation.set(0.8, 0, 0.5);
        } else if (activeCelebration === 'dab') {
          pelvis.position.set(0, 0.86, 0);
          pelvis.rotation.set(0, 0.65, 0);
          torsoGroup.rotation.set(-0.28, -0.35, 0.15);
          headGroup.rotation.set(-0.35, -0.65, 0);
          rightArm.shoulder.rotation.set(1.5, 0.8, -1.2);
          rightArm.elbow.rotation.set(1.4, 0, 0);
          leftArm.shoulder.rotation.set(1.9, 0, 1.1);
          leftArm.elbow.rotation.set(0.1, 0, 0);
        } else if (activeCelebration === 'bow') {
          const dip = Math.abs(Math.sin(timeSec * 3.0));
          pelvis.position.set(0, 0.86, 0);
          pelvis.rotation.set(0, Math.PI, 0);
          torsoGroup.rotation.set(-0.68 * dip, 0, 0);
          rightArm.shoulder.rotation.set(0.6, 0, -0.8);
          leftArm.shoulder.rotation.set(0.6, 0, 0.8);
        } else {
          const bounce = Math.abs(Math.sin(timeSec * 8.5));
          pelvis.position.set(0, 0.86 + bounce * 0.19, 0);
          pelvis.rotation.set(0, Math.sin(timeSec * 3.8) * 0.45 + 0.55, 0);
          torsoGroup.rotation.set(0.08, Math.sin(timeSec * 6.5) * 0.16, 0);
          headGroup.rotation.set(-0.14, 0, 0);
          rightArm.shoulder.rotation.set(2.58 + Math.sin(timeSec * 14) * 0.24, 0, -0.28);
          rightArm.elbow.rotation.set(0.52 + Math.cos(timeSec * 14) * 0.22, 0, 0);
          rightArm.hand.wrist.rotation.set(0, 0, 0);
          rightArm.hand.setPose('fist', 0.35);
          leftArm.shoulder.rotation.set(2.58 + Math.cos(timeSec * 14) * 0.24, 0, 0.28);
          leftArm.elbow.rotation.set(0.52 + Math.sin(timeSec * 14) * 0.22, 0, 0);
          leftArm.hand.setPose('fist', 0.35);
          leftLeg.hip.rotation.set(0.16 * bounce, 0, 0);
          leftLeg.knee.rotation.set(-0.26 * bounce, 0, 0);
          rightLeg.hip.rotation.set(0.16 * bounce, 0, 0);
          rightLeg.knee.rotation.set(-0.26 * bounce, 0, 0);
        }
      } else if (reaction === 'boo') {
        // Slump & bring open hands up to head in disbelief
        pelvis.position.set(0, 0.78, 0);
        pelvis.rotation.set(0, 0, 0);
        torsoGroup.rotation.set(-0.34, Math.sin(timeSec * 7) * 0.08, 0);
        headGroup.rotation.set(-0.16, Math.sin(timeSec * 8.5) * 0.28, 0);
        rightArm.shoulder.rotation.set(1.25, -0.25, -0.35);
        rightArm.elbow.rotation.set(1.75, 0, 0);
        rightArm.hand.setPose('open', 0.25);
        leftArm.shoulder.rotation.set(1.25, 0.25, 0.35);
        leftArm.elbow.rotation.set(1.75, 0, 0);
        leftArm.hand.setPose('open', 0.25);
        leftLeg.hip.rotation.set(0.12, 0, 0);
        leftLeg.knee.rotation.set(-0.15, 0, 0);
        rightLeg.hip.rotation.set(0.12, 0, 0);
        rightLeg.knee.rotation.set(-0.15, 0, 0);
      }
    },
  };
}
