import * as THREE from "three";

export type CrowdMood = "idle" | "watching" | "cheer" | "boo" | "ripple";

type FaceExpression = "neutral" | "cheer" | "boo" | "excited" | "disappointed" | "shocked" | "laughing";

interface FaceMorphTargets {
  // Eye morphs
  eyeBlink: number;           // 0-1: both eyes closed
  eyeWide: number;            // 0-1: eyes wide open
  eyeSquint: number;          // 0-1: eyes squinted (laughing)
  // Brow morphs
  browRaise: number;          // -1 to 1: -1 = furrowed, 1 = raised
  browFurrow: number;         // 0-1: furrowed brows (anger/concentration)
  // Mouth morphs
  mouthOpen: number;          // 0-1: mouth open amount
  mouthSmile: number;         // -1 to 1: -1 = frown, 1 = wide smile
  mouthWidth: number;         // 0.5-1.5: mouth width multiplier
  // Pupil tracking
  pupilX: number;             // -1 to 1: horizontal pupil offset
  pupilY: number;             // -1 to 1: vertical pupil offset
}

interface Spectator {
  root: THREE.Group;
  torsoPivot: THREE.Group;
  head: THREE.Mesh;
  // Facial feature meshes (3D geometry, not textures)
  leftEyeWhite: THREE.Mesh;
  rightEyeWhite: THREE.Mesh;
  leftIris: THREE.Mesh;
  rightIris: THREE.Mesh;
  leftPupil: THREE.Mesh;
  rightPupil: THREE.Mesh;
  leftUpperLid: THREE.Mesh;
  rightUpperLid: THREE.Mesh;
  leftLowerLid: THREE.Mesh;
  rightLowerLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  mouth: THREE.Mesh;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  // Teeth
  upperTeeth: THREE.Mesh;
  lowerTeeth: THREE.Mesh;
  // Animation state
  faceMorph: FaceMorphTargets;
  targetMorph: FaceMorphTargets;
  blinkTimer: number;
  blinkDuration: number;
  microTimer: number;
  expression: FaceExpression;
  // Body
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  baseY: number;
  z: number;
  side: number;
  phase: number;
  bodyLean: number;
  jumpOffset: number;
  armRaise: number;
  headTurn: number;
  headPitch: number;
  // Variation
  skinTone: number;
  eyeColor: number;
  hasCap: boolean;
  hasSign: boolean;
}

export interface CrowdRig {
  group: THREE.Group;
  update: (mood: CrowdMood, timeSec: number, ballZ?: number) => void;
  dispose: () => void;
}

const SHIRT_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#ec4899", "#06b6d4", "#e2e8f0"];
const SKIN_TONES = ["#f5cbb0", "#e0ac84", "#c6865c", "#8d5524", "#f1c29f", "#deb887", "#d2a679", "#c68e6e"];
const HAIR_COLORS = ["#0f172a", "#451a03", "#78350f", "#ca8a04", "#334155", "#1c1c1c", "#2d1b0e", "#8b4513"];
const EYE_COLORS = ["#2d3748", "#3d2914", "#1a3c2e", "#4a2c2a", "#2c3e50", "#5d4e37", "#3b2f2f", "#1b4332"];

const SIGN_TEXTS = ["STRIKE!", "LET'S GO", "10 PINS!", "GO!", "WOO!", "YEAH!", "NICE!", "PERFECT!"];
const SIGN_COLORS = ["#0284c7", "#9333ea", "#d97706", "#dc2626", "#16a34a", "#ea580c", "#7c3aed", "#0891b2"];

function createSignTexture(text: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 124, 60);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getDefaultMorph(): FaceMorphTargets {
  return {
    eyeBlink: 0,
    eyeWide: 0,
    eyeSquint: 0,
    browRaise: 0,
    browFurrow: 0,
    mouthOpen: 0.15,
    mouthSmile: 0.1,
    mouthWidth: 1.0,
    pupilX: 0,
    pupilY: 0,
  };
}

