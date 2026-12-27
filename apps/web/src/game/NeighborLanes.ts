import * as THREE from 'three';
import { GUTTER_WIDTH, HEAD_PIN_Z, LANE_HALF_WIDTH, LANE_WIDTH, PIN_DECK_END_Z, PIN_HEIGHT, PIN_POSITIONS, type PlayerState } from '@bowling-duo/shared';
import { getPlayerTrackIndex } from './trackLayout';

export interface NeighborLanesRig {
  group: THREE.Group;
  setTheme: (laneHex: string, hoodHex: string, stripHex: string) => void;
  setActiveTrack: (index: number) => void;
  setViewedTrack: (index: number) => void;
  setPlayers: (players: PlayerState[], maxPlayers: number) => void;
  dispose: () => void;
}

/** Full scale, quiet tracks around the detailed lane used for the current throw. */
export function createNeighborLanes(centers: number[], woodMap: THREE.Texture): NeighborLanesRig {
  const group = new THREE.Group();
  const inactiveTracks: THREE.Group[] = [];
  const labelTextures: THREE.CanvasTexture[] = [];
  const labelCanvases: HTMLCanvasElement[] = [];
  const markerMaterials: THREE.MeshBasicMaterial[] = [];
  const laneMat = new THREE.MeshPhysicalMaterial({ map: woodMap, color: '#ffffff', roughness: 0.24, metalness: 0.04, clearcoat: 0.75, clearcoatRoughness: 0.09 });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#24180f', roughness: 0.8 });
  const gutterMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.48, metalness: 0.22 });
  const hoodMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.45 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0891b2', emissiveIntensity: 0.9 });
  const pinMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 });
  const wallMat = new THREE.MeshBasicMaterial({ color: '#18283a' });
  const panelMat = new THREE.MeshBasicMaterial({ color: '#26394d' });
  const fixtureMat = new THREE.MeshBasicMaterial({ color: '#e2edf5' });
  const geometry: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geometry.push(geo);
    return geo;
  };
  const laneLength = 2.3 - PIN_DECK_END_Z;
  const laneCenterZ = (2.3 + PIN_DECK_END_Z) / 2;
  const outerEdge = Math.max(...centers.map(Math.abs)) + LANE_HALF_WIDTH + GUTTER_WIDTH;

  const approachDeck = new THREE.Mesh(box(outerEdge * 2 + 1.6, 0.12, 3.45), deckMat);
  approachDeck.position.set(0, -0.14, 2.15);
  approachDeck.receiveShadow = true;
  group.add(approachDeck);

  for (const side of [-1, 1]) {
    const wallX = side * (outerEdge + 0.68);
    const wall = new THREE.Mesh(box(0.18, 1.65, 24), wallMat);
    wall.position.set(wallX, 0.65, -9.3);
    group.add(wall);
    const wallLight = new THREE.Mesh(box(0.045, 0.045, 23.5), trimMat);
    wallLight.position.set(wallX - side * 0.10, 1.42, -9.3);
    group.add(wallLight);
    for (let z = 0.1; z >= -18.9; z -= 3.2) {
      const panel = new THREE.Mesh(box(0.025, 0.94, 2.8), panelMat);
      panel.position.set(wallX - side * 0.105, 0.74, z - 1.3);
      group.add(panel);
      const lowerTrim = new THREE.Mesh(box(0.033, 0.028, 2.8), trimMat);
      lowerTrim.position.set(wallX - side * 0.125, 0.24, z - 1.3);
      group.add(lowerTrim);
    }
  }
  for (const x of centers) {
    for (const z of [-2.4, -8.8, -15.2]) {
      const light = new THREE.Mesh(box(0.9, 0.035, 0.48), fixtureMat);
      light.position.set(x, 3.7, z);
      group.add(light);
    }
  }
  if (centers.length > 1) {
    for (let i = 0; i < centers.length - 1; i++) {
      const dividerX = (centers[i] + centers[i + 1]) / 2;
      const divider = new THREE.Mesh(box(0.075, 0.045, 22.7), trimMat);
      divider.position.set(dividerX, -0.035, -9.2);
      group.add(divider);
    }
  }

  const pinGeo = new THREE.CylinderGeometry(0.031, 0.054, PIN_HEIGHT, 8);
  geometry.push(pinGeo);
  for (let index = 0; index < centers.length; index++) {
    const x = centers[index];
    const track = new THREE.Group();
    track.position.x = x;
    inactiveTracks.push(track);
    group.add(track);

    const base = new THREE.Mesh(box(LANE_WIDTH, 0.1, laneLength), baseMat);
    base.position.set(0, -0.065, laneCenterZ);
    track.add(base);
    const surfaceGeo = new THREE.PlaneGeometry(LANE_WIDTH, laneLength);
    geometry.push(surfaceGeo);
    const surface = new THREE.Mesh(surfaceGeo, laneMat);
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(0, 0.002, laneCenterZ);
    surface.receiveShadow = true;
    track.add(surface);

    for (const side of [-1, 1]) {
      const gutter = new THREE.Mesh(box(GUTTER_WIDTH, 0.04, laneLength), gutterMat);
      gutter.position.set(side * (LANE_HALF_WIDTH + GUTTER_WIDTH / 2), -0.08, laneCenterZ);
      track.add(gutter);
      const rail = new THREE.Mesh(box(0.035, 0.05, laneLength), trimMat);
      rail.position.set(side * (LANE_HALF_WIDTH + GUTTER_WIDTH + 0.02), 0.02, laneCenterZ);
      track.add(rail);
    }

    const pit = new THREE.Mesh(box(LANE_WIDTH + GUTTER_WIDTH * 2, 0.08, 1.35), gutterMat);
    pit.position.set(0, -0.27, PIN_DECK_END_Z - 0.62);
    track.add(pit);
    const hood = new THREE.Mesh(box(LANE_WIDTH + GUTTER_WIDTH * 2 + 0.22, 0.31, 0.22), hoodMat);
    hood.position.set(0, 1.25, HEAD_PIN_Z - 0.92);
    track.add(hood);
    const pins = new THREE.InstancedMesh(pinGeo, pinMat, PIN_POSITIONS.length);
    const temp = new THREE.Object3D();
    PIN_POSITIONS.forEach((pin, pinIndex) => {
      temp.position.set(pin.x, PIN_HEIGHT / 2, pin.z);
      temp.updateMatrix();
      pins.setMatrixAt(pinIndex, temp.matrix);
    });
    pins.instanceMatrix.needsUpdate = true;
    track.add(pins);

    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 128;
    labelCanvases.push(canvas);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    labelTextures.push(texture);
    const labelMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide });
    const labelGeo = new THREE.PlaneGeometry(1.44, 0.58);
    geometry.push(labelGeo);
    const label = new THREE.Mesh(labelGeo, labelMat);
    label.position.set(x, 1.82, HEAD_PIN_Z - 1.37);
    group.add(label);

    const markerMat = new THREE.MeshBasicMaterial({ color: '#64748b' });
    markerMaterials.push(markerMat);
    const marker = new THREE.Mesh(box(0.56, 0.012, 0.075), markerMat);
    marker.position.set(x, 0.015, 2.43);
    group.add(marker);
  }

  let activeTrack = -1;
  let lastRoster = '';
  const drawLabels = (names: string[][]) => {
    labelCanvases.forEach((canvas, index) => {
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, 320, 128);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 312, 120);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '900 35px system-ui, sans-serif';
      ctx.fillText(`LANE ${index + 1}`, 160, 50);
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText((names[index] ?? []).join('  •  ').slice(0, 28) || 'READY TO BOWL', 160, 91);
      labelTextures[index].needsUpdate = true;
    });
  };
  drawLabels([]);

  return {
    group,
    setTheme(laneHex, hoodHex, stripHex) {
      laneMat.color.set(laneHex);
      hoodMat.color.set(hoodHex);
      trimMat.color.set(stripHex);
      trimMat.emissive.set(stripHex);
    },
    setActiveTrack(index) {
      if (activeTrack === index) return;
      activeTrack = index;
      inactiveTracks.forEach((track, i) => { track.visible = i !== index; });
    },
    setViewedTrack(index) {
      markerMaterials.forEach((material, i) => material.color.set(i === index ? '#fbbf24' : '#64748b'));
    },
    setPlayers(players, maxPlayers) {
      const signature = players.map((p) => `${p.id}:${p.name}`).join('|');
      if (signature === lastRoster) return;
      lastRoster = signature;
      const names = centers.map(() => [] as string[]);
      players.forEach((player, i) => names[getPlayerTrackIndex(i, maxPlayers)]?.push(player.name));
      drawLabels(names);
    },
    dispose() {
      geometry.forEach((geo) => geo.dispose());
      [laneMat, baseMat, gutterMat, hoodMat, trimMat, pinMat, deckMat, wallMat, panelMat, fixtureMat, ...markerMaterials].forEach((mat) => mat.dispose());
      labelTextures.forEach((texture) => texture.dispose());
      group.traverse((object) => {
        if (object instanceof THREE.Mesh && labelTextures.some((texture) => (object.material as THREE.MeshBasicMaterial).map === texture)) {
          (object.material as THREE.Material).dispose();
        }
      });
    },
  };
}
