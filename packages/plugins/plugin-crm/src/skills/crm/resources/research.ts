//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/** What a research document says, from the mail with the organization's people; the stage adds the transcript. */
const PROFILE_PROMPT = trim`
  Write a research note about the organization named below for the owner of this mailbox, from the email below that
  the owner exchanged with people there. Use exactly these three sections, each opening with its heading line:

  ## Overview
  Two or three sentences: who they are, what they do, and why they write to the owner.
  ## Relationship
  Where things stand between the owner and them now: what was asked, proposed, agreed or paid. When messages
  disagree, prefer the most recent.
  ## Open items
  One "- " bullet per thing someone is waiting on, saying who owes it and any deadline. Write "None." when nothing
  is open.

  State only what the email says; do not invent facts. No preamble, no title, nothing outside the three sections.
`;

/**
 * The CRM skill's `research` resource: how a pipeline script keeps a research document per organization with the
 * Research organization operation rather than documents of its own.
 */
export const RESEARCH = trim`
  # Research documents in a pipeline

  How a pipeline script keeps a research document for each organization it meets. Use the Research organization
  operation rather than making documents yourself: it writes the organization's Profile document (its website and
  the people the space links to it) and links it with a ProfileOf relation. On a later run it finds that document
  and updates it, so it never makes a second one.

  - Write the document from the mail: gather all the mail with the organization's people, give the model the prompt
    below word for word with the organization's name and the mail, oldest first, then split its answer at the
    \`## \` headings and pass the sections to the operation. Each replaces its section in the document; the sections
    the user writes stay.
  - Research each organization once per run, and again if a contact saved later in the run adds to its people: keep
    each organization's people as the stage last saw them.
  - A message's organization is its sender's: the Person whose email matches, then that person's \`organization\`.
    A sender who is not a contact has none, so a newsletter or a cold pitch gets no document.
  - Count a document only when the operation returns \`created: true\`.

  A stage that does it, for a pipeline over the mailbox's messages (after a contacts stage, so a new contact's
  organization is already there):

  \`\`\`js
  import Person from 'dxn:org.dxos.type.person' with { type: 'dx-type' };
  import ResearchOrganization from 'dxn:org.dxos.operation.crm.researchOrganization' with { type: 'dx-operation' };
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import { AiService } from '@dxos/ai';
  import { normalizeEmail, parseAddressList } from '@dxos/extractor-lib';

  const PROFILE_PROMPT = ${JSON.stringify(PROFILE_PROMPT)};

  // The \`## heading\` sections of the model's answer, skipping any text before the first and any empty one.
  const sectionsOf = (text) =>
    text
      .split(/^##\\s+/m)
      .slice(1)
      .map((chunk) => {
        const [heading, ...body] = chunk.split('\\n');
        return { heading: heading.trim(), body: body.join('\\n').trim() };
      })
      .filter((section) => section.body.length > 0);

  // A message's sender and recipients; \`to\` and \`cc\` hold address lists such as "Bob <bob@example.com>, …".
  const addressesOf = (item) => [
    item.sender?.email,
    ...[item.properties?.to, item.properties?.cc].flatMap((list) => parseAddressList(list).map((entry) => entry.email)),
  ];

  // Each organization's people when the stage last judged it.
  const researched = new Map();
  const research = Stage.map('research-organization', (message) =>
    Effect.gen(function* () {
      const people = yield* Database.query(Filter.type(Person)).run;
      const email = normalizeEmail(message.sender?.email);
      const person = people.find((person) => person.emails?.some((entry) => normalizeEmail(entry.value) === email));
      const organization = person?.organization ? yield* Database.load(person.organization) : undefined;
      if (!organization) {
        return message;
      }

      // All the mail with the organization's people, both ways.
      const members = new Set();
      for (const other of people) {
        if (other.organization && (yield* Database.load(other.organization)).id === organization.id) {
          (other.emails ?? []).forEach((entry) => members.add(normalizeEmail(entry.value)));
        }
      }
      // Judged again only when a contact saved later in the run has added to its people, and so to its mail.
      const seen = [...members].sort().join(',');
      if (researched.get(organization.id) === seen) {
        return message;
      }
      researched.set(organization.id, seen);
      const mail = messages
        .filter((item) => addressesOf(item).some((address) => members.has(normalizeEmail(address))))
        .sort((left, right) => left.created.localeCompare(right.created))
        .map((item) =>
          [
            \`FROM: \${item.sender?.name ?? ''} <\${item.sender?.email ?? ''}>\`,
            \`DATE: \${item.created}\`,
            \`SUBJECT: \${item.properties?.subject ?? ''}\`,
            '',
            Message.extractText(item).slice(0, 2000),
          ].join('\\n'),
        )
        .join('\\n\\n---\\n\\n');
      const prompt = \`\${PROFILE_PROMPT}\\n\\nORGANIZATION: \${organization.name}\\n\\n\${mail}\`;
      const { text } = yield* LanguageModel.generateText({ prompt }).pipe(
        Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)),
      );

      const { created } = yield* Operation.invoke(
        ResearchOrganization,
        { subject: Ref.make(organization), sections: sectionsOf(text) },
        { spaceId: yield* Database.spaceId },
      );
      if (created) {
        yield* Stage.created();
      }
      return message;
    }),
  );
  \`\`\`

  To check a document, open the organization: the document is among its related objects.
`;
