//
// Copyright 2026 DXOS.org
//

import type * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Skill from '@dxos/compute/Skill';
import * as Spec from '@dxos/compute/Spec';
import { Obj, Ref } from '@dxos/echo';
import { Text } from '@dxos/schema';

/** The name a plugin's skills link its spec under. */
export const SPEC_RESOURCE = 'spec';

/** The plugin a capability module belongs to: module ids are `<plugin key>.module.<name>`. */
export const pluginKeyOf = (moduleId: string): string => moduleId.split('.module.')[0];

/** The registry key of a plugin's bundled spec. */
export const specKey = (pluginKey: string): string => `${pluginKey}.spec`;

/** A skill with its plugin's spec linked as a resource, by registry URI, so the link holds before the spec loads. */
export const withPluginSpec = (skill: Skill.Skill, pluginKey: string): Skill.Skill => {
  Obj.update(skill, (skill) => {
    skill.resources = { ...skill.resources, [SPEC_RESOURCE]: Ref.fromURI(Skill.registryURI(specKey(pluginKey))) };
  });
  return skill;
};

/** The registry entities for a plugin's bundled spec: the spec, keyed by {@link specKey}, and its text. */
export const pluginSpecEntities = (asset: AppCapabilities.PluginAsset, name: string): Obj.Unknown[] => {
  const text = Text.make({ content: asset.content });
  const spec = Obj.make(Spec.Spec, {
    [Obj.Meta]: { key: specKey(asset.pluginId) },
    name,
    dialects: [],
    content: Ref.make(text),
  });
  return [spec, text];
};
