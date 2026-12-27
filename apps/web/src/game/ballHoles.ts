import * as THREE from 'three';
import { BALL_RADIUS } from '@bowling-duo/shared';

export interface BallHoleSpec {
  id: 'middle' | 'ring' | 'thumb';
  /** Unit normal direction on the ball surface in ball local space (+Y up, +Z toward bowler) */
  dir: THREE.Vector3;
  /** Inner grip hole radius in meters (regulation bowling finger vs thumb) */
  radius: number;
  insertColor: string;
}

/**
 * Natural right-handed adult fingertip bowling grip layout in ball local space:
 *  - +Z faces back toward the bowler's eyes, +Y points up.
 *  - Middle & Ring fingertip holes sit ~3.5cm apart high on the back-top surface.
 *  - Thumb hole sits ~9.5cm below the finger holes facing straight back toward the palm/thumb.
 */
export const BALL_HOLE_SPECS: ReadonlyArray<BallHoleSpec> = [
  {
    id: 'middle',
    dir: new THREE.Vector3(-0.16, 0.75, 0.642).normalize(),
    radius: 0.0124,
    insertColor: '#22d3ee',
  },
  {
    id: 'ring',
    dir: new THREE.Vector3(0.16, 0.75, 0.642).normalize(),
    radius: 0.0122,
    insertColor: '#22d3ee',
  },
  {
    id: 'thumb',
    dir: new THREE.Vector3(-0.02, -0.02, 0.9996).normalize(),
    radius: 0.0156,
    insertColor: '#f59e0b',
  },
];

export function createBallFingerHoles(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);

  const holeInteriorMat = new THREE.MeshBasicMaterial({ color: '#020408' });
  const bevelMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.55,
    metalness: 0.18,
  });

  const disposables: Array<{ dispose: () => void }> = [holeInteriorMat, bevelMat];

  for (const spec of BALL_HOLE_SPECS) {
    const holeGroup = new THREE.Group();
    const surfacePos = spec.dir.clone().multiplyScalar(BALL_RADIUS);
    holeGroup.position.copy(surfacePos);
    holeGroup.quaternion.setFromUnitVectors(up, spec.dir);

    const rimGeo = new THREE.TorusGeometry(spec.radius * 1.14, 0.0024, 12, 24);
    rimGeo.rotateX(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, bevelMat);
    rim.position.y = 0.0006;
    holeGroup.add(rim);
    disposables.push(rimGeo);

    const insertMat = new THREE.MeshStandardMaterial({
      color: spec.insertColor,
      roughness: 0.5,
      metalness: 0.05,
    });
    const insertGeo = new THREE.CylinderGeometry(
      spec.radius * 1.04,
      spec.radius * 0.95,
      0.007,
      20,
      1,
      true
    );
    const insert = new THREE.Mesh(insertGeo, insertMat);
    insert.material.side = THREE.DoubleSide;
    insert.position.y = -0.0014;
    holeGroup.add(insert);
    disposables.push(insertMat, insertGeo);

    const boreGeo = new THREE.CircleGeometry(spec.radius * 0.95, 22);
    boreGeo.rotateX(-Math.PI / 2);
    const bore = new THREE.Mesh(boreGeo, holeInteriorMat);
    bore.position.y = 0.001;
    holeGroup.add(bore);
    disposables.push(boreGeo);

    const innerRingGeo = new THREE.RingGeometry(spec.radius * 0.72, spec.radius * 1.02, 22);
    innerRingGeo.rotateX(-Math.PI / 2);
    const innerRing = new THREE.Mesh(innerRingGeo, insertMat);
    innerRing.position.y = 0.0013;
    holeGroup.add(innerRing);
    disposables.push(innerRingGeo);

    group.add(holeGroup);
  }

  return {
    group,
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}