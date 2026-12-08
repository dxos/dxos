//
// Copyright 2026 DXOS.org
//

import {
  CHANNEL_URL,
  MESSAGE,
  PLANK,
  REPLY_TIMEOUT,
  TEXTBOX,
  WAIT_SPEED,
  answeredAt,
  makeTake,
  messages,
  seconds,
  threadCard,
  threadCardSelector,
  threadUrl,
  toDevComposer,
  waitFor,
} from './discord.mjs';

/**
 * Kai on Discord, timed per message, planning in a project. A person mentions Kai in a channel of the DXOS Discord;
 * Kai answers in a thread, brainstorms an invented team offsite there, turns the plan into a project of tasks marked as
 * a test and links it, adds three more tasks on request, and the project opens from Kai's link in Composer with every
 * task. Every reply carries a badge with its latency, and a panel in the corner keeps each message's latency on screen
 * to the end.
 *
 * @title Kai on Discord: a project
 * @mdl packages/plugins/plugin-agent/PLUGIN.mdl test QA-7
 * @app dev.composer.space on preview EDGE, with the preview Kai bot ("Kai Preview") in a channel of the DXOS Discord; or, with
 *   `DX_DEMO_AGENT="Kai Dev"`, dev.composer.space set to dev EDGE (its saved config, before the identity exists), with
 *   "Kai Dev" bound to the channel from that identity's space.
 *   Sign in to Discord and create a Composer identity bound to the bot once, in a manual session on the autocue
 *   profile; the take records from that profile, headless (add `--headed on` to watch it):
 *
 *   node .agents/skills/autocue/scripts/driver.mjs --mode manual --url https://discord.com/login --out /tmp/demo
 *   node .agents/skills/autocue/scripts/driver.mjs --persist on --ready 'div[role="textbox"]' --out /tmp/demo
 *
 * The bot writes preview.composer.space links; the flow opens the same path on dev.composer.space, the Composer the
 * identity lives in.
 *
 * Each latency is the time between Discord's own timestamps: the person's message, and Kai's answer to it, by the edit
 * that puts the answer into Kai's `thinking...` note (see `discord.mjs`). They are also written to `<out>/latencies.json`, `out` being the driver's `--out` (or
 * `DX_DEMO_OUT`), and logged as `[latency]`. Waits on Kai play fast-forwarded, with the speed shown.
 *
 * Progress (the thread, the project's link) is saved to `<out>/discord-project.state.json` as the take
 * runs, so `run` with `from` picks up after the messages already sent instead of sending them again. Delete the file
 * for a new take.
 */

/** The Kai bot of the EDGE environment the identity lives in: "Kai Preview", or "Kai Dev" on dev EDGE. */
const AGENT = process.env.DX_DEMO_AGENT ?? 'Kai Preview';
/** Discord's tag for the bot; unset for another bot, whose name is then matched. */
const AGENT_TAG = process.env.DX_DEMO_AGENT_TAG ?? (AGENT === 'Kai Preview' ? 'Kai Preview#6673' : undefined);
const PROJECT_NAME = '[TEST] Driftwood offsite';
/** The tasks Kai is asked to add, which the render waits for. */
const NEW_TASKS = ['Book the shuttle from Bolzano', 'Rent snowshoes for the ridge hike', 'Order the welcome dinner'];

/** The Composer the take's identity lives in, and the Hub account bound to that identity so EDGE replicates to it. */
const COMPOSER_URL = 'https://dev.composer.space/';
const HUB_ACCOUNT_EMAIL = process.env.DX_DEMO_HUB_EMAIL ?? 'test+agent-discord-demo@dxos.org';

/**
 * Captions sit at the top, clear of Discord's message box and Composer's task list. Each caption names it: the overlay
 * is rebuilt with the driver's default on every page load.
 */
const TOP = { position: 'top' };

/** Words Kai's answer about the new tasks names, which it may paraphrase rather than quote. */
const NEW_TASK_WORDS = /shuttle|snowshoe|welcome dinner/i;

