//
// Copyright 2025 DXOS.org
//

import { FUNCTIONS_PRESET_META_KEY } from '@dxos/compute-runtime';
import { Entity, Obj } from '@dxos/echo';
import { type ActionGraphProps, createMenuAction } from '@dxos/react-ui-menu';

import { Script } from '#types';

import { templates } from '../templates/index.ts';

export type TemplateActionProperties = { type: 'template'; value: string };

const createTemplateSelectActions = (script: Script.Script) => {
  return templates.map((template) => {
    return createMenuAction<TemplateActionProperties>(
      `template--${template.id}`,
      () => {
        Entity.update(script, (script) => {
          script.name = template.name;
          const meta = Entity.getMeta(script);
          const oldPresetIndex = meta.keys.findIndex((key) => key.source === FUNCTIONS_PRESET_META_KEY);
          if (oldPresetIndex >= 0) {
            meta.keys.splice(oldPresetIndex, 1);
          }
          if ('presetId' in template) {
            meta.keys.push({ source: FUNCTIONS_PRESET_META_KEY, id: template.presetId });
          }
        });
        const text = Script.getText(script);
        if (text) {
          Obj.update(text, (text) => {
            text.content = template.source;
          });
        }
      },
      {
        label: template.name,
        value: template.id,
        type: 'template',
      },
    );
  });
};

export const createTemplateSelect = (script: Script.Script): ActionGraphProps => {
  const templateSelectActions = createTemplateSelectActions(script);
  return {
    nodes: [...templateSelectActions],
    edges: [
      { source: 'root', target: 'template-select', relation: 'child' },
      ...templateSelectActions.map((action) => ({ source: 'template-select', target: action.id, relation: 'child' })),
    ],
  };
};
