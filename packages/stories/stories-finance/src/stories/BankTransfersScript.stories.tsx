//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Role from '@dxos/app-framework/Role';
import * as Surface from '@dxos/app-framework/Surface';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Feed, Filter, Obj, Order, Query, Ref, Scope } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import { translations as routineTranslations } from '@dxos/plugin-routine/translations';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as ScriptSkill from '@dxos/plugin-script/ScriptSkill';
import { translations as scriptTranslations } from '@dxos/plugin-script/translations';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import { type Space } from '@dxos/react-client/echo';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as ModuleSurfacesPlugin from '@dxos/storybook-testing/ModuleSurfacesPlugin';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Message } from '@dxos/types';

import { classify } from '../bank-notifications/classify.ts';
import { BANK_MAILS, toMessage } from '../bank-notifications/inbox.ts';
import { toMailText } from '../bank-notifications/mail.ts';
import { parseNotification } from '../bank-notifications/parse.ts';
import { TRANSFER_KINDS } from '../bank-notifications/types.ts';
import { BANK_PORTFOLIO, seedBankTransfers } from '../script/bank-transfers.ts';

/** The mail already in the mailbox when the story opens; the rest arrives as the viewer delivers it. */
const INITIAL_MAIL = BANK_MAILS.findIndex(({ id }) => id === 'ing-003') + 1;

/** Transfers in the whole fixture mailbox, and in the mail present at the start. */
const transferCount = (mails: typeof BANK_MAILS) =>
  mails.filter((mail) => {
    const text = toMailText(toMessage(mail));
    const notification = text && classify(text) === 'transaction' ? parseNotification(text) : undefined;
    return notification !== undefined && TRANSFER_KINDS.includes(notification.kind);
  }).length;
const ALL_TRANSFERS = transferCount(BANK_MAILS);
const INITIAL_TRANSFERS = transferCount(BANK_MAILS.slice(0, INITIAL_MAIL));

type Seeded = {
  readonly space: Space;
  readonly mailbox: Mailbox.Mailbox;
  readonly feed: Feed.Feed;
  readonly portfolio: Finance.Portfolio;
  readonly script: Script.Script;
};

/** What the story seeded, for its columns and play functions. */
let seeded: Seeded | undefined;

const BankRole = {
  Mail: Role.make<Record<string, unknown>>('org.dxos.stories.finance.role.mail'),
  Transfers: Role.make<Record<string, unknown>>('org.dxos.stories.finance.role.transfers'),
};

/** How the CLI's full classifier and parser read a message: the badge a mail row carries (transfer, retail or other). */
const labelOf = (message: Message.Message): string => {
  const mail = toMailText(message);
  if (!mail) {
    return 'empty';
  }
  const category = classify(mail);
  const notification = category === 'transaction' ? parseNotification(mail) : undefined;
  if (!notification) {
    return category;
  }
  return TRANSFER_KINDS.includes(notification.kind) ? 'transfer' : `retail: ${notification.kind}`;
};

const TONE: Record<string, string> = {
  transfer: 'bg-success-surface text-success-surface-text',
  statement: 'bg-info-surface text-info-surface-text',
};

