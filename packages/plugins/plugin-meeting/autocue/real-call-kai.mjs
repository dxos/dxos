//
// Copyright 2026 DXOS.org
//

/**
 * Two people meet on a real call in Composer. Astrid says that Omar Haddad will ship the new search page on Friday: the line
 * is transcribed under Astrid's name, and Omar's name becomes a link to the person the space holds. Kofi, on the call
 * from a second browser, asks Kai when the page ships, and Kai answers in the transcript.
 *
 * The call, its transcription, the names routine, Kai's session and the model are real, on EDGE preview. Only the
 * microphones are not: each plays speech that macOS `say` synthesizes when the flow starts. Kai runs on EDGE, or in
 * Astrid's tab when the driver starts with `CALL_PROCESS_HOST=local`.
 *
 * @title A real call: transcription, linked names, and Kai
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-19
 * @app composer-app against EDGE preview (its local default), via
 *   `DX_DEV=true DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4183`
 * @template Alien Labs
 * @driver `--chromium-args --autoplay-policy=no-user-gesture-required --action-timeout 15000`; needs macOS and ffmpeg
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { installFakeMedia } from '../../../../.agents/skills/autocue/scripts/fake-media.mjs';

const HUB_URL = process.env.DX_HUB_URL ?? 'https://preview.dxos.network/hub/';
const TEMPLATE = 'Alien Labs';
const MEETING = 'Search launch';
const PROCESS_HOST = process.env.CALL_PROCESS_HOST ?? 'edge';
const PERSON = 'Omar Haddad';
const ASTRID = { name: 'Astrid Holm', voice: 'Samantha', line: 'Omar Haddad will ship the new search page on Friday.' };
const KOFI = { name: 'Kofi Mensah', voice: 'Daniel', line: 'Hey Kai, when does the new search page ship?' };
const PLUGINS = ['org.dxos.plugin.calls', 'org.dxos.plugin.debug', 'org.dxos.plugin.meeting'];
/** Seconds of silence each microphone loops until its speaker is cued. */
const LEAD_IN = 3;
/** Seconds of silence after the loop point, which `timeupdate` overshoots; without them every loop leaks the first word. */
const LOOP_MARGIN = 1;

const PLANK = '[data-testid="deck.plank"]';
const CALL_TAB = '[data-testid="meeting.tab.call"]';
/** The meeting beside its own call, which holds the transcript while the tiles stay in view. */
const COMPANION = '[data-testid="deck.companion"]';
const TRANSCRIPT_TAB = `${COMPANION} [data-testid="meeting.tab.transcript"]`;
const JOIN = `${PLANK} button:has-text("Join")`;
const LEAVE = `${PLANK} button:has-text("Leave")`;
const UNMUTE = `${PLANK} button[aria-label="Unmute"]`;
const TRANSCRIPTION = '[data-testid="call.toolbar.transcription"]';

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;

/** Kept on the process, since the driver imports this file again on every `run` and the second browser must outlive it. */
const state = (globalThis.__realCall ??= {});

const caption = (demo, value) => demo.caption({ value, subtitle: 'plugin-meeting/PLUGIN.mdl · QA-19' });

const waitForPage = (page, predicate, arg, timeout = 60_000) =>
  page.waitForFunction(predicate, arg, { timeout, polling: 500 });

/** A WebM of `line` in `voice`, after the lead-in and before enough silence for the transcriber to end the sentence. */
const speech = ({ name, voice, line }) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'real-call-'));
  const spoken = path.join(directory, 'line.aiff');
  const file = path.join(directory, `${name.split(' ')[0]}.webm`);
  execFileSync('say', ['-v', voice, '-r', '165', '-o', spoken, line]);
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x1f2937:s=640x360:r=15', '-i', spoken],
    ...['-af', `aresample=48000,adelay=${(LEAD_IN + LOOP_MARGIN) * 1_000}:all=1,apad=pad_dur=20`, '-shortest'],
    ...['-c:v', 'libvpx', '-b:v', '100k', '-c:a', 'libopus', '-b:a', '64k', file],
  ]);
  return file;
};

const installMicrophone = (context, person) =>
  installFakeMedia(context, { file: speech(person), name: person.name.split(' ')[0].toLowerCase(), leadIn: LEAD_IN });

