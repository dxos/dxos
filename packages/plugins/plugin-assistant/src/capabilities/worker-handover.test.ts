//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, onTestFinished, test } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Capabilities from '@dxos/app-framework/Capabilities';
import { TrajectoryStore } from '@dxos/assistant';
import { Client } from '@dxos/client';
import { TestBuilder } from '@dxos/client/testing';
import * as Skill from '@dxos/compute/Skill';
import { Config } from '@dxos/config';
import { Database, Feed } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { invariant } from '@dxos/invariant';
import { EntityId } from '@dxos/keys';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as SpacePlugin from '@dxos/plugin-space/SpacePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';
import { Message } from '@dxos/types';

import * as AssistantPlugin from '#meta';
import { AssistantOperation } from '#types';

const types = [Feed.Feed, Message.Message, Skill.Skill];

await Harness.preload({
  plugins: [ClientPlugin.make({ types }), SpacePlugin.make({}), AssistantPlugin.make(), RoutinePlugin.make()],
});

EntityId.dangerouslyDisableRandomness();

describe('An assistant whose tab takes over the worker', () => {
  test('answers the next prompt', { timeout: 120_000 }, async ({ expect }) => {
    // Kept on disk, so the new worker opens the space the old one saved.
    const dataRoot = mkdtempSync(join(tmpdir(), 'dxos-handover-'));
    onTestFinished(() => rmSync(dataRoot, { recursive: true, force: true }));
    const testBuilder = new TestBuilder(
      new Config({ runtime: { client: { storage: { persistent: true, dataRoot } } } }),
    );
    onTestFinished(() => testBuilder.destroy());
    const other = await new Client({
      services: await testBuilder.createDedicatedWorkerClientServices().open(),
    }).initialize();
    const services = await testBuilder.createDedicatedWorkerClientServices().open();
    const client = await new Client({ services }).initialize();

    await using harness = await Harness.createComposerTestApp({
      plugins: [
        ClientPlugin.make({ types, client }),
        SpacePlugin.make({}),
        AssistantPlugin.make({
          aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(({ text }) => ({
            parts: [ScriptedLanguageModel.text(`Heard: ${text}`)],
          })),
        }),
        RoutinePlugin.make(),
      ],
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(initializeIdentity(client));
    const spaceId = defaultSpace.id;
    const { invokePromise } = harness.get(Capabilities.OperationInvoker);
    const { data } = await invokePromise(AssistantOperation.CreateChat, {}, { spaceId });
    const chat = data?.object;
    invariant(chat);
    defaultSpace.db.add(chat);
    const prompt = (content: string) =>
      invokePromise(AssistantOperation.RunPromptInChat, { chat, prompt: content, wait: true }, { spaceId });
    const conversation = async () => {
      const history = await EffectEx.runPromise(
        TrajectoryStore.messages(await chat.feed.load()).pipe(Effect.provide(Database.layer(defaultSpace.db))),
      );
      return history.map((message) => Message.extractText(message)).filter((text) => text.length > 0);
    };

    expect((await prompt('one')).error).toBeUndefined();
    await defaultSpace.db.flush({ disk: true });

    const reconnected = services.reconnected.waitForCount(1);
    await other.destroy();
    await reconnected;

    expect((await prompt('two')).error).toBeUndefined();
    const texts = await conversation();
    expect(texts.filter((text) => text.includes('two'))).toHaveLength(2);
    expect(texts.some((text) => text.startsWith('Heard:') && text.includes('two'))).toBe(true);
  });
});
