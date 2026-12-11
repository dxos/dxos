//
// Copyright 2026 DXOS.org
//

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Project from '@dxos/compute/Project';
import * as Skill from '@dxos/compute/Skill';
import { type Database, Filter, Obj, URI } from '@dxos/echo';
import * as InboxOperation from '@dxos/plugin-inbox/InboxOperation';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Sheet from '@dxos/plugin-sheet/Sheet';
import * as SheetOperation from '@dxos/plugin-sheet/SheetOperation';
import * as TaskOperation from '@dxos/plugin-tasks/TaskOperation';
import { Task } from '@dxos/types';

import { AGENT_NAME, FOLLOW_UP, MEETING_NAME, MONTHS, PROJECT_NAME, REPORT, SALES } from './script.ts';

//
// Kai, scripted: the session, its tools and everything they write are real, and only the model is replaced. Each turn
// is chosen by how far the current request has got, and names the objects it acts on by looking them up in the space,
// since none of them exist when the script is written.
//

const { text, reasoning, toolCall } = ScriptedLanguageModel;

const CREATE_TASK = Skill.toolName(TaskOperation.CreateTask);
const UPDATE_TASK = Skill.toolName(TaskOperation.UpdateTask);
const ADD_ARTIFACT = Skill.toolName(TaskOperation.AddArtifact);
const READ_EMAIL = Skill.toolName(InboxOperation.ReadEmail);
const DRAFT_EMAIL = Skill.toolName(InboxOperation.DraftEmail);
const CREATE_SHEET = Skill.toolName(SheetOperation.Create);
const SET_VALUES = Skill.toolName(SheetOperation.SetValues);
const ADD_CHART = Skill.toolName(SheetOperation.AddChart);

/** Marks a request the story hands Kai, among the notes the harness writes into the same thread. */
export const REQUEST_MARKER = 'asked on the call';

const PACE = '1800 millis';

/** What the story shares with the model: the space, once seeded, and what Kai has made in it. */
export type World = {
  db?: Database.Database;
  /** The draft's URI, as the draft tool returned it; a draft is not a queryable object of its own type. */
  draft?: URI.URI;
};

export const findSheet = (db: Database.Database): Sheet.Sheet | undefined =>
  db
    .query(Filter.type(Sheet.Sheet))
    .runSync()
    .find((sheet) => sheet.name === REPORT.sheet);

const findTask = (db: Database.Database, title: string): Task.Task | undefined =>
  db
    .query(Filter.type(Task.Task))
    .runSync()
    .find((task) => task.title === title);

const taskSetUri = (db: Database.Database): string | undefined =>
  db
    .query(Filter.type(Project.Project))
    .runSync()
    .find((project) => project.name === PROJECT_NAME)?.taskSet?.uri;

const mailboxUri = (db: Database.Database): string | undefined => {
  const [mailbox] = db.query(Filter.type(Mailbox.Mailbox)).runSync();
  return mailbox && Obj.getURI(mailbox);
};

const uriOf = (object: Obj.Unknown | undefined): string | undefined => object && Obj.getURI(object);

const column = (index: number) => String.fromCharCode('A'.charCodeAt(0) + index);

/** The report: a row per customer, a column per month, and totals as formulas. */
const reportCells = (): Record<string, string | number> => {
  const cells: Record<string, string | number> = { A1: 'Customer', [`${column(MONTHS.length + 1)}1`]: 'Q3 total' };
  MONTHS.forEach((month, index) => {
    cells[`${column(index + 1)}1`] = month;
  });
  SALES.forEach(({ customer, monthly }, index) => {
    const row = index + 2;
    cells[`A${row}`] = customer;
    monthly.forEach((amount, month) => {
      cells[`${column(month + 1)}${row}`] = amount;
    });
    cells[`${column(MONTHS.length + 1)}${row}`] = `=SUM(B${row}:${column(MONTHS.length)}${row})`;
  });
  const total = SALES.length + 2;
  cells[`A${total}`] = 'Total';
  for (let index = 1; index <= MONTHS.length + 1; index++) {
    cells[`${column(index)}${total}`] = `=SUM(${column(index)}2:${column(index)}${total - 1})`;
  }
  return cells;
};

type Turn = ScriptedLanguageModel.ScriptedTurn;

