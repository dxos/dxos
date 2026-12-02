//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Obj, Ref } from '@dxos/echo';
import { Connection } from '@dxos/link';
import type * as Finance from '@dxos/plugin-finance/Finance';

import { Ibkr, IbkrOperation } from '#types';

import { IBKR_CONNECTOR_ID, REPORTS_COMPANION } from '../constants.ts';
import { IbkrNamespace } from '../namespace.ts';

/** `@dxos/react-ui-menu`'s `TOOLBAR_DISPOSITION`, inlined to keep React out of the graph builder's module graph. */
const TOOLBAR_DISPOSITION = 'toolbar';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const match = (node: { data: unknown }) =>
      Ibkr.isPortfolio(node.data) ? Option.some(node.data) : Option.none<Finance.Portfolio>();

    const extensions = yield* Effect.all([
      // The portfolio Article (plugin-finance) merges toolbar-disposition actions into its toolbar.
      AppGraphBuilder.createExtension({
        id: 'ibkrPortfolioActions',
        match,
        actions: (portfolio, get) => {
          const db = Obj.getDatabase(portfolio);
          // IBKR has no external-sync Cursor, so the connection is detected space-wide by connector id.
          const connected =
            db !== undefined &&
            get(db.query(Filter.type(Connection.Connection)).atom).some(
              (connection) => connection.connectorId === IBKR_CONNECTOR_ID,
            );
          const importAction = AppGraphNode.makeAction({
            id: IbkrOperation.ImportPortfolioReport.meta.key,
            data: () => importReport(portfolio),
            properties: {
              label: ['import.label', { ns: IbkrNamespace.key }],
              icon: IbkrOperation.ImportPortfolioReport.meta.icon,
              disposition: TOOLBAR_DISPOSITION,
              testId: 'ibkrPlugin.importReport',
            },
          });
          const syncAction = AppGraphNode.makeAction({
            id: IbkrOperation.SyncPortfolioReport.meta.key,
            data: () =>
              Operation.invoke(
                IbkrOperation.SyncPortfolioReport,
                { portfolio: Ref.make(portfolio) },
                { spaceId: db?.spaceId },
              ).pipe(Effect.tapError((error) => showError('sync-error.label', error))),
            properties: {
              label: ['sync.label', { ns: IbkrNamespace.key }],
              icon: IbkrOperation.SyncPortfolioReport.meta.icon,
              disposition: TOOLBAR_DISPOSITION,
              testId: 'ibkrPlugin.sync',
            },
          });
          return Effect.succeed(connected ? [importAction, syncAction] : [importAction]);
        },
      }),
      AppGraphBuilder.createExtension({
        id: 'ibkrPortfolioReports',
        relation: AppNode.companion,
        match,
        connector: () =>
          Effect.succeed([
            AppNode.makeCompanion({
              variant: REPORTS_COMPANION,
              label: ['reports.companion.label', { ns: IbkrNamespace.key }],
              icon: 'ph--file-text--regular',
              data: REPORTS_COMPANION,
            }),
          ]),
      }),
    ]);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions.flat());
  }),
);

/** Asks for a Flex report file; resolves with undefined when the picker is dismissed. */
const pickFile = (): Effect.Effect<File | undefined> =>
  Effect.callback<File | undefined>((resume) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xml,text/xml,application/xml';
    input.addEventListener('change', () => resume(Effect.succeed(input.files?.[0])), { once: true });
    input.addEventListener('cancel', () => resume(Effect.succeed(undefined)), { once: true });
    input.click();
  });

/** Imports a local Flex report into the portfolio; works without a connection, e.g. to backfill old statements. */
const importReport = (portfolio: Finance.Portfolio) =>
  Effect.gen(function* () {
    const file = yield* pickFile();
    if (!file) {
      return;
    }
    const xml = yield* Effect.promise(() => file.text());
    yield* Operation.invoke(
      IbkrOperation.ImportPortfolioReport,
      { portfolio: Ref.make(portfolio), xml },
      { spaceId: Obj.getDatabase(portfolio)?.spaceId },
    ).pipe(Effect.tapError((error) => showError('import-error.label', error)));
  });

/** Without a toast the failure (e.g. invalid Flex XML) would look like a silent no-op. */
const showError = (title: string, error: unknown) =>
  Operation.invoke(LayoutOperation.AddToast, {
    id: `${IbkrNamespace.key}.${title}`,
    icon: 'ph--warning--regular',
    title: [title, { ns: IbkrNamespace.key }],
    description: error instanceof Error ? error.message : String(error),
  }).pipe(Effect.ignore);
