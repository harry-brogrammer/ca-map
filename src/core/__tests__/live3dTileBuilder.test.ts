import { describe, expect, it } from 'vitest';
import {
  decodeMvtLayers,
  isInsideMekongHcmc,
  MEKONG_HCMC_BBOX,
} from '@/map/live3dTileBuilder';

// --- Minimal protobuf / MVT encoder helpers for synthetic test fixtures ---

function encodeVarint(val: number): number[] {
  const out: number[] = [];
  let v = val >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
  return out;
}

function encodeZigzag(n: number): number {
  return ((n << 1) ^ (n >> 31)) >>> 0;
}

function encodeTag(fieldNum: number, wireType: number): number[] {
  return encodeVarint((fieldNum << 3) | wireType);
}

function encodeBytesField(fieldNum: number, data: number[] | Uint8Array): number[] {
  const arr = data instanceof Uint8Array ? Array.from(data) : data;
  return [...encodeTag(fieldNum, 2), ...encodeVarint(arr.length), ...arr];
}

function encodeStringField(fieldNum: number, str: string): number[] {
  return encodeBytesField(fieldNum, new TextEncoder().encode(str));
}

function encodePackedVarints(fieldNum: number, values: number[]): number[] {
  const packed: number[] = [];
  for (const v of values) packed.push(...encodeVarint(v));
  return encodeBytesField(fieldNum, packed);
}

function encodeFloatValue(num: number): number[] {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, num, true);
  return [...encodeTag(2, 5), ...new Uint8Array(buf)];
}

function encodePolygonGeometry(rings: ReadonlyArray<ReadonlyArray<readonly [number, number]>>): number[] {
  const geom: number[] = [];
  let cx = 0;
  let cy = 0;

  for (const ring of rings) {
    if (ring.length < 3) continue;
    const p0 = ring[0]!;
    // MoveTo(1)
    geom.push((1 << 3) | 1);
    geom.push(encodeZigzag(p0[0] - cx), encodeZigzag(p0[1] - cy));
    cx = p0[0];
    cy = p0[1];

    // LineTo(ring.length - 1)
    geom.push(((ring.length - 1) << 3) | 2);
    for (let i = 1; i < ring.length; i++) {
      const pt = ring[i]!;
      geom.push(encodeZigzag(pt[0] - cx), encodeZigzag(pt[1] - cy));
      cx = pt[0];
      cy = pt[1];
    }

    // ClosePath(1)
    geom.push((1 << 3) | 7);
  }
  return geom;
}

function buildSyntheticMvtTile(): Uint8Array {
  // 1. Building layer: 100x80 rectangle with render_height = 42.5
  const buildingRing: ReadonlyArray<readonly [number, number]> = [
    [100, 100],
    [200, 100],
    [200, 180],
    [100, 180],
  ];
  const buildingFeature = [
    ...encodePackedVarints(2, [0, 0]), // tags: keys[0] -> vals[0]
    ...encodeTag(3, 0),
    ...encodeVarint(3), // POLYGON
    ...encodePackedVarints(4, encodePolygonGeometry([buildingRing])),
  ];
  const buildingLayer = [
    ...encodeStringField(1, 'building'),
    ...encodeBytesField(2, buildingFeature),
    ...encodeStringField(3, 'render_height'),
    ...encodeBytesField(4, encodeFloatValue(42.5)),
    ...encodeTag(5, 0),
    ...encodeVarint(4096),
  ];

  // 2. Water layer: 500x400 exterior ring (CW in screen coords) + 100x100 island hole (CCW)
  const waterExterior: ReadonlyArray<readonly [number, number]> = [
    [500, 500],
    [1000, 500],
    [1000, 900],
    [500, 900],
  ];
  const waterHole: ReadonlyArray<readonly [number, number]> = [
    [600, 600],
    [600, 700],
    [700, 700],
    [700, 600],
  ];
  const waterFeature = [
    ...encodeTag(3, 0),
    ...encodeVarint(3), // POLYGON
    ...encodePackedVarints(4, encodePolygonGeometry([waterExterior, waterHole])),
  ];
  const waterLayer = [
    ...encodeStringField(1, 'water'),
    ...encodeBytesField(2, waterFeature),
    ...encodeTag(5, 0),
    ...encodeVarint(4096),
  ];

  // 3. Unrelated layer that must be ignored
  const roadLayer = [
    ...encodeStringField(1, 'transportation'),
    ...encodeTag(5, 0),
    ...encodeVarint(4096),
  ];

  return new Uint8Array([
    ...encodeBytesField(3, buildingLayer),
    ...encodeBytesField(3, waterLayer),
    ...encodeBytesField(3, roadLayer),
  ]);
}

