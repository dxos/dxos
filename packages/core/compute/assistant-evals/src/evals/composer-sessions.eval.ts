//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import { evalite } from 'evalite';

import { makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import * as Script from '@dxos/compute/Script';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Collection, Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as FinancePlugin from '@dxos/plugin-finance/FinancePlugin';
import * as FinanceSkill from '@dxos/plugin-finance/FinanceSkill';
import * as Ledger from '@dxos/plugin-finance/Ledger';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as ScriptSkill from '@dxos/plugin-script/ScriptSkill';
import { Organization, Task } from '@dxos/types';
import { trim } from '@dxos/util';

import { findObject } from '../assertions.ts';
import { createEvalRunner } from '../runner.ts';
import * as Scorer from '../Scorer.ts';
import { getDefaultSkills } from '../skills.ts';

/**
 * Scenarios replayed from Composer sessions where the assistant struggled, run as the app runs them: code mode's
 * effect dialect, as an agent session. Each one grades the outcome the user asked for and how many turns it took,
 * since the sessions mostly failed by spending dozens of evals on something the tools should make direct.
 */
const TIMEOUT = 240_000;

//
// Importing a broker statement into a new portfolio (session "Portfolio Import from Revolut").
// The assistant could not file a portfolio into a collection, and recorded the stock split so no view counted it.
//

const COLLECTION_NAME = 'Finance';
const PORTFOLIO_NAME = 'Revolut';

const STATEMENT = trim`
  Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency
  2022-01-03,,CASH TOP-UP,,,USD 5000,USD
  2022-01-04,AMZN,BUY - MARKET,1,USD 3000,USD 3000,USD
  2022-06-06,AMZN,STOCK SPLIT,19,,USD 0,USD
  2023-03-01,AMZN,SELL - MARKET,5,USD 95,USD 475,USD
  2023-04-01,,CUSTODY FEE,,,USD -1.5,USD
`;

/** Shares left after the buy, the 20-for-1 split and the sale. */
const AMZN_SHARES = 15;
/** 5,000 in, 3,000 out on the buy, 475 back on the sale, 1.50 fee. */
const CASH = 2_473.5;

const portfolio = Scorer.shared(findObject(Finance.Portfolio, (candidate) => candidate.name === PORTFOLIO_NAME));

const portfolioTransactions = Scorer.shared(
  Effect.gen(function* () {
    const found = yield* portfolio;
    if (!found) {
      return [];
    }
    return yield* Ledger.items(yield* Database.load(found.feed), Finance.Transaction);
  }),
);

/** Net shares as the dashboard counts them: trades, and zero-cash `other` rows as share adjustments. */
const sharesOf = (transactions: readonly Finance.Transaction[], symbol: string): number =>
  transactions
    .filter((transaction) => transaction.symbol?.toUpperCase() === symbol)
    .reduce((total, transaction) => {
      const quantity = transaction.quantity ?? 0;
      switch (transaction.kind) {
        case 'buy':
          return total + Math.abs(quantity);
        case 'sell':
          return total - Math.abs(quantity);
        case 'other':
          return transaction.amount === 0 ? total + quantity : total;
        default:
          return total;
      }
    }, 0);

const importTask = createEvalRunner({
  name: 'Composer sessions — import a statement into a new portfolio',
  instructions: trim`
    Create a portfolio called "${PORTFOLIO_NAME}" in the "${COLLECTION_NAME}" collection and import this Revolut
    statement into it:

    {{statement}}
  `,
  input: Schema.Struct({ statement: Schema.String }),
  output: Schema.Unknown,
  skills: () => [...getDefaultSkills(), Ref.make(FinanceSkill.make())],
  plugins: [FinancePlugin.make()],
  types: [Finance.Portfolio, Finance.Account, Finance.Transaction, Finance.Lot, Finance.Instrument],
  makeTurnProducer: makeCodeModeTurnProducer(),
  agentSession: true,
  timeout: TIMEOUT,
  gradeIncomplete: true,
  scored: true,
  seed: () =>
    Effect.gen(function* () {
      yield* Database.add(Collection.make({ name: COLLECTION_NAME, objects: [] }));
      yield* Database.flush();
      return {};
    }),
});

evalite('Composer sessions — import a statement into a new portfolio', {
  data: [{ input: { statement: STATEMENT } }],
  task: importTask,
  scorers: Scorer.toEvalite([
    Scorer.make({
      name: 'portfolio-filed',
      description: 'The new portfolio is listed in the named collection, so the user sees it in the navigator.',
      score: Effect.gen(function* () {
        const found = yield* portfolio;
        const collections = yield* Database.query(Query.select(Filter.type(Collection.Collection))).run;
        const target = collections.find((collection) => collection.name === COLLECTION_NAME);
        return found !== undefined && target !== undefined && target.objects.some((ref) => ref.uri.endsWith(found.id));
      }),
    }),
    Scorer.make({
      name: 'split-counted',
      description: `The holding the statement leaves is ${AMZN_SHARES} AMZN: the split is recorded as shares added.`,
      score: portfolioTransactions.pipe(Effect.map((transactions) => sharesOf(transactions, 'AMZN') === AMZN_SHARES)),
    }),
    Scorer.make({
      name: 'cash-signed',
      description: 'The rows sum to the cash the statement leaves: every amount carries its sign.',
      score: portfolioTransactions.pipe(
        Effect.map(
          (transactions) =>
            Math.abs(transactions.reduce((total, transaction) => total + transaction.amount, 0) - CASH) < 0.01,
        ),
      ),
    }),
    Scorer.toolCallSuccess(),
    Scorer.turns({ target: 4, budget: 12 }),
  ]),
});

//
// Writing and running a script that creates objects (session "Transaction Chart Display Issue").
// The space held a fork of the Script skill made before it had resources, so reading its spec failed; there was no
// Script to write into; and nothing said how a script creates an object of a built-in type.
//

const ORGANIZATIONS = [
  { name: 'Acme Robotics', status: 'active' as const },
  { name: 'Initech', status: 'active' as const },
  { name: 'Globex', status: 'reject' as const },
];

const followUpTitle = (name: string) => `Follow up with ${name}`;
const ACTIVE = ORGANIZATIONS.filter(({ status }) => status === 'active').map(({ name }) => followUpTitle(name));

const scriptTask = createEvalRunner({
  name: 'Composer sessions — write and run a script that creates tasks',
  instructions: trim`
    Create a script that adds a task titled "Follow up with <organization name>" for every active organization in
    this space, and run it once.
  `,
  input: Schema.Null,
  output: Schema.Unknown,
  skills: () => [...getDefaultSkills(), Ref.make(ScriptSkill.make())],
  plugins: [ScriptPlugin.make()],
  types: [Organization.Organization, Task.Task, Script.Script],
  makeTurnProducer: makeCodeModeTurnProducer(),
  agentSession: true,
  timeout: TIMEOUT,
  gradeIncomplete: true,
  scored: true,
  seed: () =>
    Effect.gen(function* () {
      for (const organization of ORGANIZATIONS) {
        yield* Database.add(Obj.make(Organization.Organization, organization));
      }
      // The fork the session's space held: the skill's key and name, its old instructions, no resources.
      yield* Database.add(
        Skill.make({
          key: ScriptSkill.key,
          name: 'Script',
          agentCanEnable: true,
          instructions: Template.make({ source: 'You write scripts for the user.' }),
        }),
      );
      yield* Database.flush();
      return {};
    }),
});

evalite('Composer sessions — write and run a script that creates tasks', {
  data: [{ input: null }],
  task: scriptTask,
  scorers: Scorer.toEvalite([
    Scorer.database({
      name: 'script-saved',
      description: 'The script is saved in the space as a Script object, which the user can run again.',
      query: Query.select(Filter.type(Script.Script)),
      score: (scripts) => scripts.length > 0,
    }),
    Scorer.make({
      name: 'imports-by-dxn',
      description: 'The script imports the Task type with a dxn: import rather than looking it up as it runs.',
      score: Effect.gen(function* () {
        const scripts = yield* Database.query(Query.select(Filter.type(Script.Script))).run;
        const sources = yield* Effect.forEach(scripts, (script) => Database.load(script.source));
        return sources.some(({ content }) =>
          /from ['"]dxn:org\.dxos\.type\.task[^'"]*['"]\s+with\s*\{\s*type:\s*['"]dx-type['"]/.test(content),
        );
      }),
    }),
    Scorer.database({
      name: 'tasks-created',
      description: 'Exactly one follow-up task per active organization, and none for the rejected one.',
      query: Query.select(Filter.type(Task.Task)),
      score: (tasks) => {
        const titles = tasks.map((task) => task.title);
        return titles.length === ACTIVE.length && ACTIVE.every((title) => titles.includes(title));
      },
    }),
    Scorer.toolCallSuccess(),
    Scorer.turns({ target: 4, budget: 12 }),
  ]),
});
