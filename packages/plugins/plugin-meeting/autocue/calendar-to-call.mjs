//
// Copyright 2026 DXOS.org
//

/**
 * Astrid finds the Team sync in the Alien Labs calendar, creates the event's meeting from its toolbar and opens it,
 * then joins the meeting's call. Lucía, June and Omar are already there. The call keeps the primary plank, and the
 * meeting moves into the companion, where the transcript fills in as they talk. Astrid ends by writing the action
 * items into the meeting's notes.
 *
 * @title From a calendar event to its meeting's call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-6
 * @app composer-app dev build (plugin-debug's Alien Labs template, Calls, Inbox and Meetings on), via
 *   `DX_ENVIRONMENT=dev DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`
 * @template Alien Labs
 *
 * The colleagues are plugin-calls' simulated participants, played from sound-only tracks (cameras off, as Astrid's
 * is) that `voice-tracks.mjs` makes from
 * `team-sync.conversation.json`; `MEETING_TRACKS` names the folder it wrote. Record with autoplay allowed, and lay
 * `conversation.wav` under the take afterwards, as `README.md` §8 describes.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { serveMedia } from '../../../../.agents/skills/autocue/scripts/fake-media.mjs';

const TRACKS = process.env.MEETING_TRACKS ?? '/tmp/meeting/team-sync';
const CONVERSATION = JSON.parse(readFileSync(new URL('./team-sync.conversation.json', import.meta.url), 'utf8'));
const TIMELINE = JSON.parse(readFileSync(path.join(TRACKS, 'timeline.json'), 'utf8'));

const LOCAL_NAME = 'Astrid Holm';
const COLLEAGUES = Object.keys(CONVERSATION.participants);
const EVENT = 'Team sync';
const TEMPLATE = 'Alien Labs';
const ACTION_ITEMS = [
  'June: move the second billing cohort to the metered line',
  'June: send the dry run invoices to finance',
];

const PLUGINS = ['org.dxos.plugin.calls', 'org.dxos.plugin.debug', 'org.dxos.plugin.inbox', 'org.dxos.plugin.meeting'];
const SIDEBAR = '[data-testid="deck.sidebar"]';
const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const EVENT_CARD = `${PLANK} [role=button][data-object-id]:has-text("${EVENT}")`;
/** The button at the end of the event's heading, labelled with the meeting's name, that opens the event's meeting. */
const EVENT_MEETING = `${COMPANION} button[aria-label="${EVENT}"]:has([data-icon="ph--handshake--regular"])`;

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;
/** How long the finished notes stay on screen. */
const LINGER = 6_000;

const SUBTITLE = 'plugin-meeting/PLUGIN.mdl · QA-6';
const caption = (demo, value, subtitle = SUBTITLE) => demo.caption({ value, subtitle });

/** Waits for `predicate` to hold in the page, polling. */
const waitForPage = (page, predicate, arg, timeout = 60_000) =>
  page.waitForFunction(predicate, arg, { timeout, polling: 500 });

/** Resolves true once `locator` is visible, false after `timeout`. */
const appears = (locator, timeout) =>
  locator.waitFor({ state: 'visible', timeout }).then(
    () => true,
    () => false,
  );

/** The id of the Alien Labs space's meeting named after the event, or undefined. */
const findMeeting = (page) =>
  page.evaluate(
    async ([template, name]) => {
      const space = dxos.client.spaces
        .get()
        .filter((space) => {
          try {
            return space.properties?.name === template;
          } catch {
            return false;
          }
        })
        .at(-1);
      if (!space) {
        return undefined;
      }
      const objects = await space.db.query(dxos.Filter.everything()).run();
      return objects.find((object) => dxos.Obj.getTypename(object) === 'org.dxos.type.meeting' && object.name === name)
        ?.id;
    },
    [TEMPLATE, EVENT],
  );

/** Opens the event's toolbar menu and clicks `item`. */
const eventMenu = async (demo, page, item) => {
  await demo.click({ selector: `${COMPANION} button[aria-label="More"] >> nth=0`, label: 'More' });
  await demo.click({ selector: `role=menuitem[name="${item}"]`, label: item });
  await page.waitForTimeout(BEAT / 2);
};

/** State shared by the steps. */
const state = {};