describe('live3dTileBuilder', () => {
  describe('isInsideMekongHcmc', () => {
    it('exports the expected Mekong Delta + HCMC bounding box', () => {
      expect(MEKONG_HCMC_BBOX).toEqual([103.8, 8.4, 107.05, 11.2]);
    });

    it('returns true for HCMC, all 13 Mekong Delta provincial capitals, and Phu Quoc', () => {
      const insidePoints: ReadonlyArray<readonly [string, number, number]> = [
        ['TP. Hồ Chí Minh', 106.7009, 10.7769],
        ['Tân An (Long An)', 106.4133, 10.5359],
        ['Mỹ Tho (Tiền Giang)', 106.36, 10.36],
        ['Bến Tre', 106.3755, 10.2433],
        ['Trà Vinh', 106.3452, 9.9347],
        ['Vĩnh Long', 105.9722, 10.2537],
        ['Cao Lãnh (Đồng Tháp)', 105.6331, 10.4592],
        ['Long Xuyên (An Giang)', 105.4352, 10.3864],
        ['Cần Thơ', 105.7851, 10.0452],
        ['Vị Thanh (Hậu Giang)', 105.4701, 9.7845],
        ['Sóc Trăng', 105.9739, 9.6037],
        ['Bạc Liêu', 105.7244, 9.294],
        ['Cà Mau', 105.1524, 9.1768],
        ['Rạch Giá (Kiên Giang)', 105.0809, 10.0125],
        ['Phú Quốc (Kiên Giang)', 103.984, 10.2899],
      ];

      for (const [label, lng, lat] of insidePoints) {
        expect(isInsideMekongHcmc(lng, lat), `${label} should be inside`).toBe(true);
      }
    });

    it('returns false for locations outside HCMC and the Mekong Delta', () => {
      const outsidePoints: ReadonlyArray<readonly [string, number, number]> = [
        ['Hà Nội', 105.8342, 21.0278],
        ['Đà Nẵng', 108.2022, 16.0544],
        ['Nha Trang', 109.1967, 12.2388],
      ];

      for (const [label, lng, lat] of outsidePoints) {
        expect(isInsideMekongHcmc(lng, lat), `${label} should be outside`).toBe(false);
      }
    });
  });

  describe('decodeMvtLayers', () => {
    it('decodes building polygons with render_height and water exterior rings while ignoring holes and other layers', () => {
      const mvt = buildSyntheticMvtTile();
      const { buildings, waters } = decodeMvtLayers(mvt);

      expect(buildings).toHaveLength(1);
      const bld = buildings[0]!;
      expect(bld.height).toBeCloseTo(42.5, 4);
      expect(bld.area).toBe(8000);
      expect(bld.extent).toBe(4096);
      expect(bld.ring).toEqual([
        [100, 100],
        [200, 100],
        [200, 180],
        [100, 180],
      ]);

      // Only the exterior CW water ring should be kept; the CCW hole must be excluded
      expect(waters).toHaveLength(1);
      const wat = waters[0]!;
      expect(wat.extent).toBe(4096);
      expect(wat.ring).toEqual([
        [500, 500],
        [1000, 500],
        [1000, 900],
        [500, 900],
      ]);
    });
  });
});
