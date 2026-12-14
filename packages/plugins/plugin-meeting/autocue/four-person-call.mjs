//
// Copyright 2026 DXOS.org
//

/**
 * Alien Labs scopes the Cairn dashboard plugin on a four-person call: Astrid (the local user) finds the scoping call in
 * the Alien Labs calendar, creates its meeting and opens it from the event's heading, and joins the call after Lucía,
 * Ben and Tomás have started. She waves and is greeted; the meeting opens beside the call, Lucía shares the cache hit
 * rate sheet, which Astrid maximizes. When Ben says he sketched the plank, Astrid follows him from his tile: the meeting
 * beside her call switches to the Whiteboard tab Ben has open beside his, and his sketch appears there as he draws it,
 * with the call still up. She goes back to the transcript, which ends the follow, and writes the action items into the
 * meeting notes.
 *
 * @title From a calendar event to a four-person call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-2
 * @app composer-app dev build (plugin-debug's Alien Labs template, Calls, Inbox and Meetings on), via
 *   `DX_ENVIRONMENT=dev DX_PWA=false VITE_DX_DISABLE_ANIMATIONS=true moon run composer-app:serve -- --port 4173`
 *
 * The colleagues are plugin-calls' simulated participants, and Astrid's camera and microphone are a video, so the take
 * needs no camera. Ben is also a real peer, in a second browser context off camera: he joins the space by invitation,
 * and his tile carries his identity, so Astrid can follow him from it. A real call needs an EDGE account, so Ben's
 * session joins a simulated call of its own, which puts the meeting beside his call as it is beside Astrid's. The
 * invitation, his presence and his drawing travel through the dev EDGE. `README.md` beside this file covers making the
 * tracks, recording this take (light, autoplay allowed, `MEETING_TRACKS` naming the tracks) and laying the sound under
 * it.
 * @driver `--captions on --theme dark`, so the spoken lines and the follow are captioned; `run` with `"countdown": false`, so the take opens straight on the space
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { installFakeMedia, serveMedia } from '../../../../.agents/skills/autocue/scripts/fake-media.mjs';

const TRACKS = process.env.MEETING_TRACKS ?? '/tmp/meeting/tracks';
const CONVERSATION = JSON.parse(
  readFileSync(new URL('./fieldstone-dashboard.conversation.json', import.meta.url), 'utf8'),
);
const TIMELINE = JSON.parse(readFileSync(path.join(TRACKS, 'timeline.json'), 'utf8'));

const LOCAL = 'astrid';
const COLLEAGUES = ['lucia', 'ben', 'tomas'];
/** The colleague who is also a real peer, whom Astrid follows to the whiteboard. */
const LEADER = 'ben';
/** The colleague in Ben's own simulated call. */
const SIMULATED_FOR_BEN = 'tomas';
/** The calendar event the call is for; the meeting created from it takes its title. */
const EVENT = 'Cairn dashboard plugin: scoping';
const TEMPLATE = 'Alien Labs';
const ACTION_ITEMS = ['Ben: share the sketch', 'Tomás: build the plank', 'Lucía: check it with Okapi'];

const CALLS = 'org.dxos.plugin.calls';
/** Contributes the meeting's Whiteboard tab. */
const CANVAS = 'org.dxos.plugin.canvas';
/** Contributes the Alien Labs space template. */
const DEBUG = 'org.dxos.plugin.debug';
/** Contributes calendars and events. */
const INBOX = 'org.dxos.plugin.inbox';
const MEETINGS = 'org.dxos.plugin.meeting';
const PLUGINS = [CALLS, CANVAS, DEBUG, INBOX, MEETINGS];
const SIDEBAR = '[data-testid="deck.sidebar"]';
const PLANK = '[data-testid="deck.plank"]';
const COMPANION = '[data-testid="deck.companion"]';
const EVENT_CARD = `${PLANK} [role=button][data-object-id]:has-text("${EVENT}")`;
/** The button at the end of the event's heading, labelled with the meeting's name, that opens the event's meeting. */
const EVENT_MEETING = `${COMPANION} button[aria-label="${EVENT}"]:has([data-icon="ph--handshake--regular"])`;
/** The expand (pin) button on the tile a participant's screenshare plays in, marked by its broadcast icon. */
const SCREENSHARE_EXPAND = `${PLANK} .dx-expand:has([data-icon="ph--broadcast--regular"]) button[aria-label="Pin video"]`;
/** Seconds the shared screen shows in the grid before it is maximized. */
const SCREENSHARE_SETTLE = 1.5;
/** A participant's tile in the call grid, by display name. */
const tile = (name) => `${PLANK} .dx-expand:has-text("${name}")`;
const FOLLOW = '[data-testid="call.participant.follow"]';
/** The meeting toolbar's tabs, by label, in the plank or (`COMPANION`) the companion. */
const TAB = (label, within = PLANK) => `${within} button[aria-label="${label}"]`;
/** The whiteboard's canvas in the meeting's companion. */
const WHITEBOARD = `${COMPANION} [data-testid="scene-view"]`;
/** The canvas's freehand tool, which returns to Select after each stroke. */
const FREEHAND = `${COMPANION} [data-testid="canvas.tool.node:freehand"]`;
/** Seconds into the line that Ben sketches on, before Astrid follows him. */
const FOLLOW_AT = 0.4;
/** How long the follow's captions and its hover stay up before the conversation's captions return. */
const FOLLOW_BEAT = 1_200;

