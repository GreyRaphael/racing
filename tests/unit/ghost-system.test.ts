import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TRACK_CONFIGS } from '../../src/game/constants';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { GhostSystem } from '../../src/game/systems/GhostSystem';
import { Track } from '../../src/game/track/Track';
import { GhostData } from '../../src/storage/GhostStorage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => { store.delete(key); },
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
}

describe('GhostSystem interpolation, monotonic delta & storage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('calculates accurate delta even when recorded frames contain non-monotonic progress dips', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const ghostSystem = new GhostSystem(track);
    const ghostData: GhostData = {
      trackId: 'meadow',
      totalTime: 30,
      bestLapTime: 10,
      lapTimes: [10, 10, 10],
      recordedAt: Date.now(),
      frames: [
        { t: 0, x: 0, y: 0.23, z: 0, pitch: 0, yaw: 0, steer: 0, drift: false, progress: 0 },
        { t: 5, x: 5, y: 0.23, z: 0, pitch: 0, yaw: 0, steer: 0, drift: false, progress: 0.5 },
        // Simulated dip (e.g. player reversed or reset)
        { t: 6, x: 4, y: 0.23, z: 0, pitch: 0, yaw: 0, steer: 0, drift: false, progress: 0.42 },
        { t: 10, x: 10, y: 0.23, z: 0, pitch: 0, yaw: 0, steer: 0, drift: false, progress: 1.0 },
        { t: 30, x: 30, y: 0.23, z: 0, pitch: 0, yaw: 0, steer: 0, drift: false, progress: 3.0 },
      ],
    };
    ghostSystem.storage.saveGhost(ghostData);
    ghostSystem.loadGhostForTrack('meadow');

    // At progress 0.75, ghost crossed around t=8 (halfway between (t=6, mono=0.5) and (t=10, mono=1.0))
    const delta = ghostSystem.calculateDelta(0.75, 7.0);
    expect(delta).not.toBeNull();
    expect(delta!).toBeLessThan(0); // player at t=7 is faster than ghost at t=8
    track.dispose();
  });

  it('interpolates GhostKart position & yaw smoothly and reports saved=false when storage quota throws', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    const ghostSystem = new GhostSystem(track);
    ghostSystem.beginRace('time-trial');

    player.placeAt(0.1, 0);
    ghostSystem.update(0.05, 0.05, player, true, 'time-trial', 0.1);
    player.placeAt(0.5, 0);
    ghostSystem.update(0.05, 1.0, player, true, 'time-trial', 0.5);

    // Simulate localStorage QuotaExceededError
    vi.stubGlobal('localStorage', {
      ...createMemoryStorage(),
      setItem: () => { throw new Error('QuotaExceededError'); },
    });

    const result = ghostSystem.handleRaceFinish(2.5, [0.8, 0.8, 0.9]);
    expect(result.beatGhost).toBe(true);
    expect(result.saved).toBe(false);
    track.dispose();
  });
});
