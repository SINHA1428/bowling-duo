import * as THREE from 'three';
import {
  GUTTER_WIDTH,
  HEAD_PIN_Z,
  LANE_HALF_WIDTH,
  LANE_WIDTH,
  PIN_HEIGHT,
  PIN_POSITIONS,
} from '@bowling-duo/shared';

export type PinsetterCycle = 'idle' | 'clear_for_spare' | 'reset_rack';

export interface PinsetterUpdateResult {
  sweepZ: number;
  sweepDown: boolean;
  hideFallenPins: boolean;
  /** Vertical lift applied to standing pins during clear_for_spare so sweep bar passes cleanly underneath */
  standingPinYOffset: number;
  /** Vertical offset applied to fresh 10-pin rack while table lowers it during reset_rack */
  dropNewRackYOffset: number;
  showNewRack: boolean;
}

export interface PinsetterRig {
  group: THREE.Group;
  update: (cycle: PinsetterCycle, progress01: number) => PinsetterUpdateResult;
  dispose: () => void;
}

const SWEEP_REST_Y = 0.96;
const SWEEP_DOWN_Y = 0.095;
const FRONT_Z = HEAD_PIN_Z + 0.76; // -17.53 (safely in front of pin 1)
const BACK_Z = HEAD_PIN_Z - 1.92;  // -20.21 (deep inside pin pit)

// Height of the pinsetter table's bottom face when fully lowered to grab/spot pins
const TABLE_GRAB_Y = PIN_HEIGHT + 0.04;
const TABLE_LIFT_HEIGHT = 0.46; // Standing pins lift 46cm off deck -> huge gap above 16cm sweep gate
const TABLE_REST_Y = 1.24;

function createSweepFairingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  // Matte charcoal steel faceplate
  ctx.fillStyle = '#182032';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle brushed horizontal grain
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < canvas.height; y += 3) {
    ctx.fillRect(0, y, canvas.width, 1);
  }

  // Sporty alley diagonal caution trim at left & right ends
  ctx.save();
  ctx.fillStyle = '#f59e0b';
  for (const offsetX of [0, canvas.width - 78]) {
    ctx.beginPath();
    ctx.rect(offsetX, 10, 78, 44);
    ctx.clip();
    for (let sx = -40; sx < 120; sx += 20) {
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.moveTo(offsetX + sx, 64);
      ctx.lineTo(offsetX + sx + 10, 64);
      ctx.lineTo(offsetX + sx + 30, 0);
      ctx.lineTo(offsetX + sx + 20, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
  }
  ctx.restore();

  // Center brushed-metal emblem plate
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(156, 12, 200, 40);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.strokeRect(156, 12, 200, 40);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOWLING DUO', 256, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTriangularDeckGeometry(): THREE.ExtrudeGeometry {
  // Beveled triangular deck matching the exact 10-pin spread (local origin at center of rack)
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.56);       // Front tip above Pin 1
  shape.lineTo(-0.62, -0.50);  // Back left above Pin 7
  shape.lineTo(0.62, -0.50);   // Back right above Pin 10
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.03,
    bevelThickness: 0.015,
  });
  // Rotate so triangle lies flat in XZ plane with Pin 1 pointing toward +Z
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export function createPinsetterRig(): PinsetterRig {
  const group = new THREE.Group();

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.2,
    metalness: 0.9,
  });
  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    roughness: 0.36,
    metalness: 0.78,
  });
  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.45,
    metalness: 0.65,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: '#090d16',
    roughness: 0.92,
  });
  const cupOuterMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.35,
    metalness: 0.7,
  });
  const cupRingMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.3,
  });
  const statusLedMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 0.2,
  });

  const barWidth = LANE_WIDTH + GUTTER_WIDTH * 1.18;

  // ------------------------------------------------------------------
  // 1. Fixed Vertical Side Guide Tracks (bolted beside gutters)
  // ------------------------------------------------------------------
  const trackHeight = 1.45;
  for (const side of [-1, 1]) {
    const railX = side * (LANE_HALF_WIDTH + GUTTER_WIDTH + 0.04);
    const channel = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, trackHeight, 0.10),
      darkHousingMat
    );
    channel.position.set(railX, trackHeight / 2, FRONT_Z);
    group.add(channel);

    // Inner chrome guide rod inside each side track
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, trackHeight, 10),
      chromeMat
    );
    rod.position.set(railX - side * 0.025, trackHeight / 2, FRONT_Z + 0.03);
    group.add(rod);
  }

  // ------------------------------------------------------------------
  // 2. Refined Sweep Gate Assembly + Extending Horizontal Push Arms
  // ------------------------------------------------------------------
  const sweepGroup = new THREE.Group();
  sweepGroup.position.set(0, SWEEP_REST_Y, FRONT_Z);
  group.add(sweepGroup);

  const sweepFaceTex = createSweepFairingTexture();
  const barMaterials = [
    darkHousingMat,
    darkHousingMat,
    brushedSteelMat,
    rubberMat,
    new THREE.MeshStandardMaterial({ map: sweepFaceTex, roughness: 0.4, metalness: 0.3 }),
    darkHousingMat,
  ];
  const barBody = new THREE.Mesh(new THREE.BoxGeometry(barWidth, 0.14, 0.07), barMaterials);
  barBody.castShadow = true;
  sweepGroup.add(barBody);

  // Soft black rubber lower squeegee blade that clears fallen pins without scratching wood
  const blade = new THREE.Mesh(new THREE.BoxGeometry(barWidth, 0.032, 0.078), rubberMat);
  blade.position.y = -0.078;
  sweepGroup.add(blade);

  // Top bevel rail
  const topCap = new THREE.Mesh(new THREE.BoxGeometry(barWidth + 0.02, 0.022, 0.08), brushedSteelMat);
  topCap.position.y = 0.074;
  sweepGroup.add(topCap);

  // Twin vertical lift pistons connecting sweep bar up into overhead hood
  const liftRodGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.0, 10);
  for (const side of [-1, 1]) {
    const x = side * (barWidth / 2 - 0.02);
    const arm = new THREE.Mesh(liftRodGeo, chromeMat);
    arm.position.set(x, 0.54, 0);
    sweepGroup.add(arm);

    // Side bracket connecting sweep end to horizontal telescoping push arm
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.11, 0.14), darkHousingMat);
    bracket.position.set(x, 0.01, -0.04);
    sweepGroup.add(bracket);
  }

  // Twin small amber safety LEDs on front corners
  for (const side of [-1, 1]) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.01), statusLedMat);
    led.position.set(side * (barWidth / 2 - 0.14), 0.074, 0.042);
    sweepGroup.add(led);
  }

  // ------------------------------------------------------------------
  // 3. Detailed Pinsetter Table (Triangular Deck + 10 Real Pin Cups + 4 Hydraulic Pistons)
  // ------------------------------------------------------------------
  const rackCenterZ = HEAD_PIN_Z - 0.39; // Center of the 10-pin triangle
  const deckGroup = new THREE.Group();
  deckGroup.position.set(0, TABLE_REST_Y, rackCenterZ);
  group.add(deckGroup);

  const deckPlate = new THREE.Mesh(createTriangularDeckGeometry(), darkHousingMat);
  deckPlate.position.y = 0.02;
  deckPlate.castShadow = true;
  deckGroup.add(deckPlate);

  // Brushed metallic upper stiffening collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.09, 12), brushedSteelMat);
  collar.position.set(0, 0.11, -0.08);
  deckGroup.add(collar);

  // 10 Individual Pin Grabber Cups aligned EXACTLY to world PIN_POSITIONS!
  const cupOuterGeo = new THREE.CylinderGeometry(0.052, 0.064, 0.11, 14, 1, true);
  const cupCapGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.022, 14);
  const cupRingGeo = new THREE.TorusGeometry(0.062, 0.006, 6, 16);

  for (const p of PIN_POSITIONS) {
    const localX = p.x;
    const localZ = p.z - rackCenterZ;

    const cup = new THREE.Group();
    cup.position.set(localX, -0.015, localZ);

    const sleeve = new THREE.Mesh(cupOuterGeo, cupOuterMat);
    cup.add(sleeve);

    const cap = new THREE.Mesh(cupCapGeo, brushedSteelMat);
    cap.position.y = 0.055;
    cup.add(cap);

    const ring = new THREE.Mesh(cupRingGeo, cupRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.052;
    cup.add(ring);

    deckGroup.add(cup);
  }

  // 3 Chrome Hydraulic Lift Pistons rising straight into the overhead machine hood
  const pistonGeo = new THREE.CylinderGeometry(0.022, 0.022, 1.4, 12);
  const pistonCoords: Array<[number, number]> = [
    [0, 0.34],
    [-0.36, -0.32],
    [0.36, -0.32],
  ];
  for (const [px, pz] of pistonCoords) {
    const piston = new THREE.Mesh(pistonGeo, chromeMat);
    piston.position.set(px, 0.76, pz);
    deckGroup.add(piston);
  }

  // Smooth cubic easing for realistic heavy machine acceleration/deceleration
  const smooth = (t: number) => {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  };

  return {
    group,
    update(cycle: PinsetterCycle, progress01: number): PinsetterUpdateResult {
      const p = Math.max(0, Math.min(1, progress01));

      if (cycle === 'idle') {
        sweepGroup.position.set(0, SWEEP_REST_Y, FRONT_Z);
        deckGroup.position.y = TABLE_REST_Y;
        statusLedMat.emissiveIntensity = 0.12;
        cupRingMat.emissiveIntensity = 0.1;
        return {
          sweepZ: FRONT_Z,
          sweepDown: false,
          hideFallenPins: false,
          standingPinYOffset: 0,
          dropNewRackYOffset: 0,
          showNewRack: false,
        };
      }

      statusLedMat.emissiveIntensity = 1.85;
      cupRingMat.emissiveIntensity = 1.2;

      if (cycle === 'clear_for_spare') {
        // Real Brunswick GS-X spare cycle:
        // 0.00-0.15: Guard bar drops in front of deck
        // 0.15-0.31: Setter table drops down over standing pins to grip necks
        // 0.31-0.46: Table lifts ALL standing pins high up (46cm) -> clears deck!
        // 0.46-0.71: Sweep bar clears ONLY the empty deck beneath & returns forward
        // 0.71-0.86: Table lowers standing pins cleanly back onto exact spots
        // 0.86-0.94: Table lifts clear into hood
        // 0.94-1.00: Guard bar lifts clear into hood
        let sweepY = SWEEP_DOWN_Y;
        let sweepZ = FRONT_Z;
        let tableY = TABLE_REST_Y;
        let standingPinYOffset = 0;
        let hideFallenPins = false;

        if (p < 0.15) {
          sweepY = THREE.MathUtils.lerp(SWEEP_REST_Y, SWEEP_DOWN_Y, smooth(p / 0.15));
          tableY = TABLE_REST_Y;
        } else if (p < 0.31) {
          const k = smooth((p - 0.15) / 0.16);
          tableY = THREE.MathUtils.lerp(TABLE_REST_Y, TABLE_GRAB_Y, k);
        } else if (p < 0.46) {
          const k = smooth((p - 0.31) / 0.15);
          standingPinYOffset = THREE.MathUtils.lerp(0, TABLE_LIFT_HEIGHT, k);
          tableY = TABLE_GRAB_Y + standingPinYOffset;
        } else if (p < 0.62) {
          // Standing pins suspended safely above -> sweep fallen pins into pit!
          standingPinYOffset = TABLE_LIFT_HEIGHT;
          tableY = TABLE_GRAB_Y + TABLE_LIFT_HEIGHT;
          const k = smooth((p - 0.46) / 0.16);
          sweepZ = THREE.MathUtils.lerp(FRONT_Z, BACK_Z, k);
        } else if (p < 0.72) {
          // Sweep bar retracts cleanly forward (fallen pins cleared!)
          standingPinYOffset = TABLE_LIFT_HEIGHT;
          tableY = TABLE_GRAB_Y + TABLE_LIFT_HEIGHT;
          hideFallenPins = true;
          const k = smooth((p - 0.62) / 0.10);
          sweepZ = THREE.MathUtils.lerp(BACK_Z, FRONT_Z, k);
        } else if (p < 0.86) {
          // Lower standing pins smoothly right back onto the lane wood
          hideFallenPins = true;
          const k = smooth((p - 0.72) / 0.14);
          standingPinYOffset = THREE.MathUtils.lerp(TABLE_LIFT_HEIGHT, 0, k);
          tableY = TABLE_GRAB_Y + standingPinYOffset;
        } else if (p < 0.94) {
          // Cups release & setter table rises up into the hood
          hideFallenPins = true;
          standingPinYOffset = 0;
          const k = smooth((p - 0.86) / 0.08);
          tableY = THREE.MathUtils.lerp(TABLE_GRAB_Y, TABLE_REST_Y, k);
        } else {
          // Guard bar lifts up smoothly to reveal standing spare pins
          hideFallenPins = true;
          standingPinYOffset = 0;
          tableY = TABLE_REST_Y;
          const k = smooth((p - 0.94) / 0.06);
          sweepY = THREE.MathUtils.lerp(SWEEP_DOWN_Y, SWEEP_REST_Y, k);
        }

        sweepGroup.position.set(0, sweepY, sweepZ);
        deckGroup.position.y = tableY;

        return {
          sweepZ,
          sweepDown: p >= 0.15 && p < 0.94,
          hideFallenPins,
          standingPinYOffset,
          dropNewRackYOffset: 0,
          showNewRack: false,
        };
      }

      // cycle === 'reset_rack'
      // 0.00-0.14: Guard bar drops in front of deck
      // 0.14-0.40: Sweep bar pushes ALL pins into pit
      // 0.40-0.52: Sweep returns to guard position
      // 0.52-0.72: Setter table lowers a fresh 10-pin rack onto the lane
      // 0.72-0.88: Cups release & table lifts straight up into hood
      // 0.88-1.00: Guard bar lifts clear revealing crisp 10-pin triangle!
      let sweepY = SWEEP_DOWN_Y;
      let sweepZ = FRONT_Z;
      let tableY = TABLE_REST_Y;
      let hideFallenPins = false;
      let showNewRack = false;
      let dropNewRackYOffset = 0;

      if (p < 0.14) {
        sweepY = THREE.MathUtils.lerp(SWEEP_REST_Y, SWEEP_DOWN_Y, smooth(p / 0.14));
      } else if (p < 0.40) {
        const k = smooth((p - 0.14) / 0.26);
        sweepZ = THREE.MathUtils.lerp(FRONT_Z, BACK_Z, k);
      } else if (p < 0.52) {
        hideFallenPins = true;
        const k = smooth((p - 0.40) / 0.12);
        sweepZ = THREE.MathUtils.lerp(BACK_Z, FRONT_Z, k);
      } else if (p < 0.72) {
        hideFallenPins = true;
        showNewRack = true;
        const k = smooth((p - 0.52) / 0.20);
        dropNewRackYOffset = THREE.MathUtils.lerp(0.62, 0, k);
        tableY = TABLE_GRAB_Y + dropNewRackYOffset;
      } else if (p < 0.88) {
        hideFallenPins = true;
        showNewRack = true;
        dropNewRackYOffset = 0;
        const k = smooth((p - 0.72) / 0.16);
        tableY = THREE.MathUtils.lerp(TABLE_GRAB_Y, TABLE_REST_Y, k);
      } else {
        hideFallenPins = true;
        showNewRack = true;
        dropNewRackYOffset = 0;
        tableY = TABLE_REST_Y;
        const k = smooth((p - 0.88) / 0.12);
        sweepY = THREE.MathUtils.lerp(SWEEP_DOWN_Y, SWEEP_REST_Y, k);
      }

      sweepGroup.position.set(0, sweepY, sweepZ);
      deckGroup.position.y = tableY;

      return {
        sweepZ,
        sweepDown: p >= 0.14 && p < 0.88,
        hideFallenPins,
        standingPinYOffset: 0,
        dropNewRackYOffset,
        showNewRack,
      };
    },
    dispose() {
      sweepFaceTex.dispose();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    },
  };
}