/** A beat for the viewer after a visible change. */
const BEAT = 1_500;
/** How long the finished task list stays on screen. */
const LINGER = 8_000;

/**
 * A beat where a step's banner used to be. The site shows each step's name in its chapter strip, so only the spoken
 * lines and the follow are captioned.
 */
const caption = (demo, _value, _subtitle) => demo.sleep({ ms: 600 });

/** Waits for `predicate` to hold in the page, polling. */
const waitForPage = (page, predicate, arg, timeout = 60_000) =>
  page.waitForFunction(predicate, arg, { timeout, polling: 500 });

/** Resolves true once `locator` is visible, false after `timeout`. */
const appears = (locator, timeout) =>
  locator.waitFor({ state: 'visible', timeout }).then(
    () => true,
    () => false,
  );

/** The id of the newest Alien Labs space's meeting named after the event, or undefined. */
const findMeeting = (page) =>
  page.evaluate(
    async ([spaceId, name]) => {
      const objects = await dxos.client.spaces.get(spaceId).db.query(dxos.Filter.everything()).run();
      return objects.find((object) => dxos.Obj.getTypename(object) === 'org.dxos.type.meeting' && object.name === name)
        ?.id;
    },
    [state.spaceId, EVENT],
  );

/**
 * The conversation's follow, as timed events: as Ben's first line starts Astrid follows him from his tile, under a
 * caption that says so, and once his whiteboard shows beside her call he sketches the plank there, so his cursor
 * draws on camera; on his second line he rings the slowest miss; after it she picks the Transcript tab, and her own
 * input ends the follow.
 */
const follow = (demo, page, spoken, hold) => {
  const [sketchLine, badgeLine] = TIMELINE.lines.filter(({ speaker }) => speaker === LEADER);
  const name = CONVERSATION.participants[LEADER].name;
  const keepCaption = async (until) => {
    if (spoken()) {
      await hold(spoken(), until);
    }
  };
  return [
    {
      at: sketchLine.start + FOLLOW_AT,
      run: async (until) => {
        // The maximized screen hides the other tiles; unpinning it shows the grid again.
        const unpin = page.locator(`${PLANK} button[aria-label="Unpin video"]`).first();
        if (await appears(unpin, 500)) {
          await demo.click({ selector: `${PLANK} button[aria-label="Unpin video"]`, label: 'Unpin' });
        }
        await demo.caption({ value: `Follow ${name}`, subtitle: `Astrid follows ${name} from his tile` });
        await demo.hover({ selector: tile(name), label: name });
        await page.waitForTimeout(FOLLOW_BEAT);
        await demo.click({ selector: `${tile(name)} ${FOLLOW}`, label: 'Follow' });
        await page.locator(WHITEBOARD).first().waitFor({ state: 'visible', timeout: 15_000 });
        state.drawing = sketch(SKETCH.plank);
        // Awaited in a later step, which still receives a failure; handled here so it is not unhandled meanwhile.
        state.drawing.catch(() => {});
        await demo.caption({
          value: `Following ${name}`,
          subtitle: 'His whiteboard opens beside the call, and he sketches',
          hold: FOLLOW_BEAT,
        });
        await keepCaption(until);
      },
    },
    {
      at: badgeLine.start + 0.5,
      run: async (until) => {
        await state.drawing;
        state.drawing = sketch(SKETCH.badge);
        state.drawing.catch(() => {});
        await keepCaption(until);
      },
    },
    {
      at: badgeLine.end + 0.4,
      run: async (until) => {
        await state.drawing;
        await demo.caption({ value: 'Stop following', subtitle: "Astrid's own click ends the follow" });
        await demo.click({ selector: TAB('Transcript', COMPANION), label: 'Transcript' });
        await page.waitForTimeout(FOLLOW_BEAT);
        await keepCaption(until);
      },
    },
  ];
};

