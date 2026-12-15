import maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import type { Landmark3D, LandmarkModelType, LatLng, SluiceGate, TravelModeId } from '@/types/domain';
import { createHcmc3DTileManager } from '@/map/hcmc3dTiles';
import { createBotanicalTreeAssets } from '@/map/foliage';

const ORIGIN_LNG_LAT: [number, number] = [106.0, 10.2];
const UP = new THREE.Vector3(0, 1, 0);

function stdMat(
  color: number,
  roughness = 0.65,
  metalness = 0.1,
  extra: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function basicMat(
  color: number,
  extra: THREE.MeshBasicMaterialParameters = {},
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, ...extra });
}

function place(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function strut(
  a: THREE.Vector3,
  b: THREE.Vector3,
  rTop: number,
  rBot: number,
  mat: THREE.Material,
  seg = 6,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg), mat);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, dir.normalize());
  return m;
}

function disposeObject3D(root: THREE.Object3D): void {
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
}

function createShark3D(): { root: THREE.Group; tail: THREE.Group; wake: THREE.Mesh } {
  const root = new THREE.Group();
  const bodyMat = stdMat(0x1a73e8, 0.35, 0.15, { emissive: 0x0b57d0, emissiveIntensity: 0.25 });
  const bellyMat = stdMat(0xf8fafc, 0.45, 0.05);
  const finMat = stdMat(0x1557b0, 0.4, 0.15);
  const eyeMat = stdMat(0x0f172a, 0.15, 0.1);
  const glintMat = basicMat(0xffffff);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), bodyMat);
  body.scale.set(0.85, 0.88, 2.35);
  root.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), bellyMat);
  belly.scale.set(0.76, 0.62, 1.95);
  belly.position.set(0, -0.11, 0.06);
  root.add(belly);

  const dShape = new THREE.Shape();
  dShape.moveTo(0.24, 0);
  dShape.quadraticCurveTo(-0.02, 0.48, -0.32, 0.52);
  dShape.quadraticCurveTo(-0.18, 0.22, -0.22, 0);
  dShape.closePath();
  const dGeo = new THREE.ExtrudeGeometry(dShape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  dGeo.translate(0, 0, -0.035);
  root.add(place(dGeo, finMat, 0, 0.25, 0.04, 0, -Math.PI / 2, 0));

  for (const s of [-1, 1] as const) {
    const pShape = new THREE.Shape();
    if (s === 1) {
      pShape.moveTo(0, 0.16);
      pShape.lineTo(0.58, -0.18);
      pShape.lineTo(0.14, -0.22);
      pShape.lineTo(0, -0.10);
    } else {
      pShape.moveTo(0, 0.16);
      pShape.lineTo(0, -0.10);
      pShape.lineTo(-0.14, -0.22);
      pShape.lineTo(-0.58, -0.18);
    }
    pShape.closePath();
    const pGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.05, bevelEnabled: false });
    pGeo.translate(0, 0, -0.025);
    root.add(place(pGeo, finMat, s * 0.24, -0.08, 0.18, Math.PI / 2, 0, -s * 0.18));

    root.add(place(new THREE.SphereGeometry(0.068, 10, 8), eyeMat, s * 0.24, 0.08, 0.58));
    root.add(place(new THREE.SphereGeometry(0.024, 6, 6), glintMat, s * 0.285, 0.105, 0.62));
  }

  const wakeMat = basicMat(0x8ab4f8, { transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const wake = place(new THREE.RingGeometry(0.75, 1.08, 24), wakeMat, 0, -0.22, 0, -Math.PI / 2, 0, 0);
  root.add(wake);

  const tail = new THREE.Group();
  tail.position.set(0, 0, -0.68);
  tail.add(place(new THREE.ConeGeometry(0.22, 0.65, 10), bodyMat, 0, 0, -0.26, -Math.PI / 2, 0, 0));

  const cShape = new THREE.Shape();
  cShape.moveTo(0.05, 0.06);
  cShape.quadraticCurveTo(-0.22, 0.38, -0.46, 0.46);
  cShape.quadraticCurveTo(-0.26, 0.14, -0.22, 0.02);
  cShape.quadraticCurveTo(-0.26, -0.14, -0.38, -0.32);
  cShape.quadraticCurveTo(-0.14, -0.22, 0.05, -0.06);
  cShape.closePath();
  const cGeo = new THREE.ExtrudeGeometry(cShape, { depth: 0.05, bevelEnabled: false });
  cGeo.translate(0, 0, -0.025);
  tail.add(place(cGeo, finMat, 0, 0, -0.50, 0, -Math.PI / 2, 0));

  root.add(tail);
  return { root, tail, wake };
}

function createBoat3D(): {
  root: THREE.Group;
  hullGroup: THREE.Group;
  oar: THREE.Group;
  wake: THREE.Mesh;
} {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const hullWoodMat = stdMat(0x9a3412, 0.55, 0.08, { emissive: 0x431407, emissiveIntensity: 0.22 });
  const rimWoodMat = stdMat(0x7c2d12, 0.5, 0.1);
  const deckWoodMat = stdMat(0xf59e0b, 0.6, 0.05, { emissive: 0x78350f, emissiveIntensity: 0.18 });
  const seatMat = stdMat(0xb45309, 0.55, 0.05);
  const bowAccentMat = stdMat(0xdc2626, 0.4, 0.1, { emissive: 0x7f1d1d, emissiveIntensity: 0.2 });
  const hatMat = stdMat(0xfef3c7, 0.55, 0.05, { emissive: 0x92400e, emissiveIntensity: 0.12 });
  const shirtMat = stdMat(0x0284c7, 0.5, 0.08, { emissive: 0x0c4a6e, emissiveIntensity: 0.2 });
  const oarMat = stdMat(0xd97706, 0.5, 0.05);

  // Classic pointed Mekong wooden sampan (xuồng ba lá) facing +Z
  const outerShape = new THREE.Shape();
  outerShape.moveTo(0, 1.18);
  outerShape.quadraticCurveTo(0.46, 0.52, 0.42, 0);
  outerShape.quadraticCurveTo(0.44, -0.56, 0, -1.12);
  outerShape.quadraticCurveTo(-0.44, -0.56, -0.42, 0);
  outerShape.quadraticCurveTo(-0.46, 0.52, 0, 1.18);

  const hullGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  hullGeo.rotateX(Math.PI / 2);
  hullGroup.add(place(hullGeo, hullWoodMat, 0, 0.18, 0));

  // Lighter interior floor plank recessed slightly below gunwale
  const innerShape = new THREE.Shape();
  innerShape.moveTo(0, 0.94);
  innerShape.quadraticCurveTo(0.32, 0.42, 0.3, 0);
  innerShape.quadraticCurveTo(0.32, -0.46, 0, -0.88);
  innerShape.quadraticCurveTo(-0.32, -0.46, -0.3, 0);
  innerShape.quadraticCurveTo(-0.32, 0.42, 0, 0.94);
  const innerGeo = new THREE.ExtrudeGeometry(innerShape, { depth: 0.08, bevelEnabled: false });
  innerGeo.rotateX(Math.PI / 2);
  hullGroup.add(place(innerGeo, deckWoodMat, 0, 0.22, 0));

  // Red painted bow tip & wooden cross-benches (thwarts)
  hullGroup.add(place(new THREE.ConeGeometry(0.14, 0.36, 8), bowAccentMat, 0, 0.24, 1.06, Math.PI / 2 - 0.18, 0, 0));
  for (const bz of [-0.45, 0.05, 0.52]) {
    const bw = bz === 0.05 ? 0.72 : 0.62;
    hullGroup.add(place(new THREE.BoxGeometry(bw, 0.07, 0.16), seatMat, 0, 0.25, bz));
  }
  // Gunwale rails
  for (const s of [-1, 1] as const) {
    hullGroup.add(place(new THREE.BoxGeometry(0.06, 0.09, 1.25), rimWoodMat, s * 0.41, 0.26, 0.02));
  }

  // Rower with traditional Vietnamese nón lá (conical leaf hat)
  hullGroup.add(place(new THREE.CylinderGeometry(0.13, 0.17, 0.32, 10), shirtMat, 0, 0.42, -0.36));
  hullGroup.add(place(new THREE.ConeGeometry(0.28, 0.18, 16), hatMat, 0, 0.68, -0.36));

  // Animated wooden oar on the starboard side
  const oar = new THREE.Group();
  oar.position.set(0.38, 0.34, -0.18);
  oar.add(place(new THREE.CylinderGeometry(0.025, 0.03, 1.15, 6), oarMat, 0.24, -0.12, 0, 0, 0, -1.05));
  oar.add(place(new THREE.BoxGeometry(0.16, 0.03, 0.36), bowAccentMat, 0.68, -0.36, 0, 0, 0, -1.05));
  hullGroup.add(oar);

  const wakeMat = basicMat(0xbae6fd, { transparent: true, opacity: 0.58, side: THREE.DoubleSide });
  const wake = place(new THREE.RingGeometry(0.86, 1.22, 24), wakeMat, 0, -0.18, 0, -Math.PI / 2, 0, 0);
  root.add(wake);

  return { root, hullGroup, oar, wake };
}

interface GateNode {
  root: THREE.Group;
  gate: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  gateOpenY: number;
  gateClosedY: number;
}

function createRedWhiteStripeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, size, size);

  const stripeW = 36;
  for (let offset = -size * 2; offset < size * 2; offset += stripeW * 2) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + stripeW, 0);
    ctx.lineTo(offset + stripeW + size, size);
    ctx.lineTo(offset + size, size);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.8, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSluiceGate3D(stripeTex: THREE.CanvasTexture): GateNode {
  const root = new THREE.Group();
  const redTowerMat = stdMat(0xef4444, 0.36, 0.14, { emissive: 0xb91c1c, emissiveIntensity: 0.35 });
  const deepRedMat = stdMat(0xdc2626, 0.42, 0.18, { emissive: 0x991b1b, emissiveIntensity: 0.25 });
  const stripeMat = stdMat(0xffffff, 0.32, 0.12, {
    map: stripeTex,
    emissive: 0x5c1818,
    emissiveIntensity: 0.28,
    side: THREE.DoubleSide,
  });
  const trimWhiteMat = stdMat(0xffffff, 0.3, 0.08, { emissive: 0x475569, emissiveIntensity: 0.15 });
  const glassMat = stdMat(0x38bdf8, 0.15, 0.65, { emissive: 0x0284c7, emissiveIntensity: 0.45 });

  // Broad, high-visibility red-and-white striped barrier apron across the river
  root.add(place(new THREE.BoxGeometry(26, 0.55, 10.4), stripeMat, 0, 0.28, 0));
  for (const az of [-5.35, 5.35]) {
    root.add(place(new THREE.BoxGeometry(26.4, 0.72, 0.75), deepRedMat, 0, 0.38, az));
  }

  // Chunky twin bright-red sluice piers wrapped with bold red-and-white diagonal stripe bands
  for (const s of [-1, 1] as const) {
    const px = s * 9.2;
    root.add(place(new THREE.BoxGeometry(3.8, 10.6, 6.8), redTowerMat, px, 5.3, 0));
    root.add(place(new THREE.CylinderGeometry(1.85, 1.85, 10.6, 12), redTowerMat, px, 5.3, 3.4));
    root.add(place(new THREE.CylinderGeometry(1.85, 1.85, 10.6, 12), redTowerMat, px, 5.3, -3.4));
    root.add(place(new THREE.BoxGeometry(4.2, 2.3, 7.2), stripeMat, px, 2.4, 0));
    root.add(place(new THREE.BoxGeometry(4.2, 2.1, 7.2), stripeMat, px, 7.5, 0));
    root.add(place(new THREE.BoxGeometry(4.5, 0.85, 7.5), trimWhiteMat, px, 10.8, 0));
  }

  // Oversized red-and-white striped overhead gantry beam
  root.add(place(new THREE.BoxGeometry(23.6, 2.7, 4.8), stripeMat, 0, 9.8, 0));
  for (const rz of [-2.45, 2.45]) {
    root.add(place(new THREE.BoxGeometry(23.9, 0.55, 0.36), deepRedMat, 0, 11.3, rz));
  }

  // Control cabin in bold red with crisp white roof trim
  root.add(place(new THREE.BoxGeometry(5.8, 2.9, 3.8), redTowerMat, 0, 12.4, 0));
  root.add(place(new THREE.BoxGeometry(5.95, 1.05, 3.95), glassMat, 0, 12.65, 0));
  root.add(place(new THREE.BoxGeometry(6.5, 0.5, 4.4), trimWhiteMat, 0, 14.0, 0));

  // Pulsing bright red warning beacons on top of both piers and cabin
  const beaconMat = stdMat(0xff2d20, 0.16, 0.1, { emissive: 0xff2d20, emissiveIntensity: 1.3 });
  for (const bx of [-9.2, 0, 9.2]) {
    const by = bx === 0 ? 15.3 : 12.1;
    root.add(place(new THREE.SphereGeometry(1.2, 14, 12), beaconMat, bx, by, 0));
  }

  // Massive movable floodgate leaf with bold diagonal red-and-white stripes and bright red bars
  const gate = new THREE.Group();
  gate.add(place(new THREE.BoxGeometry(16.2, 6.2, 1.35), stripeMat, 0, 3.1, 0));
  gate.add(place(new THREE.BoxGeometry(16.4, 0.85, 1.55), deepRedMat, 0, 0.42, 0));
  for (const ry of [2.1, 4.1, 5.95]) {
    gate.add(place(new THREE.BoxGeometry(16.4, 0.44, 1.6), deepRedMat, 0, ry, 0));
  }
  gate.position.y = 4.2;
  root.add(gate);

  return { root, gate, beaconMat, gateClosedY: 0.25, gateOpenY: 4.2 };
}

