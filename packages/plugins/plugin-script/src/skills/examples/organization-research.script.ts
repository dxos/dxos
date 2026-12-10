//
// Copyright 2026 DXOS.org
//
/* eslint-disable @dxos/rules/operation-key-shape -- a script's operation belongs to the user, not to a package. */

import ResearchOrganization from 'dxn:org.dxos.operation.crm.researchOrganization' with { type: 'dx-operation' };
import Mailbox from 'dxn:org.dxos.type.mailbox' with { type: 'dx-type' };
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { AiService } from '@dxos/ai';
import * as Operation from '@dxos/compute/Operation';
import { Database, DXN, Filter, Ref } from '@dxos/echo';
import { Pipeline, Source } from '@dxos/pipeline';
import { InboxStage } from '@dxos/pipeline-email';
import { Message, Organization, Person } from '@dxos/types';

const OrganizationResearch = Operation.make({
  meta: { key: DXN.make('com.example.operation.organizationResearch'), name: 'Organization research' },
  // The routine binds its position Cursor as `cursor`, and the objects it reads and writes; a run outside a
  // routine has none, reads the whole feed and uses the space's.
  input: Source.Input.mapFields((fields) => ({
    ...fields,
    mailbox: Schema.optional(Ref.Ref(Mailbox)),
  })),
  output: Schema.Struct({ read: Schema.Number }),
  services: [Database.Service, AiService.AiService],
  // A deployed function's database knows only the types it declares, and the contacts stage makes these.
  types: [Organization.Organization, Person.Person],
});

export default OrganizationResearch.pipe(
  Operation.withHandler(({ cursor, ...input }) =>
    Effect.gen(function* () {
      const mailbox = input.mailbox
        ? yield* Database.load(input.mailbox)
        : (yield* Database.query(Filter.type(Mailbox)).run).at(0);
      if (mailbox === undefined) {
        return yield* Effect.die(new Error('This pipeline needs a mailbox.'));
      }
      const feed = yield* Database.load(mailbox.feed);

      // Read once without a model call: who the owner corresponds with, and each organization's mail.
      const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
      const mailOf = yield* InboxStage.correspondence(feed);
      const spaceId = yield* Database.spaceId;

      // Only the mail past this pipeline's own position. A sender's organization comes from their contact, so the
      // contacts stage goes first; the CRM's Research organization finds the document an earlier run made and
      // replaces its sections, so an organization keeps one document.
      const { read } = yield* Source.feed(
        feed,
        { name: 'organization-research', cursor, filter: Filter.type(Message.Message) },
        (messages) =>
          messages.pipe(
            InboxStage.contacts({ correspondents }),
            InboxStage.research({
              mailOf,
              save: (organization, sections) =>
                Operation.invoke(ResearchOrganization, { subject: Ref.make(organization), sections }, { spaceId }).pipe(
                  Effect.map(({ created }) => created),
                ),
            }),
            Pipeline.run({ name: 'Research documents' }),
          ),
      );

      console.log('read', read, 'new messages');
      return { read };
    }),
  ),
);
