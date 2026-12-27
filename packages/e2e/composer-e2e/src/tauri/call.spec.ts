//
// Copyright 2026 DXOS.org
//

import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';

import { AppManager } from '../playwright/app-manager.ts';
import { Calls, type CallSnapshot, Thread } from '../playwright/plugins/index.ts';
import { APP_BINARY, NativeApp } from './native-app.ts';

const BROWSER_NAME = 'Browser Peer';
const DESKTOP_NAME = 'Desktop Peer';
const CHANNEL_NAME = 'Call channel';

/** Spans the join, a peer's move to the room's oldest meeting (checked up to 20 s after joining) and its first media. */
const CONNECT_TIMEOUT = 60_000;

/** Polls one side of the call until it describes `peer` as expected; a refused join is kept, since its toast goes away. */
const expectCall = async (read: () => Promise<CallSnapshot>, peer: string, expected: RegExp) => {
  let joinError: string | undefined;
  await expect
    .poll(
      async () => {
        const call = await read();
        joinError ??= call.joinError;
        return joinError ? `join failed: ${joinError}` : Calls.describe(call, peer);
      },
      { timeout: CONNECT_TIMEOUT },
    )
    .toMatch(expected);
};

test.describe('Desktop app calls', () => {
  test.skip(process.platform !== 'darwin', 'The desktop app embeds a WebDriver server on macOS only.');
  test.skip(
    !existsSync(APP_BINARY),
    `No automation build at ${APP_BINARY}: run it as \`moon run composer-e2e:e2e-tauri\`, which builds one.`,
  );

  test('joins a call with a browser participant', { tag: ['@calls:QA-3'] }, async ({ browser }, testInfo) => {
    const desktop = await NativeApp.launch({ log: testInfo.outputPath('native.log') });
    const host = new AppManager(browser);
    try {
      await host.init();
      await host.dismissPrivacyNotice();
      await Promise.all([host.bindHubAccount('call-browser'), desktop.bindHubAccount('call-desktop')]);
      expect(await host.page.evaluate(Calls.enable, [Calls.PLUGIN_ID])).toEqual([]);
      expect(await desktop.page.evaluate(Calls.enable, [Calls.PLUGIN_ID])).toEqual([]);
      await host.setDisplayName(BROWSER_NAME);
      await desktop.setDisplayName(DESKTOP_NAME);

      await host.createSpace({ name: 'Call test', timeout: 30_000 });
      const workspaceId = host.workspaceId ?? '';
      await Thread.createChannel(host.page, CHANNEL_NAME);
      const channelId = await host.getObjectByName(CHANNEL_NAME).getAttribute('data-object-id');
      await host.shareSpace();
      await desktop.joinSpace(await host.createSpaceInvitation(), host.getAuthCode(), workspaceId);
      await host.getObjectByName(CHANNEL_NAME).click();
      await desktop.openObject(channelId ?? '');

      // One after the other: RealtimeKit can lose a participant's tracks to a peer that joins in the same instant.
      await Calls.start(host.page);
      await desktop.byTestId(Calls.START).click({ timeout: 30_000 });

      const readDesktop = () => desktop.page.evaluate(Calls.read);
      const readHost = () => host.page.evaluate(Calls.read);
      await expectCall(readDesktop, BROWSER_NAME, /^sees/);
      await expectCall(readHost, DESKTOP_NAME, /^sees/);

      await host.page.getByTestId(Calls.MICROPHONE).click();
      await host.page.getByTestId(Calls.CAMERA).click();
      await desktop.byTestId(Calls.MICROPHONE).click();
      await desktop.byTestId(Calls.CAMERA).click();
      await expectCall(readDesktop, BROWSER_NAME, /^sees and hears/);
      await expectCall(readHost, DESKTOP_NAME, /^sees and hears/);

      // Leaving reaches the peer through RealtimeKit, which no local state could fake.
      await desktop.byTestId(Calls.LEAVE).click();
      await expect(host.page.getByTestId('calls.participant.remote')).toHaveCount(0);
      await expect(host.page.getByTestId('calls.participant.self')).toBeVisible();
    } finally {
      const screenshot = testInfo.outputPath('desktop.png');
      await desktop.page.screenshot({ path: screenshot }).then(
        () => testInfo.attach('desktop', { path: screenshot }),
        (error) => console.error(`no desktop screenshot: ${error}`),
      );
      await host.close();
      await desktop.close();
    }
  });
});
