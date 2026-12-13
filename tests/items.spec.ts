import { expect, test } from '@playwright/test';
import { debugAdvance, debugState, startMode } from './helpers';

test('拾取氮气瓶更新道具槽、6秒后刷新光球，按 E 激活蓝色氮气加速', async ({ page }) => {
  await startMode(page, 'time-trial', 'meadow');
  await debugAdvance(page, 4);

  const initial = await debugState(page);
  const orbs = (initial.items as {
    orbs: Array<{ id: number; itemType: string; progress: number; lateralOffset: number; active: boolean }>;
  }).orbs;
  const nitroOrb = orbs.find((o) => o.itemType === 'nitro')!;
  expect(nitroOrb).toBeDefined();

  // Place player just before nitro orb and drive through it
  const startProgress = ((nitroOrb.progress - 0.012) % 1 + 1) % 1;
  await page.evaluate(
    ({ progress, lateralOffset }) => window.__gameDebug?.setKartProgress(0, progress, lateralOffset, 16),
    { progress: startProgress, lateralOffset: nitroOrb.lateralOffset },
  );

  await page.keyboard.down('w');
  const pickupCheck = await page.evaluate((orbId) => {
    for (let step = 0; step < 30; step += 1) {
      window.__gameDebug?.advance(0.05);
      const st = window.__gameDebug?.getState();
      const player = st?.player as { heldItem: string | null } | undefined;
      if (player?.heldItem === 'nitro') {
        const orbState = (st?.items as { orbs: Array<{ id: number; active: boolean; respawnTimer: number }> }).orbs.find(
          (o) => o.id === orbId,
        );
        return { heldItem: player.heldItem, orbActive: orbState?.active, respawnTimer: orbState?.respawnTimer };
      }
    }
    return null;
  }, nitroOrb.id);
  await page.keyboard.up('w');

  expect(pickupCheck).not.toBeNull();
  expect(pickupCheck!.heldItem).toBe('nitro');
  expect(pickupCheck!.orbActive).toBe(false);
  expect(pickupCheck!.respawnTimer).toBeGreaterThan(5);

  const slot = page.getByTestId('item-slot');
  await expect(slot).toBeVisible();
  await expect(slot).toContainText('氮气瓶');
  await expect(slot).toContainText('NITRO');
  await expect(slot).toHaveClass(/has-nitro/);

  // Advance 6.2s -> picked-up orb respawns while player still holds nitro
  await debugAdvance(page, 6.2);
  const afterRespawn = await debugState(page);
  const respawnedOrb = (afterRespawn.items as { orbs: Array<{ id: number; active: boolean }> }).orbs.find(
    (o) => o.id === nitroOrb.id,
  )!;
  expect(respawnedOrb.active).toBe(true);

  // Press E to consume slot and trigger Nitro boost
  await page.evaluate(() => window.__gameDebug?.setKartProgress(0, 0.03, 0, 22));
  await page.keyboard.down('w');
  await page.keyboard.press('e');
  const nitroActive = await page.evaluate(() => {
    window.__gameDebug?.advance(0.2);
    const st = window.__gameDebug?.getState();
    return st?.player as {
      heldItem: string | null;
      boostSource: string;
      boostTimer: number;
      speed: number;
      exhaustFlameActive: boolean;
    };
  });
  await page.keyboard.up('w');

  expect(nitroActive.heldItem).toBeNull();
  expect(nitroActive.boostSource).toBe('nitro');
  expect(nitroActive.boostTimer).toBeGreaterThan(0.5);
  expect(nitroActive.speed).toBeGreaterThan(26);
  expect(nitroActive.exhaustFlameActive).toBe(true);
});

test('按 Shift 激活能量护盾后 HUD 显示激活状态，且在多人模式中高速撞击前方 AI 可无损淘汰对手', async ({ page }) => {
  await startMode(page, 'race', 'meadow');
  await debugAdvance(page, 4);

  // Give player a shield item and activate via Shift
  await page.evaluate(() => window.__gameDebug?.givePlayerItem('shield'));
  const slot = page.getByTestId('item-slot');
  await expect(slot).toContainText('能量护盾');
  await expect(slot).toContainText('SHIELD');

  await page.keyboard.press('Shift');
  const shieldState = await page.evaluate(() => {
    window.__gameDebug?.advance(0.05);
    return window.__gameDebug?.getState();
  });
  const shieldedPlayer = shieldState?.player as { heldItem: string | null; hasShield: boolean; shieldTimer: number };
  expect(shieldedPlayer.heldItem).toBeNull();
  expect(shieldedPlayer.hasShield).toBe(true);
  expect(shieldedPlayer.shieldTimer).toBeGreaterThan(4.0);
  await expect(slot).toHaveClass(/shield-active/);
  await expect(slot).toContainText('护盾');

  // Position player right behind AI kart #1 and ram it cleanly
  await page.evaluate(() => {
    window.__gameDebug?.setKartProgress(1, 0.20, 0, 8);
    window.__gameDebug?.setKartProgress(0, 0.193, 0, 22);
  });

  await page.keyboard.down('w');
  const ramOutcome = await page.evaluate(() => {
    window.__gameDebug?.advance(0.3);
    return window.__gameDebug?.getState();
  });
  await page.keyboard.up('w');

  const karts = ramOutcome?.karts as Array<{ destroyed: boolean; speed: number; hasShield: boolean }>;
  expect(karts[1].destroyed).toBe(true);
  expect(karts[0].hasShield).toBe(true);
  expect(karts[0].speed).toBeGreaterThan(18);
});
