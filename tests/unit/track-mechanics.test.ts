import { describe, expect, it } from 'vitest';
import {
  BOOST_PAD_CONFIG,
  COLORS,
  TRACK_CONFIGS,
  TRACK_IDS,
  wrapProgress,
} from '../../src/game/constants';
import { AiKart } from '../../src/game/kart/AiKart';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { Track } from '../../src/game/track/Track';

const NEUTRAL_INPUT = {
  throttle: false,
  brake: false,
  left: false,
  right: false,
  drift: false,
  resetPressed: false,
  pausePressed: false,
  mutePressed: false,
};

describe('Batch 1: Track mechanics & surface physics', () => {
  it('generates >= 4 deterministic boost pads outside start/finish zone and >= 6 turn chevrons outside fenceLimit across all 9 tracks', () => {
    for (const id of TRACK_IDS) {
      const track = new Track(TRACK_CONFIGS[id]);
      const trackRepeat = new Track(TRACK_CONFIGS[id]);

      expect(track.boostPads.length, `${id} boost pad count`).toBeGreaterThanOrEqual(4);
      expect(track.boostPads.length, `${id} boost pad max count`).toBeLessThanOrEqual(5);
      expect(track.boostPads.map((p) => p.progress)).toEqual(trackRepeat.boostPads.map((p) => p.progress));

      for (const pad of track.boostPads) {
        expect(pad.progress).toBeGreaterThanOrEqual(BOOST_PAD_CONFIG.startExclusionMin);
        expect(pad.progress).toBeLessThanOrEqual(BOOST_PAD_CONFIG.startExclusionMax);
      }

      expect(track.turnChevrons.length, `${id} turn chevron count`).toBeGreaterThanOrEqual(6);
      expect(track.turnChevrons.length).toBe(trackRepeat.turnChevrons.length);
      for (const chevron of track.turnChevrons) {
        const nearest = track.getNearest2D(chevron.position.x, chevron.position.z);
        expect(Math.abs(nearest.lateralOffset)).toBeGreaterThan(track.fenceLimit);
      }

      expect(() => track.update(0.25)).not.toThrow();
      trackRepeat.dispose();
      track.dispose();
    }
  });

  it('Track.findBoostPadHit triggers on pad coordinates and returns null outside pad width or progress', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const pad = track.boostPads[0];
    expect(pad).toBeDefined();

    const exactHit = track.findBoostPadHit(pad.progress, pad.lateralOffset);
    expect(exactHit).not.toBeNull();
    expect(exactHit!.id).toBe(pad.id);

    const edgeHit = track.findBoostPadHit(pad.progress, pad.lateralOffset + pad.width * 0.5);
    expect(edgeHit?.id).toBe(pad.id);

    const lateralMiss = track.findBoostPadHit(pad.progress, pad.lateralOffset + pad.width * 0.5 + 1.2);
    expect(lateralMiss).toBeNull();

    const progressMiss = track.findBoostPadHit(wrapProgress(pad.progress + 0.05), pad.lateralOffset);
    expect(progressMiss).toBeNull();

    track.dispose();
  });

  it('differentiates surface physics: snow lateral decay is significantly slower than crystal/lava while meadow off-road drag is 0', () => {
    expect(TRACK_CONFIGS.meadow.surface.offRoadDrag).toBe(0);

    const runLateralDecay = (trackId: 'snow' | 'crystal' | 'lava'): number => {
      const track = new Track(TRACK_CONFIGS[trackId]);
      const kart = new PlayerKart(track);
      kart.placeAt(0.02, 0);
      kart.speed = 16;
      kart.lateralVelocity = 6.0;
      kart.isDrifting = false;
      for (let i = 0; i < 15; i += 1) {
        kart.integrate(1 / 60);
      }
      const remaining = Math.abs(kart.lateralVelocity);
      kart.dispose();
      track.dispose();
      return remaining;
    };

    const snowRemaining = runLateralDecay('snow');
    const crystalRemaining = runLateralDecay('crystal');
    const lavaRemaining = runLateralDecay('lava');

    expect(snowRemaining).toBeGreaterThan(crystalRemaining * 1.8);
    expect(snowRemaining).toBeGreaterThan(lavaRemaining * 1.8);

    // Meadow off-road drag stays 0: driving off-road matches on-road acceleration
    const meadowTrack = new Track(TRACK_CONFIGS.meadow);
    const onRoad = new PlayerKart(meadowTrack);
    const offRoad = new PlayerKart(meadowTrack);
    onRoad.placeAt(0.02, 0);
    offRoad.placeAt(0.02, 5.75);
    onRoad.updateTrackQuery();
    offRoad.updateTrackQuery();
    expect(offRoad.isOffRoad).toBe(true);
    const throttleInput = { ...NEUTRAL_INPUT, throttle: true };
    for (let i = 0; i < 60; i += 1) {
      onRoad.update(1 / 60, throttleInput, true);
      offRoad.update(1 / 60, throttleInput, true);
    }
    expect(offRoad.speed).toBeGreaterThan(11);
    expect(Math.abs(offRoad.speed - onRoad.speed)).toBeLessThan(1.5);
    onRoad.dispose();
    offRoad.dispose();
    meadowTrack.dispose();
  });

  it('PlayerKart and AiKart both exceed normal top speed when pad boost is applied', () => {
    const track = new Track(TRACK_CONFIGS.meadow);

    const player = new PlayerKart(track);
    player.placeAt(0.02, 0);
    player.speed = 23.5;
    player.applyBoost(
      BOOST_PAD_CONFIG.duration,
      BOOST_PAD_CONFIG.strength,
      BOOST_PAD_CONFIG.speedBonus,
      'pad',
    );
    const throttleInput = { ...NEUTRAL_INPUT, throttle: true };
    for (let i = 0; i < 12; i += 1) {
      player.update(1 / 60, throttleInput, true);
    }
    expect(player.boostSource).toBe('pad');
    expect(player.boostTimer).toBeGreaterThan(0);
    expect(player.speed).toBeGreaterThan(25.5);

    const ai = new AiKart('测试AI', COLORS.blue, track, { speed: 18, lookahead: 0.03, steeringBias: 0 });
    ai.placeAt(0.02, 0);
    ai.speed = 18;
    ai.applyBoost(
      BOOST_PAD_CONFIG.duration,
      BOOST_PAD_CONFIG.strength,
      BOOST_PAD_CONFIG.speedBonus,
      'pad',
    );
    for (let i = 0; i < 12; i += 1) {
      ai.update(1 / 60, true, 0.02);
    }
    expect(ai.boostSource).toBe('pad');
    expect(ai.boostTimer).toBeGreaterThan(0);
    expect(ai.speed).toBeGreaterThan(21);

    player.dispose();
    ai.dispose();
    track.dispose();
  });
});
