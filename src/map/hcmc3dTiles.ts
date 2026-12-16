import * as THREE from 'three';
import { createBotanicalTreeAssets } from '@/map/foliage';
import {
  fetchLive3DTile,
  isInsideMekongHcmc,
  MEKONG_HCMC_BBOX,
} from '@/map/live3dTileBuilder';

export interface HcmcTileBuildingRaw {
  readonly p: ReadonlyArray<[number, number]>;
  readonly h: number;
  readonly c: readonly [number, number, number];
  readonly r: 'g' | 'f';
}

export interface HcmcTilePayload {
  readonly k: string;
  readonly b: readonly HcmcTileBuildingRaw[];
  readonly w: ReadonlyArray<ReadonlyArray<[number, number]>>;
  readonly t: ReadonlyArray<readonly [number, number, number, 'p' | 'c']>;
}

export interface HcmcTilesManifest {
  readonly z: number;
  readonly bbox: readonly [number, number, number, number];
  readonly tiles: readonly string[];
}

export interface Hcmc3DTileManager {
  readonly group: THREE.Group;
  readonly waterGroup: THREE.Group;
  loadManifest(url: string, onReady?: (bbox: readonly [number, number, number, number]) => void): void;
  updateViewport(west: number, south: number, east: number, north: number, zoom: number): void;
  update(timeSec: number, isDark: boolean, floodSeason: boolean): void;
  setVisible(visible: boolean): void;
  setTreesVisible(visible: boolean): void;
  isInsideCoverage(lng: number, lat: number): boolean;
  dispose(): void;
}

const MAX_CACHED_TILES = 44;
const MAX_VISIBLE_TILES = 20;

const CARTOON_ROOFS: ReadonlyArray<readonly [number, number, number]> = [
  [1.0, 0.56, 0.45], // warm coral terracotta
  [1.0, 0.82, 0.42], // sunny buttercream
  [0.45, 0.82, 1.0], // cheerful sky blue
  [1.0, 0.68, 0.52], // soft apricot peach
  [0.52, 0.9, 0.76], // fresh mint aqua
  [0.98, 0.95, 0.88], // bright sunlit ivory
];

const WALL_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.0, 0.98, 0.93],
  [0.96, 0.99, 1.0],
  [1.0, 0.96, 0.92],
  [0.95, 1.0, 0.97],
];

function lonLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = 1 << z;
  const tx = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const ty = Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n);
  return [tx, ty];
}

function tileCenterLonLat(tx: number, ty: number, z: number): [number, number] {
  const n = 1 << z;
  const lon = ((tx + 0.5) / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + 0.5)) / n)));
  return [lon, (latRad * 180) / Math.PI];
}

function createFacadeTexture(isDark: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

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
        ctx.fillStyle = seed % 3 === 0 ? '#38bdf8' : seed % 3 === 1 ? '#60a5fa' : '#7dd3fc';
      }
      ctx.fillRect(x + 4, y + 7, colW - 8, rowH - 12);

      if (!isDark) {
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
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1 });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    roughness: 0.3,
    metalness: 0.12,
    emissive: 0xeab308,
    emissiveIntensity: 0.22,
  });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.12, metalness: 0.65 });
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.45,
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
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area2 += (b.x - a.x) * (b.z + a.z);
  }
  return area2 > 0 ? [...pts].reverse() : pts;
}

interface LoadedTile {
  readonly key: string;
  readonly mainGroup: THREE.Group;
  readonly treeGroup: THREE.Group;
  readonly waterGroup: THREE.Group;
  readonly ownGeos: THREE.BufferGeometry[];
  lastUsed: number;
}

