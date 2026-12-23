//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { type SpaceId } from '@dxos/keys';
import { log } from '@dxos/log';

import { MarkdownCapabilities, MarkdownOperation } from '#types';

import { type MenuTarget, type ParagraphRange, paragraphOffset } from '../extensions/proofing/index.ts';

const decodeOutput = Schema.decodeUnknownOption(MarkdownOperation.EditorContextOutput);

/** A contributed right-click action, bound to the editor surface it runs against. */
export type ContextMenuAction = Omit<MarkdownCapabilities.ContextMenuExtension, 'operation' | 'order'> & {
  /** Runs the action's operation; resolves to the edit it asks for, if any. */
  run: (target: MenuTarget) => Promise<{ text: string; range?: ParagraphRange } | undefined>;
};

export type UseContextMenuActionsProps = {
  /** The editor surface the menu opens on. */
  subject: string;
  /** The URI of the document the editor shows. */
  document?: string;
  /** The document's space: its services (the AI service among them) exist only per space. */
  spaceId?: SpaceId;
};

/** The right-click actions other plugins contribute, ordered, run in the document's space. */
export const useContextMenuActions = ({
  subject,
  document,
  spaceId,
}: UseContextMenuActionsProps): ContextMenuAction[] => {
  const extensions = Hooks.useCapabilities(MarkdownCapabilities.ContextMenuExtension);
  const { invokePromise } = Hooks.useOperationInvoker();
  return useMemo(
    () =>
      [...extensions]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        .map(({ operation, order: _order, ...extension }) => ({
          ...extension,
          run: async ({ from, text, selection, paragraph }) => {
            const { data, error } = await invokePromise(
              operation,
              {
                subject,
                document,
                text,
                selection,
                paragraph: paragraph.text,
                offset: paragraphOffset(paragraph, from),
              },
              { spaceId },
            );
            if (error) {
              log.warn('context menu action failed', { id: extension.id, error });
              return undefined;
            }

            const output = Option.getOrUndefined(decodeOutput(data ?? {}));
            return output?.replace === undefined ? undefined : { text: output.replace, range: output.range };
          },
        })),
    [extensions, invokePromise, subject, document, spaceId],
  );
};
