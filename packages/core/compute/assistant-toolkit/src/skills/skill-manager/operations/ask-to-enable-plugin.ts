//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';

import { disabledPlugins } from './catalog.ts';
import { AskToEnablePlugin } from './definitions.ts';

/** The chat surface plugin-assistant renders as a card with an Enable button; the click is what enables the plugin. */
export const pluginPrompt = (plugin: string): string =>
  `<surface role='plugin-prompt' data='${JSON.stringify({ plugin })}' />`;

export default AskToEnablePlugin.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ plugin }) {
      // Enabling reshapes the user's workspace, so this only ever asks: the user's click enables it.
      const disabled = yield* disabledPlugins;
      if (!disabled.some(({ id }) => id === plugin)) {
        return { status: 'unavailable' as const };
      }
      return { status: 'requested' as const, prompt: pluginPrompt(plugin) };
    }),
  ),
);
