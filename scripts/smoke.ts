import { chromium, expect, type Page } from '@playwright/test';
import { mkdir, readdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

// Free-for-all smoke test: 3 players, lap rule, ×multipliers, starter rotation, undo, tie, resets, viewports.
const baseUrl = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:5173';
const screenshotDir = resolve('docs/screenshots');
await mkdir(screenshotDir, { recursive: true });
for (const file of await readdir(screenshotDir)) if (file.endsWith('.png')) await unlink(resolve(screenshotDir, file));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'no-preference' });
const host = await context.newPage();

interface StoredState {
  gameId: string;
  phase: string;
  scores: number[];
  turn: number;
  round: { index: number; multiplier: number; starter: number; question: { id: string }; slots: { rank: number; label: string; points: number }[] };
}

const readState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('fq:active-game-v2') ?? 'null') as StoredState);
const pressOnHost = async (key: string) => {
  await host.locator('.host-header h1').click(); // blur the answer input so shortcuts work
  await host.keyboard.press(key);
};
async function podiumScore(board: Page, name: string): Promise<number> {
  const label = (await board.locator('.podium').filter({ has: board.locator('.podium-name', { hasText: new RegExp(`^${name}$`) }) }).first().getAttribute('aria-label')) ?? '';
  return Number(/(\d+) Punkte/.exec(label)?.[1] ?? NaN);
}
const dran = (board: Page, name: string) => expect(board.locator('.podium.current .podium-name')).toHaveText(name);
const hostTurn = (name: string) => expect(host.locator('.turn-card')).toContainText(`${name} ist dran`);

