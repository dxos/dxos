//
// Copyright 2026 DXOS.org
//

import { expect } from '@playwright/test';
import { createServer } from 'node:net';
import path from 'node:path';

import {
  type TauriLocator,
  type TauriPage,
  launchTauri,
} from '../../../../../.agents/skills/autocue/scripts/tauri/launch.mjs';
import { HUB_URL, bindTestAccount, readIdentity } from '../playwright/app-manager.ts';

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, '../../../../..');

/** What `composer-app:tauri-build-e2e` builds. */
export const APP_BINARY =
  process.env.DX_TAURI_APP ?? path.join(WORKSPACE_ROOT, 'packages/apps/composer-app/src-tauri/target/release/app');

/** The EDGE environments, their hubs included, a test may leave identities, accounts, spaces and meetings in. */
const TEST_EDGE_HOSTS = ['preview.dxos.network', 'dev.dxos.network'];

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() =>
        typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port was assigned')),
      );
    });
  });

/** The desktop app under WebDriver, on a new profile of its own; the counterpart of `AppManager` for a browser. */
export class NativeApp {
  /** Launches the app, with synthetic capture devices, and waits for it to finish booting. */
  static async launch({ log }: { log: string }): Promise<NativeApp> {
    expect(TEST_EDGE_HOSTS, `accounts would be made on ${HUB_URL}`).toContain(new URL(HUB_URL).hostname);
    process.env.TAURI_WEBDRIVER_INIT_SCRIPT = path.join(import.meta.dirname, 'synthetic-media.js');
    const { page, close } = await launchTauri({
      app: APP_BINARY,
      width: 1400,
      height: 900,
      scale: 1,
      theme: 'dark',
      port: await freePort(),
      headed: true,
      fresh: true,
      log,
      onExit: (reason) => console.error(`desktop app: ${reason}`),
    });
    const app = new NativeApp(page, close);
    try {
      // The identity and the plugins are up once the default space's Home opens.
      await page.waitForURL(/\/w\/[A-Z0-9]{20,}\/home/, { timeout: 90_000 });
      await app.byTestId('treeView.userAccount').waitFor({ timeout: 30_000 });
      // A variable exported in the shell wins over the build task's, so the build may point anywhere.
      const edge = await page.evaluate(() => globalThis.dxos?.client?.config.values.runtime?.services?.edge?.url);
      expect(TEST_EDGE_HOSTS, `the app under test is built against ${edge}`).toContain(edge && new URL(edge).hostname);
      expect(
        await page.evaluate(() => document.visibilityState),
        'macOS draws no window while the screen is locked or asleep, so menus never open: unlock it and run again',
      ).toBe('visible');
      return app;
    } catch (error) {
      await close();
      throw error;
    }
  }

  private constructor(
    readonly page: TauriPage,
    readonly close: () => Promise<void>,
  ) {}

  /** The visible match, since the shell keeps hidden copies of some steps mounted. */
  byTestId(id: string): TauriLocator {
    return this.page.locator(`[data-testid="${id}"]:visible`).first();
  }

  async bindHubAccount(label: string): Promise<void> {
    await bindTestAccount(await this.page.evaluate(readIdentity), label);
  }

  async setDisplayName(displayName: string): Promise<void> {
    await this.byTestId('clientPlugin.account').click({ timeout: 30_000 });
    await this.byTestId('clientPlugin.profile').click({ timeout: 30_000 });
    await this.byTestId('clientPlugin.profile.displayName').fill(displayName, { timeout: 30_000 });
    // The panel debounces its write, so the identity, not the field, proves the name was saved.
    await expect
      .poll(() => this.page.evaluate(() => globalThis.dxos?.client?.halo.identity.get()?.profile?.displayName))
      .toBe(displayName);
  }

  /** Joins a space by its invitation; `authCode` resolves once this app has asked the host for it. */
  async joinSpace(invitationCode: string, authCode: Promise<string>, workspaceId: string): Promise<void> {
    await this.byTestId('spacePlugin.addSpace').click({ timeout: 30_000 });
    await this.byTestId('spacePlugin.joinSpace').click({ timeout: 30_000 });
    await this.byTestId('space-invitation-input').fill(invitationCode, { timeout: 30_000 });
    await this.page.keyboard.press('Enter');
    const code = this.page.locator('[data-testid="space-auth-code-input"]:visible >> input').first();
    // The field moves focus between its cells in microtasks, which keys sent in one turn set fighting forever.
    await code.pressSequentially(await authCode, { delay: 50, timeout: 60_000 });
    await this.byTestId('space-invitation-authenticator-next').click({ timeout: 30_000 });
    await this.page.waitForURL(new RegExp(`/w/${workspaceId}`), { timeout: 60_000 });
  }

  /** Opens the object at `nodeId` from the sidebar, disclosing the section it is in, which starts closed. */
  async openObject(nodeId: string): Promise<void> {
    const section = this.page.locator(`[data-object-id="${path.posix.dirname(nodeId)}"]:visible`).first();
    // The disclosure is disabled until the graph has loaded the row's children, which hovering asks for.
    await section.hover({ timeout: 60_000 });
    await section.locator('[data-part="branch-trigger"][data-state="closed"]').first().click({ timeout: 30_000 });
    await this.page
      .locator(`[data-testid="spacePlugin.object"][data-object-id="${nodeId}"]:visible`)
      .first()
      .click({ timeout: 30_000 });
  }
}
