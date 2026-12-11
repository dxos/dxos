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

import { Ethereum, EthereumOperation } from '#types';

import { EthereumNamespace } from '../../namespace.ts';

const AddAccountForm = Schema.Struct({
  name: Schema.String.pipe(Schema.annotate({ title: 'Name', description: 'e.g. Cold storage' })),
  addresses: Schema.String.pipe(
    Format.FormatAnnotation.set(Format.TypeFormat.Text),
    // Checked here as well as in the operation, so a typo is answered by the field rather than by a toast.
    Schema.check(
      Schema.makeFilter((value: string) => {
        const addresses = Ethereum.parseAddresses(value);
        const invalid = addresses.filter((address) => !Ethereum.isAddress(address));
        if (addresses.length === 0) {
          return 'Enter at least one address.';
        }
        return invalid.length === 0 || `Not an Ethereum address: ${invalid.join(', ')}`;
      }),
    ),
    Schema.annotate({ title: 'Addresses', description: 'Public 0x addresses, one per line.' }),
  ),
});

type AddAccountForm = Schema.Schema.Type<typeof AddAccountForm>;

export type AddAccountDialogProps = {
  portfolio: Finance.Portfolio;
};

/** Adds a watch-only Ethereum account to the portfolio, then syncs it in the background. */
export const AddAccountDialog = ({ portfolio }: AddAccountDialogProps) => {
  const { t } = UiHooks.useTranslation(EthereumNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();

  const toast = useCallback(
    (title: string, description?: string, icon = 'ph--warning--regular') =>
      invokePromise(LayoutOperation.AddToast, {
        id: `${EthereumNamespace.key}.${title}`,
        icon,
        title: [title, { ns: EthereumNamespace.key }],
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
        EthereumOperation.AddAccount,
        { portfolio: Ref.make(portfolio), name, addresses: Ethereum.parseAddresses(addresses) },
        { spaceId },
      );
      if (added.error || !added.data) {
        await toast('add-account-error.label', added.error?.message);
        return;
      }

      // Closed before the sync, which reads the whole history the first time and can take a while.
      await invokePromise(LayoutOperation.UpdateDialog, { state: false });
      const synced = await invokePromise(
        EthereumOperation.SyncAccounts,
        { portfolio: Ref.make(portfolio), account: added.data.account },
        { spaceId },
      );
      if (synced.error || !synced.data) {
        await toast('sync-error.label', synced.error?.message);
        return;
      }
      const holdings = synced.data.balances.map((balance) => `${balance.quantity} ${balance.symbol}`).join(', ');
      await toast(
        'sync-done.label',
        `${synced.data.transactions} transactions recorded; holdings ${holdings || 'none'}.`,
        'ph--currency-eth--regular',
      );
    },
    [invokePromise, portfolio, toast],
  );

  return (
    <Dialog.Content>
      <Form.Root
        autoFocus
        schema={AddAccountForm}
        defaultValues={{ name: 'Ethereum', addresses: '' }}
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
