//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The CRM skill's `funnel` resource: how a pipeline script keeps each organization on a sales-funnel kanban, in the
 * column its mail suggests.
 */
export const FUNNEL = trim`
  # A sales funnel in a pipeline

  How a pipeline script keeps the organizations it meets on a sales-funnel board: a Kanban whose columns are the
  funnel's stages. Use the board the user names; never make a board of your own.

  - The board is an items kanban: \`spec.items\` holds a ref to each organization on it, and
    \`arrangement.columns[stage].ids\` places each card. Its \`pivotField\` is empty, so a card's column is only where
    its id sits in the arrangement. The columns, in order, are \`arrangement.order\`.
  - A message's organization is its sender's: the Person whose email matches, then that person's \`organization\`.
    A sender who is not a contact has none, so a newsletter or a cold pitch stays off the board.
  - Judge each organization once per run, from all the mail with its people, and ask the model for one of the
    board's column names. Take the answer only when it names a column; otherwise leave the card where it is.
  - Add an organization the board does not hold, and move one whose stage changed. Count only an organization you
    add.

  A stage that does it, for a pipeline over the mailbox's messages (after a contacts stage, so a new contact's
  organization is already there):

  \`\`\`js
  import Kanban from 'dxn:org.dxos.type.kanban' with { type: 'dx-type' };
  import Person from 'dxn:org.dxos.type.person' with { type: 'dx-type' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { normalizeEmail } from '@dxos/extractor-lib';

  const [board] = (yield* Database.query(Filter.type(Kanban)).run).filter((kanban) => kanban.name === 'Sales funnel');
  const people = yield* Database.query(Filter.type(Person)).run;
  const personOf = (email) =>
    people.find((person) => person.emails?.some((entry) => normalizeEmail(entry.value) === normalizeEmail(email)));

  const placed = new Set();
  const funnel = Stage.map('sales-funnel', (message) =>
    Effect.gen(function* () {
      const person = personOf(message.sender?.email);
      const organization = person?.organization ? yield* Database.load(person.organization) : undefined;
      if (!board || !organization || placed.has(organization.id)) {
        return message;
      }
      placed.add(organization.id);

      // All the mail with the organization's people, oldest first, both ways.
      const members = new Set();
      for (const other of people) {
        if (other.organization && (yield* Database.load(other.organization)).id === organization.id) {
          (other.emails ?? []).forEach((entry) => members.add(normalizeEmail(entry.value)));
        }
      }
      const mail = messages
        .filter((item) => [item.sender?.email, item.properties?.to].some((email) => members.has(normalizeEmail(email))))
        .sort((a, b) => a.created.localeCompare(b.created))
        .map((item) => \`From: \${item.sender?.name ?? item.sender?.email}\\n\${item.blocks.map((block) => block.text ?? '').join('')}\`)
        .join('\\n---\\n');

      const stages = board.arrangement.order;
      const { text } = yield* LanguageModel.generateText({
        prompt: [
          \`Which stage of my sales funnel is \${organization.name} in, judging by this mail between us?\`,
          \`Stages, in order: \${stages.join(', ')}. A company I already work with, or that pays me, is Won.\`,
          'Answer with the stage name only.',
          '',
          mail,
        ].join('\\n'),
      }).pipe(
        Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)),
      );
      const stage = stages.find((stage) => stage.toLowerCase() === text.trim().replace(/\\.$/, '').toLowerCase());
      if (!stage) {
        return message;
      }

      // The arrangement holds every card the board does, so it says both whether and where the organization is.
      const current = stages.find((column) => board.arrangement.columns[column]?.ids.includes(organization.id));
      const onBoard = Object.values(board.arrangement.columns).some((column) => column.ids.includes(organization.id));
      if (current === stage && onBoard) {
        return message;
      }
      Obj.update(board, (board) => {
        if (!onBoard) {
          board.spec.items.push(Ref.make(organization));
        }
        for (const column of Object.values(board.arrangement.columns)) {
          const index = column.ids.indexOf(organization.id);
          if (index >= 0) {
            column.ids.splice(index, 1);
          }
        }
        board.arrangement.columns[stage].ids.push(organization.id);
      });
      if (!onBoard) {
        yield* Stage.created();
      }
      return message;
    }),
  );
  \`\`\`

  To check the board, open it: each organization is a card in its stage's column.
`;