interface LandmarkNode {
  root: THREE.Group;
  baseScale: number;
  boats?: Array<{ group: THREE.Group; phase: number }>;
}

function createLandmark3D(type: LandmarkModelType, baseScale: number): LandmarkNode {
  const root = new THREE.Group();

  if (type === 'landmark81') {
    const glass = stdMat(0x38bdf8, 0.18, 0.65, { emissive: 0x0c4a6e, emissiveIntensity: 0.45 });
    const glow = basicMat(0xbae6fd);
    const crown = basicMat(0x7dd3fc);
    const grid = [
      [10, 15, 19, 14, 9],
      [16, 24, 30, 23, 15],
      [20, 31, 36, 28, 18],
      [14, 25, 29, 22, 13],
      [8, 13, 17, 12, 8],
    ];
    const step = 1.45;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const h = grid[r]![c]!;
        const x = (c - 2) * step;
        const z = (r - 2) * step;
        root.add(place(new THREE.BoxGeometry(1.38, h, 1.38), glass, x, h / 2, z));
        root.add(place(new THREE.BoxGeometry(1.42, 0.24, 1.42), glow, x, h - 0.12, z));
      }
    }
    root.add(place(new THREE.CylinderGeometry(0.06, 0.26, 10, 8), stdMat(0xe2e8f0, 0.3, 0.7), 0, 41, 0));
    root.add(place(new THREE.SphereGeometry(0.4, 10, 8), crown, 0, 46.2, 0));
    return { root, baseScale };
  }

  if (type === 'bitexco') {
    const glass = stdMat(0x0284c7, 0.15, 0.72, { emissive: 0x0c4a6e, emissiveIntensity: 0.4 });
    const ribMat = basicMat(0xbae6fd);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 3.25, 24, 18), glass);
    tower.scale.set(1.0, 1.0, 0.62);
    tower.position.y = 12;
    root.add(tower);

    for (const y of [6, 11, 16, 21]) {
      const r = 3.25 - (y / 24) * 1.7 + 0.05;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.24, 18), ribMat);
      band.scale.set(1.0, 1.0, 0.62);
      band.position.y = y;
      root.add(band);
    }
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.8, 18), glass);
    cap.scale.set(1.0, 1.0, 0.62);
    cap.position.y = 25.4;
    root.add(cap);

    root.add(strut(new THREE.Vector3(1.2, 17.6, 0), new THREE.Vector3(3.4, 18.4, 0), 0.28, 0.42, stdMat(0x64748b, 0.5, 0.5)));
    root.add(place(new THREE.CylinderGeometry(2.2, 2.0, 0.32, 24), stdMat(0xe2e8f0, 0.4, 0.3), 3.6, 18.55, 0));
    root.add(place(new THREE.CylinderGeometry(1.8, 1.8, 0.08, 24), stdMat(0x334155, 0.8, 0.1), 3.6, 18.74, 0));
    root.add(place(new THREE.RingGeometry(1.45, 1.72, 24), basicMat(0x38bdf8, { side: THREE.DoubleSide }), 3.6, 18.8, 0, -Math.PI / 2, 0, 0));
    return { root, baseScale };
  }

  // Helper to build a continuous sloped bridge ramp connecting riverbank intersections (y=0.4m) to main deck
  const addApproachRamp = (
    xStart: number,
    yStart: number,
    xEnd: number,
    yEnd: number,
    width: number,
    deckMat: THREE.Material,
    railMat: THREE.Material,
    pierMat: THREE.Material,
    pierStep: number,
  ) => {
    const dx = xEnd - xStart;
    const dy = yEnd - yStart;
    const segLen = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const mx = (xStart + xEnd) * 0.5;
    const my = (yStart + yEnd) * 0.5;
    root.add(place(new THREE.BoxGeometry(segLen + 2, 2.2, width), deckMat, mx, my, 0, 0, 0, angle));
    for (const rz of [-width * 0.48, width * 0.48]) {
      root.add(place(new THREE.BoxGeometry(segLen + 2, 1.4, 0.7), railMat, mx, my + 1.5, rz, 0, 0, angle));
    }
    const span = Math.abs(dx);
    const count = Math.max(1, Math.floor(span / pierStep));
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const px = xStart + dx * t;
      const py = yStart + dy * t;
      if (py < 2.2) continue;
      root.add(place(new THREE.BoxGeometry(3.2, py, width * 0.72), pierMat, px, py * 0.5, 0));
    }
  };

  if (type === 'caubason') {
    // Real-world 1:1 meter geometry (total 1,020m from Tôn Đức Thắng Q1 to Trần Bạch Đằng Thủ Thiêm)
    const deckMat = stdMat(0x475569, 0.65, 0.12);
    const stripeMat = basicMat(0xfef08a);
    const railMat = stdMat(0xffffff, 0.35, 0.1);
    const pylonMat = stdMat(0xffffff, 0.28, 0.12, { emissive: 0x334155, emissiveIntensity: 0.12 });
    const pierMat = stdMat(0xe2e8f0, 0.6, 0.08);
    const cableMat = basicMat(0xf8fafc);

    const deckY = 24;
    const width = 20;
    // Main river span (-240m to +240m)
    root.add(place(new THREE.BoxGeometry(482, 2.4, width), deckMat, 0, deckY, 0));
    root.add(place(new THREE.BoxGeometry(480, 0.25, 0.9), stripeMat, 0, deckY + 1.25, 0));
    for (const rz of [-width * 0.48, width * 0.48]) {
      root.add(place(new THREE.BoxGeometry(482, 1.5, 0.7), railMat, 0, deckY + 1.6, rz));
    }
    // Sloped approach ramps smoothly connecting down to both riverbank intersections
    addApproachRamp(-510, 0.4, -240, deckY, width, deckMat, railMat, pierMat, 54);
    addApproachRamp(240, deckY, 510, 0.4, width, deckMat, railMat, pierMat, 54);

    for (const px of [-240, 240]) {
      root.add(place(new THREE.BoxGeometry(5.5, deckY, width * 0.8), pierMat, px, deckY * 0.5, 0));
    }

    // Iconic 113m slanted white A-frame pylon leaning toward Thủ Thiêm (+X)
    const pylonBaseX = -58;
    const apex = new THREE.Vector3(14, 113, 0);
    for (const z of [-12, 12]) {
      root.add(strut(new THREE.Vector3(pylonBaseX, 0, z), apex, 2.6, 4.8, pylonMat, 8));
    }
    root.add(place(new THREE.BoxGeometry(6.5, 4.5, 24), pylonMat, pylonBaseX + 12, deckY - 2, 0));

    // Stay-cable fans
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const top = new THREE.Vector3(-4 + t * 16, 76 + t * 33, 0);
      const dx = 28 + i * 24;
      for (const z of [-9.2, 9.2]) {
        root.add(strut(top, new THREE.Vector3(dx, deckY + 1.2, z), 0.35, 0.35, cableMat, 4));
      }
    }
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const top = new THREE.Vector3(-4 + t * 15, 78 + t * 31, 0);
      const dx = -86 - i * 22;
      for (const z of [-9.2, 9.2]) {
        root.add(strut(top, new THREE.Vector3(dx, deckY + 1.2, z), 0.35, 0.35, cableMat, 4));
      }
    }
    return { root, baseScale };
  }

  if (type === 'caucantho' || type === 'caumythuan') {
    // Real-world 1:1 meter geometry with full bank-to-bank approach viaducts
    const isCanTho = type === 'caucantho';
    const mainHalf = isCanTho ? 520 : 340;
    const totalHalf = isCanTho ? 1300 : 750;
    const deckY = isCanTho ? 42 : 38;
    const width = isCanTho ? 24 : 22;
    const pylonX = isCanTho ? 275 : 175;
    const pylonH = isCanTho ? 175 : 124;

    const deckMat = stdMat(0x475569, 0.65, 0.12);
    const stripeMat = basicMat(0xfef08a);
    const railMat = stdMat(0xffffff, 0.35, 0.1);
    const pylonMat = stdMat(0xffffff, 0.32, 0.1);
    const pierMat = stdMat(0xe2e8f0, 0.6, 0.08);
    const redMat = stdMat(0xef4444, 0.4, 0.1);
    const cableMat = basicMat(0xf8fafc);

    root.add(place(new THREE.BoxGeometry(mainHalf * 2 + 4, 2.8, width), deckMat, 0, deckY, 0));
    root.add(place(new THREE.BoxGeometry(mainHalf * 2, 0.25, 1.0), stripeMat, 0, deckY + 1.45, 0));
    for (const rz of [-width * 0.48, width * 0.48]) {
      root.add(place(new THREE.BoxGeometry(mainHalf * 2 + 4, 1.6, 0.8), railMat, 0, deckY + 1.8, rz));
    }

    addApproachRamp(-totalHalf, 0.4, -mainHalf, deckY, width, deckMat, railMat, pierMat, isCanTho ? 95 : 70);
    addApproachRamp(mainHalf, deckY, totalHalf, 0.4, width, deckMat, railMat, pierMat, isCanTho ? 95 : 70);

    for (const sx of [-1, 1] as const) {
      const px = sx * pylonX;
      if (isCanTho) {
        const topPt = new THREE.Vector3(px, pylonH, 0);
        for (const z of [-15, 15]) {
          root.add(strut(new THREE.Vector3(px, 0, z), topPt, 2.8, 5.2, pylonMat, 8));
        }
        root.add(place(new THREE.BoxGeometry(7, 5, 28), pylonMat, px, deckY - 3, 0));
        root.add(place(new THREE.BoxGeometry(7, 10, 9), redMat, px, pylonH - 14, 0));
        root.add(place(new THREE.BoxGeometry(7, 9, 16), redMat, px, pylonH - 42, 0));
      } else {
        for (const z of [-13, 13]) {
          root.add(place(new THREE.BoxGeometry(6.5, pylonH, 6.0), pylonMat, px, pylonH * 0.5, z));
        }
        root.add(place(new THREE.BoxGeometry(6, 5.5, 26), pylonMat, px, deckY - 3, 0));
        root.add(place(new THREE.BoxGeometry(6, 6.5, 26), pylonMat, px, pylonH - 16, 0));
      }
      for (const dir of [-1, 1] as const) {
        const cabCount = isCanTho ? 8 : 6;
        const cabStep = isCanTho ? 30 : 25;
        for (let i = 1; i <= cabCount; i++) {
          const anchorY = pylonH - 10 - (cabCount - i) * (isCanTho ? 8.5 : 7.5);
          const deckX = px + dir * (18 + i * cabStep);
          for (const z of [-width * 0.44, width * 0.44]) {
            const topZ = isCanTho ? z * 0.15 : z * 1.05;
            root.add(strut(new THREE.Vector3(px, anchorY, topZ), new THREE.Vector3(deckX, deckY + 1.4, z), 0.4, 0.4, cableMat, 4));
          }
        }
      }
    }
    return { root, baseScale };
  }

  // chonoi (Floating market)
  const hullMat = stdMat(0x7c2d12, 0.8, 0.05);
  const poleMat = stdMat(0xd97706, 0.8, 0.05);
  const canopyColors = [0x1a73e8, 0xd93025, 0xf9ab00, 0x188038, 0xe37400];
  const fruitColors = [0x22c55e, 0xf97316, 0xfacc15, 0xef4444];
  const layout = [
    { x: 0, z: 0, ry: 0.25 },
    { x: 3.4, z: 1.6, ry: -0.6 },
    { x: -3.2, z: 1.4, ry: 0.85 },
    { x: 2.3, z: -2.9, ry: 2.3 },
    { x: -2.6, z: -2.6, ry: -2.1 },
  ];
  const boats: Array<{ group: THREE.Group; phase: number }> = [];
  layout.forEach((cfg, idx) => {
    const boat = new THREE.Group();
    boat.position.set(cfg.x, 0, cfg.z);
    boat.rotation.y = cfg.ry;

    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8), hullMat);
    hull.scale.set(0.85, 0.42, 2.4);
    hull.position.y = 0.08;
    boat.add(hull);

    const canopyMat = stdMat(canopyColors[idx % canopyColors.length]!, 0.7, 0.05, { side: THREE.DoubleSide });
    const canopyGeo = new THREE.CylinderGeometry(0.66, 0.66, 1.65, 10, 1, true, -Math.PI / 2, Math.PI);
    boat.add(place(canopyGeo, canopyMat, 0, 0.36, -0.25, -Math.PI / 2, 0, 0));

    for (let f = 0; f < 4; f++) {
      const fMat = stdMat(fruitColors[(idx + f) % fruitColors.length]!, 0.55, 0.05);
      boat.add(place(new THREE.SphereGeometry(0.22, 8, 6), fMat, (f - 1.5) * 0.2, 0.46, 0.95 + (f % 2) * 0.22));
    }

    boat.add(place(new THREE.CylinderGeometry(0.03, 0.045, 3.0, 6), poleMat, 0, 1.55, 1.65, 0.22, 0, 0));
    const hangMat = stdMat(fruitColors[idx % fruitColors.length]!, 0.5, 0.05);
    boat.add(place(new THREE.SphereGeometry(0.2, 8, 6), hangMat, 0, 2.75, 1.98));

    root.add(boat);
    boats.push({ group: boat, phase: idx * 1.25 });
  });
  return { root, baseScale, boats };
}

