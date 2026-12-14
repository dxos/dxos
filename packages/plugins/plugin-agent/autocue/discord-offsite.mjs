//
// Copyright 2026 DXOS.org
//

import {
  CHANNEL_URL,
  DOC_LINK,
  MESSAGE,
  PLANK,
  REPLY_TIMEOUT,
  TEXTBOX,
  WAIT_SPEED,
  answeredAt,
  hasDocLink,
  keepFrom,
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
 * Kai on Discord, timed per message. A person mentions Kai in a channel of the DXOS Discord; Kai answers in a thread,
 * brainstorms an invented team offsite there, writes the plan into a document marked as a test, and DMs its link,
 * asks it to edit the document, and opens it from the DM in Composer. Every reply carries a badge with its latency,
 * and a panel in the corner keeps each message's latency on screen to the end.
 *
 * @title Kai on Discord
 * @mdl packages/plugins/plugin-agent/PLUGIN.mdl test QA-6
 * @app dev.composer.space on preview EDGE, with the preview Kai bot ("Kai Preview") in a channel of the DXOS Discord.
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
 * Progress (the thread, the document's link, Kai's DM) is saved to `<out>/discord-offsite.state.json` as the take
 * runs, so `run` with `from` picks up after the messages already sent instead of sending them again. Delete the file
 * for a new take.
 */

const AGENT = 'Kai Preview';
/** Discord's tag for the bot, which tells it apart in the mention list from the other Kai bots and the `@Kai` role. */
const AGENT_TAG = 'Kai Preview#6673';
/** Whom Kai DMs: the Discord handle signed in to the autocue profile, so the DM lands where the take can open it. */
const PERSON = process.env.DX_DEMO_DISCORD_USER;
const DOC_TITLE = '[TEST] Driftwood offsite plan';

/** Mentions, written `{name}`, are picked from Discord's autocomplete when typed. */
const MESSAGES = {
  start:
    `{${AGENT}} [TEST] Brainstorm with me: we're planning a made-up team offsite called Driftwood, ` +
    'at a lake cabin in the Dolomites on March 12–14, for 10 people. What should we plan first?',
  dayTwo: `{${AGENT}} Give me three ideas for day two that mix a morning hike with an afternoon hack session.`,
  budget: `{${AGENT}} The budget is 9,000 euros. What would you cut first if we run over?`,
  document:
    `{${AGENT}} Put this plan in a document titled "${DOC_TITLE}", ` +
    'and say at the top that it is a test made for a demo.',
  dm: `{${AGENT}} DM {${PERSON}} the link to that document.`,
  edit: `{${AGENT}} Add a "Packing list" section to the document with five items.`,
};

/** One panel row per answer from Kai, numbered in the order asked, and the document's render in Composer. */
const LABELS = {
  start: '1. Where to start',
  dayTwo: '2. Ideas for day two',
  budget: '3. What to cut',
  document: '4. Write the document',
  dm: '5. DM the link',
  edit: '6. Add a packing list',
  render: 'Composer renders it',
};

/** Composer's first load of a document, from a cold tab, until Kai's edit shows. */
const RENDER_TIMEOUT = 120_000;
/** The closing beat: the finished result held on screen with every latency. */
const LINGER = 10_000;

const DM_ENTRY = `a[aria-label*="${AGENT}"][href^="/channels/@me/"]`;
// The DM list and the DM's earlier history are the presenter's own; the take shows only what Kai sent in it. Added
// only to DM pages, since Discord rewrites the root element's attributes and a marker there does not last.
const PRIVACY_STYLE = `
  [data-list-id^="private-channels"] { visibility: hidden !important; }
  li[id^="chat-messages-"]:not(.autocue-keep) { display: none !important; }
  [role="separator"] { display: none !important; }
`;

const { state, latencies, save, fromAgent, drawLatency, record, send, awaitReply, exchange, answered, quietSince } =
  makeTake({ name: 'discord-offsite', agent: AGENT, agentTag: AGENT_TAG });

export const steps = [
  {
    name: 'Open the channel',
    setup: true,
    run: async ({ demo, page }) => {
      if (!PERSON) {
        throw new Error('set DX_DEMO_DISCORD_USER to the Discord handle signed in to the autocue profile');
      }
      await page.context().addInitScript((css) => {
        // The DM is only ever opened by a full load of its URL, so the rules are in place before anything renders.
        if (!location.pathname.startsWith('/channels/@me')) {
          return;
        }
        const style = () => {
          if (!document.getElementById('autocue-privacy')) {
            const sheet = document.createElement('style');
            sheet.id = 'autocue-privacy';
            sheet.textContent = css;
            document.head.append(sheet);
          }
        };
        document.head ? style() : document.addEventListener('DOMContentLoaded', style);
      }, PRIVACY_STYLE);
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
      await demo.caption({ value: 'Mention Kai to start a thread', subtitle: 'from plugin-agent/PLUGIN.mdl QA-6' });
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
      await demo.caption({ value: 'Kai answers in the thread' });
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
      await context.demo.caption({ value: 'Brainstorm day two with Kai' });
      await exchange(context, 'dayTwo', MESSAGES.dayTwo, LABELS.dayTwo);
    },
  },
  {
    name: 'Brainstorm the budget',
    done: () => answered('budget'),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai what to cut' });
      await exchange(context, 'budget', MESSAGES.budget, LABELS.budget);
    },
  },
  {
    name: 'Put the plan in a document marked as a test',
    narration: 'Kai writes the plan into a document, marked as a test.',
    done: () => Boolean(state.docUrl),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai to write the plan up', subtitle: DOC_TITLE });
      const reply = await exchange(context, 'document', MESSAGES.document, LABELS.document, { match: hasDocLink });
      state.docUrl = reply.links.find((link) => DOC_LINK.test(link)) ?? reply.content.match(DOC_LINK)[0];
      save();
    },
  },
  {
    name: 'Ask Kai to DM the document',
    narration: 'Kai sends the link as a direct message.',
    done: () => Boolean(state.dm),
    run: async (context) => {
      const { demo, page } = context;
      await demo.caption({ value: `Ask Kai to DM the document to @${PERSON}` });
      // Saved before the wait, so a restarted take waits for this request's DM instead of asking again.
      const sent = (state.sent ??= {}).dm ?? (state.sent.dm = await send(context, MESSAGES.dm));
      state.dmRequestedAt = sent.at;
      save();
      // Kai answers with the DM itself. The DM list is the presenter's own, so the DM is watched in a tab the recorder
      // does not see, and shown on camera once it has arrived.
      await drawLatency(page, { label: LABELS.dm, since: Date.now() });
      await demo.speed({ factor: WAIT_SPEED });
      const lookup = await page.context().newPage();
      try {
        await lookup.goto('https://discord.com/channels/@me');
        const href = await lookup.locator(DM_ENTRY).first().getAttribute('href', { timeout: 30_000 });
        state.dmUrl = new URL(href, 'https://discord.com').href;
        await lookup.goto(state.dmUrl);
        state.dm = await waitFor(
          async () =>
            (await messages(lookup)).find(
              (message) => message.at >= sent.at && fromAgent(message) && hasDocLink(message),
            ),
          { timeout: REPLY_TIMEOUT, what: `${AGENT}'s DM with the document's link` },
        );
      } finally {
        await lookup.close();
        await demo.speed({ factor: 1 });
      }
      await record(page, LABELS.dm, state.dm.at - sent.at, state.dm.id);
      // Kai may also say in the thread that it sent the DM. Waited out and set aside, so the edit's answer is not it.
      state.aside = await quietSince(page, sent.at);
      save();
    },
  },
  {
    name: 'Ask Kai to edit the document',
    narration: 'Kai edits the same document on request.',
    done: () => answered('edit'),
    run: async (context) => {
      await context.demo.caption({ value: 'Ask Kai to add a packing list' });
      await exchange(context, 'edit', MESSAGES.edit, LABELS.edit);
    },
  },
  {
    name: 'Go to the DM and open the document',
    run: async ({ demo, page }) => {
      await demo.caption({ value: `The DM from ${AGENT}` });
      await demo.goto({ url: state.dmUrl });
      await waitFor(
        async () => {
          await keepFrom(page, state.dmRequestedAt);
          return (await page.locator(`${MESSAGE}.autocue-keep`).count()) > 0;
        },
        { timeout: 30_000, what: 'the DM to load' },
      );
      await drawLatency(page);
      await demo.hover({ selector: `${MESSAGE}.autocue-keep a[href*="composer.space/w/"]`, label: DOC_TITLE });
      await demo.sleep({ ms: 1_500 });
    },
  },
  {
    name: 'Render the document in Composer',
    narration: 'The link opens the document in Composer, with Kai’s edit in it.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'Open the document in Composer' });
      // The DM's own link, which must name the document the thread made: its path holds the space and the object.
      const dmLink = state.dm.links.find((link) => DOC_LINK.test(link)) ?? state.dm.content.match(DOC_LINK)?.[0];
      if (!dmLink || new URL(dmLink).pathname !== new URL(state.docUrl).pathname) {
        throw new Error(`${AGENT}'s DM links ${dmLink ?? 'nothing'}, not the document it wrote (${state.docUrl})`);
      }
      // Followed in this tab, so the take stays on one page: Discord would open a new one.
      const opened = Date.now();
      await demo.goto({ url: toDevComposer(dmLink) });
      await drawLatency(page, { label: LABELS.render, since: opened });
      // Rendered means the edited document: its title and the packing list Kai added.
      await waitFor(
        async () =>
          (await page
            .locator(PLANK)
            .filter({ hasText: /Driftwood/ })
            .filter({ hasText: /packing list/i })
            .count()) > 0,
        { timeout: RENDER_TIMEOUT, what: `"${DOC_TITLE}" with its packing list in Composer` },
      );
      await record(page, LABELS.render, Date.now() - opened);
    },
  },
  {
    name: 'Hold the result',
    narration:
      'Kai worked from Discord on the same document you open in Composer, synced through DXOS, ' +
      'with every answer timed.',
    run: async ({ demo, page }) => {
      const answers = latencies.filter(({ messageId }) => messageId);
      const total = answers.reduce((sum, { ms }) => sum + ms, 0);
      await demo.caption({ value: `${answers.length} answers from Kai, ${seconds(total)} of waiting in all` });
      await drawLatency(page);
      await demo.sleep({ ms: LINGER });
    },
  },
];
