//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Connection, Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import * as Button from '@dxos/react-ui/Button';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import { osTranslations } from '@dxos/ui-theme';

import { useConnector } from '#hooks';
import { ConnectorCoordination, ConnectorSpec } from '#types';

import { ConnectorNamespace } from '../../namespace.ts';
import { getBoundTargets, getUnlistedTargets, resolveChanges } from './targets.ts';
import { useTargetEdits } from './useTargetEdits.ts';

export type SyncTargetsDialogProps = {
  connection: Connection.Connection;
  availableTargets: ReadonlyArray<ConnectorSpec.RemoteTarget>;
  /** Existing local object to attach to the first newly-selected target. */
  existingTarget?: Ref.Ref<Obj.Unknown>;
};

/**
 * Dialog body for picking which remote targets are synced into a {@link Connection}.
 * On submit it reconciles the connection's external-sync cursors through
 * the {@link ConnectorCoordination.ConnectorCoordinator}.
 */
export const SyncTargetsDialog = ({ connection, availableTargets, existingTarget }: SyncTargetsDialogProps) => {
  const { t } = UiHooks.useTranslation(ConnectorNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const manager = PluginManagerProvider.usePluginManager();
  const connector = useConnector(connection.connectorId);

  const db = Obj.getDatabase(connection);
  const allCursors = useQuery(db, Filter.type(Cursor.Cursor));
  const bound = useMemo(() => getBoundTargets(allCursors, connection), [allCursors, connection]);

  const targets = useMemo<ConnectorSpec.RemoteTarget[]>(
    () => [
      ...availableTargets,
      ...getUnlistedTargets(availableTargets, bound).map((target) => ({
        ...target,
        description: t('unlisted-target.message'),
      })),
    ],
    [availableTargets, bound, t],
  );

  const { getEdits, selected, select } = useTargetEdits(targets, bound);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  const targetItems = useMemo(
    () => targets.map((target) => ({ value: target.id, label: target.name, description: target.description })),
    [targets],
  );

  const handleSubmit = useCallback(async () => {
    if (!db) {
      setError('No database for connection.');
      return;
    }
    setSubmitting(true);
    setError(undefined);
    try {
      // Read again rather than taken from the hook, which may not have loaded yet.
      const cursors = await db.query(Filter.type(Cursor.Cursor)).run();
      const bound = getBoundTargets(cursors, connection);
      const { selected, stopped } = resolveChanges(availableTargets, getEdits(bound));
      const coordinator = manager.capabilities.get(ConnectorCoordination.ConnectorCoordinator);
      await EffectEx.runAndForwardErrors(
        coordinator.setCursors({
          db,
          connection: Ref.make(connection),
          selected,
          stopped,
          existingTarget,
        }),
      );
      void invokePromise(LayoutOperation.UpdateDialog, { state: false });
    } catch (err) {
      log.catch(err);
      setError(String((err as Error).message ?? err));
    } finally {
      setSubmitting(false);
    }
  }, [availableTargets, getEdits, connection, db, existingTarget, manager, invokePromise]);

  return (
    <Dialog.Content>
      <Dialog.Header>
        <Dialog.Title>{t('sync-targets-dialog.title')}</Dialog.Title>
        <Dialog.CloseTrigger asChild>
          <SystemButton.Close />
        </Dialog.CloseTrigger>
      </Dialog.Header>
      <Dialog.Body>
        <Dialog.Description classNames='pb-4'>
          {t('sync-targets-dialog.description', {
            targets: connector?.sync?.targetsLabel ?? t('sync-targets.label'),
          })}
        </Dialog.Description>

        {targets.length === 0 ? (
          <Status.Empty>{t('no-available-targets.message')}</Status.Empty>
        ) : (
          <ScrollArea.Root>
            <ScrollArea.Viewport>
              {/* A multiple-selection listbox: each row toggles its target; the leading circle is checked while selected. */}
              <Listbox.Root
                items={targetItems}
                selectionMode='multiple'
                value={selected}
                onValueChange={select}
                disabled={submitting}
              >
                <Listbox.Content aria-label={t('sync-targets-dialog.title')}>
                  {targetItems.map((item) => (
                    <Listbox.Item key={item.value} item={item}>
                      <Listbox.ItemIcon>
                        {selected.includes(item.value) ? (
                          <Icon.Icon icon='ph--check-circle--regular' valence='success' />
                        ) : (
                          <Icon.Icon icon='ph--circle--regular' tone='subtle' />
                        )}
                      </Listbox.ItemIcon>
                      <Listbox.ItemText />
                      {item.description && <Listbox.ItemDescription />}
                    </Listbox.Item>
                  ))}
                </Listbox.Content>
              </Listbox.Root>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        )}

        {error && <p className='mt-form-gap text-error-text'>{error}</p>}
      </Dialog.Body>
      <Dialog.Footer>
        <Dialog.CloseTrigger asChild>
          <Button.Root disabled={submitting}>{t('cancel.label', { ns: osTranslations })}</Button.Root>
        </Dialog.CloseTrigger>
        <Button.Root variant='primary' onClick={handleSubmit} disabled={submitting}>
          {submitting ? t('saving.label', { ns: osTranslations }) : t('save.label', { ns: osTranslations })}
        </Button.Root>
      </Dialog.Footer>
    </Dialog.Content>
  );
};

SyncTargetsDialog.displayName = 'SyncTargetsDialog';