/** The space, the meeting and the media sources, recorded by the steps for the later ones. */
const state = {};

/**
 * Ben's sketch of the plank, in fractions of his canvas: a frame, a hit-rate line across its top, table rows under
 * it, and (`badge`) the ring he adds when the slowest misses come up.
 */
const SKETCH = {
  plank: [
    [
      [0.12, 0.14],
      [0.88, 0.14],
      [0.88, 0.86],
      [0.12, 0.86],
      [0.12, 0.14],
    ],
    [
      [0.16, 0.42],
      [0.28, 0.3],
      [0.4, 0.36],
      [0.52, 0.22],
      [0.64, 0.28],
      [0.76, 0.2],
      [0.84, 0.24],
    ],
    [
      [0.12, 0.5],
      [0.88, 0.5],
    ],
    [
      [0.16, 0.6],
      [0.84, 0.6],
    ],
    [
      [0.16, 0.7],
      [0.84, 0.7],
    ],
    [
      [0.16, 0.8],
      [0.84, 0.8],
    ],
  ],
  badge: [
    Array.from({ length: 13 }, (_, step) => {
      const angle = (step / 12) * 2 * Math.PI;
      return [0.78 + 0.04 * Math.cos(angle), 0.65 + 0.05 * Math.sin(angle)];
    }),
  ],
};

/** Selects the freehand tool by its key; the canvas keeps focus after a stroke, so each stroke re-arms it this way. */
const armFreehand = async (page) => {
  const armed = (timeout) =>
    waitForPage(
      page,
      (selector) => document.querySelector(selector)?.getAttribute('aria-pressed') === 'true',
      FREEHAND,
      timeout,
    ).then(
      () => true,
      () => false,
    );
  // The key reaches the tool only while the whiteboard has focus; a click in its corner gives it focus if `focus()`
  // does not.
  await page.locator(WHITEBOARD).first().focus();
  await page.keyboard.press('s');
  if (!(await armed(3_000))) {
    await page
      .locator(WHITEBOARD)
      .first()
      .click({ position: { x: 8, y: 8 } });
    await page.keyboard.press('s');
    if (!(await armed(10_000))) {
      throw new Error('The freehand tool did not arm');
    }
  }
};

/** Ben draws `strokes` with the freehand tool, a beat apart, on the whiteboard beside his call, off camera. */
const sketch = async (strokes) => {
  const { page } = state.ben;
  const box = await page.locator(WHITEBOARD).first().boundingBox();
  const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height];
  for (const stroke of strokes) {
    await armFreehand(page);
    await page.mouse.move(...at(stroke[0]));
    await page.mouse.down();
    for (const point of stroke.slice(1)) {
      await page.mouse.move(...at(point), { steps: 8 });
    }
    await page.mouse.up();
    await page.waitForTimeout(500);
  }
};

/** The second peer: an isolated browser context, so its own identity, with the same plugins and a display name. */
const bootBen = async (page) => {
  const context = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 1280, height: 900 } });
  const ben = await context.newPage();
  await ben.goto(new URL(page.url()).origin, { timeout: 120_000 });
  await ben.locator(PLANK).first().waitFor({ state: 'visible', timeout: 180_000 });
  await ben.evaluate((ids) => composer.invoke('org.dxos.operation.registry.enablePlugins', { ids }), PLUGINS);
  await waitForPage(
    ben,
    (ids) => composer.plugins().filter((plugin) => ids.includes(plugin.id) && plugin.enabled).length === ids.length,
    PLUGINS,
  );
  await ben.evaluate(
    (displayName) => composer.invoke('org.dxos.operation.client.updateProfile', { displayName }),
    CONVERSATION.participants[LEADER].name,
  );
  // The page's identity key is a plain message, `{ data }`, rather than a PublicKey.
  const identityKey = await ben.evaluate(() =>
    Array.from(dxos.client.halo.identity.get().identityKey.data, (byte) => byte.toString(16).padStart(2, '0')).join(''),
  );
  return { context, page: ben, identityKey };
};