const reportTurns = (db: Database.Database): Turn[] => [
  {
    delay: PACE,
    parts: [
      reasoning(`A report is a piece of work, so it gets a task in the ${PROJECT_NAME} project before I start.`),
      text(`I will track this in **${PROJECT_NAME}** and build the report from the Stripe receipts.`),
      toolCall(CREATE_TASK, {
        taskSet: taskSetUri(db),
        title: REPORT.task,
        description: `Asked for by Astrid Holm in the ${MEETING_NAME} call.`,
        status: 'started',
        delegate: { role: 'assistant', name: AGENT_NAME },
      }),
    ],
  },
  {
    delay: PACE,
    parts: [text('Reading the receipts in the inbox.'), toolCall(READ_EMAIL, { mailbox: mailboxUri(db), limit: 40 })],
  },
  {
    delay: PACE,
    parts: [
      reasoning(
        'Thirteen Stripe receipts from July to September, from five customers. One row each, one column a month.',
      ),
      text('Thirteen receipts from five customers. Creating the sheet.'),
      toolCall(CREATE_SHEET, { name: REPORT.sheet, rows: 20, columns: 8 }),
    ],
  },
  {
    delay: PACE,
    parts: [toolCall(SET_VALUES, { sheet: uriOf(findSheet(db)), cells: reportCells() })],
  },
  {
    delay: PACE,
    parts: [
      text('Charting revenue by customer.'),
      toolCall(ADD_CHART, {
        sheet: uriOf(findSheet(db)),
        range: `A1:${column(MONTHS.length)}${SALES.length + 1}`,
        type: 'bar',
        name: REPORT.sheet,
        header: true,
        stacked: true,
      }),
    ],
  },
  {
    delay: PACE,
    parts: [
      text('Attaching the sheet to the task and closing it.'),
      toolCall(ADD_ARTIFACT, { task: uriOf(findTask(db, REPORT.task)), object: uriOf(findSheet(db)) }),
      toolCall(UPDATE_TASK, { task: uriOf(findTask(db, REPORT.task)), status: 'done' }),
    ],
  },
  {
    delay: PACE,
    parts: [
      text(
        [
          'Third quarter revenue was **$173,400** from five customers.',
          '',
          '- **Northpine Robotics** leads at $84,000, flat month to month.',
          '- **Okapi Payments** fell 20% in September, from $18,000 to $14,400, after dropping 12 seats.',
          '- **Lumen Biotech** and **Vantage Aerospace** are new this quarter.',
          '',
          `![${REPORT.sheet}](${uriOf(findSheet(db))})`,
        ].join('\n'),
      ),
    ],
  },
];

const followUpTurns = (db: Database.Database, world: World): Turn[] => [
  {
    delay: PACE,
    parts: [
      text(`Filing this under **${PROJECT_NAME}** too.`),
      toolCall(CREATE_TASK, {
        taskSet: taskSetUri(db),
        title: FOLLOW_UP.task,
        description: `Asked for by Astrid Holm in the ${MEETING_NAME} call; offer the September incident credit.`,
        status: 'started',
        delegate: { role: 'assistant', name: AGENT_NAME },
      }),
    ],
  },
  {
    delay: PACE,
    parts: [
      reasoning('Okapi went from 60 seats to 48. Lead with the credit, then the price hold, then a call with Omar.'),
      text('Drafting the note to Nadia Petrov.'),
      toolCall(DRAFT_EMAIL, {
        subject: FOLLOW_UP.subject,
        to: FOLLOW_UP.to,
        body: FOLLOW_UP.body,
        mailbox: mailboxUri(db),
      }),
    ],
  },
  {
    delay: PACE,
    parts: [
      ...(world.draft
        ? [toolCall(ADD_ARTIFACT, { task: uriOf(findTask(db, FOLLOW_UP.task)), object: world.draft })]
        : []),
      toolCall(UPDATE_TASK, { task: uriOf(findTask(db, FOLLOW_UP.task)), status: 'done' }),
    ],
  },
  {
    delay: PACE,
    parts: [
      text(
        [
          'The draft is ready for Astrid to review. It offers the September credit, holds the per-seat price if the',
          '12 seats come back this month, and proposes a call with Omar.',
          ...(world.draft ? ['', `![${FOLLOW_UP.subject}](${world.draft})`] : []),
        ].join('\n'),
      ),
    ],
  },
];

/** The text of a prompt message's text parts. */
const textOf = (message: ScriptedLanguageModel.ScriptedRequest['prompt']['content'][number]): string =>
  typeof message.content === 'string'
    ? message.content
    : message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');

/**
 * The model behind every chat in the story. A request the story handed Kai is answered a turn at a time, each turn
 * counted from the assistant messages since that request; the harness's own side calls get one line.
 */
export const makeKai =
  (world: World): ScriptedLanguageModel.ScriptedTurnGenerator =>
  (request) => {
    // Naming a chat is the one call that offers no tools.
    if (request.tools.length === 0) {
      return { parts: [text(MEETING_NAME)] };
    }
    if (ScriptedLanguageModel.promptIncludes('Reply with exactly one word')(request)) {
      return { parts: [text('stop')] };
    }

    const messages = request.prompt.content;
    const asked = messages.findLastIndex(
      (message) => message.role === 'user' && textOf(message).includes(REQUEST_MARKER),
    );
    const { db } = world;
    if (asked < 0 || !db) {
      return { parts: [text('I am listening to the call. Ask me for something by name.')] };
    }

    const draft = JSON.stringify(messages.slice(asked)).match(/newMessageDXN\\?":\\?"([^"\\]+)/)?.[1];
    if (draft) {
      world.draft = URI.make(draft);
    }
    const step = messages.slice(asked + 1).filter((message) => message.role === 'assistant').length;
    const turns = textOf(messages[asked]).includes('report') ? reportTurns(db) : followUpTurns(db, world);
    return turns[step] ?? { parts: [text('Done.')] };
  };
