import * as THREE from 'three';
import type { AlleyThemeId } from '@bowling-duo/shared';

export interface AlleyThemeVisuals {
  floorMap: THREE.CanvasTexture;
  floorRoughness: number;
  laneColorTint: string;
  pinSpotColor: string;
  pinTint: string;
  hoodColor: string;
  gutterColor: string;
  bleacherColor: string;
  trimColor: string;
  neighborLaneColor: string;
  neighborStripColor: string;
}

export interface AlleyEnvironmentRig {
  group: THREE.Group;
  applyTheme: (themeId: AlleyThemeId) => AlleyThemeVisuals;
  update: (timeSec: number, dt: number) => void;
  dispose: () => void;
}

// ------------------------------------------------------------------
// Procedural Floor Textures (one per theme, tiled cleanly)
// ------------------------------------------------------------------
function makeFloorTexture(themeId: AlleyThemeId): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  if (themeId === 'retro80s') {
    // Iconic 80s black & cream checkered diner tile floor with subtle gloss
    const tiles = 8;
    const sz = c.width / tiles;
    for (let y = 0; y < tiles; y++) {
      for (let x = 0; x < tiles; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#181024' : '#f1e7dc';
        ctx.fillRect(x * sz, y * sz, sz, sz);
        ctx.strokeStyle = 'rgba(236, 72, 153, 0.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x * sz, y * sz, sz, sz);
      }
    }
  } else if (themeId === 'glacier') {
    // Crystalline frozen glacier ice sheet with subtle fracture lines
    ctx.fillStyle = '#0c2c47';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 18; i++) {
      const grad = ctx.createRadialGradient(
        (i * 137) % 512, (i * 211) % 512, 10,
        (i * 137) % 512, (i * 211) % 512, 140
      );
      grad.addColorStop(0, 'rgba(186, 230, 253, 0.16)');
      grad.addColorStop(1, 'rgba(12, 44, 71, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);
    }
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) {
      const x0 = (i * 73) % 512;
      const y0 = (i * 119) % 512;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + ((i % 2 === 0 ? 1 : -1) * (40 + (i * 17) % 90)), y0 + 55);
      ctx.stroke();
    }
  } else if (themeId === 'rooftop') {
    // Warm architectural rooftop slate pavers
    ctx.fillStyle = '#1e1924';
    ctx.fillRect(0, 0, 512, 512);
    const cols = 4;
    const rows = 8;
    const cw = 512 / cols;
    const ch = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const shade = 28 + ((r * 13 + col * 19) & 15);
        ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade + 12})`;
        ctx.fillRect(col * cw + offset + 3, r * ch + 3, cw - 6, ch - 6);
      }
    }
  } else {
    // Cyber Neon dark slate with glowing cyan/violet perspective grid
    ctx.fillStyle = '#070b18';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(6, 182, 212, 0.34)';
    ctx.lineWidth = 3;
    const step = 64;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.25)';
    ctx.lineWidth = 1.5;
    for (let i = 32; i < 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(themeId === 'retro80s' ? 4 : 5, themeId === 'retro80s' ? 6 : 7);
  return tex;
}

// ------------------------------------------------------------------
// Procedural Backdrops (placed far behind pin deck so they reflect in lane!)
// ------------------------------------------------------------------
function makeNeonBackdropTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#040614');
  grad.addColorStop(0.55, '#0f1035');
  grad.addColorStop(0.85, '#3b0764');
  grad.addColorStop(1, '#06b6d4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle synth horizon glow bands
  ctx.fillStyle = 'rgba(6, 182, 212, 0.22)';
  ctx.fillRect(0, 390, 1024, 6);
  ctx.fillStyle = 'rgba(236, 72, 153, 0.25)';
  ctx.fillRect(0, 412, 1024, 4);

  // Distant cyber towers
  ctx.fillStyle = 'rgba(5, 8, 22, 0.85)';
  for (let x = 0; x < 1024; x += 62) {
    const h = 80 + ((x * 53) % 150);
    ctx.fillRect(x, 512 - h, 48, h);
    ctx.fillStyle = 'rgba(34, 211, 238, 0.45)';
    for (let wy = 512 - h + 16; wy < 470; wy += 18) {
      if ((wy + x) % 3 === 0) ctx.fillRect(x + 8, wy, 32, 3);
    }
    ctx.fillStyle = 'rgba(5, 8, 22, 0.85)';
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRetroMarqueeTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#2a0826');
  grad.addColorStop(0.5, '#581c45');
  grad.addColorStop(1, '#1e0b1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Retro sunburst rays behind sign
  ctx.save();
  ctx.translate(512, 340);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 158, 11, 0.14)' : 'rgba(236, 72, 153, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    const a0 = (i / 16) * Math.PI * 2;
    const a1 = ((i + 0.5) / 16) * Math.PI * 2;
    ctx.arc(0, 0, 580, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Vintage diner sign border with glowing bulbs
  ctx.strokeStyle = '#fb7185';
  ctx.lineWidth = 10;
  ctx.strokeRect(180, 95, 664, 175);
  ctx.strokeStyle = '#fcd34d';
  ctx.lineWidth = 4;
  ctx.strokeRect(198, 112, 628, 141);

  for (let bx = 180; bx <= 844; bx += 34) {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath(); ctx.arc(bx, 95, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(bx, 270, 5, 0, Math.PI * 2); ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 900 76px system-ui, sans-serif';
  ctx.shadowColor = '#ec4899';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#fffbeb';
  ctx.fillText('BOWL-O-RAMA', 512, 184);
  ctx.shadowBlur = 0;

  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillStyle = '#5eead4';
  ctx.fillText('★  EST. 1984  ·  STRIKE & SHAKE DINER  ★', 512, 232);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRooftopSkyTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d')!;

  // Rich twilight -> magenta -> coral -> golden-amber sunset gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#131130');
  grad.addColorStop(0.28, '#4a1d5e');
  grad.addColorStop(0.55, '#be3455');
  grad.addColorStop(0.76, '#f97316');
  grad.addColorStop(1.0, '#fde047');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Evening stars in upper twilight sky
  for (let i = 0; i < 85; i++) {
    const sx = (i * 193) % 1024;
    const sy = (i * 67) % 165;
    const r = (i % 3 === 0) ? 1.8 : 1.0;
    ctx.fillStyle = `rgba(255, 250, 235, ${0.45 + (i % 5) * 0.1})`;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
  }

  // Giant glowing sunset sun dipping behind the skyline
  const sunGrad = ctx.createLinearGradient(0, 200, 0, 395);
  sunGrad.addColorStop(0, '#fef9c3');
  sunGrad.addColorStop(0.55, '#fb923c');
  sunGrad.addColorStop(1, '#f43f5e');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(512, 315, 118, 0, Math.PI * 2);
  ctx.fill();

  // Soft warm horizon clouds
  ctx.fillStyle = 'rgba(254, 215, 170, 0.22)';
  ctx.beginPath(); ctx.ellipse(260, 240, 160, 22, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(780, 215, 190, 24, 0, 0, Math.PI * 2); ctx.fill();

  // Silhouetted city skyline with warm lit golden apartment windows
  const buildings = [
    [0, 190, 68], [62, 140, 56], [112, 240, 74], [180, 160, 52], [226, 205, 80],
    [300, 125, 60], [354, 175, 58], [410, 95, 52], [456, 130, 58], [520, 145, 54],
    [570, 110, 62], [626, 190, 74], [696, 150, 58], [748, 220, 82], [824, 135, 60],
    [880, 185, 76], [950, 155, 84],
  ];
  for (const [bx, bh, bw] of buildings) {
    ctx.fillStyle = '#140c24';
    ctx.fillRect(bx, 512 - bh, bw, bh);
    for (let wy = 512 - bh + 12; wy < 470; wy += 16) {
      for (let wx = bx + 8; wx < bx + bw - 10; wx += 12) {
        if ((wx * 7 + wy * 13) % 5 === 0) {
          ctx.fillStyle = (wx + wy) % 2 === 0 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(251, 146, 60, 0.72)';
          ctx.fillRect(wx, wy, 6, 8);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlacierAuroraTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#020b1c');
  grad.addColorStop(0.45, '#062642');
  grad.addColorStop(0.85, '#0e4c6e');
  grad.addColorStop(1.0, '#7dd3fc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Crisp polar stars
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = `rgba(224, 242, 254, ${0.4 + (i % 5) * 0.12})`;
    ctx.beginPath(); ctx.arc((i * 179) % 1024, (i * 83) % 280, i % 4 === 0 ? 1.8 : 1.0, 0, Math.PI * 2); ctx.fill();
  }

  // Painted shimmering Aurora Borealis ribbons!
  const drawRibbon = (yBase: number, color: string, amp: number, phase: number) => {
    const rGrad = ctx.createLinearGradient(0, yBase - 80, 0, yBase + 70);
    rGrad.addColorStop(0, 'rgba(0,0,0,0)');
    rGrad.addColorStop(0.45, color);
    rGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rGrad;
    ctx.beginPath();
    ctx.moveTo(0, yBase);
    for (let x = 0; x <= 1024; x += 24) {
      ctx.lineTo(x, yBase + Math.sin(x * 0.008 + phase) * amp - 45);
    }
    for (let x = 1024; x >= 0; x -= 24) {
      ctx.lineTo(x, yBase + Math.sin(x * 0.008 + phase) * amp + 55);
    }
    ctx.closePath();
    ctx.fill();
  };
  drawRibbon(150, 'rgba(52, 211, 153, 0.42)', 38, 0.5);
  drawRibbon(190, 'rgba(56, 189, 248, 0.36)', 46, 2.2);
  drawRibbon(120, 'rgba(167, 139, 250, 0.25)', 28, 4.1);

  // Distant snowy mountain range silhouette
  ctx.fillStyle = '#0f304c';
  ctx.beginPath();
  ctx.moveTo(0, 512);
  const peaks = [0, 90, 175, 290, 385, 512, 620, 745, 860, 960, 1024];
  const heights = [350, 290, 340, 260, 330, 275, 345, 255, 315, 285, 350];
  for (let i = 0; i < peaks.length; i++) ctx.lineTo(peaks[i], heights[i]);
  ctx.lineTo(1024, 512);
  ctx.closePath();
  ctx.fill();

  // Snow highlight edges
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < peaks.length; i++) {
    if (i === 0) ctx.moveTo(peaks[i], heights[i]);
    else ctx.lineTo(peaks[i], heights[i]);
  }
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAlleyEnvironment(): AlleyEnvironmentRig {
  const group = new THREE.Group();

  const floorMaps: Record<AlleyThemeId, THREE.CanvasTexture> = {
    neon: makeFloorTexture('neon'),
    retro80s: makeFloorTexture('retro80s'),
    rooftop: makeFloorTexture('rooftop'),
    glacier: makeFloorTexture('glacier'),
  };

  const backdropGeo = new THREE.PlaneGeometry(36, 14);
  const backdropTextures: Record<AlleyThemeId, THREE.CanvasTexture> = {
    neon: makeNeonBackdropTex(),
    retro80s: makeRetroMarqueeTex(),
    rooftop: makeRooftopSkyTex(),
    glacier: makeGlacierAuroraTex(),
  };

  const themeGroups: Record<AlleyThemeId, THREE.Group> = {
    neon: new THREE.Group(),
    retro80s: new THREE.Group(),
    rooftop: new THREE.Group(),
    glacier: new THREE.Group(),
  };

  const archMatNeonCyan = new THREE.MeshBasicMaterial({ color: '#22d3ee' });
  const archMatNeonPink = new THREE.MeshBasicMaterial({ color: '#c084fc' });
  const retroChromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.22 });
  const retroPinkMat = new THREE.MeshBasicMaterial({ color: '#f472b6' });
  const retroGoldMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
  const darkPostMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.6, metalness: 0.5 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fef08a' });
  const iceMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    emissive: '#0284c7',
    emissiveIntensity: 0.35,
    roughness: 0.14,
    metalness: 0.2,
    transparent: true,
    opacity: 0.78,
  });

  // ------------------------------------------------------------------
  // 1. CYBER NEON ARENA — Glowing overhead perspective tunnel arches
  // ------------------------------------------------------------------
  const neonG = themeGroups.neon;
  const neonSky = new THREE.Mesh(backdropGeo, new THREE.MeshBasicMaterial({ map: backdropTextures.neon }));
  neonSky.position.set(0, 4.8, -23.5);
  neonG.add(neonSky);

  const archGeo = new THREE.TorusGeometry(4.4, 0.055, 6, 32, Math.PI);
  for (let i = 0; i < 6; i++) {
    const z = -1.5 - i * 3.4;
    const arch = new THREE.Mesh(archGeo, i % 2 === 0 ? archMatNeonCyan : archMatNeonPink);
    arch.position.set(0, 0.0, z);
    neonG.add(arch);
  }
  const laserGeo = new THREE.BoxGeometry(0.05, 0.05, 22);
  for (const side of [-1, 1]) {
    for (const h of [1.45, 2.35]) {
      const laser = new THREE.Mesh(laserGeo, h === 1.45 ? archMatNeonCyan : archMatNeonPink);
      laser.position.set(side * 4.35, h, -10.5);
      neonG.add(laser);
    }
  }
  group.add(neonG);

  // ------------------------------------------------------------------
  // 2. 80s DINER BOWL — Chrome ribs, warm marquee bulbs & BOWL-O-RAMA sign
  // ------------------------------------------------------------------
  const retroG = themeGroups.retro80s;
  const retroSky = new THREE.Mesh(backdropGeo, new THREE.MeshBasicMaterial({ map: backdropTextures.retro80s }));
  retroSky.position.set(0, 4.8, -23.5);
  retroG.add(retroSky);

  const ribGeo = new THREE.TorusGeometry(4.5, 0.08, 6, 28, Math.PI);
  const retroStripGeo = new THREE.TorusGeometry(4.41, 0.032, 6, 28, Math.PI);
  for (let i = 0; i < 5; i++) {
    const z = -2.0 - i * 4.1;
    const rib = new THREE.Mesh(ribGeo, retroChromeMat);
    rib.position.set(0, 0.0, z);
    retroG.add(rib);

    const pinkStrip = new THREE.Mesh(
      retroStripGeo,
      i % 2 === 0 ? retroPinkMat : retroGoldMat
    );
    pinkStrip.position.set(0, 0.0, z + 0.06);
    retroG.add(pinkStrip);
  }
  const dinerBandGeo = new THREE.BoxGeometry(0.06, 0.07, 22);
  for (const side of [-1, 1]) {
    const bandA = new THREE.Mesh(dinerBandGeo, retroPinkMat);
    bandA.position.set(side * 4.42, 1.55, -10.5);
    retroG.add(bandA);
    const bandB = new THREE.Mesh(dinerBandGeo, retroGoldMat);
    bandB.position.set(side * 4.42, 1.82, -10.5);
    retroG.add(bandB);
  }
  group.add(retroG);

  // ------------------------------------------------------------------
  // 3. SUNSET ROOFTOP — Open sunset sky, city skyline & festoon string lights!
  // ------------------------------------------------------------------
  const roofG = themeGroups.rooftop;
  const roofSky = new THREE.Mesh(backdropGeo, new THREE.MeshBasicMaterial({ map: backdropTextures.rooftop }));
  roofSky.position.set(0, 4.8, -23.5);
  roofG.add(roofSky);

  const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 3.6, 8);
  const bulbGeo = new THREE.SphereGeometry(0.055, 8, 6);
  const cableMat = new THREE.LineBasicMaterial({ color: '#1e1b2e' });

  for (let z = -1.5; z >= -18.5; z -= 4.2) {
    // Left & right rooftop light poles
    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(postGeo, darkPostMat);
      pole.position.set(side * 4.25, 1.75, z);
      roofG.add(pole);
    }
    // Draped overhead warm string-light wire + bulbs
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const x = THREE.MathUtils.lerp(-4.25, 4.25, t);
      const sag = Math.sin(t * Math.PI) * 0.55;
      const y = 3.55 - sag;
      pts.push(new THREE.Vector3(x, y, z));
      if (k > 0 && k < 8) {
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(x, y - 0.05, z);
        roofG.add(bulb);
      }
    }
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat);
    roofG.add(wire);
  }
  const parapetGeo = new THREE.BoxGeometry(0.32, 0.85, 24);
  const parapetMat = new THREE.MeshStandardMaterial({ color: '#2a1f33', roughness: 0.85 });
  const parapetStripGeo = new THREE.BoxGeometry(0.05, 0.04, 24);
  const parapetGlowMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(parapetGeo, parapetMat);
    wall.position.set(side * 4.65, 0.36, -10.5);
    roofG.add(wall);
    const edge = new THREE.Mesh(parapetStripGeo, parapetGlowMat);
    edge.position.set(side * 4.47, 0.78, -10.5);
    roofG.add(edge);
  }
  group.add(roofG);

  // ------------------------------------------------------------------
  // 4. ICE GLACIER — Aurora sky, crystal spires & gentle falling snow!
  // ------------------------------------------------------------------
  const glacG = themeGroups.glacier;
  const glacSky = new THREE.Mesh(backdropGeo, new THREE.MeshBasicMaterial({ map: backdropTextures.glacier }));
  glacSky.position.set(0, 4.8, -23.5);
  glacG.add(glacSky);

  const crystalGeo = new THREE.ConeGeometry(0.45, 2.4, 5);
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -2.2 - Math.floor(i / 2) * 4.8;
    const spire = new THREE.Mesh(crystalGeo, iceMat);
    const scaleH = 0.8 + (i % 3) * 0.45;
    spire.scale.set(0.85, scaleH, 0.85);
    spire.position.set(side * (4.15 + (i % 2) * 0.35), 1.05 * scaleH - 0.1, z);
    spire.rotation.z = side * 0.14;
    glacG.add(spire);
  }

  // Lightweight falling snow (single THREE.Points draw call!)
  const snowCount = 140;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 9.5;
    snowPos[i * 3 + 1] = Math.random() * 5.2;
    snowPos[i * 3 + 2] = 1.5 - Math.random() * 22.0;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({ color: '#e0f2fe', size: 0.08, transparent: true, opacity: 0.82 });
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  glacG.add(snowPoints);
  const bankGeo = new THREE.BoxGeometry(0.9, 0.32, 23);
  const snowBankMat = new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.75, metalness: 0.05 });
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(bankGeo, snowBankMat);
    bank.position.set(side * 4.5, 0.05, -10.5);
    glacG.add(bank);
  }
  const iceArchGeo = new THREE.TorusGeometry(4.55, 0.045, 6, 28, Math.PI);
  const iceArchMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.55 });
  for (let i = 0; i < 4; i++) {
    const iceArch = new THREE.Mesh(iceArchGeo, iceArchMat);
    iceArch.position.set(0, 0, -3.2 - i * 5.2);
    glacG.add(iceArch);
  }
  group.add(glacG);

  let activeTheme: AlleyThemeId = 'neon';

  const setVisibility = (id: AlleyThemeId) => {
    activeTheme = id;
    (Object.keys(themeGroups) as AlleyThemeId[]).forEach((k) => {
      themeGroups[k].visible = k === id;
    });
  };
  setVisibility('neon');

  return {
    group,
    applyTheme(themeId) {
      setVisibility(themeId);
      if (themeId === 'retro80s') {
        return {
          floorMap: floorMaps.retro80s,
          floorRoughness: 0.38,
          laneColorTint: '#ffe8cc',
          pinSpotColor: '#f472b6',
          pinTint: '#fff7ed',
          hoodColor: '#2d1230',
          gutterColor: '#2a162e',
          bleacherColor: '#2c1428',
          trimColor: '#ec4899',
          neighborLaneColor: '#5c3a28',
          neighborStripColor: '#db2777',
        };
      }
      if (themeId === 'rooftop') {
        return {
          floorMap: floorMaps.rooftop,
          floorRoughness: 0.82,
          laneColorTint: '#ffdfb8',
          pinSpotColor: '#fb923c',
          pinTint: '#fff1e6',
          hoodColor: '#1f1629',
          gutterColor: '#241b2c',
          bleacherColor: '#271e30',
          trimColor: '#fb923c',
          neighborLaneColor: '#4c3528',
          neighborStripColor: '#ea580c',
        };
      }
      if (themeId === 'glacier') {
        return {
          floorMap: floorMaps.glacier,
          floorRoughness: 0.24,
          laneColorTint: '#bce8ff',
          pinSpotColor: '#38bdf8',
          pinTint: '#e0f2fe',
          hoodColor: '#0c2d48',
          gutterColor: '#0f2940',
          bleacherColor: '#102a43',
          trimColor: '#38bdf8',
          neighborLaneColor: '#264d6b',
          neighborStripColor: '#34d399',
        };
      }
      return {
        floorMap: floorMaps.neon,
        floorRoughness: 0.62,
        laneColorTint: '#ffffff',
        pinSpotColor: '#38bdf8',
        pinTint: '#f8fafc',
        hoodColor: '#111827',
        gutterColor: '#1e293b',
        bleacherColor: '#1b2434',
        trimColor: '#06b6d4',
        neighborLaneColor: '#453221',
        neighborStripColor: '#1e3a5f',
      };
    },
    update(timeSec, dt) {
      if (activeTheme === 'glacier') {
        const attr = snowGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < snowCount; i++) {
          let y = attr.getY(i) - dt * 0.65;
          let x = attr.getX(i) + Math.sin(timeSec * 0.8 + i) * dt * 0.14;
          if (y < 0.0) {
            y = 5.2;
            x = (Math.random() - 0.5) * 9.5;
          }
          attr.setXYZ(i, x, y, attr.getZ(i));
        }
        attr.needsUpdate = true;
      } else if (activeTheme === 'neon') {
        // Subtle cyber pulse on perspective arches
        const pulse = 0.72 + Math.sin(timeSec * 2.2) * 0.25;
        archMatNeonCyan.color.setRGB(0.13 * pulse, 0.83 * pulse, 0.93 * pulse);
      }
    },
    dispose() {
      Object.values(floorMaps).forEach((t) => t.dispose());
      Object.values(backdropTextures).forEach((t) => t.dispose());
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
          geos.add(obj.geometry);
          if (Array.isArray(obj.material)) obj.material.forEach((m) => mats.add(m));
          else mats.add(obj.material);
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}