/** Mentions, written `{name}`, are picked from Discord's autocomplete when typed. */
const MESSAGES = {
  start:
    `{${AGENT}} [TEST] Brainstorm with me: we're planning a made-up team offsite called Driftwood, ` +
    'at a lake cabin in the Dolomites on March 12–14, for 10 people. What should we plan first?',
  dayTwo: `{${AGENT}} Give me three ideas for day two that mix a morning hike with an afternoon hack session.`,
  budget: `{${AGENT}} The budget is 9,000 euros. What would you cut first if we run over?`,
  project:
    `{${AGENT}} Make this plan a project called "${PROJECT_NAME}", with a task for each thing to plan first, ` +
    'and say in its description that it is a test made for a demo. Reply with its link.',
  tasks:
    `{${AGENT}} Add three tasks to the project: ` +
    `${NEW_TASKS.slice(0, -1)
      .map((task) => `"${task}"`)
      .join(', ')} and "${NEW_TASKS.at(-1)}".`,
};

/** One panel row per answer from Kai, numbered in the order asked, and the project's render in Composer. */
const LABELS = {
  start: '1. Where to start',
  dayTwo: '2. Ideas for day two',
  budget: '3. What to cut',
  project: '4. Make the project',
  tasks: '5. Add three tasks',
  render: 'Composer renders it',
  renderTasks: 'Composer shows the new tasks',
};

/** Composer's first load of a project, from a cold tab, until Kai's new tasks show. */
const RENDER_TIMEOUT = 120_000;
/** The closing beat: the finished result held on screen with every latency. */
const LINGER = 10_000;

/** A link to a project: Composer's path names the object's type. */
const PROJECT_LINK = /https:\/\/[\w.-]*composer\.space\/w\/\S*org\.dxos\.type\.project\+\S+/;
const hasProjectLink = (message) =>
  message.links.some((link) => PROJECT_LINK.test(link)) || PROJECT_LINK.test(message.content);

const { state, latencies, save, fromAgent, drawLatency, record, send, awaitReply, exchange, answered } = makeTake({
  name: 'discord-project',
  agent: AGENT,
  agentTag: AGENT_TAG,
});

/**
 * Opens Kai's project in Composer on its Tasks tab and waits until it shows `tasks`, or any task when none is named;
 * the time from the link to that is recorded under `label`.
 */
const openProject = async ({ demo, page, label, tasks = [] }) => {
  // Followed in this tab, so the take stays on one page: Discord would open a new one.
  const opened = Date.now();
  await demo.goto({ url: toDevComposer(state.projectUrl) });
  await drawLatency(page, { label, since: opened });
  // A first visit opens Composer's tour over the page, and its backdrop takes every click.
  const closeTour = page.locator('[data-testid="helpPlugin.tooltip.close"]');
  if (await closeTour.isVisible().catch(() => false)) {
    await closeTour.click();
  }
  // A project opens on its overview; its tasks show on the Tasks tab.
  const tasksTab = `${PLANK} [data-testid="projectsPlugin.tab.tasks"]`;
  await page.locator(tasksTab).first().waitFor({ state: 'visible', timeout: RENDER_TIMEOUT });
  await demo.click({ selector: tasksTab, label: 'Tasks' });
  const project = () => page.locator(PLANK).filter({ hasText: /Driftwood/ });
  await waitFor(
    async () => {
      if (tasks.length === 0) {
        return (await project().locator('[data-testid="taskList.item.title"]').count()) > 0;
      }
      for (const task of tasks) {
        if ((await project().filter({ hasText: task }).count()) === 0) {
          return false;
        }
      }
      return true;
    },
    {
      timeout: RENDER_TIMEOUT,
      what: tasks.length
        ? `"${PROJECT_NAME}" with ${tasks.length} new tasks in Composer`
        : `"${PROJECT_NAME}"'s tasks in Composer`,
    },
  );
  await record(page, label, Date.now() - opened);
};

