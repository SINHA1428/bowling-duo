import * as THREE from 'three';

export type CrowdMood = 'idle' | 'watching' | 'cheer' | 'boo' | 'ripple';

export interface CrowdRig {
  group: THREE.Group;
  setTheme: (bleacherHex: string, idleTrimHex: string) => void;
  update: (mood: CrowdMood, timeSec: number, ballZ?: number) => void;
  dispose: () => void;
}

interface SpectatorData {
  x: number;
  baseY: number;
  z: number;
  side: number; // -1 = left stand (faces +X), +1 = right stand (faces -X)
  baseYaw: number;
  phase: number;
  scaleY: number;
  scaleW: number;
  capIdx: number;   // -1 if no cap
  signIdx: number;  // -1 if no sign
  phoneIdx: number; // -1 if no phone light
  pose: number;
}

const SHIRT_COLORS = [
  0xdc2626, // crimson
  0x2563eb, // royal blue
  0x16a34a, // emerald
  0xd97706, // amber
  0x7c3aed, // violet
  0xdb2777, // magenta
  0x0891b2, // cyan
  0xe2e8f0, // off-white
  0x334155, // charcoal hoodie
  0xea580c, // burnt orange
];

const PANTS_COLORS = [0x0f172a, 0x1e293b, 0x1e3a5f, 0x374151, 0x292524];
const SKIN_COLORS = [0xf5cbb0, 0xe8b490, 0xd8a078, 0xb87a52, 0x8d5524, 0xf1c29f];
const HAIR_COLORS = [0x0f172a, 0x2b1b12, 0x5c3317, 0x854d0e, 0x334155, 0x713f12];

