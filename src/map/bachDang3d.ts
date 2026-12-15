import * as THREE from 'three';
import { createBotanicalTreeAssets } from '@/map/foliage';

export interface BachDangBuildingRaw {
  readonly p: ReadonlyArray<[number, number]>;
  readonly h: number;
  readonly c: readonly [number, number, number];
  readonly r: 'g' | 'f';
}

export interface BachDangDataset {
  readonly bbox: readonly [number, number, number, number];
  readonly buildings: readonly BachDangBuildingRaw[];
  readonly water: ReadonlyArray<ReadonlyArray<[number, number]>>;
  readonly trees: ReadonlyArray<readonly [number, number, number, 'p' | 'c']>;
}

export interface BachDang3DScene {
  readonly group: THREE.Group;
  readonly waterGroup: THREE.Group;
  update(timeSec: number, isDark: boolean, floodSeason: boolean): void;
  setVisible(visible: boolean): void;
  setTreesVisible(visible: boolean): void;
  dispose(): void;
}

function createFacadeTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Crisp creamy-white stylized wall base (vibrant cartoon daytime, cozy twilight night)
  ctx.fillStyle = isDark ? '#1e293b' : '#fffdf7';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 8;
  const rowH = 256 / rows;
  const colW = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    ctx.fillStyle = isDark ? '#0f172a' : '#f1ede4';
    ctx.fillRect(0, y, 256, 4);

    for (let c = 0; c < cols; c++) {
      const x = c * colW;
      const seed = (r * 31 + c * 17) % 11;
      if (isDark) {
        if (seed < 5) {
          ctx.fillStyle = seed % 2 === 0 ? '#fef08a' : '#fbbf24';
        } else if (seed === 5 || seed === 6) {
          ctx.fillStyle = '#7dd3fc';
        } else {
          ctx.fillStyle = '#0f172a';
        }
      } else {
        // Cheerful anime sky-turquoise reflective glass windows
        ctx.fillStyle = seed % 3 === 0 ? '#38bdf8' : seed % 3 === 1 ? '#60a5fa' : '#7dd3fc';
      }
      ctx.fillRect(x + 4, y + 7, colW - 8, rowH - 12);

      if (!isDark) {
        // Crisp cartoon glass shine
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fillRect(x + 5, y + 8, (colW - 10) * 0.5, 4);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x + 5, y + 13, (colW - 10) * 0.25, 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createWaterbusMesh(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.1 });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.35,
    metalness: 0.15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.7 });
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 15.5), hullMat);
  hull.position.y = 0.8;
  g.add(hull);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.8, 10.5), yellowMat);
  cabin.position.set(0, 2.2, -0.4);
  g.add(cabin);

  const win = new THREE.Mesh(new THREE.BoxGeometry(3.82, 0.85, 8.6), glassMat);
  win.position.set(0, 2.35, -0.3);
  g.add(win);

  const wake = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 18), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.28, -13);
  g.add(wake);

  return g;
}

const WATER_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WATER_FRAG = `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSunColor;
  uniform float uOpacity;
  varying vec3 vWorldPos;

  float wave(vec2 p, float t) {
    float w1 = sin(p.x * 0.045 + p.y * 0.03 + t * 1.4);
    float w2 = cos(p.x * 0.08 - p.y * 0.065 + t * 1.9);
    float w3 = sin((p.x + p.y) * 0.14 - t * 2.4) * 0.5;
    return (w1 + w2 + w3) * 0.33;
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float h = wave(p, uTime);
    float h2 = wave(p * 1.7 + vec2(32.0, -19.0), uTime * 0.85);
    float blend = clamp(0.5 + h * 0.35 + h2 * 0.2, 0.0, 1.0);
    vec3 col = mix(uDeepColor, uShallowColor, blend);

    float sparkle = pow(max(0.0, h * 0.65 + h2 * 0.55), 5.0);
    col += uSunColor * sparkle * 0.72;

    gl_FragColor = vec4(col, uOpacity);
  }
`;

function ensureOutwardWinding(pts: THREE.Vector3[]): THREE.Vector3[] {
  // Compute signed area in XZ plane; normalize so outward wall normals always point out
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area2 += (b.x - a.x) * (b.z + a.z);
  }
  // If clockwise in XZ (area2 > 0), reverse so walls face outward under FrontSide
  return area2 > 0 ? [...pts].reverse() : pts;
}

