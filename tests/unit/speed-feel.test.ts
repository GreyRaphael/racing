import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COLORS, TRACK_CONFIGS, TRACK_IDS } from '../../src/game/constants';
import { AiKart } from '../../src/game/kart/AiKart';
import { PlayerKart } from '../../src/game/kart/PlayerKart';
import { CameraSystem } from '../../src/game/systems/CameraSystem';
import { RaceSystem } from '../../src/game/systems/RaceSystem';
import { SkidMarkSystem } from '../../src/game/systems/SkidMarkSystem';
import { WEATHER_PROFILES, WeatherSystem } from '../../src/game/systems/WeatherSystem';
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

describe('Batch 2 — Speed Feel & Game Juice', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('triggers Start Boost only when throttle is timed inside final 0.85s window and not when held from 3.0s', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    const ai = [new AiKart('小蓝', COLORS.blue, track, { speed: 19.5, lookahead: 0.026, steeringBias: 0 })];
    const race = new RaceSystem(player, ai, new TimeTrialRecords(), 'meadow');

    // Case 1: Timed throttle during final 0.85s window
    race.begin('time-trial');
    for (let i = 0; i < 138; i += 1) {
      race.updateStartBoostInput(false);
      race.update(1 / 60);
    }
    expect(race.phase).toBe('countdown');
    expect(race.countdownTimer).toBeLessThanOrEqual(0.85);
    expect(player.speed).toBe(0);

    race.updateStartBoostInput(true);
    expect(race.startBoostState).toBe('armed');
    expect(player.speed).toBe(0);

    for (let i = 0; i < 48; i += 1) {
      if (race.phase === 'countdown') race.updateStartBoostInput(true);
      race.update(1 / 60);
    }
    expect(race.phase).toBe('racing');
    expect(race.startBoostState).toBe('triggered');
    expect(race.consumeStartBoostTriggered()).toBe(true);
    expect(race.consumeStartBoostTriggered()).toBe(false);
    expect(player.boostSource).toBe('start');
    expect(player.boostTimer).toBeGreaterThan(0);
    expect(player.speed).toBeGreaterThan(0);

    // Case 2: Holding throttle continuously from 3.0s locks out Start Boost
    race.begin('time-trial');
    for (let i = 0; i < 190; i += 1) {
      if (race.phase === 'countdown') {
        race.updateStartBoostInput(true);
        expect(player.speed).toBe(0);
      }
      race.update(1 / 60);
    }
    expect(race.phase).toBe('racing');
    expect(race.startBoostState).toBe('missed');
    expect(race.consumeStartBoostTriggered()).toBe(false);
    expect(player.boostTimer).toBe(0);
    expect(player.boostSource).toBe('none');

    player.dispose();
    ai[0].dispose();
    track.dispose();
  });

  it('produces deterministic damped camera shake offset, decays to 0, and respects setShakeEnabled(false)', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    player.placeAt(0.05, 0);
    const camera = new THREE.PerspectiveCamera(61, 16 / 9, 0.25, 750);
    const cameraSystem = new CameraSystem(camera);
    cameraSystem.snapTo(player);

    cameraSystem.addShake(0.35, 0.25);
    cameraSystem.update(1 / 60, player);
    const active = cameraSystem.getShakeDebugState();
    expect(active.enabled).toBe(true);
    expect(active.intensity).toBeGreaterThan(0);
    expect(Math.hypot(active.offset.x, active.offset.y, active.offset.z)).toBeGreaterThan(0);

    for (let i = 0; i < 30; i += 1) {
      cameraSystem.update(1 / 60, player);
    }
    const decayed = cameraSystem.getShakeDebugState();
    expect(decayed.intensity).toBe(0);
    expect(decayed.offset).toEqual({ x: 0, y: 0, z: 0 });

    cameraSystem.setShakeEnabled(false);
    cameraSystem.addShake(0.4, 0.25);
    cameraSystem.update(1 / 60, player);
    const disabled = cameraSystem.getShakeDebugState();
    expect(disabled.enabled).toBe(false);
    expect(disabled.intensity).toBe(0);
    expect(disabled.offset).toEqual({ x: 0, y: 0, z: 0 });

    player.dispose();
    track.dispose();
  });

  it('toggles Kart exhaust flames with boostTimer and switches flame colors by boostSource', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    expect(player.exhaust).toBeDefined();

    player.updateVisual(1 / 60);
    expect(player.exhaustFlameActive).toBe(false);
    expect(player.exhaust!.outerMeshes.every((m) => !m.visible)).toBe(true);

    player.applyBoost(1.0, 5.5, 3.0, 'drift');
    player.updateVisual(1 / 60);
    expect(player.exhaustFlameActive).toBe(true);
    expect(player.exhaust!.outerMeshes.every((m) => m.visible)).toBe(true);
    expect(player.exhaust!.outerMaterial.color.getHex()).toBe(0xff7b1c);
    expect(player.exhaust!.innerMaterial.color.getHex()).toBe(0xfff1a8);

    player.applyBoost(1.0, 9.0, 0, 'pad');
    player.updateVisual(1 / 60);
    expect(player.exhaust!.outerMaterial.color.getHex()).toBe(0x20e0ff);
    expect(player.exhaust!.innerMaterial.color.getHex()).toBe(0xd8ffff);

    player.applyBoost(1.5, 13.0, 0, 'nitro');
    player.updateVisual(1 / 60);
    expect(player.exhaust!.outerMaterial.color.getHex()).toBe(0x1c7cff);
    expect(player.exhaust!.innerMaterial.color.getHex()).toBe(0xaee8ff);

    player.updateBoostTimers(2.0);
    player.updateVisual(1 / 60);
    expect(player.exhaustFlameActive).toBe(false);
    expect(player.exhaust!.outerMeshes.every((m) => !m.visible)).toBe(true);

    player.dispose();
    track.dispose();
  });

  it('emits drift & braking skid marks, wraps ring buffer past capacity, and resets on clear()', () => {
    const track = new Track(TRACK_CONFIGS.meadow);
    const player = new PlayerKart(track);
    const skidMarks = new SkidMarkSystem(12);
    skidMarks.setTrackTheme('meadow');

    player.placeAt(0.05, 0);
    player.speed = 18;
    player.isDrifting = true;

    for (let i = 0; i < 12; i += 1) {
      player.position.addScaledVector(player.getForward(), 0.8);
      skidMarks.update([player], false);
    }

    const wrapped = skidMarks.getDebugState();
    expect(wrapped.capacity).toBe(12);
    expect(wrapped.activeCount).toBe(12);
    expect(wrapped.totalEmitted).toBeGreaterThan(12);

    skidMarks.clear();
    expect(skidMarks.getDebugState()).toEqual({ activeCount: 0, totalEmitted: 0, capacity: 12 });

    // Hard braking emits skid marks even without drifting
    player.isDrifting = false;
    player.speed = 16;
    skidMarks.update([player], true);
    player.position.addScaledVector(player.getForward(), 0.8);
    skidMarks.update([player], true);
    expect(skidMarks.getDebugState().activeCount).toBeGreaterThan(0);

    skidMarks.dispose();
    player.dispose();
    track.dispose();
  });

  it('updates WeatherSystem across all 9 track profiles without NaN and wraps around moving anchor', () => {
    const weather = new WeatherSystem('meadow');
    const anchor = new THREE.Vector3();

    for (let t = 0; t < TRACK_IDS.length; t += 1) {
      const id = TRACK_IDS[t];
      weather.setTrack(id);
      anchor.set(t * 30 - 60, t * 2.5, t * -22 + 40);
      weather.update(0.15, anchor);

      const debug = weather.getDebugState();
      expect(debug.type).toBe(WEATHER_PROFILES[id].type);
      expect(debug.particleCount).toBe(220);
      expect(debug.enabled).toBe(true);

      const attr = weather.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i += 1) {
        const x = attr.getX(i);
        const y = attr.getY(i);
        const z = attr.getZ(i);
        expect(Number.isFinite(x)).toBe(true);
        expect(Number.isFinite(y)).toBe(true);
        expect(Number.isFinite(z)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(anchor.x - 27.001);
        expect(x).toBeLessThanOrEqual(anchor.x + 27.001);
        expect(y).toBeGreaterThanOrEqual(anchor.y - 2.001);
        expect(y).toBeLessThanOrEqual(anchor.y + 20.001);
        expect(z).toBeGreaterThanOrEqual(anchor.z - 27.001);
        expect(z).toBeLessThanOrEqual(anchor.z + 27.001);
      }
    }

    weather.dispose();
  });
});
