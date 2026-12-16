//
// Copyright 2026 DXOS.org
//

/**
 * One agent, Kai, answers a question on each of three channels from the documents of the DXOS Support space: an
 * email, which the support inbox's routine drafts a reply to; a Discord message that names Kai; and a question
 * asked on a call. Each chapter shows the channel on the left and Kai's work in the space on the right.
 *
 * The call is simulated, and so is Discord: the page stands in for EDGE's bot host, both the hand-off of a message to
 * Kai's chat for the channel and the bot service Kai's reply posts through. The model is scripted unless the story's
 * `model` arg is `real` (`&args=model:real` on the URL), which runs Kai's turns on the preview EDGE. The routine, the
 * agent's sessions, the tools and what they write are the app's own under either, and the story's legend says which
 * boundaries are faked.
 *
 * With `&args=discord:edge` on the URL the Discord chapter runs over a local EDGE with edge's FakeDiscord, started
 * from `.agents/projects/support-agent-demo/local-edge/`; Kai's turn for the channel then runs on that EDGE.
 *
 * @title Kai answers on email, Discord and a call
 * @mdl packages/plugins/plugin-meeting/PLUGIN.mdl test QA-16
 * @app storybook-react via `VITE_DX_DISABLE_ANIMATIONS=true moon run storybook-react:serve-nodeps -- --port=9009`
 * @template DXOS Support
 * @driver `--url 'http://localhost:9009/iframe.html?id=stories-stories-meeting-demos-support--default&viewMode=story' --ready '[data-testid="support-demo"][data-status="ready"]' --ready-timeout 180000`
 *
 * Each chapter asks its question with a control this flow presses. The recording has no sound.
 */

const ROOT = '[data-testid="support-demo"]';
const AGENT = '[data-testid="support-demo.agent"]';
const MAILBOX = '[data-testid="support-demo.mailbox"]';
const DRAFT = '[data-testid="support-demo.draft"]';
const CHAT = '[data-testid="support-demo.chat"]';
const DISCORD = '[data-testid="support-demo.discord"]';
const DISCORD_MESSAGE = '[data-testid="support-demo.discord.message"]';
const MEETING = '[data-testid="product-demo.meeting"]';
const CONTROL = '[data-testid="product-demo.control"]';
const SOURCE = 'from plugin-meeting/PLUGIN.mdl';
// A real model reads the documents before it answers, so a turn can take minutes.
const TURN_TIMEOUT = 300_000;

const chapter = (id) => `[data-testid="support-demo.chapter.${id}"]`;

/** Whether the root carries `attribute` at `value` now: a chapter already played is not replayed. */
const at =
  (attribute, value) =>
  ({ page }) =>
    page.locator(`${ROOT}[${attribute}="${value}"]`).isVisible();

/** Waits until the root carries `attribute` at `value`. */
const reach = (page, attribute, value, timeout) =>
  page.locator(`${ROOT}[${attribute}="${value}"]`).waitFor({ state: 'visible', timeout });

/** Waits for `text` to show inside the panel at `scope`. */
const seen = (page, scope, text, timeout) =>
  page.locator(scope).getByText(text).first().waitFor({ state: 'visible', timeout });

export const steps = [
  {
    name: 'Prep (off camera): seed the DXOS Support space',
    setup: true,
    done: at('data-status', 'ready'),
    run: async ({ page }) => {
      await reach(page, 'data-status', 'ready', 180_000);
      await page.locator(MAILBOX).waitFor({ state: 'visible', timeout: 30_000 });
    },
  },
  {
    name: 'Meet Kai',
    narration: 'Kai is the support agent of this space. It answers from the documents of the space, on three channels.',
    run: async ({ demo, page }) => {
      await page.locator(AGENT).waitFor({ state: 'visible', timeout: 30_000 });
      await demo.caption({ value: 'One agent, three channels', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 3_000 });
    },
  },
  {
    name: 'Deliver an email',
    done: ({ page }) => page.locator(`${ROOT}:not([data-email="idle"])`).isVisible(),
    narration:
      'A customer writes to the support inbox. A routine on the inbox hands each new message to Kai, in the chat on the right.',
    run: async ({ demo, page }) => {
      await demo.caption({ value: 'An email arrives', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="support-demo.email.deliver"]', label: 'Deliver the email' });
      await seen(page, MAILBOX, 'Lost my laptop', 30_000);
      await page.locator(CHAT).waitFor({ state: 'visible', timeout: 60_000 });
    },
  },
  {
    name: 'Read the draft',
    narration: 'Kai reads the HALO document and drafts a reply. The draft waits for a person to send it.',
    run: async ({ demo, page }) => {
      await reach(page, 'data-email', 'answered', TURN_TIMEOUT);
      await page.locator(DRAFT).waitFor({ state: 'visible', timeout: 30_000 });
      await demo.caption({ value: 'Kai drafts the reply', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 6_000 });
    },
  },
  {
    name: 'Ask on Discord',
    done: ({ page }) => page.locator(`${ROOT}:not([data-discord="idle"])`).isVisible(),
    narration: 'On Discord, a community member asks Kai a question in the help channel.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: chapter('discord'), label: 'Discord' });
      await page.locator(DISCORD).waitFor({ state: 'visible', timeout: 30_000 });
      await demo.caption({ value: 'A question on Discord', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 2_000 });
      await demo.click({ selector: '[data-testid="support-demo.discord.send"]', label: 'Send' });
      await page.locator(CHAT).waitFor({ state: 'visible', timeout: 60_000 });
    },
  },
  {
    name: "Read Kai's reply on Discord",
    narration: 'Kai opens the MESH document in its chat for the channel, and replies under the question.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: chapter('discord'), hud: false });
      await reach(page, 'data-discord', 'answered', TURN_TIMEOUT);
      await page.locator(DISCORD_MESSAGE).last().scrollIntoViewIfNeeded();
      await demo.caption({ value: 'Kai replies in the channel', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 6_000 });
    },
  },
  {
    name: 'Ask on a call',
    done: ({ page }) => page.locator(`${CONTROL}[data-status="playing"], ${CONTROL}[data-status="done"]`).isVisible(),
    narration:
      'On a call, two engineers talk about plugin loading, and one of them asks Kai. The call is in the middle, with Kai as a participant.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: chapter('call'), label: 'Call' });
      await page.locator(`${CONTROL}[data-status="ready"]`).waitFor({ state: 'visible', timeout: 60_000 });
      await demo.caption({ value: 'A question on a call', subtitle: SOURCE, position: 'top' });
      await demo.click({ selector: '[data-testid="product-demo.play"]', label: 'Play the call' });
      await seen(page, MEETING, 'takes too long to activate', 120_000);
    },
  },
  {
    name: "Read Kai's reply on the call",
    narration:
      'Kai reads the Plugins document and answers in the transcript. One agent and one set of documents served all three channels.',
    run: async ({ demo, page }) => {
      await demo.click({ selector: chapter('call'), hud: false });
      await page.locator(`${CONTROL}[data-status="done"]`).waitFor({ state: 'visible', timeout: TURN_TIMEOUT });
      await demo.caption({ value: 'Kai replies on the call', subtitle: SOURCE, position: 'top' });
      await demo.sleep({ ms: 6_000 });
    },
  },
];
