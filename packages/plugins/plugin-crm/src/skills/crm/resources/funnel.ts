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
  - Judge each organization once per run, and again if a contact saved later in the run adds to its people, from
    all the mail with its people. Ask the model for one of the board's column names. Take the answer only when it names a column; otherwise leave the card where it is.
  - Add an organization the board does not hold (check \`spec.items\`, not the columns: a card can be on the board
    before it has a column), and move one whose stage changed. Count only an organization you add.

  A stage that does it, for a pipeline over the mailbox's messages (after a contacts stage, so a new contact's
  organization is already there):

  \`\`\`js
  import Kanban from 'dxn:org.dxos.type.kanban' with { type: 'dx-type' };
  import Person from 'dxn:org.dxos.type.person' with { type: 'dx-type' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { normalizeEmail, parseAddressList } from '@dxos/extractor-lib';

  const [board] = (yield* Database.query(Filter.type(Kanban)).run).filter((kanban) => kanban.name === 'Sales funnel');
  // A message's sender and recipients; \`to\` and \`cc\` hold address lists such as "Bob <bob@example.com>, …".
  const addressesOf = (item) => [
    item.sender?.email,
    ...[item.properties?.to, item.properties?.cc].flatMap((list) => parseAddressList(list).map((entry) => entry.email)),
  ];

  // Each organization's people when the stage last judged it.
  const placed = new Map();
  const funnel = Stage.map('sales-funnel', (message) =>
    Effect.gen(function* () {
      // Read when the message reaches the stage, so a contact saved earlier in this run is found.
      const people = yield* Database.query(Filter.type(Person)).run;
      const email = normalizeEmail(message.sender?.email);
      const person = people.find((person) => person.emails?.some((entry) => normalizeEmail(entry.value) === email));
      const organization = person?.organization ? yield* Database.load(person.organization) : undefined;
      if (!board || !organization) {
        return message;
      }

      // All the mail with the organization's people, oldest first, both ways.
      const members = new Set();
      for (const other of people) {
        if (other.organization && (yield* Database.load(other.organization)).id === organization.id) {
          (other.emails ?? []).forEach((entry) => members.add(normalizeEmail(entry.value)));
        }
      }
      // Judged again only when a contact saved later in the run has added to its people, and so to its mail.
      const seen = [...members].sort().join(',');
      if (placed.get(organization.id) === seen) {
        return message;
      }
      placed.set(organization.id, seen);
      const mail = messages
        .filter((item) => addressesOf(item).some((address) => members.has(normalizeEmail(address))))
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

      // \`spec.items\` says whether the organization is on the board; the arrangement says which column it is in.
      // A ref is local (\`echo:///<id>\`) or names the organization's space too (\`echo://<space>/<id>\`).
      const onBoard = board.spec.items.some(
        (item) => Ref.hasEntityId(organization.id)(item) || item.uri === Obj.getURI(organization, { prefer: 'absolute' }),
      );
      const current = stages.find((column) => board.arrangement.columns[column]?.ids.includes(organization.id));
      if (current === stage && onBoard) {
        return message;
      }
      Obj.update(board, (board) => {
        // A column can be listed in \`arrangement.order\` before it has an entry in \`arrangement.columns\`.
        board.arrangement.columns[stage] ??= { ids: [] };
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
