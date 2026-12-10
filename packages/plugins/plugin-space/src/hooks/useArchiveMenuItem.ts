//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Annotation, Obj } from '@dxos/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { ArchivedAnnotation, isArchivable } from '@dxos/schema';

import { SpaceOperation } from '#types';

import { SpaceNamespace } from '../namespace.ts';

export type ArchiveMenuItem = { label: string; icon: string; testId: string; onClick: () => void };

// TODO(wittjosiah): Derive card menu items from the object's app-graph actions instead of per-card hooks.
/**
 * The object's live archive state, and a card menu item that toggles it; the item is undefined when
 * the object's type is not archivable or the object is not persisted.
 */
export const useArchiveMenuItem = (object: Obj.Unknown): { archived: boolean; item?: ArchiveMenuItem } => {
  const { t } = UiHooks.useTranslation(SpaceNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const archivable = isArchivable(object) && Obj.getDatabase(object) !== undefined;
  const archived = Option.getOrElse(
    useAtomValue(useMemo(() => Annotation.atom(object, ArchivedAnnotation), [object])),
    () => false,
  );

  const item = useMemo(
    () =>
      archivable
        ? {
            label: t(archived ? 'unarchive-object.label' : 'archive-object.label'),
            icon: archived ? 'ph--tray-arrow-up--regular' : 'ph--archive--regular',
            testId: archived ? 'spacePlugin.unarchiveObject' : 'spacePlugin.archiveObject',
            onClick: () => void invokePromise(SpaceOperation.SetArchived, { objects: [object], archived: !archived }),
          }
        : undefined,
    [t, invokePromise, object, archivable, archived],
  );

  return { archived, item };
};