export function createHcmc3DTileManager(
  lngLatToLocal: (lng: number, lat: number, alt?: number) => THREE.Vector3,
  onTileLoaded: () => void,
): Hcmc3DTileManager {
  const group = new THREE.Group();
  const waterGroup = new THREE.Group();

  // Shared materials & textures across ALL HCMC + Mekong Delta 3D tiles (lightweight GPU memory)
  const dayFacadeTex = createFacadeTexture(false);
  const nightFacadeTex = createFacadeTexture(true);
  const treeAssets = createBotanicalTreeAssets();

  const wallMat = new THREE.MeshStandardMaterial({
    map: dayFacadeTex,
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.16,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.08,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const waterUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x00b4d8) },
    uShallowColor: { value: new THREE.Color(0x67e8f9) },
    uSunColor: { value: new THREE.Color(0xffffff) },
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

  // Animated Saigon Waterbus boats cruising along the Saigon River (Bến Bạch Đằng -> Thảo Điền)
  const boatCurvePts: ReadonlyArray<[number, number]> = [
    [106.7068, 10.7695],
    [106.7076, 10.7735],
    [106.7082, 10.7775],
    [106.7112, 10.7825],
    [106.7165, 10.7868],
    [106.7222, 10.7918],
    [106.7265, 10.7985],
    [106.7288, 10.8065],
  ];
  const boatCurve = new THREE.CatmullRomCurve3(
    boatCurvePts.map(([lng, lat]) => lngLatToLocal(lng, lat, 0.45)),
  );
  const boats = [0.08, 0.36, 0.64, 0.88].map((phase) => {
    const mesh = createWaterbusMesh();
    group.add(mesh);
    return { mesh, phase };
  });

  let manifest: HcmcTilesManifest | null = null;
  let availableSet = new Set<string>();
  const loadedTiles = new Map<string, LoadedTile>();
  const inFlight = new Set<string>();
  const failedLiveKeys = new Set<string>();
  let activeKeysRef = new Set<string>();
  let treesVisible = true;
  let lastDark = false;
  let disposed = false;
  let useCounter = 0;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  function buildTile(payload: HcmcTilePayload): LoadedTile {
    const mainGroup = new THREE.Group();
    const treeGroup = new THREE.Group();
    treeGroup.visible = treesVisible;
    mainGroup.add(treeGroup);
    const tWaterGroup = new THREE.Group();
    const ownGeos: THREE.BufferGeometry[] = [];

    // 1. Buildings (merged walls + roofs)
    if (payload.b.length > 0) {
      const wallPos: number[] = [];
      const wallNorm: number[] = [];
      const wallUv: number[] = [];
      const wallCol: number[] = [];
      const roofPos: number[] = [];
      const roofNorm: number[] = [];
      const roofCol: number[] = [];

      for (let bi = 0; bi < payload.b.length; bi++) {
        const b = payload.b[bi]!;
        const rawPts = b.p.map(([lng, lat]) => lngLatToLocal(lng, lat, 0));
        if (rawPts.length < 3) continue;
        const pts = ensureOutwardWinding(rawPts);

        const h = b.h + (bi % 7) * 0.06;
        const yBase = 0.08;

        const isReddishRoof = b.c[0] > b.c[1] + 18 && b.c[0] > b.c[2] + 18;
        const isBluishRoof = b.c[2] > b.c[0] + 12;
        const palettePick = isReddishRoof
          ? CARTOON_ROOFS[0]!
          : isBluishRoof
            ? CARTOON_ROOFS[2]!
            : h >= 45
              ? ([0.82, 0.94, 1.0] as const)
              : CARTOON_ROOFS[bi % CARTOON_ROOFS.length]!;
        const rCol = palettePick[0];
        const gCol = palettePick[1];
        const bCol = palettePick[2];

        const wt = WALL_TINTS[bi % WALL_TINTS.length]!;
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

          const bot = 0.78;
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

        const roofBaseY = h + 0.08;
        const peakY = b.r === 'g' ? roofBaseY + 2.4 : roofBaseY;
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

      if (wallPos.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
        wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNorm, 3));
        wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
        wGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));
        ownGeos.push(wGeo);
        mainGroup.add(new THREE.Mesh(wGeo, wallMat));
      }

      if (roofPos.length > 0) {
        const rGeo = new THREE.BufferGeometry();
        rGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
        rGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roofNorm, 3));
        rGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
        ownGeos.push(rGeo);
        mainGroup.add(new THREE.Mesh(rGeo, roofMat));
      }
    }

    // 2. Water polygons (placed into separate waterScene BELOW roads & bridges)
    for (const poly of payload.w) {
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
      ownGeos.push(wGeo);
      const wMesh = new THREE.Mesh(wGeo, waterMat);
      wMesh.position.y = 0.12;
      tWaterGroup.add(wMesh);
    }

    // 3. Dry-land satellite-verified cartoon botanical trees & palms
    const palmPts = payload.t.filter((t) => t[3] === 'p');
    const canopyPts = payload.t.filter((t) => t[3] === 'c');

    if (palmPts.length > 0) {
      const pTrunks = new THREE.InstancedMesh(treeAssets.palmTrunkGeo, treeAssets.trunkMat, palmPts.length);
      const pFronds = new THREE.InstancedMesh(treeAssets.palmFrondGeo, treeAssets.palmMat, palmPts.length);
      const shades = [0xffffff, 0xe8f5e9, 0xdcedc8, 0xf1f8e9];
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
        const wScale = h * (0.78 + (idx % 5) * 0.06);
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

    return {
      key: payload.k,
      mainGroup,
      treeGroup,
      waterGroup: tWaterGroup,
      ownGeos,
      lastUsed: ++useCounter,
    };
  }

  function evictIfNeeded(activeKeys: Set<string>): void {
    if (loadedTiles.size <= MAX_CACHED_TILES) return;
    const candidates = Array.from(loadedTiles.values())
      .filter((t) => !activeKeys.has(t.key))
      .sort((a, b) => a.lastUsed - b.lastUsed);

    while (loadedTiles.size > MAX_CACHED_TILES && candidates.length > 0) {
      const victim = candidates.shift()!;
      group.remove(victim.mainGroup);
      waterGroup.remove(victim.waterGroup);
      for (const g of victim.ownGeos) g.dispose();
      loadedTiles.delete(victim.key);
    }
  }

  return {
    group,
    waterGroup,
    loadManifest(url, onReady) {
      fetch(url)
        .then((res) => (res.ok ? (res.json() as Promise<HcmcTilesManifest>) : null))
        .then((data) => {
          if (disposed || !data) return;
          manifest = data;
          availableSet = new Set(data.tiles);
          for (const key of data.tiles) {
            failedLiveKeys.delete(key);
          }
          onReady?.(data.bbox);
        })
        .catch(() => {});
    },
    updateViewport(west, south, east, north, zoom) {
      const viewportIntersects =
        east >= MEKONG_HCMC_BBOX[0] &&
        west <= MEKONG_HCMC_BBOX[2] &&
        north >= MEKONG_HCMC_BBOX[1] &&
        south <= MEKONG_HCMC_BBOX[3];

      if (zoom < 12.2 || !viewportIntersects) {
        activeKeysRef = new Set();
        group.visible = false;
        waterGroup.visible = false;
        return;
      }

      const z = manifest?.z ?? 14;
      const [minTx, minTy] = lonLatToTile(west, north, z);
      const [maxTx, maxTy] = lonLatToTile(east, south, z);
      const centerLon = (west + east) * 0.5;
      const centerLat = (south + north) * 0.5;
      const [cTx, cTy] = lonLatToTile(centerLon, centerLat, z);

      // Rank candidate visible tiles closest to viewport center first, capped at MAX_VISIBLE_TILES
      const wanted: Array<{ key: string; tx: number; ty: number; dist2: number }> = [];
      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let ty = minTy; ty <= maxTy; ty++) {
          const [tileLon, tileLat] = tileCenterLonLat(tx, ty, z);
          if (!isInsideMekongHcmc(tileLon, tileLat)) continue;
          const key = `${tx}_${ty}`;
          if (!availableSet.has(key) && failedLiveKeys.has(key)) continue;
          const dist2 = (tx - cTx) ** 2 + (ty - cTy) ** 2;
          wanted.push({ key, tx, ty, dist2 });
        }
      }

      wanted.sort((a, b) => a.dist2 - b.dist2);
      const topWanted = wanted.slice(0, MAX_VISIBLE_TILES);
      const activeKeys = new Set(topWanted.map((w) => w.key));
      activeKeysRef = activeKeys;

      // Toggle visibility on already-loaded tiles
      for (const tile of loadedTiles.values()) {
        const vis = activeKeys.has(tile.key);
        tile.mainGroup.visible = vis;
        tile.waterGroup.visible = vis;
        if (vis) tile.lastUsed = ++useCounter;
      }

      // Fetch any newly needed tiles (Tier 1 pre-baked JSON or Tier 2 live MVT + Esri)
      for (const { key, tx, ty } of topWanted) {
        if (loadedTiles.has(key) || inFlight.has(key)) continue;
        inFlight.add(key);

        const isTier1 = availableSet.has(key);
        const fetchPromise = isTier1
          ? fetch(`./tiles3d/${key}.json`).then((res) =>
              res.ok ? (res.json() as Promise<HcmcTilePayload>) : null,
            )
          : fetchLive3DTile(tx, ty, z);

        fetchPromise
          .then((payload) => {
            inFlight.delete(key);
            if (disposed) return;
            if (!payload) {
              if (!isTier1) failedLiveKeys.add(key);
              return;
            }
            if (loadedTiles.has(key)) return;
            const built = buildTile(payload);
            const stillWanted = activeKeysRef.has(key);
            built.mainGroup.visible = stillWanted;
            built.waterGroup.visible = stillWanted;
            loadedTiles.set(key, built);
            group.add(built.mainGroup);
            waterGroup.add(built.waterGroup);
            evictIfNeeded(activeKeysRef);
            onTileLoaded();
          })
          .catch(() => {
            inFlight.delete(key);
            if (!isTier1) failedLiveKeys.add(key);
          });
      }

      evictIfNeeded(activeKeysRef);
      group.visible = activeKeys.size > 0;
      waterGroup.visible = activeKeys.size > 0;
    },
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
        const u = (b.phase + timeSec * 0.0065) % 1;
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
      treesVisible = visible;
      for (const tile of loadedTiles.values()) {
        tile.treeGroup.visible = visible;
      }
    },
    isInsideCoverage(lng, lat) {
      return isInsideMekongHcmc(lng, lat);
    },
    dispose() {
      disposed = true;
      for (const tile of loadedTiles.values()) {
        for (const g of tile.ownGeos) g.dispose();
      }
      loadedTiles.clear();
      dayFacadeTex.dispose();
      nightFacadeTex.dispose();
      wallMat.dispose();
      roofMat.dispose();
      waterMat.dispose();
      treeAssets.dispose();
    },
  };
}
