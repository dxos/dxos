//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Database, Feed, Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { Format } from '@dxos/echo/Format';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as Gmail from '@dxos/plugin-google/Gmail';
import { useClientStory, withClientProvider } from '@dxos/react-client/testing';
import { DynamicTable, type TablePropertyDefinition } from '@dxos/react-ui-table';
import { translations as tableTranslations } from '@dxos/react-ui-table/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { BANK_QUERY, bankMailDataset } from '../bank-notifications/fixtures.ts';
import { type Stage, STAGES, type Summary, importBankNotifications } from '../bank-notifications/pipeline.ts';

type TransactionRow = {
  id: string;
  date: string;
  kind: string;
  counterparty: string;
  amount: number;
  currency: string;
  account: string;
};

const PROPERTIES: TablePropertyDefinition[] = [
  { name: 'date', format: Format.TypeFormat.String, title: 'Date', size: 140 },
  { name: 'kind', format: Format.TypeFormat.String, title: 'Kind', size: 100 },
  { name: 'counterparty', format: Format.TypeFormat.String, title: 'Counterparty' },
  { name: 'amount', format: Format.TypeFormat.Number, title: 'Amount', size: 110 },
  { name: 'currency', format: Format.TypeFormat.String, title: 'Currency', size: 80 },
  { name: 'account', format: Format.TypeFormat.String, title: 'Account' },
];

/** A step's label: what it did, with its count once it has run. */
const stepLabel = (stage: Stage, summary: Summary | undefined): string => {
  if (!summary) {
    return stage[0].toUpperCase() + stage.slice(1);
  }
  const transactions = summary.messages.filter(({ category }) => category === 'transaction').length;
  switch (stage) {
    case 'scanned':
      return `Scanned ${summary.scanned}`;
    case 'classified':
      return `Classified ${transactions} as transactions`;
    case 'parsed':
      return `Parsed ${summary.matched}`;
    case 'written':
      return `Written ${summary.added}`;
  }
};

const toRow = (transaction: Finance.Transaction): TransactionRow => ({
  id: transaction.id,
  date: transaction.date,
  kind: transaction.kind,
  counterparty: transaction.counterparty ?? '',
  amount: transaction.amount,
  currency: transaction.currency,
  account: transaction.account?.target?.name ?? '',
});

/**
 * The bank-notification import run in the browser: Gmail is the mocked API serving a fictional mailbox, ECHO is the
 * story's space. Each run walks scanned, classified, parsed and written; a second run finds everything recorded.
 */
const BankImport = ({ portfolio }: { portfolio: Finance.Portfolio }) => {
  const { space } = useClientStory();
  const [stage, setStage] = useState<Stage>();
  const [summary, setSummary] = useState<Summary>();
  const [rows, setRows] = useState<TransactionRow[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();

  const layer = useMemo(
    () => (space ? Layer.merge(Database.layer(space.db), Gmail.Api.mock(bankMailDataset)) : undefined),
    [space],
  );

  const handleRun = useCallback(async () => {
    if (!layer) {
      return;
    }
    setRunning(true);
    setError(undefined);
    setStage(undefined);
    setSummary(undefined);
    try {
      const transactions = await EffectEx.runPromise(
        Effect.gen(function* () {
          yield* importBankNotifications({
            query: BANK_QUERY,
            portfolio,
            onProgress: (next, progress) => {
              setStage(next);
              setSummary(progress);
            },
          });
          const feed = yield* Database.load(portfolio.feed);
          return yield* Ledger.items(feed, Finance.Transaction);
        }).pipe(Effect.provide(layer)),
      );
      setRows(transactions.map(toRow).sort((left, right) => right.date.localeCompare(left.date)));
    } catch (err) {
      setError(String(err));
    } finally {
      setRunning(false);
    }
  }, [layer, portfolio]);

  const steps = useMemo(() => STAGES.map((id) => ({ id, label: stepLabel(id, summary) })), [summary]);
  // Absent before a run; past the last stage once `written` reports.
  const active = stage === undefined ? (running ? 0 : undefined) : STAGES.indexOf(stage) + 1;

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Button.Root
            icon='ph--envelope-simple-open--regular'
            label='Run import'
            disabled={running}
            onClick={() => void handleRun()}
            data-testid='bank-import.run'
          />
          <Toolbar.Text classNames='text-fg-subtle truncate'>{BANK_QUERY}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <Layout.Grid rows={['min', 'min', 'fill']} gap='sm' classNames='p-2'>
          <Status.Steps steps={steps} active={active} error={error !== undefined} />
          <Layout.Flex column gap='xs' role='status' data-testid='bank-import.summary'>
            {error ? (
              <span className='text-error-text'>{error}</span>
            ) : summary && stage === 'written' ? (
              <>
                <span>
                  {`${summary.added} added, ${summary.skipped} already recorded, of ${summary.matched} transactions in ${summary.scanned} messages.`}
                </span>
                {summary.unparsed.length > 0 && (
                  <span className='text-fg-subtle'>{`Not understood: ${summary.unparsed.join(', ')}`}</span>
                )}
              </>
            ) : (
              <span className='text-fg-subtle'>{running ? 'Importing…' : 'Not run yet.'}</span>
            )}
          </Layout.Flex>
          <DynamicTable name='com.example.bankImport.transactions' properties={PROPERTIES} rows={rows} />
        </Layout.Grid>
      </Panel.Body>
    </Panel.Root>
  );
};

const DefaultStory = () => {
  const { space } = useClientStory();
  const [portfolio] = useQuery(space?.db, Filter.type(Finance.Portfolio));
  return portfolio ? <BankImport portfolio={portfolio} /> : <Loading />;
};

const meta: Meta = {
  title: 'stories/stories-finance/BankNotifications',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withClientProvider({
      createIdentity: true,
      createSpace: true,
      types: [Feed.Feed, Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Instrument],
      onCreateSpace: async ({ space }) => {
        space.db.add(Finance.makePortfolio({ name: 'Bank' }));
        await space.db.flush();
      },
    }),
  ],
  parameters: { translations: tableTranslations },
};

export default meta;

type Story = StoryObj;

export const Default: Story = {};

/** Runs the import twice: the first writes every parsed notification, the second finds them all recorded. */
export const ImportTwice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const run = await canvas.findByTestId('bank-import.run', {}, { timeout: 30_000 });
    const summary = () => canvas.getByTestId('bank-import.summary').textContent ?? '';

    await userEvent.click(run);
    await waitFor(
      () => expect(summary()).toContain('11 added, 0 already recorded, of 11 transactions in 18 messages.'),
      {
        timeout: 30_000,
      },
    );
    await expect(summary()).toContain('Not understood: Zelle payment received');
    for (const counterparty of ['BLUE BOTTLE COFFEE', 'Elektro Markt Berlin', 'TESCO EXPRESS', 'ACME CORP PAYROLL']) {
      await canvas.findByText(counterparty, {}, { timeout: 10_000 });
    }

    await waitFor(() => expect(run).not.toBeDisabled());
    await userEvent.click(run);
    await waitFor(() => expect(summary()).toContain('0 added, 11 already recorded'), { timeout: 30_000 });
  },
};
