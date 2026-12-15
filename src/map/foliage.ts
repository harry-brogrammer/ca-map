import * as THREE from 'three';

export interface BotanicalTreeAssets {
  readonly barkTexture: THREE.CanvasTexture;
  readonly canopyTexture: THREE.CanvasTexture;
  readonly palmFrondTexture: THREE.CanvasTexture;
  readonly trunkMat: THREE.MeshStandardMaterial;
  readonly canopyMat: THREE.MeshStandardMaterial;
  readonly palmMat: THREE.MeshStandardMaterial;
  readonly canopyTrunkGeo: THREE.BufferGeometry;
  readonly canopyCrownGeo: THREE.BufferGeometry;
  readonly palmTrunkGeo: THREE.BufferGeometry;
  readonly palmFrondGeo: THREE.BufferGeometry;
  dispose(): void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function createBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(42);

  // Warm cartoon caramel-cinnamon bark
  ctx.fillStyle = '#9c6b47';
  ctx.fillRect(0, 0, 64, 128);

  for (let y = 0; y < 128; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(120, 74, 42, 0.35)' : 'rgba(214, 168, 126, 0.3)';
    ctx.fillRect(0, y, 64, 2);
  }
  for (let i = 0; i < 65; i++) {
    const x = rand() * 64;
    const y = rand() * 128;
    const h = 8 + rand() * 24;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(110, 66, 36, 0.32)' : 'rgba(226, 182, 140, 0.28)';
    ctx.fillRect(x, y, 1.5, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCanopyFoliageTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(2026);

  ctx.clearRect(0, 0, size, size);

  // Warm interior branches radiating from bottom-center
  ctx.strokeStyle = '#7c4f31';
  ctx.lineCap = 'round';
  const branches: Array<[number, number, number, number, number]> = [
    [256, 465, 256, 260, 14],
    [256, 355, 165, 255, 8],
    [256, 345, 348, 250, 8],
    [256, 295, 195, 175, 6],
    [256, 290, 320, 170, 6],
    [256, 265, 256, 130, 5],
  ];
  for (const [x1, y1, x2, y2, w] of branches) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Organic foliage cluster centers (irregular tropical tree crown)
  const clusters: Array<{ cx: number; cy: number; rx: number; ry: number; shade: number }> = [
    { cx: 256, cy: 270, rx: 145, ry: 115, shade: 0.0 },
    { cx: 168, cy: 292, rx: 98, ry: 82, shade: 0.1 },
    { cx: 344, cy: 288, rx: 98, ry: 84, shade: 0.15 },
    { cx: 192, cy: 205, rx: 105, ry: 86, shade: 0.45 },
    { cx: 318, cy: 202, rx: 104, ry: 86, shade: 0.5 },
    { cx: 256, cy: 152, rx: 112, ry: 84, shade: 0.78 },
    { cx: 122, cy: 250, rx: 66, ry: 58, shade: 0.25 },
    { cx: 390, cy: 248, rx: 66, ry: 58, shade: 0.3 },
    { cx: 256, cy: 108, rx: 74, ry: 54, shade: 0.92 },
  ];

  // 3 vibrant Ghibli/cartoon foliage passes: fresh emerald shade -> spring green -> sunny lime highlights
  const passes = [
    { countPerCluster: 38, rMin: 12, rMax: 24, colors: ['#16a34a', '#22c55e', '#15803d'] },
    { countPerCluster: 48, rMin: 9, rMax: 19, colors: ['#34d399', '#4ade80', '#48cf5c', '#2ecc71'] },
    { countPerCluster: 36, rMin: 7, rMax: 15, colors: ['#84cc16', '#a3e635', '#bef264', '#6ee7b7'] },
  ];

  for (let p = 0; p < passes.length; p++) {
    const pass = passes[p]!;
    for (const cl of clusters) {
      for (let i = 0; i < pass.countPerCluster; i++) {
        // Concentrate highlights toward upper clusters
        if (p === 2 && rand() > cl.shade + 0.28) continue;
        const a = rand() * Math.PI * 2;
        const dist = Math.sqrt(rand());
        const x = cl.cx + Math.cos(a) * cl.rx * dist;
        const y = cl.cy + Math.sin(a) * cl.ry * dist - (p === 2 ? 8 : 0);
        const rx = pass.rMin + rand() * (pass.rMax - pass.rMin);
        const ry = rx * (0.48 + rand() * 0.32);
        const rot = rand() * Math.PI * 2;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.fillStyle = pass.colors[Math.floor(rand() * pass.colors.length)]!;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createPalmFrondTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(9001);

  ctx.clearRect(0, 0, w, h);

  // Bright sunny yellow-green rachis stem
  const stemGrad = ctx.createLinearGradient(0, h, 0, 0);
  stemGrad.addColorStop(0, '#65a30d');
  stemGrad.addColorStop(0.5, '#84cc16');
  stemGrad.addColorStop(1, '#bef264');
  ctx.strokeStyle = stemGrad;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h - 6);
  ctx.lineTo(w * 0.5, 18);
  ctx.stroke();

  // Vibrant tropical emerald-lime feathered leaflets
  const pairs = 34;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1); // 0 = base, 1 = tip
    const y = h - 24 - t * (h - 46);
    const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI);
    const leafletLen = 22 + envelope * 98;
    const sweepUp = 20 + t * 28;

    for (const side of [-1, 1] as const) {
      const jitter = (rand() - 0.5) * 8;
      const tipX = w * 0.5 + side * (leafletLen + jitter);
      const tipY = y - sweepUp + jitter * 0.5;
      const ctrlX = w * 0.5 + side * leafletLen * 0.52;
      const ctrlY = y - sweepUp * 0.72;

      const shade = rand();
      ctx.fillStyle =
        shade < 0.3
          ? '#16a34a'
          : shade < 0.7
            ? '#22c55e'
            : '#84cc16';

      ctx.beginPath();
      ctx.moveTo(w * 0.5, y + 3);
      ctx.quadraticCurveTo(ctrlX, ctrlY - 3, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX, ctrlY + 5, w * 0.5, y - 3);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCrossedCanopyGeometry(): THREE.BufferGeometry {
  // 3 crossed vertical foliage cards (60 deg apart) + 2 gently angled top canopy cards
  // Unit height = 1.0 (crown sits from y=0.22 to y=1.08, width ~1.12)
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const addQuad = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    n: THREE.Vector3,
  ) => {
    positions.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p3.x, p3.y, p3.z,
    );
    for (let k = 0; k < 4; k++) normals.push(n.x, n.y, n.z);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
    vOff += 4;
  };

  // 3 vertical crossed planes
  const halfW = 0.58;
  const yBot = 0.22;
  const yTop = 1.08;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const dx = Math.cos(a) * halfW;
    const dz = Math.sin(a) * halfW;
    const n = new THREE.Vector3(-Math.sin(a), 0.35, Math.cos(a)).normalize();
    addQuad(
      new THREE.Vector3(-dx, yBot, -dz),
      new THREE.Vector3(dx, yBot, dz),
      new THREE.Vector3(dx, yTop, dz),
      new THREE.Vector3(-dx, yTop, -dz),
      n,
    );
  }

  // 2 horizontal/tilted crown cards so top-down views look full and lush
  for (let i = 0; i < 2; i++) {
    const yMid = i === 0 ? 0.66 : 0.82;
    const tilt = i === 0 ? 0.12 : -0.1;
    const r = i === 0 ? 0.54 : 0.44;
    const rot = i * 0.78;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const pt = (lx: number, lz: number) =>
      new THREE.Vector3(lx * c - lz * s, yMid + lx * tilt, lx * s + lz * c);
    addQuad(
      pt(-r, -r),
      pt(r, -r),
      pt(r, r),
      pt(-r, r),
      new THREE.Vector3(0, 1, 0),
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function createPalmFrondsGeometry(): THREE.BufferGeometry {
  // 8 arched feathered palm fronds (5 outer drooping + 3 upper crown) with proper UVs
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOff = 0;

  const rings = [
    { count: 5, angleOff: 0, reach: 1.05, lift: 0.22, droop: 0.48, width: 0.36, yBase: 0.94 },
    { count: 3, angleOff: 0.62, reach: 0.78, lift: 0.34, droop: 0.26, width: 0.3, yBase: 0.98 },
  ];
  const segs = 5;

  for (const ring of rings) {
    for (let f = 0; f < ring.count; f++) {
      const angle = ring.angleOff + (f / ring.count) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const dist = t * ring.reach;
        const archY = ring.yBase + Math.sin(t * Math.PI * 0.78) * ring.lift - t * t * ring.droop;
        const halfW = ring.width * 0.5;

        const lx = dist * cosA - halfW * sinA;
        const lz = dist * sinA + halfW * cosA;
        const rx = dist * cosA + halfW * sinA;
        const rz = dist * sinA - halfW * cosA;

        positions.push(lx, archY, lz, rx, archY, rz);
        normals.push(cosA * 0.25, 0.95, sinA * 0.25, cosA * 0.25, 0.95, sinA * 0.25);
        uvs.push(0, t, 1, t);
      }

      for (let s = 0; s < segs; s++) {
        const i0 = vOff + s * 2;
        const i1 = i0 + 1;
        const i2 = i0 + 2;
        const i3 = i0 + 3;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
      vOff += (segs + 1) * 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.05, 0.35, 0.02),
    new THREE.Vector3(0.08, 0.7, -0.02),
    new THREE.Vector3(0.02, 0.96, 0),
  ]);
  const geo = new THREE.TubeGeometry(curve, 6, 0.13, 6, false);
  // Taper trunk slightly from base to top
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const scale = 1.35 - y * 0.55;
    pos.setX(i, pos.getX(i) * scale);
    pos.setZ(i, pos.getZ(i) * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createBotanicalTreeAssets(): BotanicalTreeAssets {
  const barkTexture = createBarkTexture();
  const canopyTexture = createCanopyFoliageTexture();
  const palmFrondTexture = createPalmFrondTexture();

  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkTexture,
    roughness: 0.92,
    metalness: 0.02,
  });

  const canopyMat = new THREE.MeshStandardMaterial({
    map: canopyTexture,
    alphaTest: 0.42,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const palmMat = new THREE.MeshStandardMaterial({
    map: palmFrondTexture,
    alphaTest: 0.38,
    roughness: 0.68,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const canopyTrunkGeo = new THREE.CylinderGeometry(0.09, 0.19, 0.44, 6);
  canopyTrunkGeo.translate(0, 0.22, 0);

  const canopyCrownGeo = createCrossedCanopyGeometry();
  const palmTrunkGeo = createCurvedPalmTrunkGeometry();
  const palmFrondGeo = createPalmFrondsGeometry();

  return {
    barkTexture,
    canopyTexture,
    palmFrondTexture,
    trunkMat,
    canopyMat,
    palmMat,
    canopyTrunkGeo,
    canopyCrownGeo,
    palmTrunkGeo,
    palmFrondGeo,
    dispose() {
      barkTexture.dispose();
      canopyTexture.dispose();
      palmFrondTexture.dispose();
      trunkMat.dispose();
      canopyMat.dispose();
      palmMat.dispose();
      canopyTrunkGeo.dispose();
      canopyCrownGeo.dispose();
      palmTrunkGeo.dispose();
      palmFrondGeo.dispose();
    },
  };
}
