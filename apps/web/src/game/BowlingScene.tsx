import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  BALL_RADIUS,
  getAlleyTheme,
  getLaneFrictionForces,
  getLaneOilAt,
  GUTTER_WIDTH,
  HEAD_PIN_Z,
  LANE_HALF_WIDTH,
  LANE_WIDTH,
  OIL_END_Z,
  PIN_HEIGHT,
  PIN_DECK_END_Z,
  PIN_POSITIONS,
  type AlleyThemeId,
  type BallConfig,
  type CurseId,
  type PlayerState,
  type PartyModifierId,
  type SimFrame,
  type ThrowInput,
  type ThrowOutcome,
} from '@bowling-duo/shared';
import { createBallTexture } from './ballTexture';
import { createBallFingerHoles } from './ballHoles';
import { createFPPBowlerRig, type FPPBowlerRig } from './FPPBowlerRig';
import { createBowlerCharacter, type BowlerCharacterRig } from './BowlerCharacter';
import type { CrowdMood } from './CrowdEnvironmentOptimized';
import { createPinsetterRig, type PinsetterCycle, type PinsetterRig } from './PinsetterRig';
import { createPinDeckPit, getPitDrop, PIT_BACK_Z, PIT_HALF_WIDTH } from './PinDeckPit';
import { BALL_RETURN_DURATION, createBallReturnRig, type BallReturnRig } from './BallReturnRig';
import { createJumbotronRig, type JumbotronRig } from './JumbotronRig';
import { createNeighborLanes, type NeighborLanesRig } from './NeighborLanes';
import { getPlayerTrackIndex, getTrackCenters } from './trackLayout';
import { createAlleyEnvironment, type AlleyEnvironmentRig } from './AlleyEnvironment';
import { createBallTrailFX, type BallTrailFX } from './BallTrailFX';
import { getAimGuidePath, getSweepAngleDeg, getSweepTargetX, type GuideMode } from './aimSweep';
import { soundManager } from '../audio/soundManager';

export type PlaybackStage = 'idle' | 'live' | 'replay' | 'celebrate' | 'sweep' | 'return';

export interface ThrowPlayback {
  id: string;
  frames: SimFrame[];
  ballRadius: number;
  pinScale?: number;
  ballConfig: BallConfig;
  outcome: ThrowOutcome;
  remainingPinIds: number[];
  isFoul?: boolean;
  launchLaneX?: number;
  launchAngleDeg?: number;
  skipReplayToken?: number;
  forceResetRack?: boolean;
}

interface BowlingSceneProps {
  firstPerson?: boolean;
  standingPinIds: number[];
  aimInput: ThrowInput;
  showAimGuide: boolean;
  guideMode: GuideMode;
  activeBall: BallConfig;
  activeModifier: PartyModifierId;
  activeCurse?: CurseId | null;
  alleyTheme?: AlleyThemeId;
  crowdMood: CrowdMood;
  players?: PlayerState[];
  maxPlayers?: number;
  activePlayerIdx?: number;
  viewTrackIndex?: number;
  isKnockout?: boolean;
  hasCrown?: boolean;
  callout?: string | null;
  distractionType?: 'miss_banner' | 'flash_lights' | 'air_horn' | null;
  opponentLaneX?: number | null;
  playback: ThrowPlayback | null;
  skipReplaySignal?: number;
  onStageChange?: (stage: PlaybackStage) => void;
  onPlaybackComplete?: () => void;
}

const LANE_FRONT_Z = 2.3;
const LANE_MESH_LENGTH = LANE_FRONT_Z - PIN_DECK_END_Z;
const LANE_CENTER_Z = (LANE_FRONT_Z + PIN_DECK_END_Z) / 2;

/** Maps lane canvas UV pixel -> world (x, z), ending at the pit lip. */
function laneUvToWorld(u: number, v: number): { x: number; z: number } {
  const x = (u - 0.5) * LANE_WIDTH;
  // v = 0 is the back of the pin deck; v = 1 is the approach (z = +2.3).
  const z = LANE_CENTER_Z - LANE_MESH_LENGTH / 2 + v * LANE_MESH_LENGTH;
  return { x, z };
}

function createWoodLaneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Authentic 39-board bowling lane wood grain
  const boards = 39;
  const boardW = canvas.width / boards;
  for (let i = 0; i < boards; i++) {
    const isMapleAccent = i % 5 === 0 || i === 19;
    const base = isMapleAccent ? 186 : 204 + ((i * 23) % 24);
    ctx.fillStyle = `rgb(${base}, ${Math.floor(base * 0.72)}, ${Math.floor(base * 0.43)})`;
    ctx.fillRect(i * boardW, 0, boardW, canvas.height);

    // Subtle longitudinal wood grain & board seam
    ctx.fillStyle = 'rgba(72, 36, 12, 0.22)';
    ctx.fillRect(i * boardW, 0, 1.1, canvas.height);
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 240, 210, 0.08)';
      ctx.fillRect(i * boardW + 2, 0, boardW * 0.4, canvas.height);
    }
  }

  // Helper to convert world z to canvas y
  const zToCanvasY = (z: number) =>
    ((z - (LANE_CENTER_Z - LANE_MESH_LENGTH / 2)) / LANE_MESH_LENGTH) * canvas.height;

  // Approach guide dots at foul line & 12ft rangefinder dots
  ctx.fillStyle = 'rgba(24, 15, 6, 0.72)';
  for (let i = -3; i <= 3; i++) {
    const x = canvas.width / 2 + i * (boardW * 5);
    const yDot = zToCanvasY(0.25);
    ctx.beginPath();
    ctx.arc(x, yDot, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 7 Target Arrows (~15 ft = -4.5m down the lane)
  for (let i = -3; i <= 3; i++) {
    const x = canvas.width / 2 + i * (boardW * 5);
    const y = zToCanvasY(-4.5 + Math.abs(i) * 0.35);
    ctx.beginPath();
    ctx.moveTo(x, y - 22);
    ctx.lineTo(x - 7.5, y + 6);
    ctx.lineTo(x + 7.5, y + 6);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle down-lane oil breakpoint guide chevrons around OIL_END_Z (-11.9m)
  ctx.fillStyle = 'rgba(30, 18, 8, 0.28)';
  const yBreak = zToCanvasY(OIL_END_Z);
  for (const side of [-1, 1]) {
    const x = canvas.width / 2 + side * (boardW * 10);
    ctx.fillRect(x - 3, yBreak - 8, 6, 16);
  }

  // Crisp regulation red foul line at z = 0
  const yFoul = zToCanvasY(0);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, yFoul - 3, canvas.width, 7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Roughness map encoding the house-shot oil pattern:
 * - Oiled boards = ultra-low roughness (dark pixels -> mirror sheen)
 * - Dry outer boards & dry back-end = higher roughness (brighter pixels -> satin grip)
 */
function createOilRoughnessTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);

  for (let py = 0; py < canvas.height; py++) {
    const v = py / (canvas.height - 1);
    for (let px = 0; px < canvas.width; px++) {
      const u = px / (canvas.width - 1);
      const { x, z } = laneUvToWorld(u, v);
      const oil = getLaneOilAt(x, z);
      // oil = 1 -> roughness ~ 0.05 (14/255); dry = 0 -> roughness ~ 0.40 (102/255)
      const val = Math.round(102 - oil * 88);
      const idx = (py * canvas.width + px) * 4;
      img.data[idx] = val;
      img.data[idx + 1] = val;
      img.data[idx + 2] = val;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Subtle translucent specular oil sheen decal so players can visually read the house-shot oil boundary.
 */
function createOilSheenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(canvas.width, canvas.height);

  for (let py = 0; py < canvas.height; py++) {
    const v = py / (canvas.height - 1);
    for (let px = 0; px < canvas.width; px++) {
      const u = px / (canvas.width - 1);
      const { x, z } = laneUvToWorld(u, v);
      const oil = getLaneOilAt(x, z);
      const idx = (py * canvas.width + px) * 4;
      // Cool translucent gloss highlight inside oil zone, fading cleanly at edges
      img.data[idx] = 186;
      img.data[idx + 1] = 230;
      img.data[idx + 2] = 253;
      img.data[idx + 3] = Math.round(oil * 38);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an overhead bowling alley environment map (ceiling light strips + neon accents)
 * so the clearcoat lane, ball, and pins reflect realistic alley light bars.
 */
function createAlleyEnvMap(renderer: THREE.WebGLRenderer): {
  envMap: THREE.Texture;
  dispose: () => void;
} {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#090d1a');

  // Overhead bowling alley light fixtures stretching down the lane
  const warmLightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.25, 1.95) });
  const coolLightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.2, 2.8) });
  const neonPinkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 0.5, 1.9) });

  for (let z = 2; z >= -20; z -= 4.2) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.45), warmLightMat);
    bar.position.set(0, 4.6, z);
    envScene.add(bar);
  }

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 24), coolLightMat);
    rail.position.set(side * 2.2, 3.4, -9);
    envScene.add(rail);
  }

  const backNeon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.15), neonPinkMat);
  backNeon.position.set(0, 1.6, -20);
  envScene.add(backNeon);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();

  return {
    envMap: rt.texture,
    dispose: () => rt.dispose(),
  };
}

