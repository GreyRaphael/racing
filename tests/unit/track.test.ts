import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TRACK_CONFIGS, TrackId } from '../../src/game/constants';
import { Track } from '../../src/game/track/Track';
import { Environment } from '../../src/game/track/Environment';

describe('Track spatial queries & Environment clearance', () => {
  it('getNearest2D matches horizontal nearest point even under elevated crystal track sections', () => {
    const track = new Track(TRACK_CONFIGS.crystal);
    // Find the highest sample on crystal track (y ~ 11.5m)
    const peak = track.samples.reduce((best, s) => (s.position.y > best.position.y ? s : best), track.samples[0]);
    expect(peak.position.y).toBeGreaterThan(8);

    // Querying at (peak.x, 0, peak.z) in 2D must find the peak sample right above it, not a lower segment elsewhere
    const query2D = track.getNearest2D(peak.position.x, peak.position.z);
    expect(query2D.distanceToCenter).toBeLessThan(0.01);
    expect(Math.abs(query2D.sample.position.y - peak.position.y)).toBeLessThan(0.05);
    track.dispose();
  });

  it('getNearest with hintProgress matches unhinted nearest for points near the track', () => {
    const track = new Track(TRACK_CONFIGS.desert);
    for (let i = 0; i < track.samples.length; i += 20) {
      const s = track.samples[i];
      const probe = s.position.clone().addScaledVector(s.lateral, 3.2);
      const hinted = track.getNearest(probe, s.progress + 0.01);
      const exact = track.getNearest(probe);
      expect(Math.abs(hinted.lateralOffset - exact.lateralOffset)).toBeLessThan(0.05);
      expect(Math.abs(hinted.distanceToCenter - exact.distanceToCenter)).toBeLessThan(0.05);
    }
    track.dispose();
  });

  it('getNearest2DWithin returns null for distant points and matches getNearest2D for nearby points', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    expect(track.getNearest2DWithin(250, 250, 24)).toBeNull();
    const s = track.samples[50];
    const within = track.getNearest2DWithin(s.position.x + 2, s.position.z - 2, 24);
    const full = track.getNearest2D(s.position.x + 2, s.position.z - 2);
    expect(within).not.toBeNull();
    expect(within!.distanceToCenter).toBeCloseTo(full.distanceToCenter, 5);
    track.dispose();
  });

  it('all 9 tracks have valid batched environments with all scenery props clear of road & fence', () => {
    const ids = Object.keys(TRACK_CONFIGS) as TrackId[];
    for (const id of ids) {
      const track = new Track(TRACK_CONFIGS[id]);
      const env = new Environment(track);
      const clearance = env.getSceneryClearance();
      expect(clearance.propCount).toBeGreaterThan(10);
      expect(clearance.minDistanceToCenter).toBeGreaterThanOrEqual(8.0);
      expect(clearance.minLateralOffset).toBeGreaterThanOrEqual(8.0);
      env.dispose();
      track.dispose();
    }
  });
});