/** Enables the plugins, names the identity, and binds it to a test account, which calls-service requires. */
const prepareIdentity = async (page, { name }) => {
  await page.locator(PLANK).first().waitFor({ state: 'visible', timeout: 180_000 });
  await page.evaluate((ids) => composer.invoke('org.dxos.operation.registry.enablePlugins', { ids }), PLUGINS);
  await waitForPage(
    page,
    (ids) => composer.plugins().filter((plugin) => ids.includes(plugin.id) && plugin.enabled).length === ids.length,
    PLUGINS,
  );
  await page.evaluate(
    (displayName) => composer.invoke('org.dxos.operation.client.updateProfile', { displayName }),
    name,
  );
  const did = await page.evaluate(() => dxos.client.halo.identity.get().did);
  const response = await fetch(new URL('account/invitation-code/redeem', HUB_URL), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `test+call-${did.slice(-12).toLowerCase()}@dxos.org`, identityDid: did }),
  });
  if (!response.ok) {
    throw new Error(`no test account for ${name}: ${response.status} ${await response.text()}`);
  }
};

const findSpace = (name) =>
  dxos.client.spaces
    .get()
    .filter((space) => {
      try {
        // A space still initializing throws on `properties`.
        return space.properties?.name === name;
      } catch {
        return false;
      }
    })
    .at(-1)?.id;

const createSpace = async (page) => {
  await page.keyboard.press('Escape');
  await page.locator('[data-testid="spacePlugin.addSpace"]').click();
  await page.getByRole('menuitem', { name: 'Create space' }).click();
  await page.locator(`[data-testid="create-space-dialog"] [role="option"]:has-text("${TEMPLATE}")`).click();
  await page.locator('[data-testid="create-space-dialog"] button:has-text("Create")').click();
  // Once the template has loaded it opens the space's Home, which would close a meeting opened before then.
  await page
    .locator('[data-testid="deck.sidebar"] [data-part="branch-control"]:has(:text-is("Projects"))')
    .first()
    .waitFor({ state: 'visible', timeout: 180_000 });
  await waitForPage(page, findSpace, TEMPLATE);
  const spaceId = await page.evaluate(findSpace, TEMPLATE);
  return spaceId;
};

/** Invites Kofi from the space's Members panel, which logs the code. */
const joinSpace = async (page, guest, spaceId) => {
  const logged = page.waitForEvent('console', {
    predicate: (message) => /\{"invitationCode".*?\}/.test(message.text()),
    timeout: 60_000,
  });
  logged.catch(() => {});
  await page.evaluate((id) => {
    // The panel's remembered choice of a single-use invitation, whose code carries the PIN.
    localStorage.setItem('dxos:react-shell/space-manager/active-action', 'inviteOne');
    return composer.invoke('org.dxos.operation.space.openMembers', { space: dxos.client.spaces.get(id) });
  }, spaceId);
  await page.getByTestId('membersContainer.createInvitation').click();
  const { invitationCode, authCode } = JSON.parse((await logged).text().match(/\{"invitationCode".*?\}/)[0]);
  await guest.getByTestId('spacePlugin.addSpace').click();
  await guest.getByTestId('spacePlugin.joinSpace').click();
  await guest.getByTestId('space-invitation-input').fill(invitationCode);
  await guest.keyboard.press('Enter');
  const pin = guest.locator("[data-testid='space-auth-code-input']:visible");
  await pin.waitFor({ timeout: 60_000 });
  await pin.locator('input').first().click();
  await guest.keyboard.type(authCode, { delay: 50 });
  await guest.getByTestId('space-invitation-authenticator-next').click();
  await waitForPage(guest, findSpace, TEMPLATE, 120_000);
};

const createMeeting = (page, spaceId) =>
  page.evaluate(
    async ([id, name]) => {
      const space = dxos.client.spaces.get(id);
      const { object } = await composer.invoke('org.dxos.operation.meeting.create', { name, db: space.db });
      await space.db.flush();
      return object.id;
    },
    [spaceId, MEETING],
  );

const openMeeting = (page) =>
  page.evaluate(
    ([spaceId, meetingId]) =>
      composer.invoke('org.dxos.operation.appToolkit.open', {
        subject: [`root/${spaceId}/system/database/org.dxos.type.meeting/${meetingId}`],
        workspace: `root/${spaceId}`,
      }),
    [state.spaceId, state.meetingId],
  );

/** The transcript as the meeting beside the call shows it. */
const transcriptText = (page) => page.locator(COMPANION).first().innerText();