/** The mailbox's messages, newest first, each badged with how the pipeline reads it; and the control that delivers mail. */
const MailModule = () => {
  const db = seeded?.space.db;
  const messages = useQuery(
    db,
    seeded
      ? Query.select(Filter.type(Message.Message))
          .from(Scope.feed(Obj.getURI(seeded.feed)))
          .orderBy(Order.property('created', 'desc'))
      : Query.select(Filter.nothing()),
  );
  const [pending, setPending] = useState(false);
  const remaining = BANK_MAILS.length - messages.length;

  const handleDeliver = useCallback(async () => {
    if (!seeded || remaining <= 0) {
      return;
    }
    const { feed, space } = seeded;
    setPending(true);
    try {
      await EffectEx.runAndForwardErrors(
        Feed.append(feed, [toMessage(BANK_MAILS[messages.length])]).pipe(Effect.provide(Database.layer(space.db))),
      );
    } finally {
      setPending(false);
    }
  }, [messages.length, remaining]);

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{`Mailbox (${messages.length})`}</Toolbar.Text>
          <Button.Root
            icon='ph--envelope-simple-open--regular'
            label={`Deliver next mail (${remaining} left)`}
            disabled={pending || remaining <= 0}
            onClick={() => void handleDeliver()}
            data-testid='bank.deliver'
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <ul className='flex flex-col' data-testid='bank.mail'>
              {messages.map((message) => {
                const label = labelOf(message);
                return (
                  <li
                    key={message.id}
                    className='flex flex-col gap-0.5 border-b border-separator px-2 py-1.5 text-sm'
                    data-testid='bank.mail.item'
                  >
                    <span className='flex items-center gap-2'>
                      <span
                        className={`rounded-sm px-1.5 text-xs ${TONE[label] ?? 'bg-neutral-surface text-description'}`}
                      >
                        {label}
                      </span>
                      <span className='truncate text-description'>{message.sender.name ?? message.sender.email}</span>
                    </span>
                    <span className='truncate'>{String(message.properties?.subject ?? '')}</span>
                  </li>
                );
              })}
            </ul>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

/** The Bank portfolio's transactions, newest first; and the control that runs the script on new mail. */
const TransfersModule = () => {
  const db = seeded?.space.db;
  // Each account owns the feed its transfers are in, so the list reads the feeds of the portfolio's accounts.
  const accounts = useQuery(
    db,
    seeded
      ? Query.select(Filter.and(Filter.type(Finance.Account), Filter.childOf(seeded.portfolio)))
      : Query.select(Filter.nothing()),
  );
  const feeds = useQuery(db, Filter.type(Feed.Feed));
  const ledgers = useMemo(() => {
    const owned = new Set(accounts.flatMap((account) => (account.feed ? [Ledger.targetId(account.feed)] : [])));
    return feeds.filter((candidate) => owned.has(candidate.id));
  }, [accounts, feeds]);
  const transactions = useQuery(
    db,
    ledgers.length > 0
      ? Query.select(Filter.type(Finance.Transaction)).from(ledgers).orderBy(Order.property('date', 'desc'))
      : Query.select(Filter.nothing()),
  );
  const routines = useQuery(db, Filter.type(Routine.Routine));
  const { invokePromise } = Hooks.useOperationInvoker();
  const [pending, setPending] = useState(false);
  const automated = routines.length > 0;

  const handleAutomate = useCallback(async () => {
    if (!seeded) {
      return;
    }
    const { script, mailbox, space } = seeded;
    setPending(true);
    try {
      await invokePromise(
        ScriptSkill.AutomateScript,
        { script: Ref.make(script), source: Ref.make(mailbox), name: 'Import bank transfers on new mail' },
        { spaceId: space.id },
      );
    } finally {
      setPending(false);
    }
  }, [invokePromise]);

  const rows = useMemo(
    () =>
      transactions.map((transaction) => ({
        id: transaction.id,
        date: transaction.date.slice(0, 10),
        kind: transaction.kind,
        counterparty: transaction.counterparty ?? transaction.description ?? '',
        amount: `${transaction.amount.toFixed(2)} ${transaction.currency}`,
        account: transaction.account?.target?.name ?? '',
      })),
    [transactions],
  );

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>{`Portfolio: ${BANK_PORTFOLIO} (${rows.length})`}</Toolbar.Text>
          <Button.Root
            icon='ph--lightning--regular'
            label={automated ? 'Runs on new mail' : 'Run on new mail'}
            disabled={pending || automated}
            onClick={() => void handleAutomate()}
            data-testid='bank.automate'
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <ul className='flex flex-col' data-testid='bank.transfers'>
              {rows.map((row) => (
                <li
                  key={row.id}
                  className='grid grid-cols-[6rem_1fr_auto] gap-x-2 border-b border-separator px-2 py-1.5 text-sm'
                  data-testid='bank.transfers.item'
                  data-kind={row.kind}
                >
                  <span className='text-description tabular-nums'>{row.date}</span>
                  <span className='truncate'>{row.counterparty}</span>
                  <span className={`tabular-nums ${row.amount.startsWith('-') ? '' : 'text-success-text'}`}>
                    {row.amount}
                  </span>
                  <span className='text-xs text-description'>{row.kind}</span>
                  <span className='col-span-2 truncate text-xs text-description'>{row.account}</span>
                </li>
              ))}
            </ul>
            {rows.length === 0 && (
              <p className='p-2 text-description'>
                No transactions yet. Run the script once, or have it run on new mail.
              </p>
            )}
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

const surfaces: Surface.Definition[] = [
  Surface.create({ id: 'bank.mail', filter: Surface.makeFilter(BankRole.Mail), component: MailModule }),
  Surface.create({ id: 'bank.transfers', filter: Surface.makeFilter(BankRole.Transfers), component: TransfersModule }),
];

const decorators = () =>
  StoryHarness.decorators({
    types: [
      Feed.Feed,
      Mailbox.Mailbox,
      Message.Message,
      Finance.Portfolio,
      Finance.Account,
      Finance.Transaction,
      Finance.Instrument,
      Routine.Routine,
      Script.Script,
      Trigger.Trigger,
    ],
    plugins: [
      SpacePlugin.make({}),
      // Runs the routine's trigger: the per-space dispatcher and the process manager it spawns the script in.
      RoutinePlugin.make(),
      // Runs the script, just in time, in this page; and its article shows the source.
      ScriptPlugin.make(),
      ModuleSurfacesPlugin.make('org.dxos.stories.finance.modules', surfaces),
    ],
    // Handles AddTransactions, which the script invokes by its key.
    lazyPlugins: async () => {
      const FinancePlugin = await import('@dxos/plugin-finance/FinancePlugin');
      return { plugins: [FinancePlugin.make()] };
    },
    onInit: async ({ space }) => {
      const mailbox = space.db.add(Mailbox.make({ name: 'Bank mail' }));
      const feed = await mailbox.feed.load();
      await EffectEx.runAndForwardErrors(
        Feed.append(feed, BANK_MAILS.slice(0, INITIAL_MAIL).map(toMessage)).pipe(
          Effect.provide(Database.layer(space.db)),
        ),
      );
      const portfolio = space.db.add(Finance.makePortfolio({ name: BANK_PORTFOLIO }));
      const script = await seedBankTransfers(space.db);
      seeded = { space, mailbox, feed, portfolio, script };
      return [[BankRole.Mail], [Cell.article(script)], [BankRole.Transfers]];
    },
  });

const meta = {
  title: 'stories/stories-finance/BankTransfersScript',
  render: () => <ModuleContainer.Root columns='1fr_1.3fr_1fr' />,
  parameters: {
    layout: 'fullscreen',
    controls: { disable: true },
    translations: [...routineTranslations, ...scriptTranslations],
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/**
 * Bank mail → Script → portfolio, the Composer way: the Script's source runs its own `@dxos/pipeline` stages
 * (mail → transfers → parse → byAccount) over the space's messages and records each account's transfers with
 * plugin-finance's AddTransactions, which it resolves by key with `Database.resolve`. Card payments, refunds and cash
 * withdrawals are retail and left out.
 *
 * 1. Click Run once in the script's toolbar: the transfers in the mail so far appear in the portfolio.
 * 2. Click "Run on new mail": the `AutomateScript` operation adds a routine whose trigger fires the Script on each new
 *    message.
 * 3. Deliver the rest of the mail: each transfer that arrives is recorded with no one clicking Run once.
 */
export const Default: Story = { decorators: decorators() };

const TIMEOUT = { timeout: 60_000 };

/** The kinds recorded in the Bank portfolio, read from the database. */
const recordedKinds = async (): Promise<string[]> => {
  if (!seeded) {
    throw new Error('Story space not seeded.');
  }
  const { space, portfolio } = seeded;
  const transactions = await EffectEx.runAndForwardErrors(
    Ledger.items(portfolio, Finance.Transaction).pipe(Effect.provide(Database.layer(space.db))),
  );
  return transactions.map(({ kind }) => kind);
};

/** Run once records the transfers so far; once automated, newly delivered mail records the rest; no retail at all. */
export const Flow: Story = {
  decorators: decorators(),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const transfers = () => canvasElement.querySelectorAll('[data-testid="bank.transfers.item"]').length;

    await step('Run once records only the transfers in the mail so far', async () => {
      await userEvent.click(await canvas.findByTestId('script.run', {}, TIMEOUT));
      await waitFor(() => expect(transfers()).toBe(INITIAL_TRANSFERS), TIMEOUT);
      const kinds = await recordedKinds();
      await expect(kinds).toHaveLength(INITIAL_TRANSFERS);
      await expect(kinds.every((kind) => kind === 'deposit' || kind === 'transfer')).toBe(true);
    });

    await step('Automating the script adds a routine on the mailbox', async () => {
      await userEvent.click(await canvas.findByTestId('bank.automate', {}, TIMEOUT));
      await waitFor(() => expect(canvas.getByTestId('bank.automate')).toBeDisabled(), TIMEOUT);
    });

    await step('Mail that arrives is read by the routine; only its transfers are recorded', async () => {
      const deliver = await canvas.findByTestId('bank.deliver', {}, TIMEOUT);
      for (let index = INITIAL_MAIL; index < BANK_MAILS.length; index++) {
        await waitFor(() => expect(deliver).not.toBeDisabled(), TIMEOUT);
        await userEvent.click(deliver);
      }
      await waitFor(() => expect(transfers()).toBe(ALL_TRANSFERS), TIMEOUT);
      const kinds = await recordedKinds();
      await expect(kinds).toHaveLength(ALL_TRANSFERS);
      await expect(kinds.some((kind) => kind === 'payment' || kind === 'refund' || kind === 'withdrawal')).toBe(false);
    });
  },
};