try {
  // ───── Setup: validation, third player, avatar change ─────
  await host.goto(`${baseUrl}/setup`);
  await expect(host.getByRole('heading', { name: 'Familien-Quiz' })).toBeVisible();
  await host.getByRole('button', { name: '+ Spieler hinzufügen' }).click();
  const thirdName = host.getByLabel('Name Spieler 3');
  await expect(thirdName).toBeFocused();
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(host.getByRole('alert')).toContainText('Bitte jeden Namen ausfüllen');
  await thirdName.fill('anna');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(host.getByRole('alert')).toContainText('Jeder Name darf nur einmal vorkommen');
  await thirdName.fill('Cleo');
  const avatarButtons = host.locator('.avatar-pick');
  await expect(avatarButtons).toHaveCount(3);
  const labelsBefore = await avatarButtons.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  await avatarButtons.nth(2).click();
  const labelsAfter = await avatarButtons.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  if (labelsAfter[2] === labelsBefore[2]) throw new Error('Klick auf das Tier hat den Avatar nicht gewechselt.');
  if (new Set(labelsAfter).size !== 3) throw new Error(`Avatare nicht eindeutig: ${labelsAfter.join(' | ')}`);

  await host.getByLabel('Runden', { exact: true }).fill('');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  expect(await host.getByLabel('Runden', { exact: true }).evaluate((input) => Reflect.get(Reflect.get(input, 'validity'), 'valid'))).toBe(false);
  await host.getByLabel('Runden', { exact: true }).fill('2');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  expect(await host.getByLabel('Runden', { exact: true }).evaluate((input) => Reflect.get(Reflect.get(input, 'validity'), 'valid'))).toBe(false);
  await host.getByLabel('Runden', { exact: true }).fill('3');
  await host.getByLabel('Multiplikatoren').fill('2,foo,3');
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  await expect(host.getByRole('alert')).toContainText('Multiplikatoren müssen positive Zahlen sein');
  await host.getByLabel('Multiplikatoren').fill('2,1,3'); // round 1 is ×2 so the multiplier is observable
  await host.getByRole('checkbox', { name: 'Wiederholungen erlauben' }).check();
  await host.getByRole('button', { name: 'Spiel starten' }).click();
  await host.waitForURL('**/host');
  await expect(host.getByText('Runde 1/3')).toBeVisible();

  // ───── Board: handoff, isolation, hidden answers, audio ─────
  const first = await readState(host);
  if (!first?.gameId) throw new Error('Spiel-ID fehlt nach dem Setup.');
  const hiddenLabel = first.round.slots[0].label.toLocaleUpperCase('de-CH');
  const board = await context.newPage();
  await board.addInitScript(`(() => {
    const original = Storage.prototype.getItem;
    const reads = [];
    Object.defineProperty(window, '__fqStorageReads', { value: reads });
    Storage.prototype.getItem = function getItem(key) {
      reads.push(key);
      return original.call(this, key);
    };
  })()`);
  await board.goto(`${baseUrl}/board?intro=1`);
  await expect(board.locator('.board-stage')).toBeVisible();
  await expect.poll(() => board.evaluate(() => Reflect.get(globalThis, 'location').search)).toBe('');
  await expect(board.locator('.podium')).toHaveCount(3);
  await expect(board.locator('body')).not.toContainText(hiddenLabel);
  const boardStorageReads = await board.evaluate<string[]>('window.__fqStorageReads');
  if (boardStorageReads.some((key) => key.startsWith('fq:active-game') && key !== 'fq:active-game-id')) throw new Error('Das Brett hat den autoritativen Spielstand aus dem Speicher geladen.');
  await board.getByRole('button', { name: 'Ton aktivieren' }).click();
  await host.getByRole('button', { name: 'Ton' }).click();
  await expect.poll(() => board.evaluate(() => localStorage.getItem('fq:muted'))).toBe('1');
  await host.getByRole('button', { name: 'Stumm' }).click();
  await expect.poll(() => board.evaluate(() => localStorage.getItem('fq:muted'))).toBe('0');
  await host.screenshot({ path: resolve(screenshotDir, 'host-intro-1280x720.png') });

  // ───── Round 1: Anna starts, ×2, undo, duplicate, full lap of misses ─────
  await expect(board.locator('.round-bar')).toContainText('RUNDE 1/3 · ×2');
  await pressOnHost('n');
  await expect(board.locator('.board-stage')).toHaveAttribute('data-phase', 'playing');
  await dran(board, 'Anna');
  await hostTurn('Anna');
  const r1 = (await readState(host)).round;
  const slotCount = r1.slots.length;
  await pressOnHost('1');
  await expect.poll(() => podiumScore(board, 'Anna')).toBe(r1.slots[0].points * 2);
  expect(await podiumScore(board, 'Beat')).toBe(0);
  expect(await podiumScore(board, 'Cleo')).toBe(0);
  await dran(board, 'Beat');
  await host.screenshot({ path: resolve(screenshotDir, 'host-playing-1280x720.png') });
  await pressOnHost('z'); // undo the hit
  await expect.poll(() => podiumScore(board, 'Anna')).toBe(0);
  await expect(board.locator('.answer-row').first().locator('b')).toHaveText('--');
  await dran(board, 'Anna');
  await pressOnHost('1');
  await expect.poll(() => podiumScore(board, 'Anna')).toBe(r1.slots[0].points * 2);
  await dran(board, 'Beat');
  await host.getByPlaceholder('Antwort tippen …').fill(r1.slots[0].label); // duplicate of the revealed answer
  await host.keyboard.press('Enter');
  await expect(board.locator('.screen-status')).toContainText('SCHON GENANNT');
  await host.keyboard.press('r');
  await expect(board.locator('.screen-status')).not.toContainText('SCHON GENANNT');
  await dran(board, 'Beat'); // discard: same player tries again
  await pressOnHost('x');
  await dran(board, 'Cleo');
  await expect(board.locator('.pips i.on')).toHaveCount(1);
  await pressOnHost('x');
  await dran(board, 'Anna');
  await expect(board.locator('.pips i.on')).toHaveCount(2);
  await pressOnHost('x'); // third miss in a row = full lap for 3 players
  await expect(host.getByText('Rundenende', { exact: true })).toBeVisible();
  await expect(board.locator('.board-stage')).toHaveAttribute('data-phase', 'roundEnd');
  await expect(board.locator('.total-bar.leaders')).toContainText('ANNA');
  await expect(board.locator('.podium.leader .podium-name')).toHaveText('Anna');
  await expect(board.locator('.answer-row.end')).toHaveCount(slotCount - 1);
  const endDelays = await board.evaluate<string[]>(`Array.from(document.querySelectorAll('.answer-row.end'), (row) => getComputedStyle(row).animationDelay)`);
  if (new Set(endDelays).size < 2) throw new Error('Rundenende-Antworten werden nicht nacheinander eingeblendet.');
  expect(await podiumScore(board, 'Beat')).toBe(0);

  // ───── Round 2: starter rotates to Beat, reloads resync, host ends round ─────
  await pressOnHost('n');
  await expect(host.getByText('Runde 2/3')).toBeVisible();
  await expect(board.locator('.round-bar')).toContainText('RUNDE 2/3 · ×1');
  await pressOnHost('n');
  await dran(board, 'Beat');
  await hostTurn('Beat');
  const r2 = (await readState(host)).round;
  if (r2.starter !== 1) throw new Error(`Starter in Runde 2 sollte Spieler 1 sein, war ${r2.starter}.`);
  await pressOnHost('2');
  await expect.poll(() => podiumScore(board, 'Beat')).toBe(r2.slots[1].points);
  await dran(board, 'Cleo');
  await host.reload();
  await expect(host.getByText('Runde 2/3')).toBeVisible();
  await hostTurn('Cleo');
  await expect(host.locator('.scoreboard li', { hasText: 'Beat' }).locator('b')).toHaveText(String(r2.slots[1].points));
  await board.reload();
  await expect(board.locator('.podium')).toHaveCount(3);
  await dran(board, 'Cleo');
  expect(await podiumScore(board, 'Beat')).toBe(r2.slots[1].points);
  await expect(board.locator('.score-pop')).toHaveCount(0);
  await expect(board.locator('.board-stage')).not.toHaveClass(/mode-(reveal|miss)/);
  await expect(board.locator('.event-overlay')).toHaveCount(0);
  await pressOnHost('3'); // Cleo scores ×1
  await expect.poll(() => podiumScore(board, 'Cleo')).toBe(r2.slots[2].points);
  host.once('dialog', (dialog) => dialog.accept());
  await host.getByRole('button', { name: 'Runde beenden' }).click();
  await expect(board.locator('.board-stage')).toHaveAttribute('data-phase', 'roundEnd');
  await expect(board.locator('.answer-row.end')).toHaveCount(r2.slots.length - 2);
  await expect(board.locator('.podium-gain').first()).toBeVisible();
  await board.screenshot({ path: resolve(screenshotDir, 'board-live-round-end-1280x720.png') });

  // ───── Round 3: starter is Cleo, ×3, all answers revealed ends the round ─────
  await pressOnHost('n');
  await pressOnHost('n');
  await expect(host.getByText('Runde 3/3')).toBeVisible();
  await dran(board, 'Cleo');
  const before3 = await readState(host);
  if (before3.round.multiplier !== 3) throw new Error('Letzte Runde ist nicht ×3.');
  const cleoBefore = before3.scores[2];
  const r3 = before3.round;
  await pressOnHost('1');
  await expect.poll(() => podiumScore(board, 'Cleo')).toBe(cleoBefore + r3.slots[0].points * 3);
  await dran(board, 'Anna');
  for (let rank = 2; rank <= r3.slots.length; rank += 1) await pressOnHost(String(rank));
  await expect(board.locator('.board-stage')).toHaveAttribute('data-phase', 'roundEnd');
  await expect(board.locator('.answer-row.end')).toHaveCount(0);
  await pressOnHost('n');

  // ───── Game over: winner(s) ─────
  await expect(host.getByText('Finale', { exact: true })).toBeVisible();
  await expect(board.locator('.game-over')).toBeVisible();
  const finalState = await readState(host);
  const top = Math.max(...finalState.scores);
  const winners = ['Anna', 'Beat', 'Cleo'].filter((_, index) => finalState.scores[index] === top);
  await expect(board.locator('.podium.winner')).toHaveCount(winners.length);
  if (winners.length === 1) await expect(board.locator('.game-over strong').first()).toHaveText(`${winners[0].toUpperCase()} GEWINNT`);
  else await expect(board.locator('.game-over strong').first()).toHaveText('UNENTSCHIEDEN');
  await board.screenshot({ path: resolve(screenshotDir, 'board-live-game-over-1280x720.png') });

  // ───── Reset: same players, fresh game ─────
  await host.getByRole('button', { name: 'Neues Spiel (gleiche Spieler)' }).click();
  await expect(host.getByText('Runde 1/3')).toBeVisible();
  await expect.poll(async () => (await readState(host)).gameId).not.toBe(first.gameId);
  await expect(board.locator('.round-bar')).toContainText('RUNDE 1');
  await expect(host.getByRole('button', { name: 'Rückgängig' })).toBeDisabled();
  expect(await podiumScore(board, 'Anna')).toBe(0);

  // ───── Tie: nobody scores in 3 rounds (a lap of misses each) ─────
  for (let round = 1; round <= 3; round += 1) {
    await pressOnHost('n');
    await pressOnHost('n');
    await dran(board, ['Anna', 'Beat', 'Cleo'][round - 1]); // starter rotates through all three players
    for (let miss = 0; miss < 3; miss += 1) await pressOnHost('x');
    await expect(board.locator('.board-stage')).toHaveAttribute('data-phase', 'roundEnd');
    await expect(board.locator('.total-bar')).toContainText('KEINE PUNKTE');
  }
  await pressOnHost('n');
  await expect(board.locator('.game-over.tie')).toBeVisible();
  await expect(board.locator('.game-over strong').first()).toHaveText('UNENTSCHIEDEN');
  await expect(board.locator('.podium.winner')).toHaveCount(3);
  await board.screenshot({ path: resolve(screenshotDir, 'board-live-tie-1280x720.png') });

  // ───── Demo fixtures: layout at three viewports ─────
  const demo = await context.newPage();
  await demo.goto(`${baseUrl}/board?demo=1`);
  await demo.screenshot({ path: resolve(screenshotDir, 'board-title-1280x720.png') });
  const step = async (count: number) => { for (let index = 0; index < count; index += 1) await demo.keyboard.press('ArrowRight'); };
  await step(3); // 4 players, 6 answers
  await demo.screenshot({ path: resolve(screenshotDir, 'board-playing-4-players-1280x720.png') });
  await step(1); // 8 players, 8 answers
  await expect(demo.locator('.rows-8 .answer-row')).toHaveCount(8);
  await expect(demo.locator('.podium')).toHaveCount(8);
  await assertFits(demo, 'desktop');
  await demo.screenshot({ path: resolve(screenshotDir, 'board-8-players-1280x720.png') });
  await demo.setViewportSize({ width: 1920, height: 1080 });
  await assertFits(demo, 'full-hd');
  await demo.screenshot({ path: resolve(screenshotDir, 'board-8-players-1920x1080.png') });
  await demo.setViewportSize({ width: 390, height: 844 });
  await assertFits(demo, 'mobile');
  await demo.screenshot({ path: resolve(screenshotDir, 'board-8-players-390x844.png') });
  await demo.setViewportSize({ width: 1280, height: 720 });
  await step(1); // 10 players
  await expect(demo.locator('.podium')).toHaveCount(10);
  for (const [label, width, height] of [['10p-desktop', 1280, 720], ['10p-full-hd', 1920, 1080], ['10p-mobile', 390, 844]] as const) {
    await demo.setViewportSize({ width, height });
    await assertFits(demo, label);
  }
  await demo.setViewportSize({ width: 1280, height: 720 });
  await demo.screenshot({ path: resolve(screenshotDir, 'board-10-players-1280x720.png') });
  await step(3); // miss fixture (index 8)
  await demo.screenshot({ path: resolve(screenshotDir, 'board-miss-1280x720.png') });
  await step(4); // round-end tie fixture (index 12)
  await demo.screenshot({ path: resolve(screenshotDir, 'board-round-end-tie-1280x720.png') });
  await step(2); // game-over tie fixture (index 14)
  await demo.screenshot({ path: resolve(screenshotDir, 'board-game-over-tie-1280x720.png') });

  const reduced = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const reducedPage = await reduced.newPage();
  await reducedPage.goto(`${baseUrl}/board?demo=1`);
  const animation = await reducedPage.evaluate<string>("getComputedStyle(document.querySelector('.bulbs i')).animationName");
  if (animation !== 'none') throw new Error(`Reduced-motion bulb animation is ${animation}, expected none.`);
  await reducedPage.screenshot({ path: resolve(screenshotDir, 'board-reduced-motion-1280x720.png') });
  await reduced.close();

  console.log(`Browser smoke passed: setup validation (names, rounds, multipliers), 3rd player + avatar change, intro handoff, audio activation/mute, DRAN rotation, hit ×multiplier for the guesser only, undo, duplicate discard, full-lap round end with staggered answers, host "Runde beenden", starter rotation, host/board reload resync, game-over winner, reset with same players, tie game, BroadcastChannel sync, isolated board storage, hidden-answer safety, 1920×1080, 1280×720, 390×844, reduced motion. Screenshots: ${screenshotDir}`);
} finally {
  await browser.close();
}

