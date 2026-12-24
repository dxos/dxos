//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Args from 'effect/cli/Argument';
import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Prompt from 'effect/cli/Prompt';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { useMemo } from 'react';
import { userEvent } from 'storybook/test';

import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { runCommand, waitForTerminal } from '../../testing.ts';
import { Terminal } from './Terminal.tsx';

const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';

//
// A self-contained command tree. Mounting a real CLI against a DXOS client is the CliPanel story
// in plugin-devtools, which is also what ships as the devtools panel.
//

const greet = Command.make(
  'greet',
  {
    name: Args.String('name'),
    loud: Options.Boolean('loud').pipe(Options.withDefault(false), Options.withDescription('Shout the greeting.')),
  },
  ({ name, loud }) => Console.log(loud ? `HELLO, ${name.toUpperCase()}!` : `Hello, ${name}.`),
).pipe(Command.withDescription('Greet someone by name.'));

const ask = Command.make('ask', {}, () =>
  Effect.gen(function* () {
    const name = yield* Prompt.String({ message: 'What is your name?' });
    const color = yield* Prompt.Select({
      message: 'Pick a color',
      choices: [
        { title: 'Cyan', value: CYAN },
        { title: 'Magenta', value: '\x1b[35m' },
        { title: 'Yellow', value: '\x1b[33m' },
      ],
    });

    yield* Console.log(`${color}Nice to meet you, ${name}.${RESET}`);
  }),
).pipe(Command.withDescription('Interactive prompts, driven by the terminal key stream.'));

const colors = Command.make('colors', {}, () =>
  Console.log(
    Array.from({ length: 8 }, (_, index) => `\x1b[3${index}m██\x1b[0m`).join('') +
      `\n${BOLD}bold${RESET} ${DIM}dim${RESET} \x1b[4munderline${RESET}`,
  ),
).pipe(Command.withDescription('Show that ANSI styling renders.'));

// Printed as the string a service returns, which is how a JSON response usually reaches the console.
const json = Command.make('json', {}, () =>
  Console.log(
    JSON.stringify({
      status: 'ok',
      count: 2,
      cached: false,
      next: null,
      items: [
        { id: 'a1', title: 'Roast the beans', done: true, estimate: 1.5 },
        { id: 'b2', title: 'Ship: the label', done: false, estimate: -1 },
      ],
    }),
  ),
).pipe(Command.withDescription('Print a JSON response, highlighted by the terminal.'));

// Output lands well before the prompt returns, which is when a typed key would be dropped.
const linger = Command.make('linger', {}, () =>
  Console.log('Printed, still running.').pipe(Effect.andThen(Effect.sleep(500))),
).pipe(Command.withDescription('Print, then keep running before the prompt returns.'));

const demo = Command.make('demo').pipe(Command.withSubcommands([greet, ask, colors, json, linger]));

const DefaultStory = ({ prompt }: { prompt?: string }) => {
  const command = useMemo(() => demo, []);

  return (
    <Terminal
      command={command}
      layer={Layer.empty}
      name='demo'
      prompt={prompt}
      banner={`${BOLD}Effect CLI in the browser${RESET}\n${DIM}Try: greet world --loud · ask · colors · json · help${RESET}`}
    />
  );
};

const meta = {
  title: 'ui/react-ui-terminal/Terminal',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/**
 * Drives the shell end to end: a command is parsed, run, and its output rendered.
 */
export const Spec: Story = {
  play: async ({ canvasElement }) => {
    await waitForTerminal(canvasElement, 'demo>');

    await runCommand(canvasElement, 'greet world', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'Hello, world.');

    // Options are parsed, not merely echoed.
    await runCommand(canvasElement, 'greet ada --loud', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'HELLO, ADA!');

    // An unknown command is reported once, by the CLI itself — which answers with the command's
    // help rather than a one-line message.
    await runCommand(canvasElement, 'bogus', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'USAGE');

    // The shell survives the failure and keeps accepting commands.
    await runCommand(canvasElement, 'greet again', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'Hello, again.');

    // The next command waits for the prompt, not just for this one's output.
    await runCommand(canvasElement, 'linger', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'Printed, still running.');
    await runCommand(canvasElement, 'greet later', userEvent.keyboard);
    await waitForTerminal(canvasElement, 'Hello, later.');

    // A JSON response is printed indented, one key per line, rather than as the one-line string.
    await runCommand(canvasElement, 'json', userEvent.keyboard);
    await waitForTerminal(canvasElement, '  "status": "ok",');
    await waitForTerminal(canvasElement, '      "title": "Ship: the label",');
  },
};

/** A terminal with its own prompt is driven by naming that prompt. */
export const CustomPrompt: Story = {
  args: { prompt: 'my shell$ ' },
  play: async ({ canvasElement, args }) => {
    await runCommand(canvasElement, 'greet world', userEvent.keyboard, args.prompt);
    await waitForTerminal(canvasElement, 'Hello, world.');
  },
};
