import { expect, test } from '@playwright/test';
import { debugAdvance, debugState, selectTrack, startMode } from './helpers';

test('驶过加速带后速度超过常规巡航并设置 pad 加速来源随后平滑衰减', async ({ page }) => {
  await startMode(page, 'time-trial', 'meadow');
  await debugAdvance(page, 4);

  const initial = await debugState(page);
  const boostPads = initial.boostPads as Array<{ id: number; progress: number; lateralOffset: number }>;
  expect(boostPads.length).toBeGreaterThanOrEqual(4);

  const pad = boostPads[0];
  const startProgress = ((pad.progress - 0.018) % 1 + 1) % 1;
  await page.evaluate(
    ({ progress, lateralOffset }) => window.__gameDebug?.setPlayerProgress(progress, lateralOffset),
    { progress: startProgress, lateralOffset: pad.lateralOffset },
  );

  await page.keyboard.down('w');
  const boostSample = await page.evaluate(() => {
    let hitPlayer: { boostSource: string; boostTimer: number; speed: number } | null = null;
    for (let step = 0; step < 30; step += 1) {
      window.__gameDebug?.advance(0.05);
      const current = window.__gameDebug?.getState();
      const player = current?.player as { boostSource: string; boostTimer: number; speed: number } | undefined;
      if (player && player.boostSource === 'pad') {
        hitPlayer = player;
        break;
      }
    }
    window.__gameDebug?.advance(0.45);
    const after = window.__gameDebug?.getState();
    const boostedPlayer = after?.player as { boostSource: string; boostTimer: number; speed: number } | undefined;
    return { hitPlayer, boostedPlayer };
  });

  expect(boostSample.hitPlayer).not.toBeNull();
  expect(boostSample.hitPlayer!.boostSource).toBe('pad');
  expect(boostSample.hitPlayer!.boostTimer).toBeGreaterThan(0);
  expect(boostSample.boostedPlayer?.boostSource).toBe('pad');
  expect(boostSample.boostedPlayer?.boostTimer).toBeGreaterThan(0);
  expect(boostSample.boostedPlayer?.speed).toBeGreaterThan(24.5);

  await page.keyboard.up('w');
  await debugAdvance(page, 1.3);
  const decayed = await debugState(page);
  const decayedPlayer = decayed.player as { boostSource: string; boostTimer: number };
  expect(decayedPlayer.boostTimer).toBe(0);
  expect(decayedPlayer.boostSource).toBe('none');
});

test('切换 meadow、snow、crystal 赛道暴露不同表面物理、弯道警示牌并保持景观净空 >= 8.0m', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('track-menu')).toBeVisible();

  const expected = [
    { id: 'meadow' as const, type: 'grass', lateralGrip: 9.0, offRoadDrag: 0 },
    { id: 'snow' as const, type: 'ice', lateralGrip: 4.6, offRoadDrag: 1.2 },
    { id: 'crystal' as const, type: 'crystal', lateralGrip: 11.2, offRoadDrag: 1.4 },
  ];

  for (const item of expected) {
    await selectTrack(page, item.id);
    const state = await debugState(page);
    expect(state.trackId).toBe(item.id);

    const surface = state.surface as { type: string; lateralGrip: number; offRoadDrag: number };
    expect(surface.type).toBe(item.type);
    expect(surface.lateralGrip).toBeCloseTo(item.lateralGrip, 3);
    expect(surface.offRoadDrag).toBeCloseTo(item.offRoadDrag, 3);

    const pads = state.boostPads as Array<{ progress: number }>;
    expect(pads.length).toBeGreaterThanOrEqual(4);

    const turnChevrons = state.turnChevrons as { count: number };
    expect(turnChevrons.count).toBeGreaterThanOrEqual(6);

    const clearance = state.sceneryClearance as {
      propCount: number;
      minDistanceToCenter: number;
      minLateralOffset: number;
    };
    expect(clearance.minDistanceToCenter).toBeGreaterThanOrEqual(8.0);
    expect(clearance.minLateralOffset).toBeGreaterThanOrEqual(8.0);
  }
});
