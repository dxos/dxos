//
// Copyright 2026 DXOS.org
//

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Discord gestures and timing shared by the Kai-on-Discord flows (`discord-offsite.mjs`, QA-6; `discord-project.mjs`,
 * QA-7): sending a message with real mentions, reading the conversation, and timing each answer from Kai.
 *
 * Kai's bot (dxos/edge `discord-service/src/agent-bot/placeholder.ts`) posts a `thinking...` note as soon as a message
 * reaches it and edits the answer into it, or edits the note into a failure text when the agent gives up. So an answer
 * is timed by its edit time (Discord's `editedTimestamp`, read from the message object the page renders): the note's
 * own timestamp is about a second after the question.
 */

export const GUILD = '837138313172353095';
export const CHANNEL = '1494842957340086382';
export const CHANNEL_URL = `https://discord.com/channels/${GUILD}/${CHANNEL}`;

/** Waits on Kai play this many times faster, with a badge saying so. */
export const WAIT_SPEED = 6;

/** A live agent turn on EDGE takes seconds to a minute; a cold one, or one that writes a document or project, longer. */
export const REPLY_TIMEOUT = 180_000;

export const DOC_LINK = /https:\/\/[\w.-]*composer\.space\/w\/\S+/;

// Discord, by role and id.
export const TEXTBOX = 'div[role="textbox"][contenteditable="true"]';
export const MESSAGE = 'li[id^="chat-messages-"]';
const AUTOCOMPLETE_OPTION = '[role="listbox"] [role="option"]';

// Composer.
export const PLANK = '[data-testid="deck.plank"]';

/** Kai's note while a turn runs: edge's `PLACEHOLDER_TEXT`. Not an answer, so never timed. */
const PLACEHOLDER = /^thinking(\.\.\.|…)$/i;
/** What Kai's note becomes when the agent gives up on the message: edge's `FAILED_TEXT`. */
const FAILED = "Sorry, I couldn't process";
/** An answer timed faster than this with no edit time read is the note's own post time, not the answer's. */
const NOTE_POST_MS = 3_000;

/** Kai links to the Composer it runs beside; the identity the take opens it with lives on dev.composer.space. */
export const toDevComposer = (url) => url.replace('://preview.composer.space/', '://dev.composer.space/');

/** Discord's view of a thread started from a message: the thread has the message's id. */
export const threadUrl = (messageId) => `https://discord.com/channels/${GUILD}/${messageId}`;

export const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;

export const waitFor = async (predicate, { timeout, what }) => {
  const deadline = Date.now() + timeout;
  for (;;) {
    const value = await predicate();
    if (value) {
      return value;
    }
    if (Date.now() > deadline) {
      throw new Error(`timed out after ${seconds(timeout)} waiting for ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
};

/**
 * Each message in the open conversation, oldest first: its id, server time, the time it was last edited, author
 * (Discord names it only on the first of a run of messages from one author), the message it replies to, its own text
 * and its links. The page shows only that a message was edited, not when; the message object Discord renders it from
 * holds the time.
 */
export const messages = (page) =>
  page.locator(MESSAGE).evaluateAll((items) => {
    const editedAt = (item) => {
      const key = Object.keys(item).find((name) => name.startsWith('__reactFiber$'));
      for (let fiber = key ? item[key] : undefined, depth = 0; fiber && depth < 40; fiber = fiber.return, depth++) {
        const message = fiber.memoizedProps?.message;
        if (message?.id) {
          return message.editedTimestamp ? new Date(message.editedTimestamp).getTime() : undefined;
        }
      }
      return undefined;
    };
    let author = '';
    return items.map((item) => {
      const name = item.querySelector('h3 [id^="message-username-"], h3 [class*="username"]');
      if (name) {
        author = name.textContent.trim();
      }
      const time = item.querySelector('time[datetime]')?.getAttribute('datetime');
      const context = item.querySelector('[id^="message-reply-context-"]');
      const quoted = context?.querySelector('[id^="message-content-"]')?.id.split('-').pop();
      const own = [...item.querySelectorAll('[id^="message-content-"]')].filter((node) => !context?.contains(node));
      const links = [...item.querySelectorAll('a[href]')]
        .filter((anchor) => !context?.contains(anchor))
        .map((anchor) => anchor.href);
      return {
        id: item.id.split('-').pop(),
        at: time ? Date.parse(time) : undefined,
        editedAt: editedAt(item),
        author,
        replyTo: quoted,
        content: own.map((node) => node.textContent).join(' '),
        links,
      };
    });
  });

/** When a message's text was last written: an answer edited into Kai's note shows then, not when the note was posted. */
export const answeredAt = (message) => message.editedAt ?? message.at;

export const hasDocLink = (message) =>
  message.links.some((link) => DOC_LINK.test(link)) || DOC_LINK.test(message.content);

/** The card Discord puts under a message once a thread is started on it, by the message's opening words. */
export const threadCardSelector = (message) => {
  const words = message.content
    .replace(/@[\w ]+?\s{2}/, '')
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .join(' ');
  return `${MESSAGE}[id$="-${message.id}"] [role="button"]:has-text(${JSON.stringify(words)})`;
};
export const threadCard = (page, message) => page.locator(threadCardSelector(message));

/** Marks the DM's messages from `since` on as shown; the earlier history stays hidden. */
export const keepFrom = (page, since) =>
  page.evaluate((since) => {
    for (const item of document.querySelectorAll('li[id^="chat-messages-"]')) {
      const time = item.querySelector('time[datetime]')?.getAttribute('datetime');
      if (time && Date.parse(time) >= since) {
        item.classList.add('autocue-keep');
      }
    }
  }, since);

/**
 * A take of one flow: its progress, saved to `<out>/<name>.state.json` so `run` with `from` picks up after the messages
 * already sent, its latencies, and the gestures that time Kai. `agent` is the bot's name; `agentTag` its Discord tag
 * (e.g. `Kai Preview#6673`), which tells it apart in the mention list from the other Kai bots and the `@Kai` role.
 */
export const makeTake = ({ name, agent, agentTag }) => {
  // The take's own output directory: the flow runs in the driver's process, so its `--out` is in the arguments.
  const outFlag = process.argv.indexOf('--out');
  const out = process.env.DX_DEMO_OUT ?? (outFlag >= 0 ? process.argv[outFlag + 1] : '/tmp/demo');
  const stateFile = path.join(out, `${name}.state.json`);
  const latencyFile = path.join(out, 'latencies.json');

  /** Progress that outlives a `run`, so a take restarted from a later step finds the thread and what Kai made. */
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : {};
  /** Every latency measured so far: `{ label, ms, messageId }`, in the order measured. */
  const latencies = state.latencies ?? [];

  const save = () => {
    mkdirSync(out, { recursive: true });
    writeFileSync(stateFile, JSON.stringify({ ...state, latencies }, null, 2));
    writeFileSync(latencyFile, JSON.stringify(latencies, null, 2));
  };

  const fromAgent = (message) => message.author.includes(agent) && !PLACEHOLDER.test(message.content.trim());

  /**
   * Draws the latency panel: every measured latency, and a live stopwatch for the wait in progress. It is page DOM, so
   * the recorder captures it, and is drawn again after each navigation. `running` is `{ label, since }` (epoch ms).
   */
  const drawLatency = (page, running) =>
    page.evaluate(
      ({ rows, running }) => {
        const id = 'autocue-latency';
        let panel = document.getElementById(id);
        if (!panel) {
          panel = document.createElement('div');
          panel.id = id;
          Object.assign(panel.style, {
            position: 'fixed',
            top: '16px',
            left: '16px',
            zIndex: '2147483646',
            minWidth: '300px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: 'rgba(12, 12, 16, 0.86)',
            backdropFilter: 'blur(8px)',
            color: '#f4f4f5',
            font: '500 15px/1.5 ui-sans-serif, system-ui, sans-serif',
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
          });
          document.body.appendChild(panel);
        }
        clearInterval(window.__autocueLatencyTimer);
        const row = (label, value, live) =>
          `<div style="display:flex;justify-content:space-between;gap:24px">` +
          `<span style="opacity:${live ? 1 : 0.8}">${label}</span>` +
          `<span style="color:${live ? '#fbbf24' : '#86efac'}">${value}</span></div>`;
        const render = () => {
          const body = rows.map(({ label, ms }) => row(label, `${(ms / 1000).toFixed(1)} s`, false));
          if (running) {
            body.push(row(running.label, `${((Date.now() - running.since) / 1000).toFixed(1)} s`, true));
          }
          panel.innerHTML =
            `<div style="font-weight:700;margin-bottom:6px;letter-spacing:0.02em">⏱ Kai latency</div>` +
            (body.length > 0 ? body.join('') : `<div style="opacity:0.6">Waiting for the first message…</div>`);
        };
        // Each answer carries its own latency next to its author, applied again whenever Discord re-renders the list.
        const badge = () => {
          for (const { ms, messageId } of rows) {
            const header = messageId && document.querySelector(`li[id$="-${messageId}"] h3`);
            if (!header || header.querySelector('.autocue-badge')) {
              continue;
            }
            const chip = document.createElement('span');
            chip.className = 'autocue-badge';
            chip.textContent = `⏱ ${(ms / 1000).toFixed(1)} s`;
            Object.assign(chip.style, {
              marginLeft: '10px',
              padding: '1px 8px',
              borderRadius: '6px',
              background: 'rgba(134, 239, 172, 0.16)',
              color: '#86efac',
              font: '600 12px/18px ui-sans-serif, system-ui, sans-serif',
              fontVariantNumeric: 'tabular-nums',
            });
            header.appendChild(chip);
          }
        };
        clearInterval(window.__autocueBadgeTimer);
        window.__autocueBadgeTimer = setInterval(badge, 300);
        render();
        badge();
        if (running) {
          window.__autocueLatencyTimer = setInterval(render, 100);
        }
      },
      { rows: latencies, running },
    );

  const record = async (page, label, ms, messageId) => {
    // A restarted take can measure an answer it measured before; the new row replaces the old one.
    const row = { label, ms, messageId };
    const index = latencies.findIndex((other) => (messageId ? other.messageId === messageId : other.label === label));
    index >= 0 ? latencies.splice(index, 1, row) : latencies.push(row);
    save();
    console.log(`[latency] ${label}: ${seconds(ms)}`);
    await drawLatency(page);
  };

  /**
   * Types `text` into the conversation's message box and sends it. Each `{name}` is picked from Discord's autocomplete,
   * since a typed name without it is plain text that pings no one, and Kai answers only a mention.
   */
  const send = async ({ demo, page }, text) => {
    await demo.click({ selector: TEXTBOX, label: 'Message' });
    // A draft left by an earlier, failed attempt would be sent with this message.
    await demo.press({ key: 'ControlOrMeta+A', hud: false });
    await demo.press({ key: 'Backspace', hud: false });
    for (const part of text.split(/(\{[^}]+\})/).filter(Boolean)) {
      const mention = part.startsWith('{') ? part.slice(1, -1) : undefined;
      if (!mention) {
        // In short runs: a whole sentence at a typing pace outlasts the driver's per-gesture timeout.
        for (const chunk of part.match(/.{1,60}/gs)) {
          await demo.type({ selector: TEXTBOX, value: chunk, delay: 35 });
        }
        continue;
      }
      // A space ends Discord's autocomplete, so only the name's first word is typed and the option is picked by its
      // full name ("Kai Preview", not "Kai").
      await demo.type({ selector: TEXTBOX, value: `@${mention.split(' ')[0]}`, delay: 35 });
      const option = page
        .locator(AUTOCOMPLETE_OPTION)
        .filter({ hasText: mention === agent && agentTag ? agentTag : mention })
        .first();
      await option.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {
        throw new Error(`Discord offered no mention for @${mention}: the message would not ping them`);
      });
      await option.click();
      await page.locator(TEXTBOX).first().focus();
    }
    const before = new Set((await messages(page)).map((message) => message.id));
    const opening = text
      .split(/\{[^}]+\}/)
      .map((part) => part.trim())
      .find(Boolean)
      .slice(0, 24);
    await demo.press({ key: 'Enter' });
    // The sent message, once Discord has swapped the id it shows while sending for the server's: the same id read on
    // several polls in a row.
    let last;
    let seen = 0;
    return waitFor(
      async () => {
        const found = (await messages(page))
          .filter((message) => !before.has(message.id) && !fromAgent(message) && message.content.includes(opening))
          .pop();
        seen = found?.at && found.id === last?.id ? seen + 1 : 0;
        last = found;
        return seen >= 6 ? found : undefined;
      },
      { timeout: 20_000, what: 'Discord to send the message' },
    );
  };

  /**
   * Waits for Kai's answer to `sent` in the open conversation, with a live stopwatch, and records the time between the
   * two by Discord's timestamps. An answer counts from when its text was written, so one edited into a note posted
   * before `sent` (a note an earlier turn left) is still found. Kai answers as a reply, so a reply to another message
   * (a late one) is not taken, nor one of `exclude`: Kai messages that were already there, or that answered something
   * else. The failure note fails the step rather than being timed as an answer.
   */
  const awaitReply = async ({ demo, page }, sent, label, { match = () => true, exclude = new Set() } = {}) => {
    await drawLatency(page, { label, since: Date.now() });
    await demo.speed({ factor: WAIT_SPEED });
    try {
      const reply = await waitFor(
        async () =>
          (await messages(page)).find(
            (message) =>
              fromAgent(message) &&
              answeredAt(message) > sent.at &&
              !exclude.has(message.id) &&
              (message.replyTo === undefined || message.replyTo === sent.id) &&
              (message.content.startsWith(FAILED) || match(message)),
          ),
        { timeout: REPLY_TIMEOUT, what: `${agent}'s answer (${label})` },
      );
      if (reply.content.startsWith(FAILED)) {
        throw new Error(`${agent} gave up on the message (${label}): "${reply.content}"`);
      }
      const ms = answeredAt(reply) - sent.at;
      if (reply.editedAt === undefined && ms < NOTE_POST_MS) {
        throw new Error(
          `${agent}'s answer (${label}) has no edit time to read, and ${seconds(ms)} is its note's post time: ` +
            "Discord's message object has likely changed",
        );
      }
      await record(page, label, ms, reply.id);
      return reply;
    } finally {
      await demo.speed({ factor: 1 });
    }
  };

  /**
   * Sends a message in the thread and waits for Kai's answer to it. The message and the answer are saved under `key`: a
   * restarted take waits on a message it already sent instead of sending it again, and `answered` skips the step.
   */
  const exchange = async (context, key, text, label, options) => {
    // Other steps' answers, Kai's own note that it sent a DM, and what Kai had posted before this message; not this
    // step's own answer, which a restarted step waits for again.
    const others = Object.entries(state.answered ?? {}).filter(([other]) => other !== key);
    const exclude = new Set([...others.map(([, id]) => id), ...(state.aside ?? [])]);
    let sent = (state.sent ??= {})[key];
    if (!sent) {
      for (const message of (await messages(context.page)).filter(fromAgent)) {
        exclude.add(message.id);
      }
      sent = state.sent[key] = await send(context, text);
    }
    save();
    const reply = await awaitReply(context, sent, label, { ...options, exclude });
    state.answered = { ...state.answered, [key]: reply.id };
    save();
    return reply;
  };

  const answered = (key) => Boolean(state.answered?.[key]);

  /** How long the thread must stay without a new message from Kai to count as quiet, and the longest wait for that. */
  const QUIET = 5_000;
  const QUIET_TIMEOUT = 30_000;

  /**
   * Waits until Kai has posted nothing new in the open conversation for `QUIET`; returns the ids of what it posted
   * after `since`.
   */
  const quietSince = async (page, since) => {
    const posted = async () =>
      (await messages(page))
        .filter((message) => fromAgent(message) && answeredAt(message) > since)
        .map((message) => message.id);
    const deadline = Date.now() + QUIET_TIMEOUT;
    let seen = await posted();
    let quietFrom = Date.now();
    while (Date.now() - quietFrom < QUIET && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const now = await posted();
      if (now.length !== seen.length) {
        seen = now;
        quietFrom = Date.now();
      }
    }
    return seen;
  };

  return {
    state,
    latencies,
    save,
    fromAgent,
    drawLatency,
    record,
    send,
    awaitReply,
    exchange,
    answered,
    quietSince,
  };
};
