import { describe, expect, it } from 'vitest';
import { COLORS, DESTROY_CLOSING_SPEED, TRACK_CONFIGS } from '../../src/game/constants';
import { AiKart } from '../../src/game/kart/AiKart';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { CollisionSystem } from '../../src/game/systems/CollisionSystem';
import { Track } from '../../src/game/track/Track';

describe('CollisionSystem fence containment & vehicle collisions', () => {
  it('contains karts pushed outward by vehicle collision inside guard rails', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const collision = new CollisionSystem(track);
    const player = new PlayerKart(track);
    const ai = new AiKart('小蓝', COLORS.blue, track, { speed: 19, lookahead: 0.03, steeringBias: 0 });

    // Place player right near the right guard rail and AI overlapping on the left pushing player outward
    player.placeAt(0.1, track.fenceLimit - 0.16);
    ai.placeAt(0.1, track.fenceLimit - 0.8);
    player.updateTrackQuery();
    ai.updateTrackQuery();

    const res = collision.resolve([player, ai]);
    expect(res.vehicleCollisions).toHaveLength(1);
    expect(Math.abs(player.lateralOffset)).toBeLessThanOrEqual(track.fenceLimit);
    track.dispose();
  });

  it('marks high closing-speed rear impacts as destructive candidates', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const collision = new CollisionSystem(track);
    const player = new PlayerKart(track);
    const ai = new AiKart('小蓝', COLORS.blue, track, { speed: 19, lookahead: 0.03, steeringBias: 0 });

    // Place AI slightly ahead of player along track
    player.placeAt(0.2, 0);
    ai.placeAt(0.202, 0);
    player.speed = 20;
    ai.speed = 2;

    const res = collision.resolve([player, ai]);
    expect(res.vehicleCollisions).toHaveLength(1);
    const hit = res.vehicleCollisions[0];
    expect(hit.front).toBe(ai);
    expect(hit.rear).toBe(player);
    expect(hit.closingSpeed).toBeGreaterThanOrEqual(DESTROY_CLOSING_SPEED);
    expect(hit.destructiveCandidate).toBe(true);
    track.dispose();
  });

  it('reset() centers the kart on track and synchronizes visual rotation', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const collision = new CollisionSystem(track);
    const player = new PlayerKart(track);
    player.placeAt(0.3, 4.5);
    player.yaw = 99;
    player.speed = 25;

    collision.reset(player);
    expect(Math.abs(player.lateralOffset)).toBeLessThan(0.05);
    expect(player.speed).toBe(0);
    expect(player.group.rotation.y).toBeCloseTo(player.yaw, 5);
    track.dispose();
  });
});