interface ChotNode {
  root: THREE.Group;
  floatGroup: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
}

function createChot3D(phase: number): ChotNode {
  const root = new THREE.Group();
  const ringMat = basicMat(0xd93025, { transparent: true, opacity: 0.75, side: THREE.DoubleSide });
  const ring = place(new THREE.RingGeometry(1.15, 1.7, 32), ringMat, 0, 0.08, 0, -Math.PI / 2, 0, 0);
  root.add(ring);

  const floatGroup = new THREE.Group();
  floatGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(0xd93025, 0.3, 0.1)));
  floatGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), stdMat(0xf8fafc, 0.35, 0.05)));
  floatGroup.add(place(new THREE.CylinderGeometry(0.04, 0.06, 1.05, 8), stdMat(0x1e293b, 0.4, 0.2), 0, 0.95, 0));
  floatGroup.add(place(new THREE.SphereGeometry(0.12, 8, 6), basicMat(0xf9ab00), 0, 1.52, 0));
  root.add(floatGroup);

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.9, 0.05, -0.5),
    new THREE.Vector3(-1.4, 1.7, -0.25),
    new THREE.Vector3(-0.35, 2.85, 0),
  ]);
  root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.045, 6, false), stdMat(0x0f172a, 0.4, 0.5)));
  root.add(strut(new THREE.Vector3(-0.35, 2.85, 0), new THREE.Vector3(0, 1.45, 0), 0.015, 0.015, basicMat(0xe2e8f0, { transparent: true, opacity: 0.75 }), 4));

  return { root, floatGroup, ring, phase };
}

