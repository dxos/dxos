//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The CRM skill's `research` resource: how a pipeline script keeps a research document per organization with the
 * Research organization operation rather than documents of its own.
 */
export const RESEARCH = trim`
  # Research documents in a pipeline

  How a pipeline script keeps a research document for each organization it meets. Use the Research organization
  operation rather than making documents yourself: it writes the organization's Profile document (its website and
  the people the space links to it, with sections to extend) and links it with a ProfileOf relation. On a later
  run it finds that document and refreshes it, so it never makes a second one.

  - Research each organization once per run: keep a set of the organizations the stage has handled.
  - A message's organization is its sender's: the Person whose email matches, then that person's \`organization\`.
    A sender who is not a contact has none, so a newsletter or a cold pitch gets no document.
  - Count a document only when the operation returns \`created: true\`.

  A stage that does it, for a pipeline over the mailbox's messages (after a contacts stage, so a new contact's
  organization is already there):

  \`\`\`js
  import Person from 'dxn:org.dxos.type.person' with { type: 'dx-type' };
  import ResearchOrganization from 'dxn:org.dxos.operation.crm.researchOrganization' with { type: 'dx-operation' };
  import { normalizeEmail } from '@dxos/extractor-lib';

  const researched = new Set();
  const research = Stage.map('research-organization', (message) =>
    Effect.gen(function* () {
      const email = normalizeEmail(message.sender?.email);
      const people = yield* Database.query(Filter.type(Person)).run;
      const person = people.find((person) => person.emails?.some((entry) => normalizeEmail(entry.value) === email));
      const organization = person?.organization ? yield* Database.load(person.organization) : undefined;
      if (!organization || researched.has(organization.id)) {
        return message;
      }
      researched.add(organization.id);
      const { created } = yield* Operation.invoke(
        ResearchOrganization,
        { subject: Ref.make(organization) },
        { spaceId: yield* Database.spaceId },
      );
      if (created) {
        yield* Stage.created();
      }
      return message;
    }),
  );
  \`\`\`
`;
