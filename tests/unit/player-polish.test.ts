import { describe, expect, it } from 'vitest';
import { TRACK_CONFIGS } from '../../src/game/constants';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { Track } from '../../src/game/track/Track';
import { Environment } from '../../src/game/track/Environment';

describe('PlayerKart drift mini-turbo & Environment animation', () => {
  it('charges drift mini-turbo while carving at speed and grants boost on release', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    player.placeAt(0.05, 0);
    player.speed = 18;

    const driftingInput = {
      throttle: true,
      brake: false,
      left: false,
      right: true,
      drift: true,
      resetPressed: false,
      pausePressed: false,
      mutePressed: false,
    };

    for (let i = 0; i < 60; i += 1) {
      player.update(1 / 60, driftingInput, true);
    }
    expect(player.driftTier).toBeGreaterThanOrEqual(1);

    const speedBeforeRelease = player.speed;
    player.update(1 / 60, { ...driftingInput, drift: false }, true);
    expect(player.boostTimer).toBeGreaterThan(0);
    expect(player.speed).toBeGreaterThan(speedBeforeRelease);
    player.dispose();
    track.dispose();
  });

  it('animates environment props (clouds, windmills, citadel gears) smoothly on update()', () => {
    for (const id of ['autumn', 'citadel'] as const) {
      const track = new Track(TRACK_CONFIGS[id]);
      const env = new Environment(track);
      expect(() => env.update(0.5)).not.toThrow();
      env.dispose();
      track.dispose();
    }
  });
});
