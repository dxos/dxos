//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { waitFor, within } from 'storybook/test';

import { Blob, Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as FileSkill from '@dxos/plugin-file/FileSkill';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinanceSkill from '@dxos/plugin-finance/FinanceSkill';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import { type Space } from '@dxos/react-client/echo';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { File } from '@dxos/types';

import { brokerReportScript } from '../broker-report/script.ts';
import { ACCOUNT_NUMBER, STATEMENT_FILE_NAME, STATEMENT_ROWS, statementPdf } from '../broker-report/statement.ts';
import { StoryRole, createDecorators, storyParameters, submitPrompt } from '../testing/index.ts';

const PROMPT = 'Read the attached broker statement and record its transactions in my Brokerage portfolio.';

/** What the story seeded, for the scripted model to name and the play functions to read. */
let seeded: { space: Space; portfolio: Finance.Portfolio; file: File.File } | undefined;

const seededObjects = () => {
  if (!seeded) {
    throw new Error('Story space not seeded.');
  }
  return seeded;
};

type StoryArgs = {
  /** Also show the statement itself beside the chat. */
  showStatement?: boolean;
};

const decorators = (scripted?: boolean) =>
  createDecorators<StoryArgs>(({ args }) => ({
    skills: [FileSkill.key, FinanceSkill.key],
    types: [
      Feed.Feed,
      Finance.Portfolio,
      Finance.Account,
      Finance.Transaction,
      Finance.Instrument,
      File.File,
      Blob.Blob,
    ],
    lazyPlugins: async () => {
      const [FilePlugin, FinancePlugin, SpacePlugin] = await Promise.all([
        import('@dxos/plugin-file/FilePlugin'),
        import('@dxos/plugin-finance/FinancePlugin'),
        import('@dxos/plugin-space/SpacePlugin'),
      ]);
      return { plugins: [FilePlugin.make(), FinancePlugin.make(), SpacePlugin.make({})] };
    },
    onInit: async ({ space }) => {
      const portfolio = space.db.add(Finance.makePortfolio({ name: 'Brokerage', baseCurrency: 'USD' }));
      // Inline storage, so reading the file hands the model a `data:` URL rather than a URL only this browser resolves.
      const file = await EffectEx.runAndForwardErrors(
        File.fromBytes(statementPdf(), {
          name: STATEMENT_FILE_NAME,
          type: 'application/pdf',
          storage: Blob.Storage.inline,
        }).pipe(
          Effect.flatMap((file) => Database.add(file)),
          Effect.provide(Database.layer(space.db)),
        ),
      );
      await space.db.flush();
      StoryHarness.addToRootCollection(space, [portfolio, file]);
      seeded = { space, portfolio, file };
      return args.showStatement
        ? [[StoryRole.Chat], [Cell.article(file)], [Cell.article(portfolio)]]
        : [[StoryRole.Chat], [Cell.article(portfolio)]];
    },
    onChatCreated: async ({ binder }) => {
      const { portfolio, file } = seededObjects();
      await binder.bind({ objects: [Ref.make(portfolio), Ref.make(file)] });
    },
    ...(scripted
      ? {
          scripted: brokerReportScript(() => {
            const { portfolio, file } = seededObjects();
            return { portfolio: Obj.getURI(portfolio).toString(), file: Obj.getURI(file).toString() };
          }),
        }
      : {}),
  }));

const meta: Meta<StoryArgs> = {
  title: 'stories/stories-finance/BrokerReportAssistant',
  // Args feed the decorator's seeding; the layout arrives through the harness.
  render: () => <ModuleContainer.Root />,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<StoryArgs>;

/** The transactions recorded in the seeded portfolio's feed. */
const recordedTransactions = async (): Promise<Finance.Transaction[]> => {
  const { space, portfolio } = seededObjects();
  const feed = await portfolio.feed.load();
  return EffectEx.runAndForwardErrors(
    Ledger.items(feed, Finance.Transaction).pipe(Effect.provide(Database.layer(space.db))),
  );
};

/** Waits until the portfolio holds every statement row, under the statement's account, and checks their amounts. */
const expectStatementRecorded = async (timeout: number) => {
  const transactions = await waitFor(
    async () => {
      const found = await recordedTransactions();
      if (found.length < STATEMENT_ROWS.length) {
        throw new Error(`${found.length} of ${STATEMENT_ROWS.length} transactions recorded.`);
      }
      return found;
    },
    { timeout },
  );
  const total = transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
  const expected = STATEMENT_ROWS.reduce((sum, row) => sum + row.amount, 0);
  if (Math.abs(total - expected) > 0.005) {
    throw new Error(`Recorded net ${total.toFixed(2)}, statement nets ${expected.toFixed(2)}.`);
  }
  const { space } = seededObjects();
  const accounts = await space.db.query(Filter.type(Finance.Account)).run();
  if (!accounts.some((account) => account.number?.includes(ACCOUNT_NUMBER.slice(-4)))) {
    throw new Error(`No account ending ${ACCOUNT_NUMBER.slice(-4)}: ${accounts.map(({ name }) => name).join(', ')}`);
  }
};

/**
 * The assistant on a real model (EDGE): it reads the fictional statement PDF with the file skill and records its rows
 * with the finance skill; the portfolio beside the chat fills in as it does.
 *
 * Live AI, so excluded from CI test runs (`tags: ['!test']`).
 */
export const Live: Story = {
  decorators: decorators(),
  args: { showStatement: true },
  tags: ['!test'],
  play: async ({ canvasElement }) => {
    await submitPrompt(canvasElement, PROMPT);
    await expectStatementRecorded(240_000);
  },
};

/**
 * The same flow on a scripted model, so it runs offline and in CI: read the PDF, call `AddTransactions` once with the
 * statement's eight rows, report.
 */
export const Scripted: Story = {
  decorators: decorators(true),
  play: async ({ canvasElement }) => {
    await submitPrompt(canvasElement, PROMPT);
    await expectStatementRecorded(90_000);
    await within(canvasElement).findByText(
      new RegExp(`Recorded ${STATEMENT_ROWS.length} transactions`),
      {},
      { timeout: 30_000 },
    );
    const recorded = await recordedTransactions();
    if (recorded.length !== STATEMENT_ROWS.length) {
      throw new Error(`Expected ${STATEMENT_ROWS.length} transactions, found ${recorded.length}.`);
    }
  },
};
