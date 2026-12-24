//
// Copyright 2026 DXOS.org
//

import { type Page, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runDx } from '../dx.ts';
import { APP_URL } from './server.ts';

test.describe.serial('DX_HOST', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'The browser is not what these tests cover.');

  let home: string;
  let page: Page;

  const dx = (...args: string[]) => runDx(args, { host: APP_URL, home });

  /** Ids of the spaces `dx` lists, or `undefined` if it fails. */
  const listSpaces = async (): Promise<string[] | undefined> => {
    const { status, stdout } = await dx('space', 'list', '--json');
    if (status !== 0) {
      return undefined;
    }
    const spaces: { id: string }[] = JSON.parse(stdout);
    return spaces.map(({ id }) => id);
  };

  test.beforeAll(async ({ browser }) => {
    home = await mkdtemp(join(tmpdir(), 'cli-e2e-'));
    page = await browser.newPage();
  });

  test.afterAll(async () => {
    await page?.close();
    await rm(home, { recursive: true, force: true });
  });

  test('fails with a clear message while the app is not open', async () => {
    const { status, stderr, stdout } = await dx('space', 'list');
    expect(status).toBe(1);
    expect(stdout + stderr).toContain('Composer is not open on this dev server');

    // Printing help needs no app.
    expect((await dx('--help')).status).toBe(0);
  });

  test('lists the spaces of the app', async () => {
    await page.goto(APP_URL);
    await page.getByTestId('treeView.userAccount').waitFor({ timeout: 240_000 });
    await page.waitForURL(/\/w\/B[A-Z0-9]{32}\//);
    const [, current] = page.url().match(/\/w\/(B[A-Z0-9]{32})\//) ?? [];

    // A cold dev server reloads the page as it discovers dependencies, which drops the connection.
    await expect.poll(listSpaces, { timeout: 60_000 }).toContain(current);
  });

  test('creates a space in the app', async () => {
    const name = `Created by dx ${Date.now()}`;
    const { status, stderr } = await dx('space', 'create', '--name', name);
    expect(status, stderr).toBe(0);
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 });
  });

  test('fails when the app goes away', async () => {
    await page.goto('about:blank');
    await expect.poll(listSpaces, { timeout: 30_000 }).toBeUndefined();
  });
});