export function createBachDang3DScene(
  data: BachDangDataset,
  lngLatToLocal: (lng: number, lat: number, alt?: number) => THREE.Vector3,
): BachDang3DScene {
  const group = new THREE.Group();

  // 1. Merged Real-Data Saigon Buildings (anti-Z-fighting: outward winding, FrontSide, roof lift, micro-jitter)
  const wallPos: number[] = [];
  const wallNorm: number[] = [];
  const wallUv: number[] = [];
  const wallCol: number[] = [];

  const roofPos: number[] = [];
  const roofNorm: number[] = [];
  const roofCol: number[] = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  for (let bi = 0; bi < data.buildings.length; bi++) {
    const b = data.buildings[bi]!;
    const rawPts = b.p.map(([lng, lat]) => lngLatToLocal(lng, lat, 0));
    if (rawPts.length < 3) continue;
    const pts = ensureOutwardWinding(rawPts);

    // Deterministic sub-decimeter height offset prevents coplanar roof Z-fighting between adjacent shophouses
    const h = b.h + (bi % 7) * 0.06;
    const yBase = 0.08;
    // Stylize satellite colors into a cheerful sunlit cartoon architectural palette
    const cartoonRoofs: ReadonlyArray<readonly [number, number, number]> = [
      [1.0, 0.56, 0.45], // warm coral terracotta
      [1.0, 0.82, 0.42], // sunny buttercream
      [0.45, 0.82, 1.0], // cheerful sky blue
      [1.0, 0.68, 0.52], // soft apricot peach
      [0.52, 0.90, 0.76], // fresh mint aqua
      [0.98, 0.95, 0.88], // bright sunlit ivory
    ];
    const isReddishRoof = b.c[0] > b.c[1] + 18 && b.c[0] > b.c[2] + 18;
    const isBluishRoof = b.c[2] > b.c[0] + 12;
    const palettePick = isReddishRoof
      ? cartoonRoofs[0]!
      : isBluishRoof
        ? cartoonRoofs[2]!
        : h >= 45
          ? ([0.82, 0.94, 1.0] as const)
          : cartoonRoofs[bi % cartoonRoofs.length]!;
    const rCol = palettePick[0];
    const gCol = palettePick[1];
    const bCol = palettePick[2];

    // Bright pastel sunlit walls (never muddy brown)
    const wallTints: ReadonlyArray<readonly [number, number, number]> = [
      [1.0, 0.98, 0.93],
      [0.96, 0.99, 1.0],
      [1.0, 0.96, 0.92],
      [0.95, 1.0, 0.97],
    ];
    const wt = wallTints[bi % wallTints.length]!;
    const wr = wt[0];
    const wg = wt[1];
    const wb = wt[2];

    let cx = 0;
    let cz = 0;
    for (const p of pts) {
      cx += p.x;
      cz += p.z;
    }
    cx /= pts.length;
    cz /= pts.length;

    // Slight inward shrink (0.06m) prevents shared wall coplanar Z-fighting on attached buildings
    const insetPts = pts.map((p) => {
      const dx = p.x - cx;
      const dz = p.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.8) return p;
      const factor = (dist - 0.06) / dist;
      return new THREE.Vector3(cx + dx * factor, 0, cz + dz * factor);
    });

    for (let i = 0; i < insetPts.length; i++) {
      const p1 = insetPts[i]!;
      const p2 = insetPts[(i + 1) % insetPts.length]!;
      const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      if (segLen < 0.2) continue;

      const nx = (p2.z - p1.z) / segLen;
      const nz = -(p2.x - p1.x) / segLen;
      const uRepeat = segLen / 26;
      const vRepeat = h / 28;

      // Counter-clockwise outward-facing quad
      wallPos.push(
        p1.x, yBase, p1.z,
        p1.x, h, p1.z,
        p2.x, h, p2.z,
        p1.x, yBase, p1.z,
        p2.x, h, p2.z,
        p2.x, yBase, p2.z,
      );
      for (let k = 0; k < 6; k++) wallNorm.push(nx, 0, nz);
      wallUv.push(0, 0, 0, vRepeat, uRepeat, vRepeat, 0, 0, uRepeat, vRepeat, uRepeat, 0);

      const bot = 0.74;
      const top = 1.0;
      wallCol.push(
        wr * bot, wg * bot, wb * bot,
        wr * top, wg * top, wb * top,
        wr * top, wg * top, wb * top,
        wr * bot, wg * bot, wb * bot,
        wr * top, wg * top, wb * top,
        wr * bot, wg * bot, wb * bot,
      );
    }

    // Lift roof +0.08m above wall top to eliminate seam Z-fighting
    const roofBaseY = h + 0.08;
    const peakY = b.r === 'g' ? roofBaseY + 2.6 : roofBaseY;
    for (let i = 0; i < insetPts.length; i++) {
      const p1 = insetPts[i]!;
      const p2 = insetPts[(i + 1) % insetPts.length]!;
      vA.set(p1.x, roofBaseY, p1.z);
      vB.set(p2.x, roofBaseY, p2.z);
      vC.set(cx, peakY, cz);
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      nrm.crossVectors(e1, e2).normalize();
      if (nrm.y < 0) {
        nrm.negate();
        roofPos.push(vA.x, vA.y, vA.z, vC.x, vC.y, vC.z, vB.x, vB.y, vB.z);
      } else {
        roofPos.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
      }
      for (let k = 0; k < 3; k++) {
        roofNorm.push(nrm.x, nrm.y, nrm.z);
        roofCol.push(rCol, gCol, bCol);
      }
    }
  }

  const dayFacadeTex = createFacadeTexture(false);
  const nightFacadeTex = createFacadeTexture(true);

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNorm, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));

  const wallMat = new THREE.MeshStandardMaterial({
    map: dayFacadeTex,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.18,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  group.add(wallMesh);

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  roofGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roofNorm, 3));
  roofGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));

  const roofMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.08,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  group.add(roofMesh);

  // 2. Animated GLSL Saigon River Water Shader
  const waterUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x0c5c78) },
    uShallowColor: { value: new THREE.Color(0x2894b8) },
    uSunColor: { value: new THREE.Color(0xfff1c2) },
    uOpacity: { value: 0.78 },
  };
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    side: THREE.DoubleSide,
  });

  const waterGroup = new THREE.Group();
  for (const poly of data.water) {
    if (poly.length < 3) continue;
    const shape = new THREE.Shape();
    for (let i = 0; i < poly.length; i++) {
      const loc = lngLatToLocal(poly[i]![0], poly[i]![1], 0);
      if (i === 0) shape.moveTo(loc.x, -loc.z);
      else shape.lineTo(loc.x, -loc.z);
    }
    shape.closePath();
    const wGeo = new THREE.ShapeGeometry(shape);
    wGeo.rotateX(-Math.PI / 2);
    const wMesh = new THREE.Mesh(wGeo, waterMat);
    wMesh.position.y = 0.12;
    waterGroup.add(wMesh);
  }

  // 3. Dry-Land Satellite-Verified Botanical Trees & Feathered Coconut Palms
  const treeAssets = createBotanicalTreeAssets();
  const treeGroup = new THREE.Group();
  group.add(treeGroup);

  const palmPts = data.trees.filter((t) => t[3] === 'p');
  const canopyPts = data.trees.filter((t) => t[3] === 'c');

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  if (palmPts.length > 0) {
    const pTrunks = new THREE.InstancedMesh(treeAssets.palmTrunkGeo, treeAssets.trunkMat, palmPts.length);
    const pFronds = new THREE.InstancedMesh(treeAssets.palmFrondGeo, treeAssets.palmMat, palmPts.length);
    const shades = [0xe8f5e9, 0xdcedc8, 0xf1f8e9, 0xc8e6c9];
    palmPts.forEach(([lng, lat, h], idx) => {
      const loc = lngLatToLocal(lng, lat, 0);
      dummy.position.set(loc.x, 0, loc.z);
      dummy.rotation.set(0, (idx * 1.7) % (Math.PI * 2), 0);
      dummy.scale.set(h * 0.56, h, h * 0.56);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(idx, dummy.matrix);
      pFronds.setMatrixAt(idx, dummy.matrix);
      color.setHex(shades[idx % shades.length]!);
      pFronds.setColorAt(idx, color);
    });
    pTrunks.frustumCulled = false;
    pFronds.frustumCulled = false;
    treeGroup.add(pTrunks, pFronds);
  }

  if (canopyPts.length > 0) {
    const cTrunks = new THREE.InstancedMesh(treeAssets.canopyTrunkGeo, treeAssets.trunkMat, canopyPts.length);
    const cCrowns = new THREE.InstancedMesh(treeAssets.canopyCrownGeo, treeAssets.canopyMat, canopyPts.length);
    const shades = [0xffffff, 0xe8f5e9, 0xdcedc8, 0xf1f8e9, 0xdbead5];
    canopyPts.forEach(([lng, lat, h], idx) => {
      const loc = lngLatToLocal(lng, lat, 0);
      dummy.position.set(loc.x, 0, loc.z);
      dummy.rotation.set(0, (idx * 2.3) % (Math.PI * 2), 0);
      const wScale = h * (0.78 + ((idx % 5) * 0.06));
      dummy.scale.set(wScale, h, wScale);
      dummy.updateMatrix();
      cTrunks.setMatrixAt(idx, dummy.matrix);
      cCrowns.setMatrixAt(idx, dummy.matrix);
      color.setHex(shades[idx % shades.length]!);
      cCrowns.setColorAt(idx, color);
    });
    cTrunks.frustumCulled = false;
    cCrowns.frustumCulled = false;
    treeGroup.add(cTrunks, cCrowns);
  }

  // 4. Live Animated Saigon Waterbus Boats
  const boatCurvePts: ReadonlyArray<[number, number]> = [
    [106.7068, 10.7695],
    [106.7076, 10.7735],
    [106.7082, 10.7775],
    [106.7112, 10.7825],
    [106.7165, 10.7868],
    [106.7222, 10.7918],
  ];
  const boatLocalPts = boatCurvePts.map(([lng, lat]) => lngLatToLocal(lng, lat, 0.45));
  const boatCurve = new THREE.CatmullRomCurve3(boatLocalPts);
  const boats = [0.1, 0.45, 0.78].map((phase) => {
    const mesh = createWaterbusMesh();
    group.add(mesh);
    return { mesh, phase };
  });

  let lastDark = false;

  return {
    group,
    waterGroup,
    update(timeSec, isDark, floodSeason) {
      waterUniforms.uTime.value = timeSec;
      if (isDark) {
        waterUniforms.uDeepColor.value.setHex(0x0b2545);
        waterUniforms.uShallowColor.value.setHex(0x134e8a);
        waterUniforms.uSunColor.value.setHex(0xfef08a);
        waterUniforms.uOpacity.value = 0.85;
      } else if (floodSeason) {
        waterUniforms.uDeepColor.value.setHex(0x38bdf8);
        waterUniforms.uShallowColor.value.setHex(0xfbbf24);
        waterUniforms.uSunColor.value.setHex(0xffffff);
        waterUniforms.uOpacity.value = 0.8;
      } else {
        // Vibrant tropical turquoise anime water
        waterUniforms.uDeepColor.value.setHex(0x00b4d8);
        waterUniforms.uShallowColor.value.setHex(0x67e8f9);
        waterUniforms.uSunColor.value.setHex(0xffffff);
        waterUniforms.uOpacity.value = 0.78;
      }

      if (isDark !== lastDark) {
        lastDark = isDark;
        wallMat.map = isDark ? nightFacadeTex : dayFacadeTex;
        wallMat.emissive.setHex(isDark ? 0x3b2f1e : 0x000000);
        wallMat.emissiveMap = isDark ? nightFacadeTex : null;
        wallMat.emissiveIntensity = isDark ? 0.55 : 0;
        wallMat.needsUpdate = true;
      }

      for (const b of boats) {
        const u = (b.phase + timeSec * 0.0085) % 1;
        const pos = boatCurve.getPointAt(u);
        const tangent = boatCurve.getTangentAt(u);
        b.mesh.position.copy(pos);
        b.mesh.rotation.y = Math.atan2(tangent.x, tangent.z);
      }
    },
    setVisible(visible) {
      group.visible = visible;
      waterGroup.visible = visible;
    },
    setTreesVisible(visible) {
      treeGroup.visible = visible;
    },
    dispose() {
      dayFacadeTex.dispose();
      nightFacadeTex.dispose();
      treeAssets.dispose();
      for (const root of [group, waterGroup]) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
            else obj.material.dispose();
          }
        });
      }
    },
  };
}
