import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('TimeTrialRecords persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('stores per-track records independently and preserves best times', () => {
    const records = new TimeTrialRecords();
    records.saveResult(45.2, [15.5, 14.9, 14.8], 'desert');
    records.saveResult(47.0, [16.0, 14.2, 16.8], 'desert');

    const desert = records.load('desert');
    expect(desert.bestTotalTime).toBe(45.2);
    expect(desert.bestLapTime).toBe(14.2);
    expect(desert.lastTotalTime).toBe(47.0);

    const snow = records.load('snow');
    expect(snow.bestTotalTime).toBeNull();
    expect(snow.bestLapTime).toBeNull();
  });

  it('gracefully recovers from corrupt JSON in localStorage', () => {
    localStorage.setItem(TimeTrialRecords.key, '{not-valid-json');
    const records = new TimeTrialRecords();
    expect(records.load('meadow')).toEqual({
      bestTotalTime: null,
      bestLapTime: null,
      lastTotalTime: null,
      lastLapTimes: [],
    });
  });
});
