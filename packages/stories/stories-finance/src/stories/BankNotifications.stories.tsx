//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import React, { type PropsWithChildren, useCallback, useMemo, useState } from 'react';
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
import {
  type Stage,
  STAGES,
  type Summary,
  TRANSFER_KINDS,
  importBankNotifications,
} from '../bank-notifications/pipeline.ts';
import { progressLine, reportLines } from '../bank-notifications/report.ts';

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

/** The command the story stands in for; the CLI prints the same lines (`report.ts`). */
const COMMAND = `moon run stories-finance:bank-import -- --verbose --query '${BANK_QUERY}'`;

const CATEGORY_TONE: Record<string, string> = {
  parsed: 'bg-success-surface text-success-surface-text',
  transaction: 'bg-warning-surface text-warning-surface-text',
  statement: 'bg-info-surface text-info-surface-text',
};

/**
 * The bank-email script run in the browser: Gmail is the mocked API serving a fictional mailbox, ECHO is the story's
 * space. The inbox shows how each message was classified, the terminal shows what the script prints, and the portfolio
 * shows the transactions written; a second run finds everything recorded.
 */
const BankImport = ({ portfolio }: { portfolio: Finance.Portfolio }) => {
  const { space } = useClientStory();
  const [stage, setStage] = useState<Stage>();
  const [summary, setSummary] = useState<Summary>();
  const [output, setOutput] = useState<string[]>([]);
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
    setOutput([`$ ${COMMAND}`, `query: ${BANK_QUERY}`]);
    try {
      const { result, transactions } = await EffectEx.runPromise(
        Effect.gen(function* () {
          const result = yield* importBankNotifications({
            query: BANK_QUERY,
            kinds: TRANSFER_KINDS,
            portfolio,
            onProgress: (next, progress) => {
              setStage(next);
              setSummary(progress);
              setOutput((lines) => [...lines, progressLine(next, progress)]);
            },
          });
          const feed = yield* Database.load(portfolio.feed);
          return { result, transactions: yield* Ledger.items(feed, Finance.Transaction) };
        }).pipe(Effect.provide(layer)),
      );
      setOutput((lines) => [
        ...lines,
        ...reportLines(result, true).lines,
        '',
        `Recorded ${result.added} new transactions (${result.skipped} already there) in portfolio "${portfolio.name}".`,
      ]);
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
            icon='ph--terminal-window--regular'
            label='Run script'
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
              <span>
                {`${summary.added} added, ${summary.skipped} already recorded, of ${summary.matched} transactions in ${summary.scanned} messages.`}
              </span>
            ) : (
              <span className='text-fg-subtle'>{running ? 'Running…' : 'Not run yet.'}</span>
            )}
          </Layout.Flex>
          <div className='grid min-h-0 grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-2'>
            <Pane title='Inbox (Gmail, mocked)' testId='bank-import.inbox'>
              <ul className='flex flex-col'>
                {(summary?.messages ?? []).map(({ id, from, subject, category, notification, filtered }) => (
                  <li key={id} className='flex flex-col gap-0.5 border-b border-separator px-2 py-1.5 text-sm'>
                    <span className='flex items-center gap-2'>
                      <span
                        className={`rounded-sm px-1.5 text-xs ${CATEGORY_TONE[notification ? 'parsed' : category] ?? 'bg-neutral-surface text-description'}`}
                      >
                        {notification ? 'parsed' : filtered ? `skip: ${filtered}` : category}
                      </span>
                      <span className='truncate text-description'>{from}</span>
                      {notification && (
                        <span className='ms-auto tabular-nums'>
                          {notification.amount.toFixed(2)} {notification.currency}
                        </span>
                      )}
                    </span>
                    <span className='truncate'>{subject}</span>
                  </li>
                ))}
              </ul>
            </Pane>
            <Pane title='Script' testId='bank-import.terminal'>
              <pre className='min-h-full whitespace-pre p-2 font-mono text-xs leading-5 bg-black/40'>
                {output.length > 0 ? output.join('\n') : `$ ${COMMAND}`}
              </pre>
            </Pane>
            <Pane title={`Portfolio: ${portfolio.name ?? ''}`} testId='bank-import.portfolio'>
              <DynamicTable name='com.example.bankImport.transactions' properties={PROPERTIES} rows={rows} />
            </Pane>
          </div>
        </Layout.Grid>
      </Panel.Body>
    </Panel.Root>
  );
};

const Pane = ({ title, testId, children }: PropsWithChildren<{ title: string; testId: string }>) => (
  <section className='flex flex-col overflow-hidden rounded-md border border-separator' data-testid={testId}>
    <h2 className='border-b border-separator px-2 py-1 text-sm font-medium'>{title}</h2>
    <div className='relative dx-grow overflow-auto'>{children}</div>
  </section>
);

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

/** Runs the script twice: the first writes every parsed notification, the second finds them all recorded. */
export const ImportTwice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const run = await canvas.findByTestId('bank-import.run', {}, { timeout: 30_000 });
    const summary = () => canvas.getByTestId('bank-import.summary').textContent ?? '';
    const terminal = () => canvas.getByTestId('bank-import.terminal').textContent ?? '';

    await userEvent.click(run);
    await waitFor(() => expect(summary()).toMatch(/(\d+) added, 0 already recorded, of \1 transactions/), {
      timeout: 30_000,
    });
    await expect(terminal()).toContain('written: scanned');
    await canvas.findAllByText('ACME CORP PAYROLL', {}, { timeout: 10_000 });
    // Transfers only: card payments are left out.
    await expect(canvas.queryByText('BLUE BOTTLE COFFEE')).toBeNull();

    await waitFor(() => expect(run).not.toBeDisabled());
    await userEvent.click(run);
    await waitFor(() => expect(summary()).toMatch(/^0 added, (\d+) already recorded, of \1 transactions/), {
      timeout: 30_000,
    });
  },
};