/** Astrid invites Ben into the space from its Members panel, which logs the code; Ben joins with it and its PIN. */
const inviteBen = async (page) => {
  const { page: ben } = state.ben;
  // Bounded: a host whose swarm join fails never logs the code.
  const logged = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      page.off('console', listener);
      reject(new Error('The invitation code was not logged within 60 s.'));
    }, 60_000);
    const listener = (message) => {
      const match = message.text().match(/\{"invitationCode".*?\}/);
      if (match) {
        clearTimeout(timeout);
        page.off('console', listener);
        resolve(JSON.parse(match[0]));
      }
    };
    page.on('console', listener);
  });
  // Handled here too, so a failure before the await below is not an unhandled rejection.
  logged.catch(() => {});
  await page.evaluate(
    (spaceId) => composer.invoke('org.dxos.operation.space.openMembers', { space: dxos.client.spaces.get(spaceId) }),
    state.spaceId,
  );
  await page.getByTestId('membersContainer.createInvitation.more').click();
  await page.getByTestId('membersContainer.inviteOne').click();
  await page.getByTestId('membersContainer.createInvitation').click();
  const { invitationCode, authCode } = await logged;

  await ben.getByTestId('spacePlugin.addSpace').click();
  await ben.getByTestId('spacePlugin.joinSpace').click();
  await ben.getByTestId('space-invitation-input').fill(invitationCode);
  await ben.keyboard.press('Enter');
  const pin = ben.locator("[data-testid='space-auth-code-input']:visible");
  await pin.waitFor({ timeout: 60_000 });
  await pin.locator('input').first().click();
  await ben.keyboard.type(authCode, { delay: 50 });
  await ben.getByTestId('space-invitation-authenticator-next').click();
  await waitForPage(
    ben,
    (spaceId) => {
      try {
        return dxos.client.spaces.get(spaceId)?.properties?.name !== undefined;
      } catch {
        return false;
      }
    },
    state.spaceId,
    120_000,
  );
};