function createPinGeometry(): THREE.LatheGeometry {
  const h = PIN_HEIGHT;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -h / 2),
    new THREE.Vector2(0.028, -h / 2),
    new THREE.Vector2(0.048, -h * 0.35),
    new THREE.Vector2(0.06, -h * 0.14),
    new THREE.Vector2(0.046, h * 0.06),
    new THREE.Vector2(0.024, h * 0.22),
    new THREE.Vector2(0.027, h * 0.32),
    new THREE.Vector2(0.036, h * 0.42),
    new THREE.Vector2(0.022, h * 0.48),
    new THREE.Vector2(0.0, h / 2),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function createPinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 64, 256);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 66, 64, 14);
  ctx.fillRect(0, 90, 64, 14);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const BowlingScene: React.FC<BowlingSceneProps> = ({
  firstPerson = false,
  standingPinIds,
  aimInput,
  showAimGuide,
  guideMode,
  activeBall,
  activeModifier,
  activeCurse = null,
  alleyTheme = 'neon',
  crowdMood,
  players = [],
  maxPlayers = 2,
  activePlayerIdx = 0,
  viewTrackIndex = 0,
  isKnockout = false,
  hasCrown = false,
  callout = null,
  distractionType = null,
  opponentLaneX = null,
  playback,
  skipReplaySignal = 0,
  onStageChange,
  onPlaybackComplete,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const refs = useRef<{
    scene: THREE.Scene;
    activeLaneGroup: THREE.Group;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    ballMesh: THREE.Mesh;
    ballMat: THREE.MeshPhysicalMaterial;
    pinMeshes: THREE.Mesh[];
    aimLine: THREE.Line;
    sweepMarker: THREE.Mesh;
    spinLine: THREE.Line;
    bumpers: THREE.Mesh[];
    character: BowlerCharacterRig;
    fppRig: FPPBowlerRig;
    pinsetter: PinsetterRig;
    ballReturn: BallReturnRig;
    jumbotron: JumbotronRig;
    trailFX: BallTrailFX;
    flashLight: THREE.PointLight;
    floorMat: THREE.MeshStandardMaterial;
    neonMat: THREE.MeshStandardMaterial;
    ambientLight: THREE.AmbientLight;
    keyLight: THREE.DirectionalLight;
    hoodGlowMat: THREE.MeshStandardMaterial;
    oilSheenMat: THREE.MeshBasicMaterial;
    laneMat: THREE.MeshPhysicalMaterial;
    pinSpot: THREE.SpotLight;
    pinMat: THREE.MeshPhysicalMaterial;
    hoodMat: THREE.MeshStandardMaterial;
    gutterMat: THREE.MeshStandardMaterial;
    neighborLanes: NeighborLanesRig;
    alleyEnvRig: AlleyEnvironmentRig;
  } | null>(null);

  const latestProps = useRef({
    standingPinIds,
    aimInput,
    showAimGuide,
    guideMode,
    activeModifier,
    activeCurse,
    alleyTheme,
    crowdMood,
    players,
    maxPlayers,
    activePlayerIdx,
    viewTrackIndex,
    isKnockout,
    hasCrown,
    callout,
    distractionType,
    opponentLaneX,
    activeBall,
    onStageChange,
    onPlaybackComplete,
    firstPerson,
  });
  latestProps.current = {
    standingPinIds,
    aimInput,
    showAimGuide,
    guideMode,
    activeModifier,
    activeCurse,
    alleyTheme,
    crowdMood,
    players,
    maxPlayers,
    activePlayerIdx,
    viewTrackIndex,
    isKnockout,
    hasCrown,
    callout,
    distractionType,
    opponentLaneX,
    activeBall,
    onStageChange,
    onPlaybackComplete,
    firstPerson,
  };

  const playbackRef = useRef<{
    data: ThrowPlayback | null;
    stage: PlaybackStage;
    stageStartTime: number;
    replayStartT: number;
    replayEndT: number;
    sweepCycle: PinsetterCycle;
    knockedPlayed: Set<number>;
    finished: boolean;
    rollStopped: boolean;
    anticipationPlayed: boolean;
    gaspPlayed: boolean;
    strikeBurstPlayed: boolean;
  }>({
    data: null,
    stage: 'idle',
    stageStartTime: 0,
    replayStartT: 0,
    replayEndT: 0,
    sweepCycle: 'idle',
    knockedPlayed: new Set(),
    finished: true,
    rollStopped: true,
    anticipationPlayed: false,
    gaspPlayed: false,
    strikeBurstPlayed: false,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const trackCenters = getTrackCenters(maxPlayers);

    const scene = new THREE.Scene();
    const activeLaneGroup = new THREE.Group();
    scene.add(activeLaneGroup);
    scene.background = new THREE.Color('#070b18');
    scene.fog = new THREE.Fog('#070b18', 28, 68);

    const camera = new THREE.PerspectiveCamera(
      44,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.04,
      80
    );
    camera.position.set(trackCenters[Math.min(viewTrackIndex, trackCenters.length - 1)] ?? 0, 2.05, 4.15);
    camera.lookAt(camera.position.x, -1.4, -10.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // The lane uses a real-time reflection pass. Capping the main render scale
    // keeps high-DPI laptops from pushing several times more pixels every frame.
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const alleyEnv = createAlleyEnvMap(renderer);
    scene.environment = alleyEnv.envMap;

    const ambientLight = new THREE.AmbientLight('#cbd5e1', 0.65);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.45);
    keyLight.position.set(2.5, 6.5, 2.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 32;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -22;
    scene.add(keyLight);

    const pinSpot = new THREE.SpotLight('#38bdf8', 3.4, 26, Math.PI / 5, 0.4, 1);
    pinSpot.position.set(0, 4.5, HEAD_PIN_Z + 3.2);
    pinSpot.target.position.set(0, 0, HEAD_PIN_Z - 0.5);
    activeLaneGroup.add(pinSpot);
    activeLaneGroup.add(pinSpot.target);

    // Cut out the pit so the alley floor cannot cover its recessed carpet.
    const floorShape = new THREE.Shape();
    floorShape.moveTo(-12, -8);
    floorShape.lineTo(12, -8);
    floorShape.lineTo(12, 26);
    floorShape.lineTo(-12, 26);
    floorShape.closePath();
    for (const centerX of trackCenters) {
      const pitHole = new THREE.Path();
      pitHole.moveTo(centerX - PIT_HALF_WIDTH, -PIN_DECK_END_Z);
      pitHole.lineTo(centerX - PIT_HALF_WIDTH, -PIT_BACK_Z);
      pitHole.lineTo(centerX + PIT_HALF_WIDTH, -PIT_BACK_Z);
      pitHole.lineTo(centerX + PIT_HALF_WIDTH, -PIN_DECK_END_Z);
      pitHole.closePath();
      floorShape.holes.push(pitHole);
    }
    const floorGeo = new THREE.ShapeGeometry(floorShape);
    const floorUv = floorGeo.getAttribute('uv');
    for (let i = 0; i < floorUv.count; i++) {
      floorUv.setXY(i, (floorUv.getX(i) + 12) / 24, (floorUv.getY(i) + 8) / 34);
    }
    const floorMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.09, 0);
    scene.add(floor);

    // 1. Structural lane base underneath the reflector
    const laneBase = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_WIDTH, 0.1, LANE_MESH_LENGTH),
      new THREE.MeshStandardMaterial({ color: '#2b1b0e', roughness: 0.8 })
    );
    laneBase.position.set(0, -0.06, LANE_CENTER_Z);
    activeLaneGroup.add(laneBase);

    // 2. Real-time planar Reflector beneath the semi-transparent polished lane wood
    const reflector = new Reflector(new THREE.PlaneGeometry(LANE_WIDTH, LANE_MESH_LENGTH), {
      clipBias: 0.004,
      // The reflector renders the scene a second time; a smaller target keeps
      // that pass inexpensive while the translucent wood still reads clearly.
      textureWidth: 128,
      textureHeight: 256,
      color: 0x475569,
      multisample: 0,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.set(0, -0.003, LANE_CENTER_Z);
    const origOnBeforeRender = reflector.onBeforeRender;
    reflector.onBeforeRender = function (rnd, scn, cam, geo, mat, grp) {
      const rr = refs.current;
      const jVis = rr ? rr.jumbotron.group.visible : true;
      if (rr) rr.jumbotron.group.visible = false;
      origOnBeforeRender.call(reflector, rnd, scn, cam, geo, mat, grp);
      if (rr) rr.jumbotron.group.visible = jVis;
    };
    activeLaneGroup.add(reflector);

    // 3. Polished Clearcoat Wood Lane Surface with Oil-Zone Roughness Map
    const laneTex = createWoodLaneTexture();
    const oilRoughnessTex = createOilRoughnessTexture();
    const laneMat = new THREE.MeshPhysicalMaterial({
      map: laneTex,
      roughnessMap: oilRoughnessTex,
      roughness: 1.0, // Multiplied by oilRoughnessTex (0.05 in oil, 0.40 on dry wood)
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.81, // Lets ~19% real-time planar reflection shine through the polished wood
    });
    const laneSurface = new THREE.Mesh(new THREE.PlaneGeometry(LANE_WIDTH, LANE_MESH_LENGTH), laneMat);
    laneSurface.rotation.x = -Math.PI / 2;
    laneSurface.position.set(0, 0.001, LANE_CENTER_Z);
    laneSurface.receiveShadow = true;
    activeLaneGroup.add(laneSurface);

    // 4. Subtle Visual Oil Sheen Overlay (shows exact house-shot oil pattern)
    const oilSheenTex = createOilSheenTexture();
    const oilSheenMat = new THREE.MeshBasicMaterial({
      map: oilSheenTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const oilSheenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(LANE_WIDTH, LANE_MESH_LENGTH),
      oilSheenMat
    );
    oilSheenMesh.rotation.x = -Math.PI / 2;
    oilSheenMesh.position.set(0, 0.0025, LANE_CENTER_Z);
    activeLaneGroup.add(oilSheenMesh);

    const gutterLength = 2 - PIN_DECK_END_Z;
    const gutterCenterZ = (2 + PIN_DECK_END_Z) / 2;
    const gutterGeo = new THREE.BoxGeometry(GUTTER_WIDTH, 0.04, gutterLength);
    const gutterMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
    const neonMat = new THREE.MeshStandardMaterial({
      color: '#06b6d4',
      emissive: '#0891b2',
      emissiveIntensity: 1.4,
    });
    const railGeo = new THREE.BoxGeometry(0.035, 0.05, gutterLength);

    for (const side of [-1, 1]) {
      const gx = side * (LANE_HALF_WIDTH + GUTTER_WIDTH / 2);
      const gutter = new THREE.Mesh(gutterGeo, gutterMat);
      gutter.position.set(gx, -0.08, gutterCenterZ);
      gutter.receiveShadow = true;
      activeLaneGroup.add(gutter);

      const rail = new THREE.Mesh(railGeo, neonMat);
      rail.position.set(side * (LANE_HALF_WIDTH + GUTTER_WIDTH + 0.02), 0.02, gutterCenterZ);
      activeLaneGroup.add(rail);
    }

    const bumperGeo = new THREE.BoxGeometry(0.05, 0.22, 19.2);
    const bumperMat = new THREE.MeshStandardMaterial({
      color: '#ec4899',
      emissive: '#db2777',
      emissiveIntensity: 1.3,
    });
    const bumpers: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(bumperGeo, bumperMat);
      b.position.set(side * (LANE_HALF_WIDTH + 0.025), 0.11, -9.0);
      b.visible = false;
      activeLaneGroup.add(b);
      bumpers.push(b);
    }

    const pinDeckPit = createPinDeckPit();
    activeLaneGroup.add(pinDeckPit.group);
    const hoodGeo = new THREE.BoxGeometry(LANE_WIDTH + GUTTER_WIDTH * 2 + 0.3, 0.34, 0.12);
    const hoodMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.5 });
    const hood = new THREE.Mesh(hoodGeo, hoodMat);
    hood.position.set(0, 1.26, -19.22);
    activeLaneGroup.add(hood);

    const hoodGlowMat = new THREE.MeshStandardMaterial({ color: '#a855f7', emissive: '#9333ea', emissiveIntensity: 2 });
    const hoodGlow = new THREE.Mesh(new THREE.BoxGeometry(LANE_WIDTH + 0.5, 0.025, 0.025), hoodGlowMat);
    hoodGlow.position.set(0, 1.14, -19.15);
    activeLaneGroup.add(hoodGlow);

    const pinGeo = createPinGeometry();
    const pinMat = new THREE.MeshPhysicalMaterial({
      map: createPinTexture(),
      roughness: 0.16,
      metalness: 0.04,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const pinMeshes: THREE.Mesh[] = PIN_POSITIONS.map((p) => {
      const m = new THREE.Mesh(pinGeo, pinMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.position.set(p.x, PIN_HEIGHT / 2, p.z);
      activeLaneGroup.add(m);
      return m;
    });

    const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 36, 28);
    const ballMat = new THREE.MeshPhysicalMaterial({
      map: createBallTexture(activeBall),
      roughness: activeBall.finish === 'matte' ? 0.85 : 0.12,
      metalness: activeBall.finish === 'glossy' ? 0.18 : 0.08,
      clearcoat: activeBall.finish === 'matte' ? 0.05 : 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const ballMesh = new THREE.Mesh(ballGeo, ballMat);
    ballMesh.castShadow = true;
    ballMesh.position.set(0, BALL_RADIUS, 0.55);
    const ballHoles = createBallFingerHoles();
    ballMesh.add(ballHoles.group);
    activeLaneGroup.add(ballMesh);

    const character = createBowlerCharacter(activeBall.color, activeBall.engraving);
    activeLaneGroup.add(character.root);

    const fppRig = createFPPBowlerRig(activeBall.color);
    scene.add(fppRig.root);

    const pinsetter = createPinsetterRig();
    activeLaneGroup.add(pinsetter.group);

    const ballReturn = createBallReturnRig();
    activeLaneGroup.add(ballReturn.group);

    const jumbotron = createJumbotronRig();
    scene.add(jumbotron.group);

    const neighborLanes = createNeighborLanes(trackCenters, laneTex);
    scene.add(neighborLanes.group);

    const alleyEnvRig = createAlleyEnvironment();
    scene.add(alleyEnvRig.group);

    const trailFX = createBallTrailFX();
    activeLaneGroup.add(trailFX.group);

    const flashLight = new THREE.PointLight('#ffffff', 0, 30);
    flashLight.position.set(0, 3.2, -10);
    activeLaneGroup.add(flashLight);

    const aimLineGeo = new THREE.BufferGeometry();
    const aimLineMat = new THREE.LineBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.85 });
    const aimLine = new THREE.Line(aimLineGeo, aimLineMat);
    activeLaneGroup.add(aimLine);

    const sweepMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.045, 0.08, 20),
      new THREE.MeshBasicMaterial({ color: '#22d3ee', side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    sweepMarker.rotation.x = -Math.PI / 2;
    sweepMarker.position.set(0, 0.02, HEAD_PIN_Z + 0.35);
    activeLaneGroup.add(sweepMarker);

    const spinLineGeo = new THREE.BufferGeometry();
    const spinLineMat = new THREE.LineBasicMaterial({ color: '#3b82f6', transparent: true, opacity: 0.95 });
    const spinLine = new THREE.Line(spinLineGeo, spinLineMat);
    spinLine.visible = false;
    activeLaneGroup.add(spinLine);

    refs.current = {
      scene,
      activeLaneGroup,
      camera,
      renderer,
      ballMesh,
      ballMat,
      pinMeshes,
      aimLine,
      sweepMarker,
      spinLine,
      bumpers,
      character,
      fppRig,
      pinsetter,
      ballReturn,
      jumbotron,
      trailFX,
      flashLight,
      floorMat,
      neonMat,
      ambientLight,
      keyLight,
      hoodGlowMat,
      oilSheenMat,
      laneMat,
      pinSpot,
      pinMat,
      hoodMat,
      gutterMat,
      neighborLanes,
      alleyEnvRig,
    };

    const handleResize = () => {
      if (!container || !refs.current) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      refs.current.camera.aspect = w / h;
      refs.current.camera.updateProjectionMatrix();
      refs.current.renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const handWorldPos = new THREE.Vector3();
    const fppBallWorldPos = new THREE.Vector3();
    const fppBallLocalPos = new THREE.Vector3();
    const fppBallWorldQuat = new THREE.Quaternion();
    const camTargetPos = new THREE.Vector3();
    const ballQ0 = new THREE.Quaternion();
    const ballQ1 = new THREE.Quaternion();
    const pinQ0 = new THREE.Quaternion();
    const pinQ1 = new THREE.Quaternion();
    const strikeBurstPos = new THREE.Vector3(0, 0.35, HEAD_PIN_Z);
    let rafId = 0;
    let lastFrameNow = performance.now();
    let nextDistantCrash = performance.now() + 9000;
    let lastThemeKey = '';

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const r = refs.current;
      if (!r) return;

      const timeSec = now / 1000;
      const dtFrame = Math.min(0.05, Math.max(0.001, (now - lastFrameNow) / 1000));
      lastFrameNow = now;
      const {
        standingPinIds: stand,
        aimInput: aim,
        showAimGuide: guide,
        guideMode: gMode,
        activeModifier: mod,
        activeCurse: curse,
        alleyTheme: themeId,
        crowdMood: mood,
        players: curPlayers,
        activePlayerIdx: curActIdx,
        viewTrackIndex: curViewTrack,
        isKnockout: koMode,
        callout: curCallout,
        distractionType: distType,
        opponentLaneX: oppX,
      } = latestProps.current;
      const activeTrackIndex = getPlayerTrackIndex(curActIdx, maxPlayers);
      const activeX = trackCenters[activeTrackIndex] ?? 0;
      const viewedTrackIndex = Math.max(0, Math.min(trackCenters.length - 1, curViewTrack));
      const viewX = trackCenters[viewedTrackIndex] ?? activeX;
      r.activeLaneGroup.position.x = activeX;
      r.activeLaneGroup.updateMatrixWorld(true);
      r.neighborLanes.setActiveTrack(activeTrackIndex);
      r.neighborLanes.setViewedTrack(viewedTrackIndex);
      r.neighborLanes.setPlayers(curPlayers, maxPlayers);
      const isFoggy = curse === 'foggy_lane';
      const themeKey = `${themeId}|${isFoggy ? 1 : 0}`;
      const theme = getAlleyTheme(themeId);
      if (themeKey !== lastThemeKey) {
        lastThemeKey = themeKey;
        const visuals = r.alleyEnvRig.applyTheme(themeId);
        (r.scene.background as THREE.Color).set(theme.bgHex);
        const fog = r.scene.fog as THREE.Fog;
        fog.color.set(theme.fogHex);
        fog.near = isFoggy ? 4.5 : 28;
        fog.far = isFoggy ? 16 : 68;
        r.floorMat.map = visuals.floorMap;
        r.floorMat.color.set('#ffffff');
        r.floorMat.roughness = visuals.floorRoughness;
        r.floorMat.needsUpdate = true;
        r.laneMat.color.set(visuals.laneColorTint);
        r.pinSpot.color.set(visuals.pinSpotColor);
        r.pinMat.color.set(visuals.pinTint);
        r.hoodMat.color.set(visuals.hoodColor);
        r.gutterMat.color.set(visuals.gutterColor);
        r.neighborLanes.setTheme(visuals.laneColorTint, visuals.hoodColor, visuals.neighborStripColor);
        r.neonMat.color.set(theme.neonPrimary);
        r.neonMat.emissive.set(theme.neonPrimary);
        r.hoodGlowMat.color.set(theme.neonSecondary);
        r.hoodGlowMat.emissive.set(theme.neonSecondary);
        r.ambientLight.color.set(theme.ambientColor);
        r.keyLight.color.set(theme.keyColor);
      }
      r.alleyEnvRig.update(timeSec, dtFrame);
      r.flashLight.intensity = distType === 'flash_lights' ? (Math.sin(now * 0.05) > 0 ? 12 : 0.5) : 0;
      r.oilSheenMat.opacity = curse === 'oil_flood' ? 1.0 : 0.85;
      r.oilSheenMat.color.setHex(curse === 'oil_flood' ? 0x38bdf8 : 0xffffff);
      r.trailFX.update(dtFrame);
      r.jumbotron.updateState({
        players: curPlayers,
        activeIdx: curActIdx,
        callout: curCallout,
        isReplay: playbackRef.current.stage === 'replay',
        distractionText: distType === 'miss_banner' ? 'MISS!' : null,
        accentColor: theme.neonPrimary,
        isKnockout: koMode,
      });
      if (now >= nextDistantCrash) {
        nextDistantCrash = now + 9000 + Math.random() * 14000;
        soundManager.playDistantCrash();
      }
      const pb = playbackRef.current;
      const keepCinematicFov =
        pb.stage !== 'return' && (
          latestProps.current.firstPerson ||
          pb.stage === 'replay' ||
          pb.stage === 'celebrate' ||
          pb.stage === 'sweep'
        );
      const desiredFov = keepCinematicFov ? 54 : 44;
      if (r.camera.fov !== desiredFov) {
        r.camera.fov = desiredFov;
        r.camera.updateProjectionMatrix();
      }

      r.bumpers.forEach((b) => {
        b.visible = mod === 'bumpers';
      });

      const currentBallZ = pb.data && !pb.finished ? r.ballMesh.position.z : 0;
      const setStage = (nextStage: PlaybackStage) => {
        pb.stage = nextStage;
        pb.stageStartTime = now;
        latestProps.current.onStageChange?.(nextStage);
      };

      const startBallReturn = () => {
        r.pinsetter.update('idle', 0);
        setStage('return');
        soundManager.startRoll(0.18);
      };

      const startSweepOrFinish = () => {
        if (!pb.data) return;
        const lastFrame = pb.data.frames[pb.data.frames.length - 1];
        const knockedCount = lastFrame ? lastFrame.pins.filter((p) => p.knocked).length : 0;
        const needsReset =
          Boolean(pb.data.forceResetRack) ||
          pb.data.outcome === 'strike' ||
          pb.data.outcome === 'spare' ||
          pb.data.remainingPinIds.length === 0;
        const needsClear = !pb.data.isFoul && knockedCount > 0;

        if (needsReset) {
          pb.sweepCycle = 'reset_rack';
          setStage('sweep');
          soundManager.playPinsetterSweep();
        } else if (needsClear) {
          pb.sweepCycle = 'clear_for_spare';
          setStage('sweep');
          soundManager.playPinsetterSweep();
        } else {
          // Foul or untouched gutter: return the ball without running the pinsetter.
          pb.sweepCycle = 'idle';
          startBallReturn();
        }
      };

      if (pb.data && !pb.finished && pb.data.frames.length > 0) {
        r.aimLine.visible = false;
        r.sweepMarker.visible = false;
        r.spinLine.visible = false;
        const frames = pb.data.frames;
        const lastT = frames[frames.length - 1].t;
        const launchX = pb.data.launchLaneX ?? frames[0].ball.x;
        const launchAngle = pb.data.launchAngleDeg ?? 0;

        const applyFramePose = (simT: number, soundVolumeScale: number) => {
          let idx = frames.findIndex((f) => f.t >= simT);
          if (idx === -1) idx = frames.length - 1;
          const prevIdx = Math.max(0, idx - 1);
          const f0 = frames[prevIdx];
          const f1 = frames[idx];
          const span = Math.max(0.0001, f1.t - f0.t);
          const alpha = idx === prevIdx ? 1 : Math.min(1, Math.max(0, (simT - f0.t) / span));

          const bx = THREE.MathUtils.lerp(f0.ball.x, f1.ball.x, alpha);
          const by = THREE.MathUtils.lerp(f0.ball.y, f1.ball.y, alpha);
          const bz = THREE.MathUtils.lerp(f0.ball.z, f1.ball.z, alpha);
          r.ballMesh.position.set(bx, by - getPitDrop(bz), bz);

          ballQ0.set(f0.ball.qx, f0.ball.qy, f0.ball.qz, f0.ball.qw);
          ballQ1.set(f1.ball.qx, f1.ball.qy, f1.ball.qz, f1.ball.qw);
          ballQ0.slerp(ballQ1, alpha);
          r.ballMesh.quaternion.copy(ballQ0);

          const scale = pb.data!.ballRadius / BALL_RADIUS;
          r.ballMesh.scale.setScalar(scale);
          const pScale = pb.data!.pinScale ?? 1;
          r.pinMeshes.forEach((m) => m.scale.setScalar(pScale));

          r.pinMeshes.forEach((mesh) => {
            mesh.visible = false;
          });
          for (let i = 0; i < f1.pins.length; i++) {
            const p0 = f0.pins[i] ?? f1.pins[i];
            const p1 = f1.pins[i];
            const mesh = r.pinMeshes[p1.id];
            if (!mesh) continue;
            mesh.visible = true;
            mesh.position.set(
              THREE.MathUtils.lerp(p0.x, p1.x, alpha),
              THREE.MathUtils.lerp(p0.y, p1.y, alpha),
              THREE.MathUtils.lerp(p0.z, p1.z, alpha)
            );
            mesh.position.y -= getPitDrop(mesh.position.z);
            pinQ0.set(p0.qx, p0.qy, p0.qz, p0.qw);
            pinQ1.set(p1.qx, p1.qy, p1.qz, p1.qw);
            pinQ0.slerp(pinQ1, alpha);
            mesh.quaternion.copy(pinQ0);

            if (p1.knocked && !pb.knockedPlayed.has(p1.id)) {
              pb.knockedPlayed.add(p1.id);
              soundManager.playPinHit((0.72 + Math.random() * 0.25) * soundVolumeScale);
            }
          }
          return { bx, bz };
        };

        if (pb.stage === 'live') {
          r.pinsetter.update('idle', 0);
          const elapsed = (now - pb.stageStartTime) / 1000;

          const isFpp = Boolean(latestProps.current.firstPerson);
          r.character.setFirstPerson(isFpp);

          if (mood === 'cheer' || mood === 'boo') {
            r.character.updateReaction(mood, timeSec);
          } else {
            r.character.updateThrowing(launchX, launchAngle, elapsed, Boolean(pb.data.isFoul), aim.spin, currentBallZ);
          }

          const { bx, bz } = applyFramePose(elapsed, 1.0);
          if (elapsed >= 0.24 && bz > -19.5) {
            const isDryHook = bz < -11.5;
            r.trailFX.emitAt(r.ballMesh.position, pb.data.ballConfig.trail ?? 'none', isDryHook ? 5 : 3, isDryHook);
          }
          // Trigger strike spark explosion RIGHT AT pin impact instead of after pins settle!
          if (!pb.strikeBurstPlayed && pb.data.outcome === 'strike' && bz <= HEAD_PIN_Z + 0.35) {
            pb.strikeBurstPlayed = true;
            r.trailFX.burstStrike(strikeBurstPos, pb.data.ballConfig.trail ?? 'confetti');
          }

          if (isFpp) {
            // Smooth 4-step eye walk from approach line to foul line with realistic stride bob
            const walkT = Math.min(1, elapsed / 0.34);
            const stepBob = walkT < 1 ? Math.abs(Math.sin(walkT * Math.PI * 3)) * 0.032 : 0;
            const eyeZ = THREE.MathUtils.lerp(1.48, pb.data.isFoul ? 0.18 : 0.64, walkT);
            const eyeY = THREE.MathUtils.lerp(1.56, 1.38, walkT) + stepBob;
            const eyeX = launchX;
            r.camera.position.lerp(new THREE.Vector3(activeX + eyeX, eyeY, eyeZ), 0.45);
            const lookTargetX = elapsed < 0.34
              ? eyeX + Math.sin(THREE.MathUtils.degToRad(launchAngle)) * 1.4
              : bx * 0.5 + Math.sin(THREE.MathUtils.degToRad(launchAngle)) * 1.4;
            const lookTargetY = elapsed < 0.34 ? 0.22 : 0.16;
            r.camera.lookAt(activeX + lookTargetX, lookTargetY, Math.min(bz - 6, -12));
            r.camera.updateMatrixWorld(true);

            const scale = pb.data.ballRadius / BALL_RADIUS;
            r.fppRig.update({
              camera: r.camera,
              visible: true,
              timeSec,
              ballScale: scale,
              spin: aim.spin,
              isThrowing: true,
              throwElapsedSec: elapsed,
              mood: mood === 'cheer' || mood === 'boo' ? mood : 'idle',
              outBallWorldPos: fppBallWorldPos,
              outBallWorldQuat: fppBallWorldQuat,
            });

            // Keep ball locked inside the 3 FPP finger holes until release whip finishes (0.37s)
            if (!pb.data.isFoul && elapsed < 0.40) {
              const blend = elapsed < 0.31 ? 1 : 1 - (elapsed - 0.31) / 0.09;
              fppBallLocalPos.copy(fppBallWorldPos);
              r.activeLaneGroup.worldToLocal(fppBallLocalPos);
              r.ballMesh.position.lerp(fppBallLocalPos, blend);
              r.ballMesh.quaternion.slerp(fppBallWorldQuat, blend);
            }
          } else {
            r.fppRig.root.visible = false;
            // For the first 0.26s (pushaway -> backswing -> release), keep the ball visibly gripped inside the 5 fingers!
            if (!pb.data.isFoul && elapsed < 0.26) {
              r.character.root.updateMatrixWorld(true);
              r.character.handAnchor.getWorldPosition(handWorldPos);
              r.activeLaneGroup.worldToLocal(handWorldPos);
              const blend = elapsed < 0.19 ? 1 : 1 - (elapsed - 0.19) / 0.07;
              r.ballMesh.position.lerp(handWorldPos, blend);
            }
            const targetCamZ = Math.max(-13.8, bz + 3.2);
            const targetCamY = bz < -13 ? 1.25 : 1.75;
            camTargetPos.set(activeX + bx * 0.35, targetCamY, targetCamZ);
            r.camera.position.lerp(camTargetPos, 0.12);
            r.camera.lookAt(activeX + bx * 0.2, 0.32, Math.min(bz - 5, HEAD_PIN_Z));
          }

          // Crowd "Ooooooh..." anticipation as the ball charges into the back-end pocket zone
          if (
            !pb.data.isFoul &&
            !pb.anticipationPlayed &&
            bz <= -13.2 &&
            bz > HEAD_PIN_Z + 0.5 &&
            Math.abs(bx) <= LANE_HALF_WIDTH - 0.02
          ) {
            pb.anticipationPlayed = true;
            soundManager.playCrowdAnticipation();
          }

          // Crowd gasp if ball passes deck and a remaining standing pin wobbles dangerously
          if (
            !pb.data.isFoul &&
            !pb.gaspPlayed &&
            pb.anticipationPlayed &&
            bz <= HEAD_PIN_Z - 0.4 &&
            pb.knockedPlayed.size >= 7 &&
            pb.knockedPlayed.size < 10
          ) {
            let fIdx = frames.findIndex((f) => f.t >= elapsed);
            if (fIdx === -1) fIdx = frames.length - 1;
            const curPins = frames[fIdx]?.pins ?? [];
            const wobbling = curPins.some((p) => {
              if (p.knocked) return false;
              const upY = 1 - 2 * (p.qx * p.qx + p.qz * p.qz);
              return upY < 0.975;
            });
            if (wobbling) {
              pb.gaspPlayed = true;
              soundManager.playCrowdGasp();
            }
          }

          if (elapsed >= lastT + 0.22) {
            if (!pb.rollStopped) {
              soundManager.stopRoll();
              soundManager.stopCrowdAnticipation();
              pb.rollStopped = true;
            }
            const shouldReplay =
              !pb.data.isFoul &&
              (pb.data.outcome === 'strike' || pb.data.outcome === 'split');

            if (shouldReplay) {
              const impactFrame =
                frames.find((f) => f.ball.z <= HEAD_PIN_Z + 0.72) ??
                frames.find((f) => f.pins.some((p) => p.knocked)) ??
                frames[Math.floor(frames.length * 0.55)];
              pb.replayStartT = Math.max(0, (impactFrame?.t ?? 0) - 0.18);
              pb.replayEndT = Math.min(lastT, pb.replayStartT + 1.05);
              pb.knockedPlayed.clear();
              setStage('replay');
            } else if (pb.data.outcome === 'spare') {
              r.character.setFirstPerson(false);
              r.fppRig.root.visible = false;
              setStage('celebrate');
            } else {
              startSweepOrFinish();
            }
          }
        } else if (pb.stage === 'replay') {
          r.fppRig.root.visible = false;
          r.character.setFirstPerson(false);
          r.pinsetter.update('idle', 0);
          const replayWallSec = (now - pb.stageStartTime) / 1000;
          const slowMoSpeed = 0.38;
          const simT = pb.replayStartT + replayWallSec * slowMoSpeed;
          const progress = Math.min(1, (simT - pb.replayStartT) / Math.max(0.01, pb.replayEndT - pb.replayStartT));

          applyFramePose(Math.min(simT, pb.replayEndT), 0.65);

          // Dramatic low broadcast pin-deck side camera dollying slightly during impact
          const camPos = new THREE.Vector3(
            activeX + THREE.MathUtils.lerp(1.12, 0.88, progress),
            THREE.MathUtils.lerp(0.66, 0.52, progress),
            HEAD_PIN_Z + 1.48 - progress * 0.35
          );
          r.camera.position.lerp(camPos, 0.16);
          r.camera.lookAt(activeX, 0.22, HEAD_PIN_Z - 0.42);

          if (simT >= pb.replayEndT + 0.12) {
            if (pb.data.outcome === 'strike' || pb.data.outcome === 'spare') {
              setStage('celebrate');
            } else {
              startSweepOrFinish();
            }
          }
        } else if (pb.stage === 'celebrate') {
          r.fppRig.root.visible = false;
          r.character.setFirstPerson(false);
          r.pinsetter.update('idle', 0);
          r.character.updateReaction('cheer', timeSec);
          const celebElapsed = (now - pb.stageStartTime) / 1000;
          // Front-3/4 broadcast camera right in front of the bowler so you clearly see their signature dance!
          camTargetPos.set(activeX + launchX + 1.05, 1.48, 2.72);
          r.camera.position.lerp(camTargetPos, 0.14);
          r.camera.lookAt(activeX + launchX - 0.12, 1.02, 0.62);
          if (celebElapsed >= 1.75) {
            startSweepOrFinish();
          }
        } else if (pb.stage === 'sweep') {
          r.fppRig.root.visible = false;
          r.character.setFirstPerson(false);
          const sweepDuration = pb.sweepCycle === 'reset_rack' ? 2.15 : 2.35;
          const progress01 = Math.min(1, (now - pb.stageStartTime) / (sweepDuration * 1000));
          const sw = r.pinsetter.update(pb.sweepCycle, progress01);

          // Hide ball inside return pit during pinsetter cycle
          r.ballMesh.position.set(0, -1, -21);

          const lastFrame = frames[frames.length - 1];
          const placeSweptPin = (mesh: THREE.Mesh, fp: SimFrame['pins'][number]) => {
            if (sw.hideFallenPins) {
              mesh.visible = false;
              return;
            }
            const pushedZ = sw.sweepDown ? Math.min(fp.z, sw.sweepZ - 0.075) : fp.z;
            // Use the same lip and drop as live playback and the visible pit.
            const overPit = Math.max(0, PIN_DECK_END_Z - pushedZ);
            if (overPit > 0.72) {
              mesh.visible = false;
              return;
            }
            mesh.visible = true;
            mesh.position.set(fp.x, fp.y - getPitDrop(pushedZ), pushedZ);
            mesh.quaternion.set(fp.qx, fp.qy, fp.qz, fp.qw);
          };

          r.pinMeshes.forEach((mesh, id) => {
            if (sw.showNewRack) {
              const p = PIN_POSITIONS[id];
              mesh.visible = true;
              mesh.position.set(p.x, PIN_HEIGHT / 2 + sw.dropNewRackYOffset, p.z);
              mesh.quaternion.identity();
              return;
            }

            const finalPin = lastFrame?.pins.find((p) => p.id === id);
            if (!finalPin) {
              mesh.visible = false;
              return;
            }

            if (!finalPin.knocked && pb.sweepCycle === 'clear_for_spare') {
              // Standing pins are physically LIFTED inside the 10 pinsetter cups
              // so the sweep bar clears fallen pins cleanly underneath them!
              const p = PIN_POSITIONS[id];
              mesh.visible = true;
              mesh.position.set(p.x, PIN_HEIGHT / 2 + sw.standingPinYOffset, p.z);
              mesh.quaternion.identity();
            } else {
              placeSweptPin(mesh, finalPin);
            }
          });

          // 3/4 side-front elevated camera clearly shows cups lifting standing pins above sweep bar
          r.camera.position.lerp(new THREE.Vector3(activeX - 0.78, 1.18, HEAD_PIN_Z + 3.95), 0.12);
          r.camera.lookAt(activeX, 0.34, HEAD_PIN_Z - 0.38);

          if (progress01 >= 1) {
            startBallReturn();
          }
        } else if (pb.stage === 'return') {
          r.fppRig.root.visible = false;
          r.character.setFirstPerson(false);
          r.character.updateAiming(launchX, 0, timeSec, pb.data.ballRadius / BALL_RADIUS);
          const progress01 = Math.min(1, (now - pb.stageStartTime) / (BALL_RETURN_DURATION * 1000));
          r.ballReturn.update(progress01, r.ballMesh, pb.data.ballRadius);
          // Restore the usual lane composition while the ball travels beside it.
          camTargetPos.set(activeX + launchX + 0.18, 2.05, 4.15);
          r.camera.position.lerp(camTargetPos, 0.12);
          r.camera.lookAt(activeX + launchX, -1.4, -10.5);
          if (progress01 >= 1) {
            soundManager.stopRoll();
            pb.finished = true;
            setStage('idle');
            latestProps.current.onPlaybackComplete?.();
          }
        }
      } else {
        r.pinsetter.update('idle', 0);
        const fastSw = curse === 'fast_sweep';
        // Pass raw spin and the curse together; shared lane friction applies reverse_spin once, like the throw simulation.
        const guideSpin = aim.spin;
        const shownLaneX = !guide && oppX !== null ? oppX : aim.laneX;
        const liveSweepDeg = guide && gMode === 'sweep' ? getSweepAngleDeg(now, shownLaneX, fastSw) : 0;
        const liveTargetX = getSweepTargetX(now, fastSw);
        const aimBallScale = mod === 'giant_ball' || curse === 'giant_ball' ? 1.51 : 1;
        const idlePinScale = curse === 'tiny_pins' ? 0.68 : 1;
        r.pinMeshes.forEach((m) => m.scale.setScalar(idlePinScale));
        if (mood === 'cheer' || mood === 'boo') {
          r.character.updateReaction(mood, timeSec, shownLaneX, aimBallScale);
        } else {
          r.character.updateAiming(shownLaneX, liveSweepDeg * 0.45, timeSec, aimBallScale);
        }
        r.character.root.updateMatrixWorld(true);
        r.character.handAnchor.getWorldPosition(handWorldPos);
        r.activeLaneGroup.worldToLocal(handWorldPos);

        const ballScale = mod === 'giant_ball' ? 1.51 : 1;
        r.ballMesh.scale.setScalar(ballScale);
        r.ballMesh.position.copy(handWorldPos);
        r.ballMesh.rotation.set(0, 0, 0);

        r.pinMeshes.forEach((mesh, id) => {
          const isStanding = stand.includes(id);
          mesh.visible = isStanding;
          if (isStanding) {
            const p = PIN_POSITIONS[id];
            mesh.position.set(p.x, PIN_HEIGHT / 2, p.z);
            mesh.quaternion.identity();
          }
        });

        // 1. Continuous sweeping blue aim line (hidden while changing Pos or Spin)
        r.aimLine.visible = guide && gMode === 'sweep';
        r.sweepMarker.visible = r.aimLine.visible;
        if (r.aimLine.visible) {
          const guidePath = getAimGuidePath(aim.laneX, liveSweepDeg, aim.speed, guideSpin, curse);
          r.aimLine.geometry.setFromPoints(guidePath.map((point) => new THREE.Vector3(point.x, 0.025, point.z)));
          const guideTip = guidePath[guidePath.length - 1];
          r.sweepMarker.position.set(guideTip.x, 0.025, guideTip.z);
        }

        // 2. Separate half-track blue spin curve line using true skid-to-hook oil physics
        r.spinLine.visible = guide && gMode === 'spin_half';
        if (r.spinLine.visible) {
          const pts: THREE.Vector3[] = [];
          const halfTrackZ = HEAD_PIN_Z / 2;
          const vz = -aim.speed;
          let x = aim.laneX;
          let z = 0.55;
          let curVx = 0;
          const dt = 0.04;
          for (let step = 0; step < 36; step++) {
            pts.push(new THREE.Vector3(x, 0.03, z));
            const { hookAccelX } = getLaneFrictionForces(x, z, guideSpin, curse);
            curVx += hookAccelX * dt;
            x += curVx * dt;
            z += vz * dt;
            if (z < halfTrackZ) break;
          }
          r.spinLine.geometry.setFromPoints(pts);
        }

        if (latestProps.current.firstPerson) {
          r.character.setFirstPerson(true);
          const breatheY = Math.sin(timeSec * 1.9) * 0.008;
          const targetEye = new THREE.Vector3(activeX + aim.laneX, 1.56 + breatheY, 1.48);
          r.camera.position.lerp(targetEye, 0.22);
          const lookX = gMode === 'sweep' && guide ? liveTargetX * 0.18 + aim.laneX * 0.82 : aim.laneX;
          r.camera.lookAt(activeX + lookX, 0.24, -10.5);
          r.camera.updateMatrixWorld(true);

          r.fppRig.update({
            camera: r.camera,
            visible: true,
            timeSec,
            ballScale,
            spin: aim.spin,
            isThrowing: false,
            throwElapsedSec: 0,
            mood: mood === 'cheer' || mood === 'boo' ? mood : 'idle',
            outBallWorldPos: fppBallWorldPos,
            outBallWorldQuat: fppBallWorldQuat,
          });
          fppBallLocalPos.copy(fppBallWorldPos);
          r.activeLaneGroup.worldToLocal(fppBallLocalPos);
          r.ballMesh.position.copy(fppBallLocalPos);
          r.ballMesh.quaternion.copy(fppBallWorldQuat);
        } else {
          r.character.setFirstPerson(false);
          r.fppRig.root.visible = false;
          camTargetPos.set(activeX + aim.laneX + 0.18, 2.05, 4.15);
          r.camera.position.lerp(camTargetPos, 0.1);
          r.camera.lookAt(activeX + aim.laneX, -1.4, -10.5);
        }
      }

      // Spectators can keep their own lane in view while another bowler rolls.
      if (viewedTrackIndex !== activeTrackIndex) {
        r.character.setFirstPerson(false);
        r.fppRig.root.visible = false;
        camTargetPos.set(viewX + 0.18, 2.05, 4.15);
        r.camera.position.lerp(camTargetPos, 0.12);
        r.camera.lookAt(viewX, -1.4, -10.5);
      }

      r.renderer.render(r.scene, r.camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      soundManager.stopRoll();
      soundManager.stopCrowdAnticipation();
      ballHoles.dispose();
      fppRig.dispose();
      trailFX.dispose();
      alleyEnvRig.dispose();
      neighborLanes.dispose();
      jumbotron.dispose();
      pinsetter.dispose();
      ballReturn.dispose();
      pinDeckPit.dispose();
      floorGeo.dispose();
      reflector.dispose();
      alleyEnv.dispose();
      laneTex.dispose();
      oilRoughnessTex.dispose();
      oilSheenTex.dispose();
      renderer.dispose();
    };
  }, [maxPlayers]);

  useEffect(() => {
    const r = refs.current;
    if (!r) return;
    const oldMap = r.ballMat.map;
    r.ballMat.map = createBallTexture(activeBall);
    r.ballMat.roughness = activeBall.finish === 'matte' ? 0.85 : 0.12;
    r.ballMat.clearcoat = activeBall.finish === 'matte' ? 0.05 : 0.95;
    r.ballMat.emissive = new THREE.Color(activeBall.finish === 'neon' ? activeBall.color : '#000000');
    r.ballMat.emissiveIntensity = activeBall.finish === 'neon' ? 0.35 : 0;
    r.ballMat.needsUpdate = true;
    r.character.setAppearance(activeBall.color, activeBall.engraving);
    r.character.setDrip({ headwear: activeBall.headwear, hasCrown, celebration: activeBall.celebration });
    r.fppRig.setAppearance(activeBall.color);
    oldMap?.dispose();
  }, [activeBall, hasCrown]);

  useEffect(() => {
    if (!playback) {
      playbackRef.current = {
        data: null,
        stage: 'idle',
        stageStartTime: 0,
        replayStartT: 0,
        replayEndT: 0,
        sweepCycle: 'idle',
        knockedPlayed: new Set(),
        finished: true,
        rollStopped: true,
        anticipationPlayed: false,
        gaspPlayed: false,
        strikeBurstPlayed: false,
      };
      latestProps.current.onStageChange?.('idle');
      return;
    }
    const r = refs.current;
    if (r) {
      r.trailFX.clear();
      const oldMap = r.ballMat.map;
      r.ballMat.map = createBallTexture(playback.ballConfig);
      r.ballMat.needsUpdate = true;
      r.character.setAppearance(playback.ballConfig.color, playback.ballConfig.engraving);
      r.character.setDrip({ headwear: playback.ballConfig.headwear, hasCrown, celebration: playback.ballConfig.celebration });
      r.fppRig.setAppearance(playback.ballConfig.color);
      oldMap?.dispose();
    }
    setTimeout(() => {
      soundManager.playDrop();
      soundManager.startRoll(0.75);
    }, 150);
    playbackRef.current = {
      data: playback,
      stage: 'live',
      stageStartTime: performance.now(),
      replayStartT: 0,
      replayEndT: 0,
      sweepCycle: 'idle',
      knockedPlayed: new Set(),
      finished: false,
      rollStopped: false,
      anticipationPlayed: false,
      gaspPlayed: false,
      strikeBurstPlayed: false,
    };
    latestProps.current.onStageChange?.('live');
  }, [playback]);

  useEffect(() => {
    const pb = playbackRef.current;
    if (skipReplaySignal > 0 && pb.data && pb.stage === 'replay') {
      // Jump straight to mechanical pinsetter sweep
      pb.replayEndT = pb.replayStartT;
    }
  }, [skipReplaySignal]);

  return <div ref={containerRef} className="h-full w-full" />;
};
