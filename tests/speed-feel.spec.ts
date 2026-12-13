import { expect, test } from '@playwright/test';
import { debugAdvance, debugState, startMode } from './helpers';

test('倒计时末段踩油门触发完美起步加速并显示横幅与尾焰', async ({ page }) => {
  await startMode(page, 'time-trial', 'meadow');

  // Advance to the final 0.7s window of the 3s countdown without throttle
  await debugAdvance(page, 2.3);
  const preArmed = await debugState(page);
  expect(preArmed.phase).toBe('countdown');
  expect((preArmed.player as { speed: number }).speed).toBe(0);

  // Engage throttle during the final 0.85s window and cross into racing
  await page.keyboard.down('w');
  await debugAdvance(page, 0.8);

  const triggered = await debugState(page);
  expect(triggered.phase).toBe('racing');
  const startBoost = triggered.startBoost as { state: string; feedbackTimer: number };
  expect(startBoost.state).toBe('triggered');
  expect(startBoost.feedbackTimer).toBeGreaterThan(0);

  const player = triggered.player as { boostSource: string; boostTimer: number; exhaustFlameActive: boolean; speed: number };
  expect(player.boostSource).toBe('start');
  expect(player.boostTimer).toBeGreaterThan(0);
  expect(player.exhaustFlameActive).toBe(true);
  expect(player.speed).toBeGreaterThan(10);

  await expect(page.getByTestId('start-boost-banner')).toBeVisible();
  await page.keyboard.up('w');
});

test('漂移产生胎印、撞墙触发镜头震动且雪地与熔岩赛道切换对应天气粒子', async ({ page }) => {
  await startMode(page, 'time-trial', 'meadow');
  await debugAdvance(page, 3.2);

  // Drift at speed to emit skid marks
  await page.keyboard.down('w');
  await debugAdvance(page, 0.6);
  await page.keyboard.down('d');
  await page.keyboard.down(' ');
  await debugAdvance(page, 0.7);
  await page.keyboard.up(' ');
  await page.keyboard.up('d');
  await page.keyboard.up('w');

  const afterDrift = await debugState(page);
  const skidMarks = afterDrift.skidMarks as { activeCount: number; totalEmitted: number; capacity: number };
  expect(skidMarks.activeCount).toBeGreaterThan(0);
  expect(skidMarks.totalEmitted).toBeGreaterThan(0);

  // Clear any collision cooldown from drifting, then trigger fence collision atomically
  await page.evaluate(() => {
    window.__gameDebug?.setPlayerProgress(0.05, 0);
    window.__gameDebug?.advance(0.25);
  });
  const afterFenceHit = await page.evaluate(() => {
    window.__gameDebug?.setPlayerLateral(12);
    window.__gameDebug?.advance(0.05);
    return window.__gameDebug?.getState();
  });
  const cameraShake = (afterFenceHit as Record<string, unknown>).cameraShake as {
    enabled: boolean;
    intensity: number;
    offset: { x: number; y: number; z: number };
  };
  expect(cameraShake.enabled).toBe(true);
  expect(cameraShake.intensity).toBeGreaterThan(0);

  // Switch tracks to verify theme-specific ambient weather profiles
  await page.evaluate(() => window.__gameDebug?.setTrack('snow'));
  const snowState = await debugState(page);
  expect((snowState.weather as { type: string; particleCount: number }).type).toBe('snow');
  expect((snowState.weather as { type: string; particleCount: number }).particleCount).toBe(220);

  await page.evaluate(() => window.__gameDebug?.setTrack('lava'));
  const lavaState = await debugState(page);
  expect((lavaState.weather as { type: string; particleCount: number }).type).toBe('embers');
});
