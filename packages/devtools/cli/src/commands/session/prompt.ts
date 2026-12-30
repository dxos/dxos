//
// Copyright 2026 DXOS.org
//

import * as Args from 'effect/cli/Argument';
import * as Command from 'effect/cli/Command';
import * as Options from 'effect/cli/Flag';
import * as Console from 'effect/Console';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { CommandConfig, Common } from '@dxos/cli-util';
import { DXEnv } from '@dxos/client-protocol';
import { invokeHostOperation, parseHostAddress } from '@dxos/host-bridge';
import { EntityId } from '@dxos/keys';

import { CliError } from '../../util/errors.ts';
import { readText } from '../../util/read-text.ts';

/** Named by key: its definition is in a plugin with the assistant's UI, which the CLI does not load. */
const PROMPT_SESSION = 'org.dxos.operation.assistant.sendToSession';

const Output = Schema.Struct({ answer: Schema.optional(Schema.String) });

/** `dx session prompt`: sends a prompt to a chat of an open Composer and prints the answer. */
export const prompt = Command.make(
  'prompt',
  {
    session: Args.String('session').pipe(Args.withSchema(EntityId), Args.withDescription('Object id of the chat.')),
    text: Args.String('prompt').pipe(
      Args.withDescription('The prompt. Pass "-" (or nothing) to read stdin.'),
      Args.optional,
    ),
    file: Options.File('file', { mustExist: true }).pipe(
      Options.withDescription('Read the prompt from a file.'),
      Options.withAlias('f'),
      Options.optional,
    ),
    spaceId: Common.spaceId,
    event: Options.Boolean('event').pipe(
      Options.withDescription('Send it as an event the agent is told of, rather than as something you say.'),
      Options.withDefault(false),
    ),
  },
  Effect.fn(function* ({ session, text, file, spaceId, event }) {
    const { json } = yield* CommandConfig;
    const host = DXEnv.get(DXEnv.HOST);
    if (!host) {
      return yield* Effect.fail(
        new CliError({ message: 'The agent runs in Composer: set DX_HOST to the app that has the chat.' }),
      );
    }
    const prompt = (yield* readText({ text, file, what: 'prompt' })).trim();
    if (prompt.length === 0) {
      return yield* Effect.fail(new CliError({ message: 'The prompt is empty.' }));
    }
    const { answer } = yield* invokeHostOperation(parseHostAddress(host), {
      key: PROMPT_SESSION,
      input: { session, prompt, event },
      spaceId,
    }).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Output)),
      // The prompt is sent before its answer is waited for, so a failure does not say that the chat never got it.
      Effect.mapError(
        (error) =>
          new CliError({
            message: `No answer from the chat: ${error.message} It may have the prompt, so read it before you send that again.`,
          }),
      ),
    );
    yield* Console.log(json ? JSON.stringify({ answer: answer ?? null }, null, 2) : (answer ?? '(no answer)'));
  }),
).pipe(
  Command.withDescription(
    'Send a prompt or an event to a chat of an open Composer app (DX_HOST), wait until the agent has finished, and print its answer. Interrupting the command stops the wait, not the agent.',
  ),
);
