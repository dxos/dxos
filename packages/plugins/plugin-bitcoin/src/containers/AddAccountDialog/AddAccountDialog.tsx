//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import React, { useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Format, Obj, Ref } from '@dxos/echo';
import type * as Finance from '@dxos/plugin-finance/Finance';
import { Form } from '@dxos/react-ui-form';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';

import { Bitcoin, BitcoinOperation } from '#types';

import { BitcoinNamespace } from '../../namespace.ts';
import { isWatchable } from '../../services/index.ts';

const AddAccountForm = Schema.Struct({
  name: Schema.String.pipe(Schema.annotate({ title: 'Name', description: 'e.g. Cold storage' })),
  addresses: Schema.String.pipe(
    Format.FormatAnnotation.set(Format.TypeFormat.Text),
    // Checked here as well as in the operation, so a typo is answered by the field rather than by a toast.
    Schema.check(
      Schema.makeFilter((value: string) => {
        const addresses = Bitcoin.parseAddresses(value);
        const invalid = addresses.filter((address) => !isWatchable(address));
        if (addresses.length === 0) {
          return 'Enter at least one address.';
        }
        return invalid.length === 0 || `Not a Bitcoin address: ${invalid.join(', ')}`;
      }),
    ),
    Schema.annotate({
      title: 'Addresses',
      description: 'Public addresses (1…, 3…, bc1…) or a wallet’s xpub, ypub or zpub, one per line.',
    }),
  ),
});

type AddAccountForm = Schema.Schema.Type<typeof AddAccountForm>;

export type AddAccountDialogProps = {
  portfolio: Finance.Portfolio;
};

/** Adds a watch-only Bitcoin account to the portfolio, then syncs it in the background. */
export const AddAccountDialog = ({ portfolio }: AddAccountDialogProps) => {
  const { t } = UiHooks.useTranslation(BitcoinNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();

  const toast = useCallback(
    (title: string, description?: string, icon = 'ph--warning--regular') =>
      invokePromise(LayoutOperation.AddToast, {
        id: `${BitcoinNamespace.key}.${title}`,
        icon,
        title: [title, { ns: BitcoinNamespace.key }],
        description,
      }),
    [invokePromise],
  );

  const handleCancel = useCallback(async () => {
    await invokePromise(LayoutOperation.UpdateDialog, { state: false });
  }, [invokePromise]);

  const handleSave = useCallback(
    async ({ name, addresses }: AddAccountForm) => {
      const spaceId = Obj.getDatabase(portfolio)?.spaceId;
      const added = await invokePromise(
        BitcoinOperation.AddAccount,
        { portfolio: Ref.make(portfolio), name, addresses: Bitcoin.parseAddresses(addresses) },
        { spaceId },
      );
      if (added.error || !added.data) {
        await toast('add-account-error.label', added.error?.message);
        return;
      }

      // Closed before the sync, which reads the whole history the first time and can take a while.
      await invokePromise(LayoutOperation.UpdateDialog, { state: false });
      const synced = await invokePromise(
        BitcoinOperation.SyncAccounts,
        { portfolio: Ref.make(portfolio), account: added.data.account },
        { spaceId },
      );
      if (synced.error || !synced.data) {
        await toast('sync-error.label', synced.error?.message);
        return;
      }
      const [balance] = synced.data.balances;
      await toast(
        'sync-done.label',
        `${synced.data.transactions} transactions recorded; balance ${balance?.quantity ?? 0} BTC.`,
        'ph--currency-btc--regular',
      );
    },
    [invokePromise, portfolio, toast],
  );

  return (
    <Dialog.Content>
      <Form.Root
        autoFocus
        schema={AddAccountForm}
        defaultValues={{ name: 'Bitcoin', addresses: '' }}
        onSave={handleSave}
        onCancel={handleCancel}
      >
        <Dialog.Header>
          <Dialog.Title>{t('add-account-dialog.title')}</Dialog.Title>
          <Dialog.CloseTrigger asChild>
            <SystemButton.Close />
          </Dialog.CloseTrigger>
        </Dialog.Header>
        <Dialog.Body>
          <Dialog.Description>{t('add-account-dialog.description')}</Dialog.Description>
          <Form.Content>
            <Form.Fields />
          </Form.Content>
        </Dialog.Body>
        <Dialog.Footer>
          <Form.Actions submitLabel={t('add-account-submit.label')} />
        </Dialog.Footer>
      </Form.Root>
    </Dialog.Content>
  );
};

AddAccountDialog.displayName = 'AddAccountDialog';
