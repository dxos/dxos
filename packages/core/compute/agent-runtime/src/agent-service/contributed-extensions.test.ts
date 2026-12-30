//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Deferred from 'effect/Deferred';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Fiber from 'effect/Fiber';
import type * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';
import * as TestClock from 'effect/testing/TestClock';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Alarm, type Extension, TrajectoryStore } from '@dxos/assistant';
import * as NodeMachine from '@dxos/compute-runtime/node-machine';
import * as MachineService from '@dxos/compute/MachineService';
import { type Feed } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import { Message } from '@dxos/types';

import { AssistantTestLayer } from '../testing/index.ts';
import * as AgentService from './AgentService.ts';
import { buildExtensions } from './contributed-extensions.ts';

const { text, scriptedAiService } = ScriptedLanguageModel;

EntityId.dangerouslyDisableRandomness();

/** Past the size at which a session summarizes its history. */
const LONG_PROMPT = 'word '.repeat(100_000);

const layer = (contributed: readonly Extension.Definition[], machines?: Layer.Layer<MachineService.MachineService>) =>
  AssistantTestLayer({
    types: [Alarm.Alarm],
    agent: { extensions: () => ({ contributed }) },
    aiService: scriptedAiService(Array.from({ length: 12 }, () => ({ parts: [text('Done.')] }))),
    ...(machines ? { extraServices: machines } : {}),
  });

/** Keeps the text of the file at `path` in view with a service of the process, and says why when it cannot. */
const notes = (path: () => string): Extension.Definition => ({
  key: 'com.example.extension.notes',
  make: Effect.fnUntraced(function* () {
    const machines = Option.getOrUndefined(yield* Effect.serviceOption(MachineService.MachineService));
    if (!machines) {
      return { name: 'notes', restate: () => Effect.succeed(['Notes: no machines.']) };
    }
    return {
      name: 'notes',
      restate: () =>
        MachineService.host.pipe(
          Effect.flatMap((host) => host.readFile(path())),
          Effect.map(({ bytes }) => [`Notes: ${new TextDecoder().decode(bytes)}`]),
          Effect.provideService(MachineService.MachineService, machines),
          Effect.catch((error) => Effect.succeed([`Notes: ${error.name}.`])),
        ),
    };
  }),
});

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
  const file = () => join(folder, 'NOTES.md');
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dx-extension-'));
  });
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it.effect(
    'a text is said once, again when it changes, and again after a summary',
    Effect.fnUntraced(
      function* (_) {
        writeFileSync(file(), 'one');
        const session = yield* AgentService.createSession();
        yield* prompt(session, 'First.');
        yield* prompt(session, 'Second.');
        expect(yield* readNotes(session.feed)).toEqual(['Notes: one']);

        writeFileSync(file(), 'two');
        yield* prompt(session, 'Third.');
        expect(yield* readNotes(session.feed)).toEqual(['Notes: one', 'Notes: two']);

        // Put back as it was: the model last read the other text.
        writeFileSync(file(), 'one');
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
      Effect.provide(layer([notes(file)], NodeMachine.layer)),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'an extension with nothing left to say withdraws what it said, once',
    Effect.fnUntraced(
      function* (_) {
        writeFileSync(file(), 'one');
        const session = yield* AgentService.createSession();
        yield* prompt(session, 'First.');
        rmSync(file());
        yield* prompt(session, 'Second.');
        yield* prompt(session, 'Third.');

        const said = (yield* TrajectoryStore.history(session.feed))
          .map((message) => Message.extractText(message))
          .filter((text) => text.startsWith('<note from="file">'));
        expect(said).toHaveLength(2);
        expect(said[0]).toContain('one');
        expect(said[1]).toContain('no longer apply');
      },
      Effect.provide(
        layer([
          {
            key: 'com.example.extension.file',
            make: () =>
              Effect.succeed({
                name: 'file',
                restate: () => Effect.sync(() => (existsSync(file()) ? [readFileSync(file(), 'utf8')] : [])),
              }),
          },
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );

  it.effect(
    'an extension that cannot be interrupted does not hold the turn past its deadline',
    Effect.fnUntraced(
      function* (_) {
        const { chat } = yield* AgentService.createSession();
        const [stuck] = yield* buildExtensions(
          [
            {
              key: 'com.example.extension.stuck',
              make: () => Effect.succeed({ name: 'stuck', restate: () => Effect.uninterruptible(Effect.never) }),
            },
          ],
          { chat },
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
    'an extension that interrupts itself is left out, and the turn goes on',
    Effect.fnUntraced(
      function* (_) {
        const { chat } = yield* AgentService.createSession();
        const extensions = yield* buildExtensions(
          [
            { key: 'com.example.extension.unbuilt', make: () => Effect.interrupt },
            {
              key: 'com.example.extension.quits',
              make: () => Effect.succeed({ name: 'quits', restate: () => Effect.interrupt }),
            },
          ],
          { chat },
        );
        expect(extensions.map(({ name }) => name)).toEqual(['quits']);
        expect(yield* extensions[0].restate?.('began') ?? Effect.die('not built')).toBeUndefined();
      },
      Effect.scoped,
      Effect.provide(layer([])),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'stopping a turn stops the wait for an extension, and the extension',
    Effect.fnUntraced(
      function* (_) {
        const { chat } = yield* AgentService.createSession();
        /** An answer that never comes, and signals that it was asked for and that it was stopped. */
        const pending = Effect.fnUntraced(function* () {
          const [asked, stopped] = [yield* Deferred.make<void>(), yield* Deferred.make<void>()];
          const answer = Deferred.succeed(asked, undefined).pipe(
            Effect.andThen(Effect.never),
            Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
          );
          return { asked, stopped, answer };
        });
        const stop = Effect.fnUntraced(function* <A>(
          turn: Fiber.Fiber<A>,
          { asked, stopped }: { asked: Deferred.Deferred<void>; stopped: Deferred.Deferred<void> },
        ) {
          yield* Deferred.await(asked);
          yield* Fiber.interrupt(turn);
          expect(Exit.hasInterrupts(yield* Fiber.await(turn))).toBe(true);
          yield* Deferred.await(stopped);
        });

        const made = yield* pending();
        const key = 'com.example.extension.slow';
        const making = buildExtensions([{ key, make: () => made.answer }], { chat });
        yield* stop(yield* Effect.forkChild(Effect.scoped(making)), made);

        const restated = yield* pending();
        const [slow] = yield* buildExtensions(
          [{ key, make: () => Effect.succeed({ name: 'slow', restate: () => restated.answer }) }],
          { chat },
        );
        yield* stop(yield* Effect.forkChild(slow.restate?.('began') ?? Effect.die('not built')), restated);
      },
      Effect.scoped,
      Effect.provide(layer([])),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the methods of an extension are called on it',
    Effect.fnUntraced(
      function* (_) {
        const { chat } = yield* AgentService.createSession();
        const [extension] = yield* buildExtensions(
          [
            {
              key: 'com.example.extension.self',
              make: () =>
                Effect.succeed({
                  name: 'self',
                  route() {
                    return { name: this.name, instruction: 'Go on.' };
                  },
                  restate() {
                    return Effect.succeed([this.name]);
                  },
                }),
            },
          ],
          { chat },
        );
        expect(extension.route?.({ kind: 'prompt', external: true })?.name).toBe('self');
        expect(yield* extension.restate?.('began') ?? Effect.die('not built')).toEqual(['self']);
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
          notes(file),
        ]),
      ),
      TestHelpers.provideTestContext,
    ),
    { timeout: 30_000 },
  );
});