function createHeadTexture(): THREE.CanvasTexture {
  // Simple, clean equirectangular face wrap where u=0.5 faces the local -Z forward direction.
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // White neutral base so instance color tints the skin tone smoothly
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 128);

  // Subtle shading gradient around jawline & crown
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.06)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  // Draw crisp face centered at u = 0.5 (x = 128) — SphereGeometry rotated so u=0.5 points down -Z
  const cx = 128;
  // Soft cheeks
  ctx.fillStyle = 'rgba(220, 100, 90, 0.14)';
  ctx.beginPath();
  ctx.ellipse(cx - 22, 69, 9, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 22, 69, 9, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyebrows
  ctx.strokeStyle = 'rgba(20, 20, 28, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 24, 52);
  ctx.lineTo(cx - 10, 51);
  ctx.moveTo(cx + 10, 51);
  ctx.lineTo(cx + 24, 52);
  ctx.stroke();

  // Eyes
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(cx - 16, 61, 4.2, 4.6, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 16, 61, 4.2, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx - 14.8, 59.5, 1.4, 0, Math.PI * 2);
  ctx.arc(cx + 17.2, 59.5, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Nose bridge hint
  ctx.strokeStyle = 'rgba(60, 30, 20, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 60);
  ctx.lineTo(cx - 2, 71);
  ctx.lineTo(cx + 2, 71);
  ctx.stroke();

  // Friendly smile
  ctx.strokeStyle = 'rgba(60, 25, 25, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, 73, 10, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(text: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCrowdEnvironment(): CrowdRig {
  const group = new THREE.Group();
  const spectators: SpectatorData[] = [];
  const capIndices: number[] = [];
  const signProps: Array<{ specIdx: number; mesh: THREE.Mesh }> = [];
  const phoneProps: Array<{ specIdx: number }> = [];

  // -------------------------------------------------------------------
  // 1. Realistic Stadium Bleachers, Seats, Safety Rails & Aisle Lights
  // -------------------------------------------------------------------
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#1b2434', roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.62 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.3, metalness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.75,
  });
  const aisleLightMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });

  const seatBackGeo = new THREE.BoxGeometry(0.42, 0.36, 0.06);
  const seatBaseGeo = new THREE.BoxGeometry(0.42, 0.055, 0.34);
  const spectatorSeatCount = 96; // Six bleacher rows with sixteen seats each.
  const seatBackMesh = new THREE.InstancedMesh(seatBackGeo, seatMat, spectatorSeatCount);
  const seatBaseMesh = new THREE.InstancedMesh(seatBaseGeo, seatMat, spectatorSeatCount);
  seatBackMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  seatBaseMesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  group.add(seatBackMesh, seatBaseMesh);

  const seatTransform = new THREE.Object3D();
  const seatWorld = new THREE.Matrix4();
  const seatBackLocal = new THREE.Matrix4().makeTranslation(0, 0.20, 0.16);
  const seatBaseLocal = new THREE.Matrix4().makeTranslation(0, 0.03, -0.01);

  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const tierH = 0.34 + tier * 0.40;
      const x = side * (1.64 + tier * 0.88);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.90, tierH, 22.4), concreteMat);
      bench.position.set(x, tierH / 2 - 0.08, -9.2);
      bench.receiveShadow = true;
      group.add(bench);

      // Glowing stadium riser LED strip along each tier front edge
      const glowEdge = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 22.4), trimMat);
      glowEdge.position.set(x - side * 0.44, tierH - 0.08, -9.2);
      group.add(glowEdge);
    }

    // Front safety railing along walkway with vertical steel stanchions
    const railX = side * 1.15;
    const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 22.0, 8), railMat);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(railX, 0.56, -9.2);
    group.add(topRail);

    const midRail = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 22.0, 8), railMat);
    midRail.rotation.x = Math.PI / 2;
    midRail.position.set(railX, 0.30, -9.2);
    group.add(midRail);

    const postGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.65, 8);
    for (let pz = 1.2; pz >= -19.5; pz -= 2.6) {
      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(railX, 0.24, pz);
      group.add(post);

      // Warm aisle marker LED near floor
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.06), aisleLightMat);
      led.position.set(railX + side * 0.02, 0.02, pz);
      group.add(led);
    }
  }

  // Generate spectator layout + physical seats
  const signTextures = [
    createSignTexture('STRIKE!', '#0284c7'),
    createSignTexture("LET'S GO", '#9333ea'),
    createSignTexture('10 PINS!', '#d97706'),
    createSignTexture('SPARE!', '#059669'),
  ];
  const signMaterials = signTextures.map(
    (map) => new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
  );

  let idx = 0;
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const tierH = 0.34 + tier * 0.40;
      const x = side * (1.64 + tier * 0.88);
      const baseY = tierH - 0.08;
      // Rotate inward so local -Z faces the bowling lane!
      const baseYaw = side === -1 ? -Math.PI / 2 : Math.PI / 2;

      for (let z = 0.6; z >= -18.5; z -= 1.24) {
        // Leave realistic empty aisle gap on ~8% of seats? Keep full & lively!
        seatTransform.position.set(x, baseY, z);
        seatTransform.rotation.set(0, baseYaw, 0);
        seatTransform.updateMatrix();
        seatWorld.multiplyMatrices(seatTransform.matrix, seatBackLocal);
        seatBackMesh.setMatrixAt(idx, seatWorld);
        seatWorld.multiplyMatrices(seatTransform.matrix, seatBaseLocal);
        seatBaseMesh.setMatrixAt(idx, seatWorld);

        const hash = Math.sin(idx * 12.9898) * 43758.5453;
        const r01 = hash - Math.floor(hash);
        const scaleY = 0.90 + r01 * 0.20;
        const scaleW = 0.92 + ((idx * 17) % 10) * 0.018;

        let capIdx = -1;
        if (idx % 3 === 0) {
          capIdx = capIndices.length;
          capIndices.push(idx);
        }

        let signIdx = -1;
        if (idx % 8 === 2) {
          signIdx = signProps.length;
          const signMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(0.42, 0.21),
            signMaterials[idx % signMaterials.length]
          );
          group.add(signMesh);
          signProps.push({ specIdx: idx, mesh: signMesh });
        }

        let phoneIdx = -1;
        if (idx % 5 === 1) {
          phoneIdx = phoneProps.length;
          phoneProps.push({ specIdx: idx });
        }

        spectators.push({
          x,
          baseY,
          z,
          side,
          baseYaw,
          phase: idx * 0.73 + r01 * 1.4,
          scaleY,
          scaleW,
          capIdx,
          signIdx,
          phoneIdx,
          pose: Math.floor(r01 * 5),
        });
        idx++;
      }
    }
  }
  seatBackMesh.instanceMatrix.needsUpdate = true;
  seatBaseMesh.instanceMatrix.needsUpdate = true;

  const count = spectators.length;

  // -------------------------------------------------------------------
  // 2. Clean Properly-Colored Instanced Meshes (NO broken vertexColors!)
  // -------------------------------------------------------------------
  const headTex = createHeadTexture();

  const torsoGeo = new THREE.CylinderGeometry(0.15, 0.125, 0.38, 12);
  const shoulderGeo = new THREE.CapsuleGeometry(0.056, 0.28, 4, 8);
  shoulderGeo.rotateZ(Math.PI / 2);
  const headGeo = new THREE.SphereGeometry(0.108, 16, 12);
  // Rotate sphere UVs so u=0.5 (the drawn face!) faces local -Z!
  headGeo.rotateY(Math.PI / 2);
  const hairGeo = new THREE.SphereGeometry(0.114, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const armGeo = new THREE.CapsuleGeometry(0.037, 0.22, 4, 8);
  const handGeo = new THREE.SphereGeometry(0.038, 8, 8);
  const legGeo = new THREE.CapsuleGeometry(0.054, 0.22, 4, 8);
  const capBrimGeo = new THREE.BoxGeometry(0.155, 0.022, 0.115);
  const phoneGeo = new THREE.BoxGeometry(0.045, 0.075, 0.015);

  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 });
  const headMat = new THREE.MeshStandardMaterial({ map: headTex, color: 0xffffff, roughness: 0.55 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const phoneMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });

  const torsoMesh = new THREE.InstancedMesh(torsoGeo, shirtMat, count);
  const shoulderMesh = new THREE.InstancedMesh(shoulderGeo, shirtMat, count);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  const hairMesh = new THREE.InstancedMesh(hairGeo, hairMat, count);
  const leftArmMesh = new THREE.InstancedMesh(armGeo, shirtMat, count);
  const rightArmMesh = new THREE.InstancedMesh(armGeo, shirtMat, count);
  const leftHandMesh = new THREE.InstancedMesh(handGeo, skinMat, count);
  const rightHandMesh = new THREE.InstancedMesh(handGeo, skinMat, count);
  const leftLegMesh = new THREE.InstancedMesh(legGeo, pantsMat, count);
  const rightLegMesh = new THREE.InstancedMesh(legGeo, pantsMat, count);
  const capBrimMesh = new THREE.InstancedMesh(capBrimGeo, shirtMat, Math.max(1, capIndices.length));
  const phoneMesh = new THREE.InstancedMesh(phoneGeo, phoneMat, Math.max(1, phoneProps.length));

  const allInstanced = [
    torsoMesh,
    shoulderMesh,
    headMesh,
    hairMesh,
    leftArmMesh,
    rightArmMesh,
    leftHandMesh,
    rightHandMesh,
    leftLegMesh,
    rightLegMesh,
    capBrimMesh,
    phoneMesh,
  ];
  allInstanced.forEach((m) => {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
  });

  // Assign distinct per-spectator colors cleanly
  const tmpColor = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = spectators[i];
    tmpColor.setHex(SHIRT_COLORS[i % SHIRT_COLORS.length]);
    torsoMesh.setColorAt(i, tmpColor);
    shoulderMesh.setColorAt(i, tmpColor);
    leftArmMesh.setColorAt(i, tmpColor);
    rightArmMesh.setColorAt(i, tmpColor);
    if (s.capIdx >= 0) {
      capBrimMesh.setColorAt(s.capIdx, tmpColor);
    }

    tmpColor.setHex(SKIN_COLORS[i % SKIN_COLORS.length]);
    headMesh.setColorAt(i, tmpColor);
    leftHandMesh.setColorAt(i, tmpColor);
    rightHandMesh.setColorAt(i, tmpColor);

    tmpColor.setHex(HAIR_COLORS[(i * 3) % HAIR_COLORS.length]);
    hairMesh.setColorAt(i, tmpColor);

    tmpColor.setHex(PANTS_COLORS[(i * 2) % PANTS_COLORS.length]);
    leftLegMesh.setColorAt(i, tmpColor);
    rightLegMesh.setColorAt(i, tmpColor);
  }
  allInstanced.forEach((m) => {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  // Stadium mood lighting + camera flash pops
  const stadiumLight = new THREE.PointLight('#38bdf8', 0, 28);
  stadiumLight.position.set(0, 4.8, -10);
  group.add(stadiumLight);

  const cameraFlash = new THREE.PointLight('#fffbeb', 0, 18);
  cameraFlash.position.set(-2.5, 2.2, -8);
  group.add(cameraFlash);

  // Reusable scratch math objects (ZERO allocations per frame)
  const rootMat = new THREE.Matrix4();
  const torsoMat = new THREE.Matrix4();
  const headMat4 = new THREE.Matrix4();
  const armMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  const quatQ = new THREE.Quaternion();
  const eulerE = new THREE.Euler();
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();

  const composeInto = (
    target: THREE.Matrix4,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ) => {
    posV.set(px, py, pz);
    eulerE.set(rx, ry, rz);
    quatQ.setFromEuler(eulerE);
    scaleV.set(sx, sy, sz);
    target.compose(posV, quatQ, scaleV);
  };

  const idleTrimColor = new THREE.Color('#38bdf8');
  const idleTrimEmissive = new THREE.Color('#0284c7');

  return {
    group,
    setTheme(bleacherHex: string, idleTrimHex: string) {
      concreteMat.color.set(bleacherHex);
      idleTrimColor.set(idleTrimHex);
      idleTrimEmissive.set(idleTrimHex);
    },
    update(mood: CrowdMood, timeSec: number, ballZ = 0) {
      if (mood === 'cheer') {
        trimMat.color.setHex(0xfacc15);
        trimMat.emissive.setHex(0xeab308);
        trimMat.emissiveIntensity = 1.85 + Math.sin(timeSec * 14) * 0.55;
        stadiumLight.color.setHex(0xfacc15);
        stadiumLight.intensity = 2.6 + Math.sin(timeSec * 12) * 1.1;
        cameraFlash.intensity = Math.sin(timeSec * 29) > 0.78 ? 4.8 : 0;
        cameraFlash.position.set(
          Math.sin(timeSec * 17) * 3.1,
          2.0,
          -4 - Math.abs(Math.cos(timeSec * 11)) * 14
        );
      } else if (mood === 'boo') {
        trimMat.color.setHex(0xef4444);
        trimMat.emissive.setHex(0xdc2626);
        trimMat.emissiveIntensity = 1.45 + Math.sin(timeSec * 10) * 0.45;
        stadiumLight.color.setHex(0xef4444);
        stadiumLight.intensity = 2.3;
        cameraFlash.intensity = 0;
      } else if (mood === 'ripple') {
        trimMat.color.setHex(0x22d3ee);
        trimMat.emissive.setHex(0x06b6d4);
        trimMat.emissiveIntensity = 1.65;
        stadiumLight.color.setHex(0x22d3ee);
        stadiumLight.intensity = 1.6;
        cameraFlash.intensity = 0;
      } else {
        trimMat.color.copy(idleTrimColor);
        trimMat.emissive.copy(idleTrimEmissive);
        trimMat.emissiveIntensity = 0.85;
        stadiumLight.intensity = 0;
        cameraFlash.intensity = 0;
      }

      for (let i = 0; i < count; i++) {
        const s = spectators[i];
        const pt = timeSec + s.phase;
        // Staggered Mexican wave surging down the bleachers from foul line toward pins
        const wave = Math.max(0, Math.sin(timeSec * 9.0 + s.z * 0.36 + s.phase * 0.15));

        let standJump = 0;
        let torsoLeanX = 0;
        let torsoYaw = 0;
        let headPitch = 0;
        let headYaw = 0;
        let armLRotX = 0.2;
        let armRRotX = 0.2;
        let armLRotZ = 0.08;
        let armRRotZ = -0.08;
        let showPhone = false;

        // Track ball down the lane with head rotation
        const dz = ballZ - s.z;
        const trackYaw = THREE.MathUtils.clamp(-s.side * dz * 0.055, -0.58, 0.58);

        if (mood === 'cheer') {
          standJump = 0.16 + wave * 0.24;
          torsoLeanX = -0.08;
          const cheerBias = (s.pose % 3) * 0.08;
          armLRotX = 2.65 + Math.sin(timeSec * 12 + s.phase) * 0.32 + cheerBias;
          armRRotX = 2.65 + Math.cos(timeSec * 12 + s.phase) * 0.32 - cheerBias * 0.5;
          armLRotZ = 0.18 + cheerBias;
          armRRotZ = -0.18 - cheerBias;
          headYaw = trackYaw * 0.35;
          showPhone = s.phoneIdx >= 0 && Math.sin(timeSec * 18 + s.phase) > 0.25;
        } else if (mood === 'boo') {
          standJump = 0;
          torsoLeanX = -0.22;
          torsoYaw = Math.sin(timeSec * 9 + s.phase) * 0.10;
          headPitch = 0.14;
          headYaw = Math.sin(timeSec * 11 + s.phase) * 0.32;
          armLRotX = 0.72;
          armRRotX = 0.72;
          armLRotZ = 0.36;
          armRRotZ = -0.36;
        } else if (mood === 'watching') {
          const exc = ballZ < -8 ? 1.0 : 0.45;
          standJump = exc * 0.05;
          torsoLeanX = -0.22 * exc;
          headYaw = trackYaw;
          armLRotX = 0.42 * exc;
          armRRotX = 0.42 * exc;
        } else if (mood === 'ripple') {
          standJump = wave * 0.18;
          torsoLeanX = -0.08 * wave;
          armLRotX = 0.2 + wave * 2.35;
          armRRotX = 0.2 + wave * 2.35;
          armLRotZ = 0.18 * wave;
          armRRotZ = -0.18 * wave;
        } else {
          // Varied relaxed poses, subtle breathing and occasional glances.
          standJump = Math.sin(pt * 1.9) * 0.01;
          headYaw = Math.sin(pt * 0.75) * 0.22;
          torsoLeanX = Math.sin(pt * 1.1) * 0.03;
          armLRotX = s.pose === 1 ? 0.42 : s.pose === 2 ? 0.32 : 0.2;
          armRRotX = s.pose === 2 ? 0.42 : 0.2;
          armLRotZ = s.pose === 3 ? 0.18 : 0.08;
          armRRotZ = s.pose === 3 ? -0.18 : -0.08;
          if (s.pose === 4) {
            armRRotX += Math.max(0, Math.sin(pt * 1.35)) * 0.65;
            showPhone = s.phoneIdx >= 0 && Math.sin(pt * 1.35) > 0.25;
          }
        }

        // 1. Root transform placed on exact bleacher seat, facing inward toward the lane
        composeInto(
          rootMat,
          s.x,
          s.baseY + standJump,
          s.z,
          0,
          s.baseYaw,
          0,
          s.scaleW,
          s.scaleY,
          s.scaleW
        );

        // 2. Seated Legs (anchored directly to root)
        const legDrop = mood === 'cheer' ? -0.18 : 0;
        const legPitch = mood === 'cheer' ? 0.22 : Math.PI / 2.15;
        composeInto(localMat, -0.075, 0.085, -0.10, legPitch + legDrop, 0, 0);
        localMat.premultiply(rootMat);
        leftLegMesh.setMatrixAt(i, localMat);

        composeInto(localMat, 0.075, 0.085, -0.10, legPitch + legDrop, 0, 0);
        localMat.premultiply(rootMat);
        rightLegMesh.setMatrixAt(i, localMat);

        // 3. Torso pivot (anchored above hips)
        composeInto(localMat, 0, 0.12, 0, torsoLeanX, torsoYaw, 0);
        torsoMat.multiplyMatrices(rootMat, localMat);

        composeInto(localMat, 0, 0.18, 0, 0, 0, 0, 1.12, 1, 0.74);
        localMat.premultiply(torsoMat);
        torsoMesh.setMatrixAt(i, localMat);

        composeInto(localMat, 0, 0.345, 0);
        localMat.premultiply(torsoMat);
        shoulderMesh.setMatrixAt(i, localMat);

        // 4. Head + Hair + Optional Ball Cap (hierarchical child of torso!)
        composeInto(localMat, 0, 0.48, 0, headPitch, headYaw, 0);
        headMat4.multiplyMatrices(torsoMat, localMat);
        headMesh.setMatrixAt(i, headMat4);

        composeInto(localMat, 0, 0.018, 0.012, 0.16, 0, 0);
        localMat.premultiply(headMat4);
        hairMesh.setMatrixAt(i, localMat);

        if (s.capIdx >= 0) {
          // Ball cap brim pointing forward along local -Z
          composeInto(localMat, 0, 0.036, -0.095, -0.08, 0, 0);
          localMat.premultiply(headMat4);
          capBrimMesh.setMatrixAt(s.capIdx, localMat);
        }

        // 5. Left Arm + Hand (pivoted cleanly from left shoulder)
        composeInto(localMat, -0.19, 0.345, 0, armLRotX, 0, armLRotZ);
        armMat.multiplyMatrices(torsoMat, localMat);
        composeInto(localMat, 0, -0.12, 0);
        localMat.premultiply(armMat);
        leftArmMesh.setMatrixAt(i, localMat);

        composeInto(localMat, 0, -0.255, 0);
        localMat.premultiply(armMat);
        leftHandMesh.setMatrixAt(i, localMat);

        // 6. Right Arm + Hand (pivoted cleanly from right shoulder)
        composeInto(localMat, 0.19, 0.345, 0, armRRotX, 0, armRRotZ);
        armMat.multiplyMatrices(torsoMat, localMat);
        composeInto(localMat, 0, -0.12, 0);
        localMat.premultiply(armMat);
        rightArmMesh.setMatrixAt(i, localMat);

        composeInto(localMat, 0, -0.255, 0);
        localMat.premultiply(armMat);
        rightHandMesh.setMatrixAt(i, localMat);

        // Optional Cheering Sign attached right in fan's raised right hand!
        if (s.signIdx >= 0) {
          const signEntry = signProps[s.signIdx];
          composeInto(localMat, 0, -0.34, -0.02, 0, 0, 0);
          localMat.premultiply(armMat);
          localMat.decompose(worldPos, worldQuat, scaleV);
          signEntry.mesh.position.copy(worldPos);
          signEntry.mesh.quaternion.copy(worldQuat);
          signEntry.mesh.visible = mood === 'cheer' || mood === 'ripple' || (mood === 'watching' && ballZ < -12);
        }

        // Optional twinkling phone light in raised right hand during strikes!
        if (s.phoneIdx >= 0) {
          if (showPhone) {
            composeInto(localMat, 0, -0.28, -0.03);
            localMat.premultiply(armMat);
            phoneMesh.setMatrixAt(s.phoneIdx, localMat);
          } else {
            composeInto(localMat, 0, -100, 0, 0, 0, 0, 0.001, 0.001, 0.001);
            phoneMesh.setMatrixAt(s.phoneIdx, localMat);
          }
        }
      }

      allInstanced.forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
      });
    },
    dispose() {
      seatBackMesh.dispose();
      seatBaseMesh.dispose();
      headTex.dispose();
      signTextures.forEach((t) => t.dispose());
      signMaterials.forEach((m) => m.dispose());
      allInstanced.forEach((m) => {
        m.geometry.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mt) => mt.dispose());
        } else {
          m.material.dispose();
        }
      });
      concreteMat.dispose();
      seatMat.dispose();
      railMat.dispose();
      trimMat.dispose();
      aisleLightMat.dispose();
      seatBackGeo.dispose();
      seatBaseGeo.dispose();
    },
  };
}
