import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildRiverGraphIndex, isValidRawRiverGraph } from '@/core/graph';
import { computeRiverRoute, computeTetSchedule } from '@/core/router';
import { decodeUrlHash, encodeUrlHash } from '@/core/urlSync';

const riverJsonPath = resolve(process.cwd(), 'public/river.json');

describe('real river.json routing & URL sync', () => {
  const raw: unknown = JSON.parse(readFileSync(riverJsonPath, 'utf-8'));
  if (!isValidRawRiverGraph(raw)) throw new Error('Invalid river.json');
  const graph = buildRiverGraphIndex(raw);

  it('indexes real river.json with thousands of km of waterways and sluice gates', () => {
    expect(graph.totalWaterwayMeters).toBeGreaterThan(5_000_000);
    expect(graph.allSluiceEdges.size).toBeGreaterThan(0);
  });

  it('routes between TP.HCM and Can Tho with valid turn-by-turn steps', () => {
    const res = computeRiverRoute(
      graph,
      { lat: 10.776, lng: 106.700 },
      { lat: 10.034, lng: 105.788 },
      { floodSeason: false, highTide: false, chots: [] },
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.route.distanceMeters).toBeGreaterThan(120_000);
    expect(res.route.points.length).toBeGreaterThan(50);
    expect(res.route.steps.length).toBeGreaterThan(2);
  });

  it('computes Tet schedule from TP.HCM to Mekong cities', () => {
    const tet = computeTetSchedule(
      graph,
      { name: 'TP.HCM', lat: 10.776, lng: 106.700 },
      2000,
      { floodSeason: false, highTide: false, chots: [], now: new Date(2026, 11, 14) },
    );
    expect(tet.ok).toBe(true);
    if (!tet.ok) return;
    expect(tet.rows.length).toBeGreaterThan(10);
    expect(tet.rows[0]!.distanceMeters).toBeLessThan(tet.rows[tet.rows.length - 1]!.distanceMeters);
  });

  it('round-trips URL hash state cleanly', () => {
    const hash = encodeUrlHash({
      from: { lat: 10.776, lng: 106.7 },
      to: { lat: 10.034, lng: 105.788 },
      hasRoute: true,
      floodSeason: true,
      highTide: true,
      chots: [{ lat: 10.5, lng: 106.2 }],
    });
    const decoded = decodeUrlHash(hash);
    expect(decoded.floodSeason).toBe(true);
    expect(decoded.highTide).toBe(true);
    expect(decoded.chots).toHaveLength(1);
    expect(decoded.from?.lat).toBeCloseTo(10.776, 4);
    expect(decoded.to?.lng).toBeCloseTo(105.788, 4);
  });
});
