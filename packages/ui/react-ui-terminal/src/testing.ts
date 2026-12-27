//
// Copyright 2026 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as EffectEx from '@dxos/effect/EffectEx';

import { TerminalTestError } from './errors.ts';

const POLL_INTERVAL = Duration.millis(50);
// Under the 15s story test timeout, so the failure shows the terminal's contents.
const DEFAULT_TIMEOUT = Duration.seconds(10);

/**
 * Reads the terminal's visible contents as plain text.
 *
 * xterm splits a row into a span per style run and pads with non-breaking spaces, so a story cannot
 * assert against it with a plain text query — this flattens a row back to what the user sees.
 */
export const readTerminal = (element: HTMLElement): string =>
  Array.from(element.querySelectorAll('.xterm-rows > div'))
    .map((row) => (row.textContent ?? '').replace(/\u00a0/g, ' ').trimEnd())
    .join('\n');

/**
 * The hidden textarea xterm reads keystrokes from.
 */
export const getTerminalInput = (element: HTMLElement): HTMLTextAreaElement | null =>
  element.querySelector('.xterm-helper-textarea');

const pollTerminal = (element: HTMLElement, matches: (contents: string) => boolean): Effect.Effect<void> =>
  Effect.suspend(() =>
    matches(readTerminal(element))
      ? Effect.void
      : Effect.sleep(POLL_INTERVAL).pipe(Effect.flatMap(() => pollTerminal(element, matches))),
  );

const waitUntil = (
  element: HTMLElement,
  description: string,
  matches: (contents: string) => boolean,
  timeout: Duration.Duration,
): Promise<void> =>
  EffectEx.runPromise(
    pollTerminal(element, matches).pipe(
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () =>
          Effect.fail(
            new TerminalTestError({
              message: `Timed out waiting for ${description}. Terminal contents:\n${readTerminal(element)}`,
            }),
          ),
      }),
    ),
  );

/** Whether the last line is an empty prompt (`name>` by default), drawn only once the line editor takes input. */
const isAtPrompt = (contents: string, prompt?: string): boolean => {
  const line = contents.trimEnd().split('\n').at(-1) ?? '';
  return prompt === undefined ? /^\S+>$/.test(line) : line === prompt.trimEnd();
};

/**
 * Resolves once the terminal shows `text`, or throws with the current contents.
 *
 * The terminal is painted by a fiber writing into the DOM, so there is nothing to await — polling
 * is the only way to observe it. Returns a promise because a story's `play` is the boundary.
 */
export const waitForTerminal = (element: HTMLElement, text: string, timeout = DEFAULT_TIMEOUT): Promise<void> =>
  waitUntil(element, `"${text}"`, (contents) => contents.includes(text), timeout);

/**
 * Types a command and submits it.
 *
 * Waits for an empty prompt first, because the shell drops keystrokes that arrive while no line
 * editor is subscribed, as when the previous command has printed but not yet returned. A terminal
 * given its own `prompt` needs the same one passed here.
 */
export const runCommand = async (
  element: HTMLElement,
  command: string,
  keyboard: (text: string) => Promise<unknown>,
  prompt?: string,
): Promise<void> => {
  await waitUntil(element, 'an empty prompt', (contents) => isAtPrompt(contents, prompt), DEFAULT_TIMEOUT);
  getTerminalInput(element)?.focus();
  await keyboard(command);
  await waitForTerminal(element, command);
  await keyboard('{Enter}');
};
