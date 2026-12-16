//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import * as Spec from '@dxos/compute/Spec';
import { Obj } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';

import { SPEC_RESOURCE, pluginKeyOf, pluginSpecEntities, specKey, withPluginSpec } from './plugin-specs.ts';

describe('plugin specs', () => {
  test('a module id names its plugin', ({ expect }) => {
    expect(pluginKeyOf('org.dxos.plugin.chess.module.skills')).toEqual('org.dxos.plugin.chess');
  });

  test("a skill links its plugin's spec by the key the spec is registered under", async ({ expect }) => {
    const skill = withPluginSpec(
      Skill.make({ key: 'org.dxos.skill.chess', name: 'Chess', resources: { 'rules.md': '# Rules' } }),
      'org.dxos.plugin.chess',
    );
    expect(Skill.getResourceNames(skill)).toEqual(['rules.md', SPEC_RESOURCE]);

    const [spec, text] = pluginSpecEntities(
      { pluginId: 'org.dxos.plugin.chess', path: 'PLUGIN.mdl', content: '# Chess\n\nThe board.' },
      'Chess',
    );
    expect(Spec.instanceOf(spec)).toBe(true);
    expect(Obj.getMeta(spec).key).toEqual(specKey('org.dxos.plugin.chess'));
    expect(String(skill.resources?.[SPEC_RESOURCE]?.uri)).toEqual(
      String(Skill.registryURI(specKey('org.dxos.plugin.chess'))),
    );
    expect(Obj.isObject(text)).toBe(true);
    expect(await EffectEx.runPromise(Skill.resourceText(spec))).toEqual('# Chess\n\nThe board.');
  });
});