export const steps = [
  {
    name: 'Prep (off camera): fake media, plugins, profile and the Alien Labs space',
    setup: true,
    run: async ({ demo, page }) => {
      // Init scripts apply from the next navigation, so install them and reload before anything else.
      const context = page.context();
      await installFakeMedia(context, {
        file: path.join(TRACKS, `${LOCAL}.webm`),
        name: LOCAL,
        leadIn: TIMELINE.leadIn,
      });
      state.sources = {};
      for (const id of COLLEAGUES) {
        state.sources[id] = await serveMedia(context, { file: path.join(TRACKS, `${id}.webm`), name: id });
      }
      state.screens = {};
      for (const { speaker, start, file } of TIMELINE.screenshares ?? []) {
        state.screens[speaker] = {
          start,
          src: await serveMedia(context, { file: path.join(TRACKS, file), name: file }),
        };
      }
      await page.reload({ timeout: 120_000 });
      await page.locator(PLANK).first().waitFor({ state: 'visible', timeout: 180_000 });

      const notice = page.locator(
        '[data-testid="org.dxos.plugin.observability.notice"] button:not(:has-text("Settings"))',
      );
      if (await appears(notice.first(), 8_000)) {
        // The notice slides in; a click that loses that race leaves it open, which costs the take nothing.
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
        input: { displayName: CONVERSATION.participants[LOCAL].name },
        hud: false,
      });

      // A dialog left open by an earlier attempt would swallow the first click.
      await page.keyboard.press('Escape');
      await demo.click({ selector: '[data-testid="spacePlugin.addSpace"]', hud: false });
      await demo.click({ selector: 'role=menuitem[name="Create space"]', hud: false });
      await demo.click({
        selector: `[data-testid="create-space-dialog"] [role="option"]:has-text("${TEMPLATE}")`,
        hud: false,
      });
      await demo.click({ selector: '[data-testid="create-space-dialog"] button:has-text("Create")', hud: false });
      // The template finishes by opening the space's Home, so a meeting opened before then is closed mid-take; its
      // last partial adds the Projects collection.
      await page
        .locator('[data-testid="deck.sidebar"] [data-part="branch-control"]:has(:text-is("Projects"))')
        .first()
        .waitFor({ state: 'visible', timeout: 180_000 });
      await page.waitForTimeout(BEAT * 2);
      // Creating the space does not move the page to it, so find it by name.
      await waitForPage(
        page,
        // A space still initializing throws on `properties`.
        (name) =>
          dxos.client.spaces.get().some((space) => {
            try {
              return space.properties?.name === name;
            } catch {
              return false;
            }
          }),
        TEMPLATE,
        120_000,
      );
      state.spaceId = await page.evaluate(
        // The newest, in case an earlier attempt in this profile created one too.
        (name) =>
          dxos.client.spaces
            .get()
            .filter((space) => {
              try {
                return space.properties?.name === name;
              } catch {
                return false;
              }
            })
            .at(-1).id,
        TEMPLATE,
      );

      state.ben = await bootBen(page);
      await inviteBen(page);

      await page.evaluate(
        (spaceId) => composer.invoke('org.dxos.operation.appToolkit.switchWorkspace', { subject: `root/${spaceId}` }),
        state.spaceId,
      );
      // The invitation left the Members panel open; the take opens on the space's Home instead, with no companion.
      await page.locator(`${SIDEBAR} [role=treeitem]:has-text("Home")`).first().click();
      await page.waitForFunction(
        () => !document.querySelector('[data-testid="membersContainer.createInvitation"]'),
        undefined,
        { timeout: 15_000 },
      );
      const closeCompanion = page.locator('role=button[name="Close companion"]').first();
      if (await appears(closeCompanion, 4_000)) {
        await closeCompanion.click();
        await closeCompanion.waitFor({ state: 'hidden', timeout: 10_000 });
      }
      // Off the deck's header, so no tooltip from the last click opens the take.
      await page.mouse.move(640, 500);
      await page.waitForTimeout(BEAT);
      await demo.cut();
    },
  },
  {
    name: 'Open the calendar',
    narration: 'Astrid opens the Alien Labs calendar.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Open the Alien Labs calendar');
      const calendar = page.locator(`${SIDEBAR} [role=treeitem]:has-text("${TEMPLATE}")`).first();
      if (!(await appears(calendar, 1_000))) {
        await demo.click({
          selector: `${SIDEBAR} [data-part="branch-control"]:has(:text-is("Calendars"))`,
          label: 'Calendars',
        });
      }
      await demo.click({ selector: `${SIDEBAR} [role=treeitem]:has-text("${TEMPLATE}") >> nth=0`, label: TEMPLATE });
      await page
        .locator(`${PLANK} [role=button][data-object-id]`)
        .first()
        .waitFor({ state: 'visible', timeout: 30_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Find the event',
    narration: 'She finds the scoping call in it.',
    run: async ({ demo, page }) => {
      await caption(demo, `Find the ${EVENT} call`);
      // The list opens at the newest event; only this one's title has "scoping".
      await demo.type({ selector: `${PLANK} [role=toolbar] .cm-content >> nth=0`, value: 'scoping', label: 'Filter' });
      await page.locator(EVENT_CARD).first().waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForTimeout(BEAT / 2);
      await demo.click({ selector: `${EVENT_CARD} >> nth=0`, label: EVENT });
      await page.locator(COMPANION).getByText(EVENT, { exact: true }).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: "Create the event's meeting",
    narration: 'She creates a meeting for it from the event’s menu.',
    done: async ({ page }) => Boolean(await findMeeting(page)),
    run: async ({ demo, page }) => {
      await caption(demo, "Create the event's meeting from its toolbar");
      await demo.click({ selector: `${COMPANION} button[aria-label="More"] >> nth=0`, label: 'More' });
      await demo.click({ selector: 'role=menuitem[name="Create meeting"]', label: 'Create meeting' });
      await page.locator(EVENT_MEETING).first().waitFor({ state: 'visible', timeout: 15_000 });
      state.meetingId = await findMeeting(page);
      if (!state.meetingId) {
        throw new Error(`no meeting named "${EVENT}" was created`);
      }
      await page.waitForTimeout(BEAT);
    },
  },
  {
    name: 'Open the meeting',
    narration: 'The event’s heading now links to the meeting, and she opens it.',
    run: async ({ demo, page }) => {
      await caption(demo, "The event's heading now links to its meeting");
      await demo.click({ selector: EVENT_MEETING, label: 'Meeting' });
      await page.locator(`${PLANK} button[aria-label="Call"]`).first().waitFor({ state: 'visible', timeout: 30_000 });
      state.meetingPath = await page.locator(PLANK).first().getAttribute('data-attendable-id');
      await page.waitForTimeout(BEAT);
      // The companion falls back to the assistant; the meeting takes it over once the call is joined.
      if (await appears(page.locator('role=button[name="Close companion"]').first(), 2_000)) {
        await demo.click({ selector: 'role=button[name="Close companion"]', label: 'Close companion' });
      }
    },
  },
  {
    name: 'Fill the call',
    run: async ({ demo, page }) => {
      state.meetingId ??= await findMeeting(page);
      // Off camera, Ben opens the meeting and joins a simulated call of his own, which stays local as a real call needs
      // an EDGE account, then opens the whiteboard beside it, ready to sketch.
      const { page: ben } = state.ben;
      await ben.evaluate(
        ([path, spaceId]) =>
          composer.invoke('org.dxos.operation.appToolkit.open', { subject: [path], workspace: `root/${spaceId}` }),
        [state.meetingPath, state.spaceId],
      );
      // An empty list ends a simulation, so his call holds one colleague; no one sees his page.
      const colleague = SIMULATED_FOR_BEN;
      const src = await serveMedia(state.ben.context, {
        file: path.join(TRACKS, `${colleague}.webm`),
        name: colleague,
      });
      await ben.evaluate(
        (participant) =>
          composer.invoke('org.dxos.operation.calls.setSimulatedParticipants', { participants: [participant] }),
        { name: CONVERSATION.participants[colleague].name, src },
      );
      await ben.locator(TAB('Call')).first().click({ timeout: 60_000 });
      await ben.locator(`${PLANK} button:has-text("Join")`).first().click();
      // The meeting is offered beside the call only once Ben is in it.
      const meetingTab = ben.locator('[data-testid="deck.companion.tab.meeting"]').first();
      const openCompanion = ben.locator('button[aria-label="Open companion side-by-side"]').first();
      if (await appears(openCompanion, 1_000)) {
        await openCompanion.click();
      }
      await meetingTab.click({ timeout: 30_000 });
      await ben.locator(TAB('Whiteboard', COMPANION)).first().click({ timeout: 30_000 });
      await ben.locator(WHITEBOARD).first().waitFor({ state: 'visible', timeout: 30_000 });
      // The canvas takes tool keys once focused; the click lands in empty space, clear of the tool rail.
      await ben
        .locator(WHITEBOARD)
        .first()
        .click({ position: { x: 120, y: 8 }, force: true });
      await armFreehand(ben);
      // The active meeting receives the simulated transcript.
      await page.evaluate(
        async ([spaceId, meetingId]) => {
          const db = dxos.client.spaces.get(spaceId).db;
          const object = await db.query(dxos.Filter.id(meetingId)).first();
          await composer.invoke('org.dxos.operation.meeting.setActive', { object });
        },
        [state.spaceId, state.meetingId],
      );
      await demo.invoke({
        key: 'org.dxos.operation.calls.setSimulatedParticipants',
        input: {
          participants: COLLEAGUES.map((id) => ({
            name: CONVERSATION.participants[id].name,
            src: state.sources[id],
            ...(id === LEADER ? { identityKey: state.ben.identityKey } : {}),
            ...(state.screens[id] ? { screenshare: state.screens[id] } : {}),
          })),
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
    name: 'Join with camera and microphone on',
    narration: 'Astrid joins the call. Lucía, Ben and Tomás are already there.',
    run: async ({ demo, page }) => {
      await caption(demo, "Join the meeting's call");
      await demo.click({ selector: `${PLANK} button[aria-label="Call"]`, label: 'Call' });
      await demo.click({ selector: `${PLANK} button[aria-label="Turn camera on"]`, label: 'Camera on' });
      await demo.click({ selector: `${PLANK} button[aria-label="Unmute"]`, label: 'Unmute' });
      await page.waitForTimeout(BEAT);

      await demo.click({ selector: `${PLANK} button:has-text("Join")`, label: 'Join' });
      // Astrid's own clip starts with the others', which start on join.
      await page.evaluate(() => globalThis.__fakeMedia.start());
      state.joinedAt = Date.now();
      for (const id of [LOCAL, ...COLLEAGUES]) {
        // The local user's own tile adds "(You)" to the name.
        const name = CONVERSATION.participants[id].name;
        await page
          .locator(PLANK)
          .getByText(id === LOCAL ? new RegExp(`^${name}( \\(You\\))?$`) : name, { exact: true })
          .first()
          .waitFor({ timeout: 15_000 });
      }

      // The meeting companion exists only while its call is joined; lines spoken before it opens are already in the feed.
      await demo.click({ selector: 'button[aria-label="Open companion side-by-side"]', label: 'Companion' });
      await demo.click({ selector: '[data-testid="deck.companion.tab.meeting"]', label: 'Meeting' });
      await demo.click({ selector: `${COMPANION} button[aria-label="Transcript"]`, label: 'Transcript' });
    },
  },
  {
    name: 'The conversation runs',
    narration:
      'They talk it through. Whoever is speaking is outlined, the transcript fills in beside the call, and Lucía shares the cache hit rate sheet. When Ben describes his sketch, Astrid follows him from his tile to the whiteboard, where he draws it, then goes back to the call.',
    run: async ({ demo, page }) => {
      // Each line is marked as it is spoken, and each shared screen maximized once it appears, from the timeline the
      // tracks were cut to. The marks are quiet: the banner only describes what happens, not what is said.
      // A line's mark is held until the next event: still tiles give the trimmer nothing that moves, and without the
      // hold it would cut the pauses and the sound laid under the take would drift.
      const at = (seconds) => state.joinedAt + seconds * 1_000;
      let spoken;
      const hold = (line, until) =>
        demo.caption({
          value: line.text,
          subtitle: CONVERSATION.participants[line.speaker].name,
          quiet: true,
          hold: Math.max(0, at(until) - Date.now() - 100),
        });
      const events = [
        ...TIMELINE.lines.map((line) => ({
          at: line.start,
          run: (until) => hold((spoken = line), until),
        })),
        // The shared screen opens on a still frame, so the line being spoken keeps its hold past the click.
        ...(TIMELINE.screenshares ?? []).map(({ start }) => ({
          at: start + SCREENSHARE_SETTLE,
          run: async (until) => {
            await demo.click({ selector: SCREENSHARE_EXPAND, label: 'Expand' });
            if (spoken) {
              await hold(spoken, until);
            }
          },
        })),
        ...follow(demo, page, () => spoken, hold),
      ].sort((a, b) => a.at - b.at);
      for (const [index, event] of events.entries()) {
        const wait = at(event.at) - Date.now();
        if (wait > 0) {
          await page.waitForTimeout(wait);
        }
        await event.run(events[index + 1]?.at ?? TIMELINE.lines.at(-1).end + 0.5);
      }
      const wait = state.joinedAt + (TIMELINE.lines.at(-1).end + 0.5) * 1_000 - Date.now();
      if (wait > 0) {
        await page.waitForTimeout(wait);
      }
      await demo.clearCaption();
      await state.drawing;
    },
  },
  {
    name: 'Write the action items',
    narration: 'Astrid writes the action items into the meeting notes.',
    run: async ({ demo, page }) => {
      await caption(demo, 'Astrid writes the action items into the meeting notes', 'QA-2 step 5');
      // The caption banner is pinned over the bottom of the page, where the editor's last line sits.
      await demo.clearCaption();
      // The meeting is selected again beside the call if anything replaced it there.
      if (!(await appears(page.locator(`${COMPANION} button[aria-label="Notes"]`).first(), 1_000))) {
        const meetingTab = page.locator('[data-testid="deck.companion.tab.meeting"]').first();
        if (!(await appears(meetingTab, 1_000))) {
          await demo.click({ selector: 'button[aria-label="Open companion side-by-side"]', label: 'Companion' });
        }
        await demo.click({ selector: '[data-testid="deck.companion.tab.meeting"]', label: 'Meeting' });
      }
      // Notes open in the companion, so the call stays on screen beside them.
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
      await demo.caption({ value: 'Action items', quiet: true, hold: LINGER });
    },
  },
  {
    name: 'Leave',
    narration: 'And she leaves the call.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: `${PLANK} button:has-text("Leave")`, label: 'Leave' });
      await page.locator(`${PLANK} button:has-text("Join")`).first().waitFor({ timeout: 15_000 });
      await page.waitForTimeout(BEAT);
    },
  },
];