export const steps = [
  {
    // EDGE replicates a space only to an identity bound to a Hub account. Preview's Hub admits a `test+*@dxos.org`
    // address with no invitation and binds it to the identity on the spot (dxos/edge hub-service `/account/login`),
    // so the take's Composer identity can open the project Kai makes. The hatch is closed on staging and production.
    name: "Bind the take's Composer identity to a Hub test account",
    setup: true,
    run: async ({ demo, page }) => {
      await demo.goto({ url: COMPOSER_URL, hud: false });
      const { identityDid, identityKey, edgeUrl } = await waitFor(
        () =>
          page.evaluate(() => {
            const client = window.__DXOS__?.client;
            const identity = client?.halo?.identity?.get();
            return identity
              ? {
                  identityDid: identity.did,
                  identityKey: [...identity.identityKey.data]
                    .map((byte) => byte.toString(16).padStart(2, '0'))
                    .join(''),
                  edgeUrl: client.config.values.runtime?.services?.edge?.url,
                }
              : null;
          }),
        { timeout: 60_000, what: "Composer's identity" },
      );
      const response = await fetch(new URL('/hub/account/login', edgeUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: HUB_ACCOUNT_EMAIL, identityDid, identityKey }),
      });
      // `admitted` is the only sign the test hatch ran rather than the waitlist flow.
      const body = response.ok ? await response.json() : {};
      if (body.admitted !== true) {
        throw new Error(`${edgeUrl}'s Hub did not admit ${HUB_ACCOUNT_EMAIL} (HTTP ${response.status})`);
      }
      state.hubAccount = { email: HUB_ACCOUNT_EMAIL, identityDid };
      save();
    },
  },
  {
    name: 'Open the channel',
    setup: true,
    run: async ({ demo, page }) => {
      await demo.goto({ url: state.threadUrl ?? CHANNEL_URL });
      await page.locator(TEXTBOX).first().waitFor({ state: 'visible', timeout: 60_000 });
      await drawLatency(page);
    },
  },
  {
    name: 'Mention Kai to start a thread about a made-up offsite',
    narration: 'Mention Kai in the DXOS Discord, and it opens a thread to brainstorm an offsite.',
    done: () => Boolean(state.threadUrl),
    run: async (context) => {
      const { demo, page } = context;
      await demo.title({ value: 'Kai on Discord', subtitle: 'Every answer timed', hold: 3_600 });
      await demo.caption({
        value: 'Mention Kai to start a thread',
        subtitle: 'from plugin-agent/PLUGIN.mdl QA-7',
        ...TOP,
      });
      // A retried step waits on the message it already sent: a second one would start a second thread.
      const sent = state.start ?? (await send(context, MESSAGES.start));
      state.start = sent;
      save();
      // Kai starts a thread on the message and answers in it. The take stays on the channel until the answer is
      // there, watching the thread in a tab the recorder does not see; the thread appears before its first message.
      state.threadUrl = threadUrl(sent.id);
      save();
      await drawLatency(page, { label: LABELS.start, since: Date.now() });
      await demo.speed({ factor: WAIT_SPEED });
      const watcher = await page.context().newPage();
      try {
        await waitFor(
          async () => {
            if (!(await threadCard(page, sent).count())) {
              return false;
            }
            if (!watcher.url().endsWith(`/${sent.id}`)) {
              await watcher.goto(state.threadUrl);
            }
            return (await messages(watcher)).some((message) => fromAgent(message) && answeredAt(message) > sent.at);
          },
          { timeout: REPLY_TIMEOUT, what: `${AGENT}'s first answer in its thread` },
        );
      } finally {
        await watcher.close();
        await demo.speed({ factor: 1 });
      }
      await page.bringToFront();
      // The channel and the thread are separate conversations: Kai's answer is in the thread only.
      const inChannel = (await messages(page)).filter(
        (message) => fromAgent(message) && answeredAt(message) > sent.at && message.content.trim().length > 0,
      );
      if (inChannel.length > 0) {
        throw new Error(`${AGENT} answered in the channel, not only in its thread`);
      }
    },
  },
  {
    name: 'Enter the thread',
    done: () => answered('start'),
    run: async (context) => {
      const { demo, page } = context;
      await demo.caption({ value: 'Kai answers in the thread', ...TOP });
      if ((await threadCard(page, state.start).count()) > 0) {
        await demo.click({ selector: threadCardSelector(state.start), label: 'Thread' });
      }
      // The card opens the thread in a panel beside the channel, where the channel's message box comes first; the
      // thread's own page has only the thread's.
      await demo.sleep({ ms: 1_500 });
      await demo.goto({ url: state.threadUrl });
      await page.locator(TEXTBOX).last().waitFor({ state: 'visible', timeout: 30_000 });
      const reply = await awaitReply(context, state.start, LABELS.start);
      state.answered = { ...state.answered, start: reply.id };
      save();
    },
  },
  {
    name: 'Brainstorm the second day',
    narration: 'Kai brainstorms in the thread, and every answer is timed.',
    done: () => answered('dayTwo'),
    run: async (context) => {
      await context.demo.caption({ value: 'Brainstorm day two with Kai', ...TOP });
      await exchange(context, 'dayTwo', MESSAGES.dayTwo, LABELS.dayTwo);
    },
  },
  {
    name: 'Brainstorm the budget',
    done: () => answered('budget'),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai what to cut', ...TOP });
      await exchange(context, 'budget', MESSAGES.budget, LABELS.budget);
    },
  },
  {
    name: 'Make the plan a project marked as a test',
    narration: 'Kai turns the plan into a project of tasks, marked as a test.',
    done: () => Boolean(state.projectUrl),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai to make the plan a project', subtitle: PROJECT_NAME, ...TOP });
      const reply = await exchange(context, 'project', MESSAGES.project, LABELS.project, { match: hasProjectLink });
      state.projectUrl = reply.links.find((link) => PROJECT_LINK.test(link)) ?? reply.content.match(PROJECT_LINK)[0];
      save();
    },
  },
  {
    name: "Open the project from Kai's link",
    run: async ({ demo, page }) => {
      await demo.caption({ value: `The project's link from ${AGENT}`, ...TOP });
      await drawLatency(page);
      await demo.hover({
        selector: `${MESSAGE}[id$="-${state.answered.project}"] a[href*="composer.space/w/"]`,
        label: PROJECT_NAME,
      });
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Render the project in Composer',
    narration: 'The link opens the project in Composer, with the tasks Kai made.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Open the project in Composer', ...TOP });
      await openProject({ demo, page, label: LABELS.render });
    },
  },
  {
    name: 'Go back to the thread',
    run: async ({ demo, page }) => {
      await demo.caption({ value: `Back to the thread with ${AGENT}`, ...TOP });
      // Loaded from another site, a thread's URL opens Discord's default channel; from the channel, it opens the thread.
      await demo.goto({ url: CHANNEL_URL });
      await page.locator(TEXTBOX).first().waitFor({ state: 'visible', timeout: 60_000 });
      await demo.goto({ url: state.threadUrl });
      // The default channel has a message box too: the thread is there once Kai's project answer is.
      await page
        .locator(`${MESSAGE}[id$="-${state.answered.project}"]`)
        .waitFor({ state: 'visible', timeout: RENDER_TIMEOUT });
      await drawLatency(page);
    },
  },
  {
    name: 'Ask Kai to add three tasks',
    narration: 'Kai adds three tasks to the same project on request.',
    done: () => answered('tasks'),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai to add three tasks', subtitle: NEW_TASKS.join(' · '), ...TOP });
      await exchange(context, 'tasks', MESSAGES.tasks, LABELS.tasks, {
        match: (message) => NEW_TASK_WORDS.test(message.content),
      });
    },
  },
  {
    name: 'Render the new tasks in Composer',
    narration: 'The project in Composer now holds the three tasks Kai added.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'The project again, with the new tasks', ...TOP });
      await openProject({ demo, page, label: LABELS.renderTasks, tasks: NEW_TASKS });
    },
  },
  {
    name: 'Hold the result',
    narration:
      'Kai worked from Discord on the same project you open in Composer, synced through DXOS, ' +
      'with every answer timed.',
    run: async ({ demo, page }) => {
      const answers = latencies.filter(({ messageId }) => messageId);
      const total = answers.reduce((sum, { ms }) => sum + ms, 0);
      await demo.caption({ value: `${answers.length} answers from Kai, ${seconds(total)} of waiting in all`, ...TOP });
      await drawLatency(page);
      await demo.sleep({ ms: LINGER });
    },
  },
];