async function assertFits(page: Page, label: string) {
  const layout = await page.evaluate<{ viewport: { width: number; height: number }; scroll: { width: number; height: number }; marquee: { left: number; top: number; right: number; bottom: number }; podiums: { left: number; right: number; bottom: number } | null }>(`(() => {
    const rect = (selector) => { const el = document.querySelector(selector); return el ? el.getBoundingClientRect() : null; };
    const marquee = rect('.marquee');
    const podiums = rect('.podiums');
    return {
      viewport: { width: innerWidth, height: innerHeight },
      scroll: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
      marquee: { left: marquee.left, top: marquee.top, right: marquee.right, bottom: marquee.bottom },
      podiums: podiums && { left: podiums.left, right: podiums.right, bottom: podiums.bottom },
    };
  })()`);
  if (layout.scroll.width > layout.viewport.width || layout.scroll.height > layout.viewport.height) throw new Error(`${label}: Board scrolls outside the viewport.`);
  if (layout.marquee.left < 0 || layout.marquee.top < 0 || layout.marquee.right > layout.viewport.width || layout.marquee.bottom > layout.viewport.height) throw new Error(`${label}: Marquee is clipped.`);
  if (layout.podiums && (layout.podiums.left < 0 || layout.podiums.right > layout.viewport.width + 1 || layout.podiums.bottom > layout.viewport.height + 1)) throw new Error(`${label}: Podiums are clipped.`);
}
