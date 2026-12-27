//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Obj, Query, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';

import { Bitcoin, BitcoinOperation } from '#types';

import { ADD_ACCOUNT_DIALOG } from '../constants.ts';
import { BitcoinNamespace } from '../namespace.ts';

/** `@dxos/react-ui-menu`'s `TOOLBAR_DISPOSITION`, inlined to keep React out of the graph builder's module graph. */
const TOOLBAR_DISPOSITION = 'toolbar';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* AppGraphBuilder.createExtension({
      id: 'bitcoinPortfolioActions',
      match: (node) => (Finance.isPortfolio(node.data) ? Option.some(node.data) : Option.none()),
      // The portfolio Article (plugin-finance) merges toolbar-disposition actions into its toolbar.
      actions: (portfolio, get) => {
        const db = Obj.getDatabase(portfolio);
        const hasAccounts =
          db !== undefined &&
          get(
            db.query(
              Query.select(Filter.and(Filter.type(Finance.Account), Filter.childOf(portfolio, { transitive: false }))),
            ).atom,
          ).some(Bitcoin.isAccount);

        const addAction = AppGraphNode.makeAction({
          id: BitcoinOperation.AddAccount.meta.key,
          data: () =>
            Operation.invoke(LayoutOperation.UpdateDialog, {
              subject: ADD_ACCOUNT_DIALOG,
              blockAlign: 'start',
              props: { portfolio },
            }),
          properties: {
            label: ['add-account.label', { ns: BitcoinNamespace.key }],
            icon: BitcoinOperation.AddAccount.meta.icon,
            disposition: TOOLBAR_DISPOSITION,
            testId: 'bitcoinPlugin.addAccount',
          },
        });
        const syncAction = AppGraphNode.makeAction({
          id: BitcoinOperation.SyncAccounts.meta.key,
          data: () =>
            Operation.invoke(
              BitcoinOperation.SyncAccounts,
              { portfolio: Ref.make(portfolio) },
              { spaceId: db?.spaceId },
            ).pipe(
              Effect.flatMap(({ transactions, balances }) =>
                showToast(
                  'sync-done.label',
                  `${transactions} transactions recorded; ${balances
                    .map((balance) => `${balance.account}: ${balance.quantity} BTC`)
                    .join(', ')}.`,
                  'ph--currency-btc--regular',
                ),
              ),
              Effect.tapError((error) =>
                showToast('sync-error.label', error instanceof Error ? error.message : String(error)),
              ),
            ),
          properties: {
            label: ['sync.label', { ns: BitcoinNamespace.key }],
            icon: BitcoinOperation.SyncAccounts.meta.icon,
            disposition: TOOLBAR_DISPOSITION,
            testId: 'bitcoinPlugin.sync',
          },
        });
        return Effect.succeed(hasAccounts ? [addAction, syncAction] : [addAction]);
      },
    });

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);

/** Without a toast a sync, which runs in the background, would finish or fail unseen. */
const showToast = (title: string, description: string, icon = 'ph--warning--regular') =>
  Operation.invoke(LayoutOperation.AddToast, {
    id: `${BitcoinNamespace.key}.${title}`,
    icon,
    title: [title, { ns: BitcoinNamespace.key }],
    description,
  }).pipe(Effect.ignore);
