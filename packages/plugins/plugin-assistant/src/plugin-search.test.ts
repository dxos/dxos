//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Plugin from '@dxos/app-framework/Plugin';
import * as SkillManagerSkill from '@dxos/assistant-toolkit/SkillManagerSkill';
import * as Operation from '@dxos/compute/Operation';
import * as EffectEx from '@dxos/effect/EffectEx';
import { DXN, EntityId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import { initializeIdentity } from '@dxos/plugin-client/testing';
import * as Operations from '@dxos/plugin-registry/Operations';
import * as RegistryPlugin from '@dxos/plugin-registry/RegistryPlugin';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as Harness from '@dxos/plugin-testing/Harness';

import * as AssistantPlugin from '#meta';

const { AskToEnablePlugin, Search } = SkillManagerSkill.Operations;

const KANBAN_KEY = 'com.example.plugin.kanban';

/** Installed but left off: what the agent finds through search and may only ask the user to turn on. */
const makeKanban = () =>
  Plugin.define(
    Plugin.makeMeta({
      key: DXN.make(KANBAN_KEY),
      name: 'Kanban',
      description: 'Boards of cards in columns.',
      tags: ['board', 'cards'],
    }),
  ).pipe(Plugin.make)();

const makePlugins = () => [ClientPlugin.make({}), AssistantPlugin.make(), RegistryPlugin.make(), RoutinePlugin.make()];

await Harness.preload({ plugins: makePlugins() });

EntityId.dangerouslyDisableRandomness();

describe('Searching for plugins that are not enabled', () => {
  test('search lists a disabled plugin, and a request enables it only once the user approves', async ({ expect }) => {
    const plugins = makePlugins();
    await using harness = await Harness.createComposerTestApp({
      plugins: [...plugins, makeKanban()],
      enabled: plugins.map(({ meta }) => meta.profile.key),
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    const options = { spaceId: defaultSpace.id };

    const hits = await harness.runPromise(Operation.invoke(Search, { query: 'board' }, options));
    expect(hits).toContainEqual({
      kind: 'plugin',
      key: KANBAN_KEY,
      name: 'Kanban',
      description: 'Boards of cards in columns.',
      tags: ['board', 'cards'],
      enabled: false,
    });

    const request = await harness.runPromise(Operation.invoke(AskToEnablePlugin, { plugin: KANBAN_KEY }, options));
    expect(request.status).toBe('requested');
    expect(request.prompt).toEqual(`<surface role='plugin-prompt' data='{"plugin":"${KANBAN_KEY}"}' />`);
    expect(harness.manager.getEnabled()).not.toContain(KANBAN_KEY);

    // The prompt card's Enable button runs this operation: the user's click is the approval.
    const { enabled } = await harness.runPromise(
      Operation.invoke(Operations.RegistryOperation.EnablePlugins, { ids: [KANBAN_KEY] }),
    );
    expect(enabled).toContain(KANBAN_KEY);
    expect(harness.manager.getEnabled()).toContain(KANBAN_KEY);

    const after = await harness.runPromise(Operation.invoke(Search, { query: 'board' }, options));
    expect(after.filter(({ kind }) => kind === 'plugin')).toEqual([]);
    expect(await harness.runPromise(Operation.invoke(AskToEnablePlugin, { plugin: KANBAN_KEY }, options))).toEqual({
      status: 'unavailable',
    });
  });
});
