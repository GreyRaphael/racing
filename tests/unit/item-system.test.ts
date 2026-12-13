import { describe, expect, it } from 'vitest';
import {
  BOOST_PAD_CONFIG,
  COLORS,
  ITEM_CONFIG,
  TRACK_CONFIGS,
  TRACK_IDS,
} from '../../src/game/constants';
import { AiKart } from '../../src/game/kart/AiKart';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { CollisionSystem } from '../../src/game/systems/CollisionSystem';
import { ItemSystem } from '../../src/game/systems/ItemSystem';
import { Track } from '../../src/game/track/Track';

const THROTTLE_INPUT = {
  throttle: true,
  brake: false,
  left: false,
  right: false,
  drift: false,
  resetPressed: false,
  pausePressed: false,
  mutePressed: false,
};

function circularProgressDiff(a: number, b: number): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, 1 - diff);
}

describe('Batch 3: Minimalist 2-item system (Nitro & Shield)', () => {
  it('spawns 6 deterministic orbs (3 nitro, 3 shield) clear of start/finish zone and boost pads across all 9 tracks', () => {
    for (const id of TRACK_IDS) {
      const track = new Track(TRACK_CONFIGS[id]);
      const items1 = new ItemSystem(track);
      const items2 = new ItemSystem(track);

      expect(items1.orbs).toHaveLength(ITEM_CONFIG.orbCount);
      expect(items1.orbs.map((o) => o.progress)).toEqual(items2.orbs.map((o) => o.progress));
      expect(items1.orbs.filter((o) => o.itemType === 'nitro')).toHaveLength(3);
      expect(items1.orbs.filter((o) => o.itemType === 'shield')).toHaveLength(3);

      for (const orb of items1.orbs) {
        expect(orb.progress).toBeGreaterThanOrEqual(BOOST_PAD_CONFIG.startExclusionMin);
        expect(orb.progress).toBeLessThanOrEqual(BOOST_PAD_CONFIG.startExclusionMax);
        for (const pad of track.boostPads) {
          expect(circularProgressDiff(orb.progress, pad.progress)).toBeGreaterThanOrEqual(0.03);
        }
      }

      items2.dispose();
      items1.dispose();
      track.dispose();
    }
  });

  it('picks up active orb into single slot, ignores second orb while holding an item, and respawns orb after 6.0s', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const items = new ItemSystem(track);
    const player = new PlayerKart(track);

    const orb0 = items.orbs[0];
    const orb1 = items.orbs[1];
    expect(orb0.itemType).toBe('nitro');
    expect(orb1.itemType).toBe('shield');

    // Move onto orb0 -> picks up nitro and deactivates orb0
    player.placeAt(orb0.progress, orb0.lateralOffset);
    const firstUpdate = items.update(1 / 60, [player], true);
    expect(firstUpdate.pickups).toHaveLength(1);
    expect(firstUpdate.pickups[0].item).toBe('nitro');
    expect(player.heldItem).toBe('nitro');
    expect(orb0.active).toBe(false);
    expect(orb0.respawnTimer).toBeCloseTo(ITEM_CONFIG.respawnSeconds, 4);

    // Move onto orb1 while holding nitro -> orb1 must NOT be consumed
    player.placeAt(orb1.progress, orb1.lateralOffset);
    const secondUpdate = items.update(1 / 60, [player], true);
    expect(secondUpdate.pickups).toHaveLength(0);
    expect(player.heldItem).toBe('nitro');
    expect(orb1.active).toBe(true);

    // Move player away and advance 6.0s -> orb0 respawns cleanly
    player.placeAt(0.02, 0);
    for (let i = 0; i < 60; i += 1) {
      items.update(0.1, [player], true);
    }
    expect(orb0.active).toBe(true);
    expect(orb0.respawnTimer).toBe(0);

    player.dispose();
    items.dispose();
    track.dispose();
  });

  it('activates nitro with boostSource="nitro" raising top speed above normal and activates 5s shield', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const items = new ItemSystem(track);
    const player = new PlayerKart(track);
    player.placeAt(0.02, 0);
    player.speed = 23.5;

    player.heldItem = 'nitro';
    const activatedNitro = items.activateForKart(player);
    expect(activatedNitro).toBe('nitro');
    expect(player.heldItem).toBeNull();
    expect(player.boostSource).toBe('nitro');
    expect(player.boostTimer).toBeCloseTo(ITEM_CONFIG.nitro.duration, 4);

    for (let i = 0; i < 12; i += 1) {
      player.update(1 / 60, THROTTLE_INPUT, true);
    }
    expect(player.speed).toBeGreaterThan(28);

    player.heldItem = 'shield';
    const activatedShield = items.activateForKart(player);
    expect(activatedShield).toBe('shield');
    expect(player.heldItem).toBeNull();
    expect(player.shieldTimer).toBeCloseTo(ITEM_CONFIG.shield.duration, 4);
    expect(player.hasShield).toBe(true);

    player.dispose();
    items.dispose();
    track.dispose();
  });

  it('protects shielded kart on fence hits and rear impacts while allowing shielded ram of opponent ahead', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const collision = new CollisionSystem(track);

    // 1. Shielded fence glide preserves speed
    const shielded = new PlayerKart(track);
    shielded.placeAt(0.05, 7.2);
    shielded.speed = 22;
    shielded.shieldTimer = 4.0;
    const fenceRes = collision.resolve([shielded]);
    expect(fenceRes.results.get(shielded)?.fenceHit).toBe(true);
    expect(shielded.speed).toBeCloseTo(22, 2);

    // 2. Shielded front kart cannot be destroyed by high-speed rear impact and retains speed
    const frontShielded = new PlayerKart(track);
    const rearAttacker = new AiKart('追击者', COLORS.blue, track, { speed: 22, lookahead: 0.03, steeringBias: 0 });
    frontShielded.placeAt(0.15, 0);
    frontShielded.speed = 12;
    frontShielded.shieldTimer = 4.0;
    rearAttacker.placeAt(0.147, 0);
    rearAttacker.speed = 26;
    const protectedRes = collision.resolve([frontShielded, rearAttacker]);
    expect(protectedRes.vehicleCollisions).toHaveLength(1);
    expect(protectedRes.vehicleCollisions[0].front).toBe(frontShielded);
    expect(protectedRes.vehicleCollisions[0].destructiveCandidate).toBe(false);
    expect(frontShielded.speed).toBeCloseTo(12, 2);

    // 3. Shielded rear kart rams unshielded front kart cleanly (shieldRam=true, destructiveCandidate=true)
    const frontTarget = new AiKart('目标车', COLORS.yellow, track, { speed: 15, lookahead: 0.03, steeringBias: 0 });
    const rearRammer = new PlayerKart(track);
    frontTarget.placeAt(0.25, 0);
    frontTarget.speed = 15;
    rearRammer.placeAt(0.247, 0);
    rearRammer.speed = 18; // closingSpeed ~ 3.0 >= 1.2 (below unshielded 4.5 threshold!)
    rearRammer.shieldTimer = 4.0;
    const ramRes = collision.resolve([rearRammer, frontTarget]);
    expect(ramRes.vehicleCollisions).toHaveLength(1);
    expect(ramRes.vehicleCollisions[0].front).toBe(frontTarget);
    expect(ramRes.vehicleCollisions[0].rear).toBe(rearRammer);
    expect(ramRes.vehicleCollisions[0].shieldRam).toBe(true);
    expect(ramRes.vehicleCollisions[0].destructiveCandidate).toBe(true);
    expect(rearRammer.speed).toBeCloseTo(18, 2);

    shielded.dispose();
    frontShielded.dispose();
    rearAttacker.dispose();
    frontTarget.dispose();
    rearRammer.dispose();
    track.dispose();
  });

  it('AI activates nitro on straightaways and shield when near opponents', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const items = new ItemSystem(track);
    const player = new PlayerKart(track);
    const ai = new AiKart('小蓝', COLORS.blue, track, { speed: 19, lookahead: 0.03, steeringBias: 0 });

    // AI with nitro on straightaway activates immediately
    ai.placeAt(0.1, 0);
    ai.speed = 16;
    ai.steering = 0.05;
    ai.heldItem = 'nitro';
    const nitroEvents = items.updateAiUsage(1 / 60, [ai], [player, ai], true);
    expect(nitroEvents).toHaveLength(1);
    expect(nitroEvents[0].item).toBe('nitro');
    expect(ai.heldItem).toBeNull();
    expect(ai.boostSource).toBe('nitro');

    // AI with shield near player activates shield
    player.placeAt(0.11, 0);
    ai.placeAt(0.105, 0); // ~1.5m away (< 8m)
    ai.heldItem = 'shield';
    const shieldEvents = items.updateAiUsage(1 / 60, [ai], [player, ai], true);
    expect(shieldEvents).toHaveLength(1);
    expect(shieldEvents[0].item).toBe('shield');
    expect(ai.heldItem).toBeNull();
    expect(ai.hasShield).toBe(true);

    player.dispose();
    ai.dispose();
    items.dispose();
    track.dispose();
  });
});
