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
import { Obj, Ref } from '@dxos/echo';

import { Finance, FinanceOperation } from '#types';

import { FinanceNamespace } from '../namespace.ts';

/** `@dxos/react-ui-menu`'s `TOOLBAR_DISPOSITION`, inlined to keep React out of the graph builder's module graph. */
const TOOLBAR_DISPOSITION = 'toolbar';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const extensions = yield* AppGraphBuilder.createExtension({
      id: 'financePortfolioActions',
      match: (node) => (Finance.isPortfolio(node.data) ? Option.some(node.data) : Option.none()),
      // The portfolio Article merges toolbar-disposition actions into its toolbar.
      actions: (portfolio) =>
        Effect.succeed([
          AppGraphNode.makeAction({
            id: FinanceOperation.ImportStatement.meta.key,
            data: () => importStatement(portfolio),
            properties: {
              label: ['import-statement.label', { ns: FinanceNamespace.key }],
              icon: FinanceOperation.ImportStatement.meta.icon,
              disposition: TOOLBAR_DISPOSITION,
              testId: 'financePlugin.importStatement',
            },
          }),
        ]),
    });

    return Capability.contribute(AppCapabilities.AppGraphBuilder, extensions);
  }),
);

/** Asks for a CSV file; resolves with undefined when the picker is dismissed. */
const pickFile = (): Effect.Effect<File | undefined> =>
  Effect.callback<File | undefined>((resume) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.addEventListener('change', () => resume(Effect.succeed(input.files?.[0])), { once: true });
    input.addEventListener('cancel', () => resume(Effect.succeed(undefined)), { once: true });
    input.click();
  });

/** Imports a CSV statement into the portfolio and reports what was added, skipped and unreadable. */
const importStatement = Effect.fn('importStatement')(function* (portfolio: Finance.Portfolio) {
  const file = yield* pickFile();
  if (!file) {
    return;
  }
  const content = yield* Effect.promise(() => file.text());
  yield* Operation.invoke(
    FinanceOperation.ImportStatement,
    { portfolio: Ref.make(portfolio), fileName: file.name, content },
    { spaceId: Obj.getDatabase(portfolio)?.spaceId },
  ).pipe(
    Effect.flatMap((result) => showToast('import-statement.done.label', summary(result), 'ph--file-csv--regular')),
    Effect.tapError((error) =>
      showToast('import-statement.error.label', error instanceof Error ? error.message : String(error)),
    ),
  );
});

/** Toast labels take no interpolation, so the counts are spelled out here. */
const summary = ({
  added,
  skipped,
  errors,
}: {
  added: number;
  skipped: number;
  errors: ReadonlyArray<FinanceOperation.StatementError>;
}) => {
  const parts = [`${added} added`, `${skipped} already imported`];
  if (errors.length > 0) {
    const [first] = errors;
    parts.push(`${errors.length} unreadable (line ${first.line}: ${first.reason})`);
  }
  return parts.join(', ');
};

const showToast = (title: string, description: string, icon = 'ph--warning--regular') =>
  Operation.invoke(LayoutOperation.AddToast, {
    id: `${FinanceNamespace.key}.${title}`,
    icon,
    title: [title, { ns: FinanceNamespace.key }],
    description,
  }).pipe(Effect.ignore);