function getExpressionMorph(expr: FaceExpression): FaceMorphTargets {
  switch (expr) {
    case "cheer":
      return {
        eyeBlink: 0,
        eyeWide: 0.5,
        eyeSquint: 0,
        browRaise: 0.8,
        browFurrow: 0,
        mouthOpen: 0.5,
        mouthSmile: 1.0,
        mouthWidth: 1.3,
        pupilX: 0,
        pupilY: -0.2,
      };
    case "laughing":
      return {
        eyeBlink: 0,
        eyeWide: 0,
        eyeSquint: 0.8,
        browRaise: 0.5,
        browFurrow: 0,
        mouthOpen: 0.7,
        mouthSmile: 1.0,
        mouthWidth: 1.4,
        pupilX: 0,
        pupilY: 0,
      };
    case "boo":
      return {
        eyeBlink: 0,
        eyeWide: 0,
        eyeSquint: 0.3,
        browRaise: -0.5,
        browFurrow: 0.8,
        mouthOpen: 0.35,
        mouthSmile: -0.8,
        mouthWidth: 0.9,
        pupilX: 0,
        pupilY: 0.3,
      };
    case "disappointed":
      return {
        eyeBlink: 0,
        eyeWide: 0,
        eyeSquint: 0,
        browRaise: 0.2,
        browFurrow: 0.3,
        mouthOpen: 0.15,
        mouthSmile: -0.5,
        mouthWidth: 0.85,
        pupilX: 0,
        pupilY: 0.4,
      };
    case "excited":
      return {
        eyeBlink: 0,
        eyeWide: 0.6,
        eyeSquint: 0,
        browRaise: 0.6,
        browFurrow: 0,
        mouthOpen: 0.25,
        mouthSmile: 0.6,
        mouthWidth: 1.1,
        pupilX: 0,
        pupilY: -0.1,
      };
    case "shocked":
      return {
        eyeBlink: 0,
        eyeWide: 1.0,
        eyeSquint: 0,
        browRaise: 1.0,
        browFurrow: 0,
        mouthOpen: 0.6,
        mouthSmile: 0,
        mouthWidth: 0.8,
        pupilX: 0,
        pupilY: 0,
      };
    case "neutral":
    default:
      return {
        eyeBlink: 0,
        eyeWide: 0,
        eyeSquint: 0,
        browRaise: 0,
        browFurrow: 0,
        mouthOpen: 0.15,
        mouthSmile: 0.1,
        mouthWidth: 1.0,
        pupilX: 0,
        pupilY: 0,
      };
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpMorph(current: FaceMorphTargets, target: FaceMorphTargets, t: number): FaceMorphTargets {
  return {
    eyeBlink: lerp(current.eyeBlink, target.eyeBlink, t),
    eyeWide: lerp(current.eyeWide, target.eyeWide, t),
    eyeSquint: lerp(current.eyeSquint, target.eyeSquint, t),
    browRaise: lerp(current.browRaise, target.browRaise, t),
    browFurrow: lerp(current.browFurrow, target.browFurrow, t),
    mouthOpen: lerp(current.mouthOpen, target.mouthOpen, t),
    mouthSmile: lerp(current.mouthSmile, target.mouthSmile, t),
    mouthWidth: lerp(current.mouthWidth, target.mouthWidth, t),
    pupilX: lerp(current.pupilX, target.pupilX, t),
    pupilY: lerp(current.pupilY, target.pupilY, t),
  };
}

export function createCrowdEnvironment(): CrowdRig {
  const group = new THREE.Group();
  const spectators: Spectator[] = [];

  // Materials (shared)
  const concreteMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.88 });
  const seatMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.65 });
  const railMat = new THREE.MeshStandardMaterial({ color: "#64748b", roughness: 0.35, metalness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: "#38bdf8",
    emissive: "#0284c7",
    emissiveIntensity: 0.7,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.8 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.1, metalness: 0 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: "#050505", roughness: 0.05, metalness: 0 });
  const browMat = new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: 0.9 });
  const lipMat = new THREE.MeshStandardMaterial({ color: "#8b4a4a", roughness: 0.7 });
  const mouthInnerMat = new THREE.MeshStandardMaterial({ color: "#2a0a0a", roughness: 0.9 });
  const teethMat = new THREE.MeshStandardMaterial({ color: "#f0f0e8", roughness: 0.3 });

  // Tiered stadium bleachers + safety rails
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const tierH = 0.34 + tier * 0.38;
      const x = side * (1.62 + tier * 0.86);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.88, tierH, 22), concreteMat);
      bench.position.set(x, tierH / 2 - 0.08, -9.2);
      bench.receiveShadow = true;
      group.add(bench);

      const glowEdge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 22), trimMat);
      glowEdge.position.set(x - side * 0.43, tierH - 0.08, -9.2);
      group.add(glowEdge);
    }

    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 21.5, 8), railMat);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(side * 1.15, 0.48, -9.2);
    group.add(topRail);
  }

  // Shared geometries
  const torsoGeo = new THREE.CylinderGeometry(0.145, 0.125, 0.36, 12);
  const headGeo = new THREE.SphereGeometry(0.105, 16, 14);
  const hairGeo = new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const upperArmGeo = new THREE.CapsuleGeometry(0.036, 0.16, 4, 8);
  const thighGeo = new THREE.CapsuleGeometry(0.052, 0.22, 4, 8);
  const seatBackGeo = new THREE.BoxGeometry(0.42, 0.34, 0.06);

  // Facial feature geometries (small, efficient)
  const eyeWhiteGeo = new THREE.SphereGeometry(0.022, 10, 8);
  const irisGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const pupilGeo = new THREE.SphereGeometry(0.007, 6, 5);
  const upperLidGeo = new THREE.SphereGeometry(0.023, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const lowerLidGeo = new THREE.SphereGeometry(0.021, 10, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
  const browGeo = new THREE.BoxGeometry(0.038, 0.006, 0.008);
  const mouthGeo = new THREE.BoxGeometry(0.03, 0.008, 0.008);
  const upperLipGeo = new THREE.BoxGeometry(0.032, 0.01, 0.006);
  const lowerLipGeo = new THREE.BoxGeometry(0.03, 0.012, 0.006);
  const teethGeo = new THREE.BoxGeometry(0.028, 0.01, 0.004);

  const shirtMats = SHIRT_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 }));
  const skinMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 }));
  const hairMats = HAIR_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8 }));

  let idx = 0;
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const tierH = 0.34 + tier * 0.38;
      const x = side * (1.62 + tier * 0.86);
      const baseY = tierH - 0.08;

      for (let z = 0.6; z >= -18.5; z -= 1.25) {
        const seat = new THREE.Mesh(seatBackGeo, seatMat);
        seat.position.set(x + side * 0.18, baseY + 0.18, z);
        seat.rotation.y = side === -1 ? -Math.PI / 2 : Math.PI / 2;
        group.add(seat);

        const spec = new THREE.Group();
        spec.position.set(x + (idx % 2 === 0 ? 0.04 : -0.02), baseY, z);
        spec.rotation.y = side === -1 ? -Math.PI / 2 : Math.PI / 2;

        // Seated legs
        const legL = new THREE.Mesh(thighGeo, pantsMat);
        legL.rotation.x = Math.PI / 2.2;
        legL.position.set(-0.07, 0.08, -0.10);
        spec.add(legL);

        const legR = new THREE.Mesh(thighGeo, pantsMat);
        legR.rotation.x = Math.PI / 2.2;
        legR.position.set(0.07, 0.08, -0.10);
        spec.add(legR);

        const torsoPivot = new THREE.Group();
        torsoPivot.position.set(0, 0.12, 0);
        spec.add(torsoPivot);

        const sMat = shirtMats[idx % shirtMats.length];
        const skMat = skinMats[idx % skinMats.length];
        const hMat = hairMats[idx % hairMats.length];
        const skinToneIdx = idx % SKIN_TONES.length;
        const eyeColorIdx = idx % EYE_COLORS.length;
        const hasCap = idx % 4 === 0;
        const hasSign = idx % 6 === 1;
        const signText = SIGN_TEXTS[idx % SIGN_TEXTS.length];
        const signColor = SIGN_COLORS[idx % SIGN_COLORS.length];

        // Create per-spectator iris material with their eye color
        const irisMat = new THREE.MeshStandardMaterial({ 
          color: EYE_COLORS[eyeColorIdx], 
          roughness: 0.2, 
          metalness: 0.1 
        });

        const torso = new THREE.Mesh(torsoGeo, sMat);
        torso.scale.set(1.1, 1, 0.72);
        torso.position.y = 0.18;
        torsoPivot.add(torso);

        const head = new THREE.Mesh(headGeo, skMat);
        head.position.y = 0.45;
        torsoPivot.add(head);

        const hair = new THREE.Mesh(hairGeo, hMat);
        hair.position.set(0, 0.465, 0.01);
        torsoPivot.add(hair);

        // ===== FACIAL FEATURES (3D Geometry) =====
        const eyeY = 0.455;
        const eyeZ = 0.098;
        const eyeX = 0.028;
        const browY = 0.485;
        const browZ = 0.105;
        const mouthY = 0.42;
        const mouthZ = 0.105;

        // Eye whites
        const leftEyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
        leftEyeWhite.position.set(-eyeX, eyeY, eyeZ);
        leftEyeWhite.scale.set(1, 0.85, 0.5);
        torsoPivot.add(leftEyeWhite);

        const rightEyeWhite = new THREE.Mesh(eyeWhiteGeo, eyeWhiteMat);
        rightEyeWhite.position.set(eyeX, eyeY, eyeZ);
        rightEyeWhite.scale.set(1, 0.85, 0.5);
        torsoPivot.add(rightEyeWhite);

        // Irises
        const leftIris = new THREE.Mesh(irisGeo, irisMat);
        leftIris.position.set(-eyeX, eyeY, eyeZ + 0.005);
        leftIris.scale.set(1, 1, 0.5);
        torsoPivot.add(leftIris);

        const rightIris = new THREE.Mesh(irisGeo, irisMat);
        rightIris.position.set(eyeX, eyeY, eyeZ + 0.005);
        rightIris.scale.set(1, 1, 0.5);
        torsoPivot.add(rightIris);

        // Pupils
        const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
        leftPupil.position.set(-eyeX, eyeY, eyeZ + 0.01);
        torsoPivot.add(leftPupil);

        const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
        rightPupil.position.set(eyeX, eyeY, eyeZ + 0.01);
        torsoPivot.add(rightPupil);

        // Eyelids (for blinking)
        const leftUpperLid = new THREE.Mesh(upperLidGeo, skMat);
        leftUpperLid.position.set(-eyeX, eyeY + 0.012, eyeZ);
        leftUpperLid.scale.set(1, 0.5, 0.5);
        leftUpperLid.rotation.x = -Math.PI * 0.5;
        torsoPivot.add(leftUpperLid);

        const rightUpperLid = new THREE.Mesh(upperLidGeo, skMat);
        rightUpperLid.position.set(eyeX, eyeY + 0.012, eyeZ);
        rightUpperLid.scale.set(1, 0.5, 0.5);
        rightUpperLid.rotation.x = -Math.PI * 0.5;
        torsoPivot.add(rightUpperLid);

        const leftLowerLid = new THREE.Mesh(lowerLidGeo, skMat);
        leftLowerLid.position.set(-eyeX, eyeY - 0.01, eyeZ);
        leftLowerLid.scale.set(1, 0.3, 0.5);
        leftLowerLid.rotation.x = Math.PI * 0.5;
        torsoPivot.add(leftLowerLid);

        const rightLowerLid = new THREE.Mesh(lowerLidGeo, skMat);
        rightLowerLid.position.set(eyeX, eyeY - 0.01, eyeZ);
        rightLowerLid.scale.set(1, 0.3, 0.5);
        rightLowerLid.rotation.x = Math.PI * 0.5;
        torsoPivot.add(rightLowerLid);

        // Eyebrows
        const leftBrow = new THREE.Mesh(browGeo, browMat);
        leftBrow.position.set(-eyeX, browY, browZ);
        torsoPivot.add(leftBrow);

        const rightBrow = new THREE.Mesh(browGeo, browMat);
        rightBrow.position.set(eyeX, browY, browZ);
        torsoPivot.add(rightBrow);

        // Mouth
        const mouth = new THREE.Mesh(mouthGeo, mouthInnerMat);
        mouth.position.set(0, mouthY, mouthZ);
        torsoPivot.add(mouth);

        const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
        upperLip.position.set(0, mouthY + 0.002, mouthZ);
        torsoPivot.add(upperLip);

        const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
        lowerLip.position.set(0, mouthY - 0.004, mouthZ);
        torsoPivot.add(lowerLip);

        // Teeth (initially hidden)
        const upperTeeth = new THREE.Mesh(teethGeo, teethMat);
        upperTeeth.position.set(0, mouthY + 0.003, mouthZ + 0.002);
        upperTeeth.scale.set(0, 0, 0);
        torsoPivot.add(upperTeeth);

        const lowerTeeth = new THREE.Mesh(teethGeo, teethMat);
        lowerTeeth.position.set(0, mouthY - 0.008, mouthZ + 0.002);
        lowerTeeth.scale.set(0, 0, 0);
        torsoPivot.add(lowerTeeth);

        // Optional ball cap
        if (hasCap) {
          const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.10), sMat);
          capBrim.position.set(0, 0.49, -0.09);
          torsoPivot.add(capBrim);
        }

        // Arms
        const leftArm = new THREE.Group();
        leftArm.position.set(-0.18, 0.33, 0);
        const lArmMesh = new THREE.Mesh(upperArmGeo, sMat);
        lArmMesh.position.y = -0.10;
        leftArm.add(lArmMesh);
        const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skMat);
        lHand.position.y = -0.21;
        leftArm.add(lHand);
        torsoPivot.add(leftArm);

        const rightArm = new THREE.Group();
        rightArm.position.set(0.18, 0.33, 0);
        const rArmMesh = new THREE.Mesh(upperArmGeo, sMat);
        rArmMesh.position.y = -0.10;
        rightArm.add(rArmMesh);
        const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), skMat);
        rHand.position.y = -0.21;
        rightArm.add(rHand);

        // Sign
        if (hasSign) {
          const sign = new THREE.Mesh(
            new THREE.PlaneGeometry(0.32, 0.16),
            new THREE.MeshBasicMaterial({ map: createSignTexture(signText, signColor), side: THREE.DoubleSide })
          );
          sign.position.set(0, -0.28, -0.02);
          sign.rotation.x = Math.PI;
          rightArm.add(sign);
        }

        torsoPivot.add(rightArm);
        group.add(spec);

        spectators.push({
          root: spec,
          torsoPivot,
          head,
          leftEyeWhite,
          rightEyeWhite,
          leftIris,
          rightIris,
          leftPupil,
          rightPupil,
          leftUpperLid,
          rightUpperLid,
          leftLowerLid,
          rightLowerLid,
          leftBrow,
          rightBrow,
          mouth,
          upperLip,
          lowerLip,
          upperTeeth,
          lowerTeeth,
          faceMorph: getDefaultMorph(),
          targetMorph: getDefaultMorph(),
          blinkTimer: 2 + Math.random() * 4,
          blinkDuration: 0,
          microTimer: Math.random() * 3,
          expression: "neutral",
          leftArm,
          rightArm,
          baseY,
          z,
          side,
          phase: idx * 0.61,
          bodyLean: 0,
          jumpOffset: 0,
          armRaise: 0,
          headTurn: 0,
          headPitch: 0,
          skinTone: skinToneIdx,
          eyeColor: eyeColorIdx,
          hasCap,
          hasSign,
        });
        idx++;
      }
    }
  }

  const stadiumLight = new THREE.PointLight("#38bdf8", 0, 28);
  stadiumLight.position.set(0, 4.8, -10);
  group.add(stadiumLight);

  const cameraFlash = new THREE.PointLight("#ffffff", 0, 18);
  cameraFlash.position.set(-2.5, 2.2, -8);
  group.add(cameraFlash);

  return {
    group,
    update(mood: CrowdMood, timeSec: number, ballZ = 0) {
      // Stadium lighting
      if (mood === "cheer") {
        trimMat.color.set("#facc15");
        trimMat.emissive.set("#eab308");
        trimMat.emissiveIntensity = 1.8 + Math.sin(timeSec * 14) * 0.6;
        stadiumLight.color.set("#facc15");
        stadiumLight.intensity = 2.8 + Math.sin(timeSec * 12) * 1.2;
        cameraFlash.intensity = Math.sin(timeSec * 29) > 0.82 ? 4.5 : 0;
        cameraFlash.position.set(Math.sin(timeSec * 17) * 3.0, 2.0, -4 - Math.abs(Math.cos(timeSec * 11)) * 14);
      } else if (mood === "boo") {
        trimMat.color.set("#ef4444");
        trimMat.emissive.set("#dc2626");
        trimMat.emissiveIntensity = 1.5 + Math.sin(timeSec * 10) * 0.5;
        stadiumLight.color.set("#ef4444");
        stadiumLight.intensity = 2.4;
        cameraFlash.intensity = 0;
      } else if (mood === "ripple") {
        trimMat.color.set("#22d3ee");
        trimMat.emissive.set("#06b6d4");
        trimMat.emissiveIntensity = 1.6;
        stadiumLight.color.set("#22d3ee");
        stadiumLight.intensity = 1.6;
        cameraFlash.intensity = 0;
      } else {
        trimMat.color.set("#38bdf8");
        trimMat.emissive.set("#0284c7");
        trimMat.emissiveIntensity = 0.7;
        stadiumLight.intensity = 0;
        cameraFlash.intensity = 0;
      }

      for (const s of spectators) {
        // Track ball with head/eyes
        const dz = ballZ - s.z;
        const lookYaw = THREE.MathUtils.clamp(-s.side * dz * 0.05, -0.55, 0.55);
        const lookPitch = THREE.MathUtils.clamp(dz * 0.02, -0.3, 0.3);
        
        s.headTurn = lerp(s.headTurn, lookYaw, 0.08);
        s.headPitch = lerp(s.headPitch, lookPitch, 0.08);
        
        // Determine target expression
        let targetExpr: FaceExpression = "neutral";
        let bodyExcitement = 0;
        let jumpAmount = 0;
        let armRaiseTarget = 0;
        let leanTarget = 0;
        
        const personalTime = timeSec + s.phase;
        const wavePhase = personalTime * 8 + s.z * 0.35;
        const wave = Math.max(0, Math.sin(wavePhase));
        
        if (mood === "cheer") {
          jumpAmount = 0.14 + wave * 0.26;
          leanTarget = -0.08;
          armRaiseTarget = 1.0;
          const exprRand = (s.phase * 7.3) % 1;
          if (exprRand < 0.5) targetExpr = "cheer";
          else if (exprRand < 0.8) targetExpr = "laughing";
          else targetExpr = "shocked";
          bodyExcitement = 1;
        } else if (mood === "boo") {
          jumpAmount = 0;
          leanTarget = 0.22;
          armRaiseTarget = 0.3;
          const exprRand = (s.phase * 5.7) % 1;
          if (exprRand < 0.6) targetExpr = "boo";
          else targetExpr = "disappointed";
          bodyExcitement = 0.5;
        } else if (mood === "watching") {
          const excitement = ballZ < -8 ? 1 : 0.4;
          jumpAmount = excitement * 0.06;
          leanTarget = -0.24 * excitement;
          armRaiseTarget = 0.5 * excitement;
          targetExpr = excitement > 0.7 ? "excited" : "neutral";
          bodyExcitement = excitement;
        } else if (mood === "ripple") {
          jumpAmount = wave * 0.18;
          leanTarget = 0;
          armRaiseTarget = wave;
          targetExpr = wave > 0.5 ? "cheer" : "excited";
          bodyExcitement = wave;
        } else {
          jumpAmount = Math.sin(personalTime * 1.8) * 0.015;
          leanTarget = 0;
          armRaiseTarget = 0;
          targetExpr = "neutral";
          bodyExcitement = 0;
        }
        
        // Smooth body animations
        s.jumpOffset = lerp(s.jumpOffset, jumpAmount, 0.15);
        s.bodyLean = lerp(s.bodyLean, leanTarget, 0.1);
        s.armRaise = lerp(s.armRaise, armRaiseTarget, 0.12);
        
        s.root.position.y = s.baseY + s.jumpOffset;
        s.torsoPivot.rotation.set(s.bodyLean, 0, 0);
        s.head.rotation.set(s.headPitch * bodyExcitement, s.headTurn, 0);
        
        const armSwing = Math.sin(personalTime * 12) * 0.3 * s.armRaise;
        s.leftArm.rotation.set(2.65 * s.armRaise + armSwing, 0, 0.25 * s.armRaise);
        s.rightArm.rotation.set(2.65 * s.armRaise - armSwing, 0, -0.25 * s.armRaise);
        
        // ===== FACE ANIMATION (3D Morph) =====
        // Update expression target occasionally
        if (s.expression !== targetExpr && Math.random() < 0.02) {
          s.expression = targetExpr;
          s.targetMorph = getExpressionMorph(targetExpr);
        }
        
        // Blink logic
        s.blinkTimer -= 1/60;
        if (s.blinkTimer <= 0) {
          s.blinkDuration = 0.12 + Math.random() * 0.08;
          s.blinkTimer = 2.5 + Math.random() * 3.5;
        }
        
        // Micro eye movements
        s.microTimer -= 1/60;
        if (s.microTimer <= 0) {
          s.microTimer = 0.4 + Math.random() * 1.5;
          s.targetMorph.pupilX += (Math.random() - 0.5) * 0.3;
          s.targetMorph.pupilY += (Math.random() - 0.5) * 0.2;
          s.targetMorph.pupilX = THREE.MathUtils.clamp(s.targetMorph.pupilX, -0.8, 0.8);
          s.targetMorph.pupilY = THREE.MathUtils.clamp(s.targetMorph.pupilY, -0.8, 0.8);
        }
        
        // Pupil tracking (ball + expression)
        const pupilTargetX = lookYaw * 0.6 + s.targetMorph.pupilX;
        const pupilTargetY = lookPitch * 0.4 + s.targetMorph.pupilY;
        s.faceMorph.pupilX = lerp(s.faceMorph.pupilX, pupilTargetX, 0.12);
        s.faceMorph.pupilY = lerp(s.faceMorph.pupilY, pupilTargetY, 0.12);
        
        // Blink override
        let blinkAmount = 0;
        if (s.blinkDuration > 0) {
          s.blinkDuration -= 1/60;
          const bp = 1 - s.blinkDuration / 0.12;
          blinkAmount = bp < 0.5 ? bp * 2 : (1 - bp) * 2;
        }
        
        // Smooth morph towards target
        const morphSpeed = 0.1;
        s.faceMorph = lerpMorph(s.faceMorph, s.targetMorph, morphSpeed);
        
        // Apply blink on top
        if (blinkAmount > 0) {
          s.faceMorph.eyeBlink = blinkAmount;
        }
        
        // ===== APPLY MORPHS TO 3D GEOMETRY =====
        const m = s.faceMorph;
        
        // Eyelids (blink + squint + wide)
        const lidClose = m.eyeBlink + m.eyeSquint * 0.5;
        const lidOpen = 1 - lidClose + m.eyeWide * 0.3;
        
        s.leftUpperLid.scale.y = THREE.MathUtils.clamp(lidOpen, 0, 1);
        s.rightUpperLid.scale.y = THREE.MathUtils.clamp(lidOpen, 0, 1);
        s.leftLowerLid.scale.y = THREE.MathUtils.clamp(lidOpen * 0.8, 0, 1);
        s.rightLowerLid.scale.y = THREE.MathUtils.clamp(lidOpen * 0.8, 0, 1);
        
        // Eye whites scale with lids
        const eyeWhiteScaleY = THREE.MathUtils.clamp(lidOpen, 0.1, 1);
        s.leftEyeWhite.scale.y = 0.85 * eyeWhiteScaleY;
        s.rightEyeWhite.scale.y = 0.85 * eyeWhiteScaleY;
        s.leftIris.scale.y = eyeWhiteScaleY;
        s.rightIris.scale.y = eyeWhiteScaleY;
        
        // Pupil position
        const pupilRange = 0.006;
        s.leftPupil.position.x = -0.028 + m.pupilX * pupilRange;
        s.rightPupil.position.x = 0.028 + m.pupilX * pupilRange;
        s.leftPupil.position.y = 0.455 + m.pupilY * pupilRange;
        s.rightPupil.position.y = 0.455 + m.pupilY * pupilRange;
        
        // Eyebrows
        const browRaise = m.browRaise * 0.012;
        const browFurrow = m.browFurrow * 0.008;
        const browAngle = m.browRaise * 0.3 - m.browFurrow * 0.4;
        
        s.leftBrow.position.y = 0.485 + browRaise - browFurrow;
        s.rightBrow.position.y = 0.485 + browRaise - browFurrow;
        s.leftBrow.rotation.z = -browAngle;
        s.rightBrow.rotation.z = browAngle;
        
        // Furrow brings brows closer
        const browSpacing = 0.028 + m.browFurrow * 0.004;
        s.leftBrow.position.x = -browSpacing;
        s.rightBrow.position.x = browSpacing;
        
        // Mouth
        const mouthOpen = m.mouthOpen;
        const mouthSmile = m.mouthSmile;
        const mouthWidth = m.mouthWidth;
        
        // Mouth opening
        s.mouth.scale.y = 0.5 + mouthOpen * 2;
        s.mouth.scale.x = mouthWidth;
        
        // Lips follow mouth
        s.upperLip.scale.y = 0.5 + mouthOpen * 0.8;
        s.upperLip.scale.x = mouthWidth;
        s.upperLip.position.y = 0.422 + mouthOpen * 0.006 - mouthSmile * 0.004;
        
        s.lowerLip.scale.y = 0.5 + mouthOpen * 1.2;
        s.lowerLip.scale.x = mouthWidth * 0.95;
        s.lowerLip.position.y = 0.416 - mouthOpen * 0.008 + mouthSmile * 0.002;
        
        // Smile/frown curves lips
        const lipCurve = mouthSmile * 0.15;
        s.upperLip.rotation.z = -lipCurve;
        s.lowerLip.rotation.z = lipCurve * 0.5;
        
        // Teeth visibility
        const showTeeth = mouthSmile > 0.4 && mouthOpen > 0.3;
        const teethScale = showTeeth ? (mouthOpen * mouthSmile) : 0;
        s.upperTeeth.scale.set(mouthWidth * teethScale, teethScale, 1);
        s.lowerTeeth.scale.set(mouthWidth * teethScale * 0.7, teethScale * 0.6, 1);
      }
    },
    dispose() {
      // Geometries and materials are shared, no per-spectator disposal needed
    },
  };
}
