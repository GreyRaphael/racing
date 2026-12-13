import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COLORS, TRACK_CONFIGS } from '../../src/game/constants';
import { AiKart } from '../../src/game/kart/AiKart';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { RaceSystem } from '../../src/game/systems/RaceSystem';
import { Track } from '../../src/game/track/Track';
import { TimeTrialRecords } from '../../src/storage/TimeTrialRecords';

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

describe('RaceSystem checkpoints & progress', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  function setupRace() {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    const ai = [
      new AiKart('小蓝', COLORS.blue, track, { speed: 19.5, lookahead: 0.026, steeringBias: -0.025 }),
    ];
    const records = new TimeTrialRecords();
    const race = new RaceSystem(track, player, ai, records, 'meadow');
    race.begin('time-trial');
    race.update(3.1); // finish countdown
    return { track, player, race };
  }

  it('prevents farming laps by reversing back and forth over the start/finish line', () => {
    const { player, race, track } = setupRace();
    expect(race.phase).toBe('racing');
    expect(player.lap).toBe(1);

    // Drive past 0.15, then reverse back over start line to 0.92, then forward to 0.05
    player.placeAt(0.16, 0);
    race.update(0.1);
    player.placeAt(0.92, 0);
    race.update(0.1);
    player.placeAt(0.05, 0);
    race.update(0.1);

    expect(player.lap).toBe(1);
    expect(player.finished).toBe(false);
    track.dispose();
  });

  it('completes laps only after passing sequential sectors 1 -> 2 -> 3 and crossing start', () => {
    const { player, race, track } = setupRace();

    for (let lap = 1; lap <= 3; lap += 1) {
      expect(player.lap).toBe(lap);
      for (const p of [0.25, 0.55, 0.82, 0.96, 0.04]) {
        player.placeAt(p, 0);
        race.update(0.1);
      }
    }

    expect(player.finished).toBe(true);
    expect(race.phase).toBe('results');
    expect(race.result?.lapTimes).toHaveLength(3);
    track.dispose();
  });

  it('clamps lap-1 reverse-over-start-line progress to 0 instead of 0.99', () => {
    const { player, race, track } = setupRace();
    player.placeAt(0.99, 0);
    expect(race.getKartRaceProgress(player)).toBe(0);
    track.dispose();
  });
});
