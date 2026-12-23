//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { log } from '@dxos/log';

import { MarkdownCapabilities, MarkdownOperation } from '#types';

import { type MenuTarget } from '../extensions/proofing/index.ts';

const decodeOutput = Schema.decodeUnknownOption(MarkdownOperation.EditorContextOutput);

/** A contributed right-click action, bound to the editor surface it runs against. */
export type ContextMenuAction = Omit<MarkdownCapabilities.ContextMenuExtension, 'operation' | 'order'> & {
  /** Runs the action's operation; resolves to the text to put in place of the target, if any. */
  run: (target: MenuTarget) => Promise<string | undefined>;
};

/** The right-click actions other plugins contribute, ordered, for the editor surface `subject`. */
export const useContextMenuActions = (subject: string): ContextMenuAction[] => {
  const extensions = Hooks.useCapabilities(MarkdownCapabilities.ContextMenuExtension);
  const { invokePromise } = Hooks.useOperationInvoker();
  return useMemo(
    () =>
      [...extensions]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(({ operation, order: _order, ...extension }) => ({
          ...extension,
          run: async ({ text, selection }) => {
            const { data, error } = await invokePromise(operation, { subject, text, selection });
            if (error) {
              log.warn('context menu action failed', { id: extension.id, error });
              return undefined;
            }

            return Option.getOrUndefined(decodeOutput(data ?? {}))?.replace;
          },
        })),
    [extensions, invokePromise, subject],
  );
};
