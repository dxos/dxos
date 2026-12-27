//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import type * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as TestClock from 'effect/testing/TestClock';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, type Extension, TrajectoryStore } from '@dxos/assistant';
import * as NodeMachine from '@dxos/compute-runtime/node-machine';
import * as MachineService from '@dxos/compute/MachineService';
import * as Workspace from '@dxos/compute/Workspace';
import { Database, type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';
import { buildExtensions } from './contributed-extensions.ts';

const { text, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

const DEVICE = 'this-device';

/** Past the size at which a session summarizes its history. */
const LONG_PROMPT = 'word '.repeat(100_000);

const layer = (contributed: readonly Extension.Definition[], machines?: Layer.Layer<MachineService.MachineService>) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    agent: { extensions: () => ({ contributed }) },
    aiService: scriptedAiService(Array.from({ length: 12 }, () => ({ parts: [text('Done.')] }))),
    ...(machines ? { extraServices: machines } : {}),
  });

/** Keeps the text of the folder's `NOTES.md` in view with a service of the process, and says why when it cannot. */
const notes: Extension.Definition = {
  key: 'com.example.extension.notes',
  make: Effect.fnUntraced(function* ({ chat }) {
    const machines = Option.getOrUndefined(yield* Effect.serviceOption(MachineService.MachineService));
    if (!machines) {
      return { name: 'notes', restate: () => Effect.succeed(['Notes: no machines.']) };
    }
    return {
      name: 'notes',
      restate: () =>
        Effect.gen(function* () {
          const folder = yield* Workspace.resolve(chat, DEVICE);
          if (!folder) {
            return ['Notes: no folder.'];
          }
          const { bytes } = yield* folder.machine.readFile('NOTES.md');
          return [`Notes: ${new TextDecoder().decode(bytes)}`];
        }).pipe(
          Effect.provideService(MachineService.MachineService, machines),
          Effect.catch((error) => Effect.succeed([`Notes: ${error.name}.`])),
        ),
    };
  }),
};

const readNotes = (feed: Feed.Feed) =>
  Effect.map(TrajectoryStore.history(feed), (messages) =>
    messages.flatMap(
      (message) => /^<note from="notes">\n(Notes: .*)\n<\/note>$/.exec(Message.extractText(message))?.[1] ?? [],
    ),
  );

const prompt = Effect.fnUntraced(function* (session: AgentService.SessionHandle, content: string) {
  yield* session.submitPrompt(content);
  yield* session.waitForCompletion();
});

describe('contributed extensions (scripted)', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dx-extension-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.effect(
    "a file of the session's folder is said once, again when it changes, and again after a summary",
    Effect.fnUntraced(
      function* (_) {
        writeFileSync(join(folder, 'NOTES.md'), 'one');
        const session = yield* AgentService.createSession();
        Workspace.setHostPath(session.chat, DEVICE, folder);
        yield* Database.flush();

        yield* prompt(session, 'First.');
        yield* prompt(session, 'Second.');
        expect(yield* readNotes(session.feed)).toEqual(['Notes: one']);

        writeFileSync(join(folder, 'NOTES.md'), 'two');
        yield* prompt(session, 'Third.');
        expect(yield* readNotes(session.feed)).toEqual(['Notes: one', 'Notes: two']);

        // Put back as it was: the model last read the other text.
        writeFileSync(join(folder, 'NOTES.md'), 'one');
        yield* prompt(session, LONG_PROMPT);
        expect(yield* readNotes(session.feed)).toEqual(['Notes: one', 'Notes: two', 'Notes: one']);

        yield* prompt(session, 'Fifth.');
        const messages = yield* TrajectoryStore.history(session.feed);
        const summary = messages.findIndex(({ blocks }) => blocks.some(({ _tag }) => _tag === 'summary'));
        expect(summary).toBeGreaterThan(0);
        expect(
          messages.slice(summary).filter((message) => Message.extractText(message).startsWith('<note from="notes">')),
        ).toHaveLength(1);

        yield* prompt(session, 'Sixth.');
        expect(yield* readNotes(session.feed)).toHaveLength(4);
      },
      Effect.provide(layer([notes], NodeMachine.layer)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'a folder on another device is an error to the extension, and setting one here takes effect at the next turn',
    Effect.fnUntraced(
      function* (_) {
        writeFileSync(join(folder, 'NOTES.md'), 'here');
        const session = yield* AgentService.createSession();
        yield* prompt(session, 'First.');
        Workspace.setHostPath(session.chat, 'another-device', folder);
        yield* prompt(session, 'Second.');
        Workspace.setHostPath(session.chat, DEVICE, folder);
        yield* prompt(session, 'Third.');
        expect(yield* readNotes(session.feed)).toEqual([
          'Notes: no folder.',
          'Notes: WorkspaceUnavailable.',
          'Notes: here',
        ]);
      },
      Effect.provide(layer([notes], NodeMachine.layer)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'an extension that cannot be interrupted does not hold the turn past its deadline',
    Effect.fnUntraced(
      function* (_) {
        const { chat, feed } = yield* AgentService.createSession();
        const [stuck] = yield* buildExtensions(
          [
            {
              key: 'com.example.extension.stuck',
              make: () => Effect.succeed({ name: 'stuck', restate: () => Effect.uninterruptible(Effect.never) }),
            },
          ],
          { chat, feed },
        );
        const answer = yield* Effect.forkChild(stuck.restate?.('began') ?? Effect.die('not built'));
        yield* TestClock.adjust('10 seconds');
        expect(yield* Fiber.join(answer)).toBeUndefined();
      },
      Effect.scoped,
      Effect.provide(layer([])),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'an extension that fails costs the session nothing but that extension',
    Effect.fnUntraced(
      function* (_) {
        const session = yield* AgentService.createSession();
        yield* prompt(session, 'First.');
        const texts = (yield* TrajectoryStore.history(session.feed)).map((message) => Message.extractText(message));
        expect(texts).toContain('Done.');
        // The one after the failing ones still runs, in a process that has no machines.
        expect(yield* readNotes(session.feed)).toEqual(['Notes: no machines.']);
      },
      Effect.provide(
        layer([
          { key: 'com.example.extension.unbuilt', make: () => Effect.die(new Error('make')) },
          {
            key: 'com.example.extension.broken',
            make: () =>
              Effect.succeed({
                name: 'broken',
                route: () => {
                  throw new Error('route');
                },
                restate: () => Effect.die(new Error('restate')),
                requestEnded: Effect.die(new Error('requestEnded')),
              }),
          },
          { key: 'com.example.extension.absent', make: () => Effect.succeed(undefined) },
          notes,
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
