//
// Copyright 2025 DXOS.org
//

import { format } from 'prettier';
import prettierPluginEstree from 'prettier/plugins/estree';
import prettierPluginTypescript from 'prettier/plugins/typescript';

import { Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { type ActionGraphProps, createMenuAction } from '@dxos/react-ui-menu';

import { Script } from '#types';

import { ScriptNamespace } from '../namespace.ts';

export type FormatActionProperties = { type: 'format' };

export const createFormat = (script: Script.Script): ActionGraphProps => {
  const formatAction = createMenuAction(
    'format',
    async () => {
      const text = Script.getText(script);
      if (!text) {
        return;
      }

      try {
        const formatted = await format(text.content, {
          parser: 'typescript',
          plugins: [prettierPluginEstree, prettierPluginTypescript],
          semi: true,
          singleQuote: true,
        });
        Obj.update(text, (text) => {
          text.content = formatted;
        });
      } catch (err: any) {
        // TODO(wittjosiah): Show error in UI.
        log.catch(err);
      }
    },
    {
      label: ['format.label', { ns: ScriptNamespace.key }],
      icon: 'ph--magic-wand--regular',
    },
  );

  return {
    nodes: [formatAction],
    edges: [
      {
        source: 'root',
        target: 'format',
        relation: 'child',
      },
    ],
  };
};
