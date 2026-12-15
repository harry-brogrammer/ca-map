import { describe, expect, it } from 'vitest';
import {
  decodeDeltaGeometry,
  distLngLat,
  formatDistance,
  formatDuration,
  stripDiacritics,
} from '@/core/geo';

describe('geo utilities', () => {
  it('strips Vietnamese diacritics and đ/Đ cleanly', () => {
    expect(stripDiacritics('Chợ nổi Cái Răng')).toBe('cho noi cai rang');
    expect(stripDiacritics('Đảo Phú Lâm · Cần Thơ')).toBe('dao phu lam · can tho');
  });

  it('formats distance in meters and kilometers', () => {
    expect(formatDistance(450)).toBe('450 m');
    expect(formatDistance(2500)).toContain('km');
  });

  it('formats durations across minutes, hours, and days', () => {
    expect(formatDuration(0.5)).toBe('30 phút');
    expect(formatDuration(2.5)).toBe('2 giờ 30 phút');
    expect(formatDuration(72)).toBe('3 ngày');
  });

  it('decodes delta-encoded polylines into [lng, lat] pairs', () => {
    const pts = decodeDeltaGeometry([1_000_000, 10_600_000, 10_000, 20_000]);
    expect(pts).toEqual([
      [106, 10],
      [106.2, 10.1],
    ]);
  });

  it('computes reasonable planar distance between HCM and Can Tho (~125-135 km)', () => {
    const d = distLngLat([106.7, 10.776], [105.788, 10.034]);
    expect(d).toBeGreaterThan(120_000);
    expect(d).toBeLessThan(140_000);
  });
});