export interface VegetationPoint {
  readonly lng: number;
  readonly lat: number;
  readonly height: number;
  readonly kind: 'palm' | 'canopy';
  readonly rotY: number;
}

const MAX_VEG_INSTANCES = 1400;

export interface CaMap3DController {
  readonly waterLayer: maplibregl.CustomLayerInterface;
  readonly layer: maplibregl.CustomLayerInterface;
  lngLatToLocal(lng: number, lat: number, alt?: number): THREE.Vector3;
  setShark(lng: number, lat: number, thetaRad: number): void;
  hideShark(): void;
  setVehicleMode(mode: TravelModeId): void;
  setNavActive(active: boolean): void;
  setSluiceClosed(closed: boolean): void;
  setChots(list: readonly LatLng[]): void;
  setVegetation(points: readonly VegetationPoint[]): void;
  setTreesVisible(visible: boolean): void;
  initHcmc3DTiles(manifestUrl: string, onReady?: () => void): void;
  syncViewportTiles(west: number, south: number, east: number, north: number, zoom: number): void;
  isInsideHcmc3D(lng: number, lat: number): boolean;
  setFloodSeason(flood: boolean): void;
  setTheme(isDark: boolean): void;
  dispose(): void;
}

export function createCaMap3D(
  landmarks: readonly Landmark3D[],
  sluiceGates: readonly SluiceGate[],
): CaMap3DController {
  const originMC = maplibregl.MercatorCoordinate.fromLngLat(ORIGIN_LNG_LAT, 0);
  const meterScale = originMC.meterInMercatorCoordinateUnits();
  const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  const localToMercator = new THREE.Matrix4()
    .makeTranslation(originMC.x, originMC.y, originMC.z)
    .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
    .multiply(rotX);

  function lngLatToLocal(lng: number, lat: number, alt = 0): THREE.Vector3 {
    const mc = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], alt);
    return new THREE.Vector3(
      (mc.x - originMC.x) / meterScale,
      (mc.z - originMC.z) / meterScale,
      (mc.y - originMC.y) / meterScale,
    );
  }

  const scene = new THREE.Scene();
  const waterScene = new THREE.Scene();
  const camera = new THREE.Camera();
  const projMatrix = new THREE.Matrix4();

  // Bright sunlit cartoon lighting with warm bounce to eliminate muddy shadows
  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xfef3c7, 1.35);
  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.32);
  sunLight.position.set(400, 900, 350);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.58);
  rimLight.position.set(-400, 300, -400);
  scene.add(hemiLight, sunLight, rimLight);

  const landmarkNodes: Array<LandmarkNode & { isBridge: boolean }> = [];
  for (const lm of landmarks) {
    const node = createLandmark3D(lm.type, lm.scale);
    node.root.position.copy(lngLatToLocal(lm.lng, lm.lat, 0));
    node.root.rotation.y = lm.rotY;
    node.root.scale.setScalar(lm.scale);
    scene.add(node.root);
    const isBridge = lm.type === 'caubason' || lm.type === 'caucantho' || lm.type === 'caumythuan';
    landmarkNodes.push({ ...node, isBridge });
  }

  const sluiceStripeTex = createRedWhiteStripeTexture();
  const gateNodes: GateNode[] = [];
  for (const g of sluiceGates) {
    const la = g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length;
    const lo = g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length;
    const node = createSluiceGate3D(sluiceStripeTex);
    node.root.position.copy(lngLatToLocal(lo, la, 0));
    node.root.rotation.y = g.rotY;
    scene.add(node.root);
    gateNodes.push(node);
  }

  const shark = createShark3D();
  shark.root.visible = false;
  scene.add(shark.root);

  const boat = createBoat3D();
  boat.root.visible = false;
  scene.add(boat.root);

  let activeVehicleMode: TravelModeId = 'fish';
  let isNavActive = false;
  let vehicleVisible = false;

  const chotGroup = new THREE.Group();
  scene.add(chotGroup);
  let chotNodes: ChotNode[] = [];

  const vegGroup = new THREE.Group();
  scene.add(vegGroup);

  const treeAssets = createBotanicalTreeAssets();

  const palmTrunks = new THREE.InstancedMesh(treeAssets.palmTrunkGeo, treeAssets.trunkMat, MAX_VEG_INSTANCES);
  const palmCrowns = new THREE.InstancedMesh(treeAssets.palmFrondGeo, treeAssets.palmMat, MAX_VEG_INSTANCES);
  const canopyTrunks = new THREE.InstancedMesh(treeAssets.canopyTrunkGeo, treeAssets.trunkMat, MAX_VEG_INSTANCES);
  const canopyCrowns = new THREE.InstancedMesh(treeAssets.canopyCrownGeo, treeAssets.canopyMat, MAX_VEG_INSTANCES);

  palmTrunks.count = 0;
  palmCrowns.count = 0;
  canopyTrunks.count = 0;
  canopyCrowns.count = 0;
  palmTrunks.frustumCulled = false;
  palmCrowns.frustumCulled = false;
  canopyTrunks.frustumCulled = false;
  canopyCrowns.frustumCulled = false;
  vegGroup.add(palmTrunks, palmCrowns, canopyTrunks, canopyCrowns);

  const vegDummy = new THREE.Object3D();
  const vegColor = new THREE.Color();
  let treesVisible = true;

  let isDarkTheme = false;
  let isFloodSeason = false;

  let renderer: THREE.WebGLRenderer | null = null;
  let mapRef: maplibregl.Map | null = null;
  let isClosed = false;
  let currentGateProgress = 0;

  const hcmcTiles = createHcmc3DTileManager(lngLatToLocal, () => {
    mapRef?.triggerRepaint();
  });
  scene.add(hcmcTiles.group);
  waterScene.add(hcmcTiles.waterGroup);

  const ensureRenderer = (map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) => {
    mapRef = map;
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({
        canvas: map.getCanvas(),
        context: gl,
        antialias: true,
      });
      renderer.autoClear = false;
    }
  };

  // Animated GLSL river water layer rendered BELOW roads, intersections, and bridges
  const waterLayer: maplibregl.CustomLayerInterface = {
    id: 'camap-3d-water',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      ensureRenderer(map, gl);
    },
    render(_gl, matrix) {
      if (!renderer || !mapRef) return;
      const zoom = mapRef.getZoom();
      const showTiles = zoom >= 12.2;
      if (!showTiles) return;
      hcmcTiles.update(performance.now() * 0.001, isDarkTheme, isFloodSeason);
      projMatrix.fromArray(Array.from(matrix)).multiply(localToMercator);
      camera.projectionMatrix.copy(projMatrix);
      renderer.resetState();
      renderer.render(waterScene, camera);
    },
  };

  const layer: maplibregl.CustomLayerInterface = {
    id: 'camap-3d-world',
    type: 'custom',
    renderingMode: '3d',

    onAdd(map, gl) {
      ensureRenderer(map, gl);
    },

    render(_gl, matrix) {
      if (!renderer || !mapRef) return;
      const t = performance.now() * 0.001;
      const zoom = mapRef.getZoom();

      const target = isClosed ? 1 : 0;
      currentGateProgress += (target - currentGateProgress) * 0.12;
      const gateScale = Math.max(6.8, Math.min(68, Math.pow(2, 15.4 - zoom) * 6.0));
      for (const g of gateNodes) {
        g.root.scale.setScalar(gateScale);
        g.gate.position.y = g.gateOpenY + (g.gateClosedY - g.gateOpenY) * currentGateProgress;
        const col = isClosed ? 0xff1e1e : 0xef4444;
        g.beaconMat.color.setHex(col);
        g.beaconMat.emissive.setHex(col);
        g.beaconMat.emissiveIntensity = isClosed ? 0.95 + 0.7 * Math.sin(t * 7) : 0.95 + 0.35 * Math.sin(t * 3.5);
      }

      const lmBoost = zoom < 13.5 ? Math.min(3.4, Math.pow(2, 13.5 - zoom) * 0.95) : 1;
      for (const lm of landmarkNodes) {
        // Keep real-world bridges locked at exact 1:1 scale so they align cleanly with road intersections
        lm.root.scale.setScalar(lm.isBridge ? lm.baseScale : lm.baseScale * lmBoost);
        if (lm.boats) {
          for (const b of lm.boats) {
            b.group.position.y = Math.sin(t * 2.2 + b.phase) * 0.14;
            b.group.rotation.z = Math.sin(t * 1.8 + b.phase) * 0.05;
          }
        }
      }

      if (vehicleVisible) {
        const baseScale = Math.max(5.5, Math.min(140, Math.pow(2, 15.6 - zoom) * 9.0));
        const vehicleScale = isNavActive
          ? Math.max(12.5, Math.min(185, baseScale * 2.1))
          : baseScale;
        if (shark.root.visible) {
          shark.root.scale.setScalar(vehicleScale);
          shark.tail.rotation.y = Math.sin(t * 8.5) * 0.38;
          shark.wake.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
        }
        if (boat.root.visible) {
          boat.root.scale.setScalar(vehicleScale);
          boat.hullGroup.rotation.z = Math.sin(t * 3.2) * 0.06;
          boat.hullGroup.position.y = Math.sin(t * 4.0) * 0.05;
          boat.oar.rotation.y = Math.sin(t * 5.2) * 0.45;
          boat.wake.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
        }
      }

      if (chotNodes.length > 0) {
        const chotScale = Math.max(3.5, Math.min(55, Math.pow(2, 15.0 - zoom) * 4.5));
        for (const c of chotNodes) {
          c.root.scale.setScalar(chotScale);
          c.floatGroup.position.y = Math.sin(t * 3.5 + c.phase) * 0.18;
          c.ring.scale.setScalar(1 + Math.sin(t * 4.2 + c.phase) * 0.18);
        }
      }

      vegGroup.visible = treesVisible && zoom >= 12.8;
      const showTiles = zoom >= 12.2;
      if (showTiles) {
        hcmcTiles.update(t, isDarkTheme, isFloodSeason);
      } else {
        hcmcTiles.setVisible(false);
      }

      projMatrix.fromArray(Array.from(matrix)).multiply(localToMercator);
      camera.projectionMatrix.copy(projMatrix);

      renderer.resetState();
      renderer.render(scene, camera);

      const gateMoving = Math.abs(target - currentGateProgress) > 0.005;
      if (vehicleVisible || chotNodes.length > 0 || gateMoving || zoom >= 12.2) {
        mapRef.triggerRepaint();
      }
    },
  };

  const syncVehicleVisibility = () => {
    const useBoat = activeVehicleMode === 'boat';
    shark.root.visible = vehicleVisible && !useBoat;
    boat.root.visible = vehicleVisible && useBoat;
  };

  return {
    waterLayer,
    layer,
    lngLatToLocal,
    setShark(lng, lat, thetaRad) {
      const pos = lngLatToLocal(lng, lat, 1.5);
      shark.root.position.copy(pos);
      shark.root.rotation.y = thetaRad;
      boat.root.position.copy(pos);
      boat.root.rotation.y = thetaRad;
      vehicleVisible = true;
      syncVehicleVisibility();
      mapRef?.triggerRepaint();
    },
    hideShark() {
      vehicleVisible = false;
      shark.root.visible = false;
      boat.root.visible = false;
      mapRef?.triggerRepaint();
    },
    setVehicleMode(mode) {
      activeVehicleMode = mode;
      syncVehicleVisibility();
      mapRef?.triggerRepaint();
    },
    setNavActive(active) {
      isNavActive = active;
      mapRef?.triggerRepaint();
    },
    setSluiceClosed(closed) {
      isClosed = closed;
      mapRef?.triggerRepaint();
    },
    setChots(list) {
      for (const old of chotNodes) {
        chotGroup.remove(old.root);
        disposeObject3D(old.root);
      }
      chotNodes = list.map((c, idx) => {
        const node = createChot3D(idx * 1.1);
        node.root.position.copy(lngLatToLocal(c.lng, c.lat, 0));
        chotGroup.add(node.root);
        return node;
      });
      mapRef?.triggerRepaint();
    },
    setVegetation(points) {
      let pCount = 0;
      let cCount = 0;
      const palmShades = [0xffffff, 0xe8f5e9, 0xdcedc8, 0xf1f8e9];
      const canopyShades = [0xffffff, 0xe8f5e9, 0xdcedc8, 0xdbead5];

      for (let i = 0; i < points.length; i++) {
        const pt = points[i]!;
        const loc = lngLatToLocal(pt.lng, pt.lat, 0);
        vegDummy.position.set(loc.x, 0, loc.z);
        vegDummy.rotation.set(0, pt.rotY, 0);
        const h = pt.height;
        if (pt.kind === 'palm' && pCount < MAX_VEG_INSTANCES) {
          vegDummy.scale.set(h * 0.56, h, h * 0.56);
          vegDummy.updateMatrix();
          palmTrunks.setMatrixAt(pCount, vegDummy.matrix);
          palmCrowns.setMatrixAt(pCount, vegDummy.matrix);
          vegColor.setHex(palmShades[pCount % palmShades.length]!);
          palmCrowns.setColorAt(pCount, vegColor);
          pCount++;
        } else if (pt.kind === 'canopy' && cCount < MAX_VEG_INSTANCES) {
          const wScale = h * (0.78 + (cCount % 5) * 0.06);
          vegDummy.scale.set(wScale, h, wScale);
          vegDummy.updateMatrix();
          canopyTrunks.setMatrixAt(cCount, vegDummy.matrix);
          canopyCrowns.setMatrixAt(cCount, vegDummy.matrix);
          vegColor.setHex(canopyShades[cCount % canopyShades.length]!);
          canopyCrowns.setColorAt(cCount, vegColor);
          cCount++;
        }
      }

      palmTrunks.count = pCount;
      palmCrowns.count = pCount;
      canopyTrunks.count = cCount;
      canopyCrowns.count = cCount;
      palmTrunks.instanceMatrix.needsUpdate = true;
      palmCrowns.instanceMatrix.needsUpdate = true;
      if (palmCrowns.instanceColor) palmCrowns.instanceColor.needsUpdate = true;
      canopyTrunks.instanceMatrix.needsUpdate = true;
      canopyCrowns.instanceMatrix.needsUpdate = true;
      if (canopyCrowns.instanceColor) canopyCrowns.instanceColor.needsUpdate = true;
      mapRef?.triggerRepaint();
    },
    setTreesVisible(visible) {
      treesVisible = visible;
      vegGroup.visible = visible;
      hcmcTiles.setTreesVisible(visible);
      mapRef?.triggerRepaint();
    },
    initHcmc3DTiles(manifestUrl, onReady) {
      hcmcTiles.loadManifest(manifestUrl, () => {
        onReady?.();
        mapRef?.triggerRepaint();
      });
    },
    syncViewportTiles(west, south, east, north, zoom) {
      hcmcTiles.updateViewport(west, south, east, north, zoom);
      mapRef?.triggerRepaint();
    },
    isInsideHcmc3D(lng, lat) {
      return hcmcTiles.isInsideCoverage(lng, lat);
    },
    setFloodSeason(flood) {
      isFloodSeason = flood;
      mapRef?.triggerRepaint();
    },
    setTheme(isDark) {
      isDarkTheme = isDark;
      hemiLight.intensity = isDark ? 0.68 : 1.35;
      sunLight.intensity = isDark ? 0.72 : 1.32;
      sunLight.color.setHex(isDark ? 0x93c5fd : 0xfffbeb);
      rimLight.intensity = isDark ? 1.1 : 0.58;
      mapRef?.triggerRepaint();
    },
    dispose() {
      sluiceStripeTex.dispose();
      hcmcTiles.dispose();
      treeAssets.dispose();
      disposeObject3D(scene);
      renderer?.dispose();
      renderer = null;
      mapRef = null;
    },
  };
}
