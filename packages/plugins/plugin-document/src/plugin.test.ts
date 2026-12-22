//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as ClientPlugin from '@dxos/plugin-client/ClientPlugin';
import * as Operation from '@dxos/compute/Operation';
import { DXN } from '@dxos/echo';
import * as Harness from '@dxos/plugin-testing/Harness';

import { meta } from '#meta';
import * as DocumentPlugin from '#meta';
import { Markdown, MarkdownOperation } from '#types';

await Harness.preload({ plugins: [ClientPlugin.make({}), DocumentPlugin.make()] });

const moduleId = (name: string) => `${meta.profile.key}.module.${name}`;

describe('DocumentPlugin', () => {
  test('modules activate on the expected events', async ({ expect }) => {
    await using harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({}), DocumentPlugin.make()],
    });

    expect(harness.manager.getActive()).toEqual(
      expect.arrayContaining([moduleId('schema'), moduleId('OperationHandler')]),
    );
  });

  test('keeps the saved keys', ({ expect }) => {
    expect(DocumentPlugin.meta.profile.key).toBe('org.dxos.plugin.markdown');
    expect(DocumentPlugin.meta.profile.name).toBe('Documents');
    expect(Markdown.SKILL_KEY).toBe('org.dxos.skill.markdown');
    const keys = Object.values(MarkdownOperation).flatMap((value) =>
      Operation.isOperationDefinition(value) ? [DXN.getName(value.meta.key)] : [],
    );
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(key.startsWith('org.dxos.operation.markdown.')).toBe(true);
    }
  });
});