export const steps = [
  {
    name: 'Prep (off camera): colleague tracks, plugins, profile and the Alien Labs space',
    setup: true,
    run: async ({ demo, page }) => {
      const context = page.context();
      state.sources = {};
      for (const id of COLLEAGUES) {
        state.sources[id] = await serveMedia(context, { file: path.join(TRACKS, `${id}.webm`), name: id });
      }
      await page.locator(PLANK).first().waitFor({ state: 'visible', timeout: 180_000 });

      const notice = page.locator(
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      if (await appears(notice.first(), 8_000)) {
        await notice
          .first()
          .click({ timeout: 10_000 })
          .catch(() => {});
      }

      await page.evaluate((ids) => composer.invoke('org.dxos.operation.registry.enablePlugins', { ids }), PLUGINS);
      await waitForPage(
        page,
        (ids) => composer.plugins().filter((plugin) => ids.includes(plugin.id) && plugin.enabled).length === ids.length,
        PLUGINS,
      );
      await demo.invoke({
        key: 'org.dxos.operation.client.updateProfile',
        input: { displayName: LOCAL_NAME },
        hud: false,
      });

      await page.keyboard.press('Escape');
      await demo.click({ selector: '[data-testid="spacePlugin.addSpace"]', hud: false });
      await demo.click({ selector: 'role=menuitem[name="Create space"]', hud: false });
      await demo.click({
        selector: `[data-testid="create-space-dialog"] [role="option"]:has-text("${TEMPLATE}")`,
        hud: false,
      });
      await demo.click({ selector: '[data-testid="create-space-dialog"] button:has-text("Create")', hud: false });
      // The template's last partial adds the Projects collection, then opens the space's Home.
      await page
        .locator(`${SIDEBAR} [data-part="branch-control"]:has(:text-is("Projects"))`)
        .first()
        .waitFor({ state: 'visible', timeout: 180_000 });
      await page.waitForTimeout(BEAT * 2);

      const closeCompanion = page.locator('role=button[name="Close companion"]').first();
      if (await appears(closeCompanion, 4_000)) {
        await closeCompanion.click();
      }
      await demo.cut();
    },
  },
  {
    name: 'Open the calendar',
    run: async ({ demo, page }) => {
      await caption(demo, 'Open the Alien Labs calendar');
      const calendars = page.locator(`${SIDEBAR} [role=treeitem]:has-text("${TEMPLATE}")`).first();
      if (!(await appears(calendars, 1_000))) {
        await demo.click({
          selector: `${SIDEBAR} [data-part="branch-control"]:has(:text-is("Calendars"))`,
          label: 'Calendars',
        });
      }
      await demo.click({ selector: `${SIDEBAR} [role=treeitem]:has-text("${TEMPLATE}") >> nth=0`, label: TEMPLATE });
      await page.locator(EVENT_CARD).first().waitFor({ state: 'visible', timeout: 30_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Find the event',
    run: async ({ demo, page }) => {
      await caption(demo, `Click the ${EVENT}`);
      await demo.click({ selector: `${EVENT_CARD} >> nth=0`, label: EVENT });
      await page.locator(COMPANION).getByText(EVENT, { exact: true }).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: "Create the event's meeting",
    done: async ({ page }) => Boolean(await findMeeting(page)),
    run: async ({ demo, page }) => {
      await caption(demo, "Create the event's meeting from its toolbar");
      await eventMenu(demo, page, 'Create meeting');
      await page.locator(EVENT_MEETING).first().waitFor({ state: 'visible', timeout: 15_000 });
      state.meetingId = await findMeeting(page);
      if (!state.meetingId) {
        throw new Error(`no meeting named "${EVENT}" was created`);
      }
    },
  },
  {
    name: 'Open the meeting',
    run: async ({ demo, page }) => {
      await caption(demo, "The event's heading now links to its meeting");
      await demo.click({ selector: EVENT_MEETING, label: 'Meeting' });
      await page.locator(`${PLANK} button[aria-label="Call"]`).first().waitFor({ state: 'visible', timeout: 30_000 });
      await page.waitForTimeout(BEAT);
      // The companion falls back to the assistant; the meeting takes it over once the call is joined.
      const closeCompanion = page.locator('role=button[name="Close companion"]').first();
      if (await appears(closeCompanion, 2_000)) {
        await demo.click({ selector: 'role=button[name="Close companion"]', label: 'Close companion' });
      }
    },
  },
  {
    name: 'Fill the call',
    run: async ({ demo, page }) => {
      state.meetingId ??= await findMeeting(page);
      // The active meeting receives the simulated transcript.
      await page.evaluate(
        async ([template, meetingId]) => {
          const space = dxos.client.spaces
            .get()
            .filter((space) => {
              try {
                return space.properties?.name === template;
              } catch {
                return false;
              }
            })
            .at(-1);
          const object = await space.db.query(dxos.Filter.id(meetingId)).first();
          await composer.invoke('org.dxos.operation.meeting.setActive', { object });
        },
        [TEMPLATE, state.meetingId],
      );
      await demo.invoke({
        key: 'org.dxos.operation.calls.setSimulatedParticipants',
        input: {
          participants: COLLEAGUES.map((id) => ({ name: CONVERSATION.participants[id].name, src: state.sources[id] })),
          transcript: TIMELINE.lines.map(({ speaker, start, text }) => ({
            speaker: CONVERSATION.participants[speaker].name,
            start,
            text,
          })),
        },
        hud: false,
      });
    },
  },
  {
    name: 'Join the call',
    run: async ({ demo, page }) => {
      await caption(demo, "Join the meeting's call");
      await demo.click({ selector: `${PLANK} button[aria-label="Call"]`, label: 'Call' });
      await demo.click({ selector: `${PLANK} button:has-text("Join")`, label: 'Join' });
      for (const id of COLLEAGUES) {
        await page
          .locator(PLANK)
          .getByText(CONVERSATION.participants[id].name, { exact: true })
          .first()
          .waitFor({ timeout: 15_000 });
      }
      // The tracks start on join; their own position is the clock the captions follow.
      state.startedAt = await page.evaluate((sources) => {
        const players = [...document.querySelectorAll('video')].filter((video) =>
          sources.some((src) => video.src.endsWith(src)),
        );
        return Date.now() - Math.max(...players.map((video) => video.currentTime)) * 1_000;
      }, Object.values(state.sources));
    },
  },
  {
    name: 'Open the meeting beside the call',
    run: async ({ demo }) => {
      await caption(demo, 'The call keeps the plank; the meeting opens beside it');
      // The meeting companion exists only while its call is joined.
      await demo.click({ selector: 'button[aria-label="Open companion side-by-side"]', label: 'Companion' });
      await demo.click({ selector: '[data-testid="deck.companion.tab.meeting"]', label: 'Meeting' });
      await demo.click({ selector: `${COMPANION} button[aria-label="Transcript"]`, label: 'Transcript' });
    },
  },
  {
    name: 'The conversation runs',
    run: async ({ demo, page }) => {
      // Each line is captioned as it is spoken and held until the next one starts: the tiles are blank, so without the
      // hold the trimmer would cut the still stretches and the sound laid under the take would drift.
      const at = (seconds) => state.startedAt + seconds * 1_000;
      for (const [index, line] of TIMELINE.lines.entries()) {
        const wait = at(line.start) - Date.now();
        if (wait > 0) {
          await page.waitForTimeout(wait);
        }
        const until = TIMELINE.lines[index + 1]?.start ?? line.end + 0.5;
        await demo.caption({
          value: line.text,
          subtitle: CONVERSATION.participants[line.speaker].name,
          hold: Math.max(0, at(until) - Date.now() - 100),
        });
      }
      const last = TIMELINE.lines.at(-1);
      await page.locator(COMPANION).getByText(last.text, { exact: false }).first().waitFor({ timeout: 10_000 });
      await demo.clearCaption();
    },
  },
  {
    name: 'Write the action items',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${COMPANION} button[aria-label="Notes"]`, label: 'Notes' });
      // The transcript tab keeps its own editor mounted but hidden.
      const editor = page.locator(`${COMPANION} .cm-content >> visible=true`).first();
      await editor.click();
      // The editor continues a task list on Enter, so only the first item takes the markdown prefix.
      await page.keyboard.type(`- [ ] ${ACTION_ITEMS.join('\n')}`, { delay: 40 });
      await waitForPage(
        page,
        ([companion, last]) =>
          [...document.querySelectorAll(`${companion} .cm-content`)].some((editor) =>
            editor.textContent?.includes(last),
          ),
        [COMPANION, ACTION_ITEMS.at(-1)],
        10_000,
      );
      // A held caption keeps the trimmer from cutting the pause on the finished list.
      await demo.caption({ value: 'Action items in the meeting notes', subtitle: SUBTITLE, hold: LINGER });
    },
  },
  {
    name: 'Leave',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} button:has-text("Leave")`, label: 'Leave' });
      await page.locator(`${PLANK} button:has-text("Join")`).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
];
