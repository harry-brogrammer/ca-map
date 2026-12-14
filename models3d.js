/**
 * caMap 3D Procedural Models & MapLibre GL JS Custom WebGL Layer (Three.js r149+)
 * Local-origin Mercator projection centered at [106.0, 10.2] to eliminate float32 jitter.
 * Three.js scene coordinate convention: +X = East, +Y = Up (altitude m), +Z = South.
 */
(function (global) {
  'use strict';

  const ORIGIN_LNG_LAT = [106.0, 10.2];
  const _UP = new THREE.Vector3(0, 1, 0);

  const _std = (color, roughness = 0.65, metalness = 0.1, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

  const _basic = (color, extra = {}) =>
    new THREE.MeshBasicMaterial({ color, ...extra });

  function _place(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  }

  function _strut(a, b, rTop, rBot, mat, seg = 6) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg), mat);
    m.position.addVectors(a, b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(_UP, dir.normalize());
    return m;
  }

  // 1. Stylized Friendly Shark / Fish (faces +Z, ~2.6m base)
  function createShark3D() {
    const root = new THREE.Group();
    const bodyMat = _std(0x38bdf8, 0.35, 0.15, { emissive: 0x0369a1, emissiveIntensity: 0.25 });
    const bellyMat = _std(0xf8fafc, 0.45, 0.05);
    const finMat = _std(0x0284c7, 0.4, 0.15);
    const eyeMat = _std(0x0f172a, 0.15, 0.1);
    const glintMat = _basic(0xffffff);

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
      depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2,
    });
    dGeo.translate(0, 0, -0.035);
    root.add(_place(dGeo, finMat, 0, 0.25, 0.04, 0, -Math.PI / 2, 0));

    for (const s of [-1, 1]) {
      const pShape = new THREE.Shape();
      if (s === 1) {
        pShape.moveTo(0, 0.16); pShape.lineTo(0.58, -0.18); pShape.lineTo(0.14, -0.22); pShape.lineTo(0, -0.10);
      } else {
        pShape.moveTo(0, 0.16); pShape.lineTo(0, -0.10); pShape.lineTo(-0.14, -0.22); pShape.lineTo(-0.58, -0.18);
      }
      pShape.closePath();
      const pGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.05, bevelEnabled: false });
      pGeo.translate(0, 0, -0.025);
      root.add(_place(pGeo, finMat, s * 0.24, -0.08, 0.18, Math.PI / 2, 0, -s * 0.18));

      root.add(_place(new THREE.SphereGeometry(0.068, 10, 8), eyeMat, s * 0.24, 0.08, 0.58));
      root.add(_place(new THREE.SphereGeometry(0.024, 6, 6), glintMat, s * 0.285, 0.105, 0.62));
    }

    // Glowing water ripple ring under the shark
    const wakeMat = _basic(0x7dd3fc, { transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    const wake = _place(new THREE.RingGeometry(0.75, 1.05, 24), wakeMat, 0, -0.22, 0, -Math.PI / 2, 0, 0);
    root.add(wake);

    const tail = new THREE.Group();
    tail.position.set(0, 0, -0.68);
    tail.add(_place(new THREE.ConeGeometry(0.22, 0.65, 10), bodyMat, 0, 0, -0.26, -Math.PI / 2, 0, 0));

    const cShape = new THREE.Shape();
    cShape.moveTo(0.05, 0.06);
    cShape.quadraticCurveTo(-0.22, 0.38, -0.46, 0.46);
    cShape.quadraticCurveTo(-0.26, 0.14, -0.22, 0.02);
    cShape.quadraticCurveTo(-0.26, -0.14, -0.38, -0.32);
    cShape.quadraticCurveTo(-0.14, -0.22, 0.05, -0.06);
    cShape.closePath();
    const cGeo = new THREE.ExtrudeGeometry(cShape, { depth: 0.05, bevelEnabled: false });
    cGeo.translate(0, 0, -0.025);
    tail.add(_place(cGeo, finMat, 0, 0, -0.50, 0, -Math.PI / 2, 0));

    root.add(tail);
    root.userData.tail = tail;
    root.userData.wake = wake;
    return root;
  }

  // 2. Animated Tidal Sluice Gate (Cống ngăn triều TP.HCM)
  function createSluiceGate3D() {
    const root = new THREE.Group();
    const concreteMat = _std(0xcbd5e1, 0.82, 0.05);
    const plinthMat = _std(0x94a3b8, 0.88, 0.05);
    const steelMat = _std(0x334155, 0.45, 0.6);
    const gateMat = _std(0x2563eb, 0.38, 0.55);
    const hazardMat = _std(0xfacc15, 0.45, 0.1);
    const glassMat = _std(0x38bdf8, 0.15, 0.7, { emissive: 0x0369a1, emissiveIntensity: 0.4 });

    for (const s of [-1, 1]) {
      const px = s * 6.6;
      root.add(_place(new THREE.BoxGeometry(2.2, 7.2, 4.6), concreteMat, px, 3.6, 0));
      root.add(_place(new THREE.CylinderGeometry(1.1, 1.1, 7.2, 10), concreteMat, px, 3.6, 2.3));
      root.add(_place(new THREE.CylinderGeometry(1.1, 1.1, 7.2, 10), concreteMat, px, 3.6, -2.3));
      root.add(_place(new THREE.BoxGeometry(2.5, 1.2, 5.2), plinthMat, px, 0.6, 0));
    }

    root.add(_place(new THREE.BoxGeometry(15.8, 0.9, 3.2), concreteMat, 0, 6.8, 0));
    for (const rz of [-1.45, 1.45]) {
      root.add(_place(new THREE.BoxGeometry(15.4, 0.14, 0.12), steelMat, 0, 7.75, rz));
    }
    for (const hx of [-3.4, 3.4]) {
      root.add(_place(new THREE.CylinderGeometry(0.28, 0.34, 2.2, 10), steelMat, hx, 8.3, 0));
    }

    root.add(_place(new THREE.BoxGeometry(4.0, 2.1, 2.6), _std(0xe2e8f0, 0.7, 0.05), 2.8, 8.3, 0));
    root.add(_place(new THREE.BoxGeometry(4.1, 0.85, 2.7), glassMat, 2.8, 8.55, 0));
    root.add(_place(new THREE.BoxGeometry(4.5, 0.25, 3.0), steelMat, 2.8, 9.45, 0));

    root.add(_place(new THREE.CylinderGeometry(0.08, 0.1, 1.2, 8), steelMat, 2.8, 10.1, 0));
    const beaconMat = _std(0x22c55e, 0.2, 0.1, { emissive: 0x22c55e, emissiveIntensity: 0.95 });
    const beacon = _place(new THREE.SphereGeometry(0.55, 12, 10), beaconMat, 2.8, 10.85, 0);
    root.add(beacon);

    const gate = new THREE.Group();
    gate.add(_place(new THREE.BoxGeometry(11.2, 4.3, 0.6), gateMat, 0, 2.05, 0));
    gate.add(_place(new THREE.BoxGeometry(11.2, 0.5, 0.68), hazardMat, 0, 0.15, 0));
    for (const ry of [1.2, 2.4, 3.6]) {
      gate.add(_place(new THREE.BoxGeometry(11.2, 0.22, 0.88), steelMat, 0, ry, 0));
    }
    gate.position.y = 4.2;
    root.add(gate);

    root.userData.gate = gate;
    root.userData.beacon = beacon;
    root.userData.gateClosedY = 0;
    root.userData.gateOpenY = 4.2;
    return root;
  }

  // 3. Iconic Vietnamese 3D Landmarks
  function createLandmark3D(type) {
    const root = new THREE.Group();

    if (type === 'landmark81') {
      const glass = _std(0x38bdf8, 0.18, 0.65, { emissive: 0x0c4a6e, emissiveIntensity: 0.45 });
      const glow = _basic(0xbae6fd);
      const crown = _basic(0x7dd3fc);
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
          const h = grid[r][c];
          const x = (c - 2) * step;
          const z = (r - 2) * step;
          root.add(_place(new THREE.BoxGeometry(1.38, h, 1.38), glass, x, h / 2, z));
          root.add(_place(new THREE.BoxGeometry(1.42, 0.24, 1.42), glow, x, h - 0.12, z));
        }
      }
      root.add(_place(new THREE.CylinderGeometry(0.06, 0.26, 10, 8), _std(0xe2e8f0, 0.3, 0.7), 0, 41, 0));
      root.add(_place(new THREE.SphereGeometry(0.4, 10, 8), crown, 0, 46.2, 0));
      return root;
    }

    if (type === 'bitexco') {
      const glass = _std(0x0284c7, 0.15, 0.72, { emissive: 0x0c4a6e, emissiveIntensity: 0.4 });
      const ribMat = _basic(0xbae6fd);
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

      root.add(_strut(new THREE.Vector3(1.2, 17.6, 0), new THREE.Vector3(3.4, 18.4, 0), 0.28, 0.42, _std(0x64748b, 0.5, 0.5)));
      root.add(_place(new THREE.CylinderGeometry(2.2, 2.0, 0.32, 24), _std(0xe2e8f0, 0.4, 0.3), 3.6, 18.55, 0));
      root.add(_place(new THREE.CylinderGeometry(1.8, 1.8, 0.08, 24), _std(0x334155, 0.8, 0.1), 3.6, 18.74, 0));
      root.add(_place(new THREE.RingGeometry(1.45, 1.72, 24), _basic(0x38bdf8, { side: THREE.DoubleSide }), 3.6, 18.8, 0, -Math.PI / 2, 0, 0));
      return root;
    }

    if (type === 'caubason') {
      const deckMat = _std(0x64748b, 0.72, 0.15);
      const pylonMat = _std(0xf8fafc, 0.35, 0.15, { emissive: 0x1e293b, emissiveIntensity: 0.15 });
      const cableMat = _basic(0xe2e8f0);
      root.add(_place(new THREE.BoxGeometry(44, 0.8, 4.2), deckMat, 0, 4.5, 0));
      for (const px of [-18, 18]) root.add(_place(new THREE.BoxGeometry(1.4, 4.5, 3.6), pylonMat, px, 2.25, 0));

      const apex = new THREE.Vector3(1.5, 20.5, 0);
      for (const z of [-2.4, 2.4]) {
        root.add(_strut(new THREE.Vector3(-6.5, 0, z), apex, 0.45, 0.85, pylonMat, 8));
      }
      root.add(_place(new THREE.BoxGeometry(1.2, 0.9, 5.2), pylonMat, -5.0, 4.0, 0));

      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const top = new THREE.Vector3(-0.2 + t * 1.6, 15.0 + t * 5.0, 0);
        const dx = 4.5 + i * 2.4;
        for (const z of [-1.9, 1.9]) root.add(_strut(top, new THREE.Vector3(dx, 4.8, z), 0.06, 0.06, cableMat, 4));
      }
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const top = new THREE.Vector3(-0.2 + t * 1.5, 15.2 + t * 4.8, 0);
        const dx = -9.5 - i * 2.2;
        for (const z of [-1.9, 1.9]) root.add(_strut(top, new THREE.Vector3(dx, 4.8, z), 0.06, 0.06, cableMat, 4));
      }
      return root;
    }

    if (type === 'caucantho' || type === 'caumythuan') {
      const isCanTho = type === 'caucantho';
      const len = isCanTho ? 58 : 52;
      const deckY = isCanTho ? 5.4 : 4.8;
      const pylonX = isCanTho ? 14 : 12;
      const pylonH = isCanTho ? 23 : 20.5;
      const deckMat = _std(0x64748b, 0.72, 0.15);
      const pylonMat = _std(isCanTho ? 0xf8fafc : 0xe2e8f0, 0.4, 0.1);
      const redMat = _std(0xdc2626, 0.45, 0.1);
      const cableMat = _basic(0xf1f5f9);

      root.add(_place(new THREE.BoxGeometry(len, 0.85, 4.6), deckMat, 0, deckY, 0));
      for (const sx of [-1, 1]) {
        const px = sx * pylonX;
        if (isCanTho) {
          const topPt = new THREE.Vector3(px, pylonH, 0);
          for (const z of [-2.8, 2.8]) root.add(_strut(new THREE.Vector3(px, 0, z), topPt, 0.45, 0.8, pylonMat, 8));
          root.add(_place(new THREE.BoxGeometry(1.1, 0.9, 5.2), pylonMat, px, deckY - 0.5, 0));
          root.add(_place(new THREE.BoxGeometry(1.1, 1.8, 1.4), redMat, px, pylonH - 2.0, 0));
          root.add(_place(new THREE.BoxGeometry(1.1, 1.5, 2.6), redMat, px, pylonH - 6.5, 0));
        } else {
          for (const z of [-2.5, 2.5]) {
            root.add(_place(new THREE.BoxGeometry(1.1, pylonH, 1.0), pylonMat, px, pylonH / 2, z));
          }
          root.add(_place(new THREE.BoxGeometry(1.0, 1.0, 5.2), pylonMat, px, deckY - 0.6, 0));
          root.add(_place(new THREE.BoxGeometry(1.0, 1.1, 5.2), pylonMat, px, pylonH - 2.8, 0));
        }
        for (const dir of [-1, 1]) {
          for (let i = 1; i <= 5; i++) {
            const anchorY = pylonH - 1.2 - (5 - i) * 1.4;
            const deckX = px + dir * (2.6 + i * 2.1);
            for (const z of [-2.1, 2.1]) {
              const topZ = isCanTho ? z * 0.15 : z * 1.15;
              root.add(_strut(new THREE.Vector3(px, anchorY, topZ), new THREE.Vector3(deckX, deckY + 0.3, z), 0.06, 0.06, cableMat, 4));
            }
          }
        }
      }
      return root;
    }

    if (type === 'chonoi') {
      const hullMat = _std(0x7c2d12, 0.8, 0.05);
      const poleMat = _std(0xd97706, 0.8, 0.05);
      const canopyColors = [0x2563eb, 0xdc2626, 0xeab308, 0x16a34a, 0xd97706];
      const fruitColors = [0x22c55e, 0xf97316, 0xfacc15, 0xef4444];
      const layout = [
        { x: 0, z: 0, ry: 0.25 },
        { x: 3.4, z: 1.6, ry: -0.6 },
        { x: -3.2, z: 1.4, ry: 0.85 },
        { x: 2.3, z: -2.9, ry: 2.3 },
        { x: -2.6, z: -2.6, ry: -2.1 },
      ];
      const boats = [];
      layout.forEach((cfg, idx) => {
        const boat = new THREE.Group();
        boat.position.set(cfg.x, 0, cfg.z);
        boat.rotation.y = cfg.ry;

        const hull = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 8), hullMat);
        hull.scale.set(0.85, 0.42, 2.4);
        hull.position.y = 0.08;
        boat.add(hull);

        const canopyMat = _std(canopyColors[idx % canopyColors.length], 0.7, 0.05, { side: THREE.DoubleSide });
        const canopyGeo = new THREE.CylinderGeometry(0.66, 0.66, 1.65, 10, 1, true, -Math.PI / 2, Math.PI);
        boat.add(_place(canopyGeo, canopyMat, 0, 0.36, -0.25, -Math.PI / 2, 0, 0));

        for (let f = 0; f < 4; f++) {
          const fMat = _std(fruitColors[(idx + f) % fruitColors.length], 0.55, 0.05);
          boat.add(_place(new THREE.SphereGeometry(0.22, 8, 6), fMat, (f - 1.5) * 0.2, 0.46, 0.95 + (f % 2) * 0.22));
        }

        boat.add(_place(new THREE.CylinderGeometry(0.03, 0.045, 3.0, 6), poleMat, 0, 1.55, 1.65, 0.22, 0, 0));
        const hangMat = _std(fruitColors[idx % fruitColors.length], 0.5, 0.05);
        boat.add(_place(new THREE.SphereGeometry(0.2, 8, 6), hangMat, 0, 2.75, 1.98));

        boat.userData.phase = idx * 1.25;
        root.add(boat);
        boats.push(boat);
      });
      root.userData.boats = boats;
      return root;
    }

    return root;
  }

  // 4. "Chốt cần thủ" 3D Warning Marker
  function createChot3D() {
    const root = new THREE.Group();
    const ringMat = _basic(0xef4444, { transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    const ring = _place(new THREE.RingGeometry(1.15, 1.7, 32), ringMat, 0, 0.08, 0, -Math.PI / 2, 0, 0);
    root.add(ring);

    const floatGroup = new THREE.Group();
    floatGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), _std(0xef4444, 0.3, 0.1)));
    floatGroup.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), _std(0xf8fafc, 0.35, 0.05)));
    floatGroup.add(_place(new THREE.CylinderGeometry(0.04, 0.06, 1.05, 8), _std(0x1e293b, 0.4, 0.2), 0, 0.95, 0));
    floatGroup.add(_place(new THREE.SphereGeometry(0.12, 8, 6), _basic(0xfacc15), 0, 1.52, 0));
    root.add(floatGroup);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.9, 0.05, -0.5),
      new THREE.Vector3(-1.4, 1.7, -0.25),
      new THREE.Vector3(-0.35, 2.85, 0),
    ]);
    root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.045, 6, false), _std(0x0f172a, 0.4, 0.5)));
    root.add(_strut(new THREE.Vector3(-0.35, 2.85, 0), new THREE.Vector3(0, 1.45, 0), 0.015, 0.015, _basic(0xe2e8f0, { transparent: true, opacity: 0.75 }), 4));

    root.userData.float = floatGroup;
    root.userData.ring = ring;
    return root;
  }

  // -------------------------------------------------------------------------
  // MapLibre GL JS v4.7.1 Custom WebGL 3D Scene Controller
  // -------------------------------------------------------------------------
  function createCaMap3D(landmarks, sluiceGates) {
    const originMC = maplibregl.MercatorCoordinate.fromLngLat(ORIGIN_LNG_LAT, 0);
    const meterScale = originMC.meterInMercatorCoordinateUnits();
    const rotX = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const localToMercator = new THREE.Matrix4()
      .makeTranslation(originMC.x, originMC.y, originMC.z)
      .scale(new THREE.Vector3(meterScale, -meterScale, meterScale))
      .multiply(rotX);

    function lngLatToLocal(lng, lat, alt = 0) {
      const mc = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], alt);
      return new THREE.Vector3(
        (mc.x - originMC.x) / meterScale,
        (mc.z - originMC.z) / meterScale,
        (mc.y - originMC.y) / meterScale
      );
    }

    const scene = new THREE.Scene();
    const camera = new THREE.Camera();
    const projMatrix = new THREE.Matrix4();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.95);
    const sunLight = new THREE.DirectionalLight(0xffffff, 1.15);
    sunLight.position.set(400, 900, 350);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    rimLight.position.set(-400, 300, -400);
    scene.add(hemiLight, sunLight, rimLight);

    // 1. Add 3D Landmarks
    const landmarkNodes = [];
    for (const lm of landmarks) {
      const mesh = createLandmark3D(lm.type);
      const pos = lngLatToLocal(lm.lng, lm.lat, 0);
      mesh.position.copy(pos);
      if (lm.rotY) mesh.rotation.y = lm.rotY;
      mesh.userData.baseScale = lm.scale || 10;
      mesh.scale.setScalar(mesh.userData.baseScale);
      scene.add(mesh);
      landmarkNodes.push(mesh);
    }

    // 2. Add 6 Animated Sluice Gates
    const gateNodes = [];
    for (const g of sluiceGates) {
      const la = g.pts.reduce((s, p) => s + p[0], 0) / g.pts.length;
      const lo = g.pts.reduce((s, p) => s + p[1], 0) / g.pts.length;
      const mesh = createSluiceGate3D();
      mesh.position.copy(lngLatToLocal(lo, la, 0));
      mesh.rotation.y = g.rotY || 0;
      scene.add(mesh);
      gateNodes.push(mesh);
    }

    // 3. Animated 3D Shark
    const shark = createShark3D();
    shark.visible = false;
    scene.add(shark);

    // 4. Dynamic Chot (Angler) 3D Markers
    const chotGroup = new THREE.Group();
    scene.add(chotGroup);
    let chotNodes = [];

    let renderer = null;
    let mapRef = null;
    let isClosed = false;
    let currentGateProgress = 0; // 0 = open, 1 = closed

    const layer = {
      id: 'camap-3d-world',
      type: 'custom',
      renderingMode: '3d',

      onAdd(map, gl) {
        mapRef = map;
        if (!renderer) {
          renderer = new THREE.WebGLRenderer({
            canvas: map.getCanvas(),
            context: gl,
            antialias: true,
          });
          renderer.autoClear = false;
        }
      },

      render(gl, matrix) {
        if (!renderer || !mapRef) return;
        const t = performance.now() * 0.001;
        const zoom = mapRef.getZoom();

        // Smoothly animate sluice gates (open <-> closed)
        const target = isClosed ? 1 : 0;
        currentGateProgress += (target - currentGateProgress) * 0.12;
        const gateScale = Math.max(2.2, Math.min(28, Math.pow(2, 14.8 - zoom) * 2.4));
        for (const g of gateNodes) {
          g.scale.setScalar(gateScale);
          const { gate, beacon, gateOpenY, gateClosedY } = g.userData;
          gate.position.y = gateOpenY + (gateClosedY - gateOpenY) * currentGateProgress;
          const col = isClosed ? 0xef4444 : 0x22c55e;
          beacon.material.color.setHex(col);
          beacon.material.emissive.setHex(col);
          beacon.material.emissiveIntensity = isClosed ? 0.7 + 0.5 * Math.sin(t * 6) : 0.85;
        }

        // Gentle zoom-adaptive scale for landmarks + bobbing floating market boats
        const lmBoost = zoom < 13.5 ? Math.min(3.4, Math.pow(2, 13.5 - zoom) * 0.95) : 1;
        for (const lm of landmarkNodes) {
          lm.scale.setScalar(lm.userData.baseScale * lmBoost);
          if (lm.userData.boats) {
            for (const b of lm.userData.boats) {
              b.position.y = Math.sin(t * 2.2 + b.userData.phase) * 0.14;
              b.rotation.z = Math.sin(t * 1.8 + b.userData.phase) * 0.05;
            }
          }
        }

        // Animate 3D shark tail & wake
        if (shark.visible) {
          const sharkScale = Math.max(5, Math.min(140, Math.pow(2, 15.6 - zoom) * 8.5));
          shark.scale.setScalar(sharkScale);
          shark.userData.tail.rotation.y = Math.sin(t * 8.5) * 0.38;
          shark.userData.wake.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
        }

        // Animate Chot 3D floats
        if (chotNodes.length) {
          const chotScale = Math.max(3.5, Math.min(55, Math.pow(2, 15.0 - zoom) * 4.5));
          for (const c of chotNodes) {
            c.scale.setScalar(chotScale);
            c.userData.float.position.y = Math.sin(t * 3.5 + c.userData.phase) * 0.18;
            c.userData.ring.scale.setScalar(1 + Math.sin(t * 4.2 + c.userData.phase) * 0.18);
          }
        }

        projMatrix.fromArray(matrix).multiply(localToMercator);
        camera.projectionMatrix.copy(projMatrix);

        renderer.resetState();
        renderer.render(scene, camera);

        // Keep rendering smoothly when animations are active or zoomed in near 3D landmarks
        const gateMoving = Math.abs(target - currentGateProgress) > 0.005;
        if (shark.visible || chotNodes.length > 0 || gateMoving || zoom >= 12.5) {
          mapRef.triggerRepaint();
        }
      },
    };

    return {
      layer,
      lngLatToLocal,
      setShark(lng, lat, thetaRad) {
        const pos = lngLatToLocal(lng, lat, 1.5);
        shark.position.copy(pos);
        shark.rotation.y = thetaRad;
        shark.visible = true;
        if (mapRef) mapRef.triggerRepaint();
      },
      hideShark() {
        shark.visible = false;
        if (mapRef) mapRef.triggerRepaint();
      },
      setSluiceClosed(closed) {
        isClosed = !!closed;
        if (mapRef) mapRef.triggerRepaint();
      },
      setChots(list) {
        while (chotGroup.children.length) chotGroup.remove(chotGroup.children[0]);
        chotNodes = list.map((c, idx) => {
          const m = createChot3D();
          m.position.copy(lngLatToLocal(c.lng, c.lat, 0));
          m.userData.phase = idx * 1.1;
          chotGroup.add(m);
          return m;
        });
        if (mapRef) mapRef.triggerRepaint();
      },
      setTheme(isDark) {
        hemiLight.intensity = isDark ? 0.65 : 0.95;
        sunLight.intensity = isDark ? 0.75 : 1.15;
        rimLight.intensity = isDark ? 0.95 : 0.45;
        if (mapRef) mapRef.triggerRepaint();
      },
    };
  }

  global.createCaMap3D = createCaMap3D;
})(window);