export const steps = [
  {
    name: 'Prep (off camera): two identities with accounts, and a space',
    setup: true,
    run: async ({ page }) => {
      const context = await page
        .context()
        .browser()
        .newContext({ viewport: { width: 1280, height: 900 } });
      await Promise.all([installMicrophone(page.context(), ASTRID), installMicrophone(context, KOFI)]);
      state.kofi = await context.newPage();
      const prepareAstrid = async () => {
        // The device that starts transcription decides where Kai runs.
        await page.evaluate(
          (processHost) => localStorage.setItem('org.dxos.plugin.meeting', JSON.stringify({ processHost })),
          PROCESS_HOST,
        );
        await page.reload({ timeout: 120_000 });
        await prepareIdentity(page, ASTRID);
        state.spaceId = await createSpace(page);
      };
      const prepareKofi = async () => {
        await state.kofi.goto(new URL(page.url()).origin, { timeout: 120_000 });
        await prepareIdentity(state.kofi, KOFI);
      };
      await Promise.all([prepareAstrid(), prepareKofi()]);
    },
  },
  {
    name: 'Prep (off camera): Kofi joins the space',
    setup: true,
    run: async ({ page }) => {
      await joinSpace(page, state.kofi, state.spaceId);
    },
  },
  {
    name: 'Prep (off camera): the meeting, open for both',
    setup: true,
    run: async ({ demo, page }) => {
      state.meetingId = await createMeeting(page, state.spaceId);
      await openMeeting(page);
      await page.locator(CALL_TAB).first().waitFor({ state: 'visible', timeout: 60_000 });
      await openMeeting(state.kofi);
      await state.kofi.locator(CALL_TAB).first().click({ timeout: 60_000 });
      const closeCompanion = page.getByRole('button', { name: 'Close companion' }).first();
      if (await closeCompanion.isVisible()) {
        await closeCompanion.click();
      }
      await page.mouse.move(640, 500);
      await page.waitForTimeout(BEAT);
      await demo.cut();
    },
  },
  {
    name: 'Join the call',
    run: async ({ demo, page }) => {
      await caption(demo, 'Astrid and Kofi join a real call');
      await demo.click({ selector: CALL_TAB, label: 'Call' });
      await demo.click({ selector: UNMUTE, label: 'Unmute' });
      await demo.click({ selector: JOIN, label: 'Join' });
      await page.locator(LEAVE).waitFor({ state: 'visible', timeout: 60_000 });
      await state.kofi.locator(UNMUTE).click();
      await state.kofi.locator(JOIN).click();
      for (const viewer of [page, state.kofi]) {
        for (const { name } of [ASTRID, KOFI]) {
          await viewer.locator(PLANK).getByText(name).first().waitFor({ state: 'visible', timeout: 60_000 });
        }
      }
      // The meeting is offered beside the call only once the call is joined.
      const openCompanion = page.locator('button[aria-label="Open companion side-by-side"]').first();
      if (await openCompanion.isVisible()) {
        await demo.click({ selector: 'button[aria-label="Open companion side-by-side"]', label: 'Companion' });
      }
      await demo.click({ selector: '[data-testid="deck.companion.tab.meeting"]', label: 'Meeting' });
      await demo.click({ selector: TRANSCRIPT_TAB, label: 'Transcript' });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Start transcription',
    run: async ({ demo, page }) => {
      await caption(demo, 'Start transcription: Kai joins the call');
      await demo.click({ selector: TRANSCRIPTION, label: 'Start transcription' });
      await page
        .locator(PLANK)
        .getByText('Kai', { exact: true })
        .first()
        .waitFor({ state: 'visible', timeout: 60_000 });
      // The tile shows Kai joining at once; it hears only what is said after it has joined.
      // From a tab it never appears on the call, so the tile goes only when the app stops expecting it, a minute later.
      await demo.speed({ factor: 14 });
      await page.locator(PLANK).getByText('Joining…').first().waitFor({ state: 'hidden', timeout: 90_000 });
      await demo.speed({ factor: 1 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'State a fact',
    run: async ({ demo, page }) => {
      await caption(demo, `Astrid: “${ASTRID.line}”`);
      await page.evaluate(() => globalThis.__fakeMedia.start());
      await page
        .locator(COMPANION)
        // The recognizer may end a line anywhere in the sentence, so only its last word is certain to be whole.
        .getByText(/Friday/)
        .first()
        .waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'The name is linked',
    run: async ({ demo, page }) => {
      await caption(demo, `${PERSON} becomes a link to the person in the space`);
      await page.locator(`${COMPANION} dx-anchor:has-text("${PERSON}")`).first().waitFor({ timeout: 120_000 });
      await page.waitForTimeout(2 * BEAT);
    },
  },
  {
    name: 'Ask Kai',
    run: async ({ demo, page }) => {
      await caption(demo, `Kofi: “${KOFI.line}”`);
      await state.kofi.evaluate(() => globalThis.__fakeMedia.start());
      await page.locator(COMPANION).getByText('Kofi Mensah').first().waitFor({ timeout: 60_000 });
      await caption(demo, 'Kai answers from what was said on the call');
      const deadline = Date.now() + 120_000;
      // Astrid's line says Friday once; Kai's answer is the second.
      while (((await transcriptText(page)).match(/Friday/g)?.length ?? 0) < 2) {
        if (Date.now() > deadline) {
          throw new Error(`Kai did not answer; the transcript reads: ${await transcriptText(page)}`);
        }
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(5 * BEAT);
    },
  },
];
