//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import { test } from 'vitest';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import * as Operation from '@dxos/compute/Operation';
import { Database, Filter, Obj, Ref, Relation } from '@dxos/echo';
import { TestHelpers } from '@dxos/effect/testing';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { Text } from '@dxos/schema';
import { Organization, Person, ProfileOf } from '@dxos/types';

import { CrmOperationHandlerSet } from '#operations';
import { CrmOperation } from '#types';

import { applyProfileSections } from './research.ts';

const TestLayer = AssistantTestLayer({
  operationHandlers: CrmOperationHandlerSet,
  types: [Person.Person, Organization.Organization, Markdown.Document, Text.Text, ProfileOf.ProfileOf],
  disableLlmMemoization: true,
});

describe('Research operations', () => {
  test('applyProfileSections ignores a heading inside a fence, even one holding a shorter or different fence', ({
    expect,
  }) => {
    const notes = ['## Notes', '', '~~~', '```', '## Risks', '~~~', 'After the example.'].join('\n');
    const result = applyProfileSections(`# Lumenlabs\n\n${notes}`, [{ heading: 'Risks', body: 'A late quote.' }]);
    expect(result).toBe(`# Lumenlabs\n\n${notes}\n## Risks\n\nA late quote.\n`);
  });

  it.effect(
    'ResearchPerson scaffolds a profile document linked via ProfileOf',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        const organization = db.add(
          Obj.make(Organization.Organization, {
            name: 'Ventura Advisors',
            website: 'https://ventura-advisors.example',
          }),
        );
        const person = db.add(
          Obj.make(Person.Person, {
            fullName: 'Priya Adebayo',
            jobTitle: 'Partner',
            emails: [{ value: 'padebayo@ventura-advisors.example' }],
            organization: Ref.make(organization),
          }),
        );
        yield* Effect.promise(() => db.flush());

        const { profile, created } = yield* Operation.invoke(CrmOperation.ResearchPerson, {
          subject: Ref.make(person),
        });
        expect(created).toBe(true);

        const document = yield* Database.load(profile);
        expect(document.name).toBe('Priya Adebayo');
        expect(Obj.getParent(document)?.id).toBe(person.id);
        const text = yield* Database.load(document.content);
        expect(text.content).toContain('## Overview');
        expect(text.content).toContain('Priya Adebayo — Partner at Ventura Advisors.');
        expect(text.content).toContain('- Email: padebayo@ventura-advisors.example');
        expect(text.content).toContain('Ventura Advisors (https://ventura-advisors.example)');
        expect(text.content).toContain('## Sources');

        const relations = yield* Database.query(Filter.type(ProfileOf.ProfileOf)).run;
        const relation = relations.find((candidate) => Relation.getTarget(candidate)?.id === person.id);
        expect(relation).toBeDefined();
        expect(relation && Relation.getSource(relation)?.id).toBe(document.id);
        expect(relation?.lastResearchedAt).toBeDefined();
        expect(relation?.summary).toBe('Priya Adebayo — Partner at Ventura Advisors.');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'ResearchPerson is idempotent: a re-run refreshes the relation without a second document',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        const person = db.add(Obj.make(Person.Person, { fullName: 'Riley Nakamura' }));
        yield* Effect.promise(() => db.flush());

        const first = yield* Operation.invoke(CrmOperation.ResearchPerson, { subject: Ref.make(person) });
        const second = yield* Operation.invoke(CrmOperation.ResearchPerson, { subject: Ref.make(person) });
        expect(first.created).toBe(true);
        expect(second.created).toBe(false);
        expect(second.profile.uri.toString()).toBe(first.profile.uri.toString());

        const relations = yield* Database.query(Filter.type(ProfileOf.ProfileOf)).run;
        expect(relations.filter((candidate) => Relation.getTarget(candidate)?.id === person.id)).toHaveLength(1);
        const documents = yield* Database.query(Filter.type(Markdown.Document)).run;
        expect(documents).toHaveLength(1);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'ResearchOrganization scaffolds a profile listing known people',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        const organization = db.add(
          Obj.make(Organization.Organization, {
            name: 'Silverline Partners',
            website: 'https://silverline-partners.example',
          }),
        );
        db.add(Obj.make(Person.Person, { fullName: 'Saskia Volkov', organization: Ref.make(organization) }));
        db.add(Obj.make(Person.Person, { fullName: 'Francesco Bruno', organization: Ref.make(organization) }));
        db.add(Obj.make(Person.Person, { fullName: 'Unaffiliated Person' }));
        yield* Effect.promise(() => db.flush());

        const { profile, created } = yield* Operation.invoke(CrmOperation.ResearchOrganization, {
          subject: Ref.make(organization),
        });
        expect(created).toBe(true);

        const document = yield* Database.load(profile);
        expect(document.name).toBe('Silverline Partners');
        const text = yield* Database.load(document.content);
        expect(text.content).toContain('- Website: https://silverline-partners.example');
        expect(text.content).toContain('- Saskia Volkov');
        expect(text.content).toContain('- Francesco Bruno');
        expect(text.content).not.toContain('Unaffiliated Person');

        // Re-run refreshes provenance in place: same document, no second relation, and a newer
        // `lastResearchedAt` (the refresh path also re-runs the organization's people query).
        const relations = yield* Database.query(Filter.type(ProfileOf.ProfileOf)).run;
        const before = relations[0]?.lastResearchedAt;
        // A real timer, not `Effect.sleep`: `it.effect` runs on the TestClock, which never advances
        // on its own, while `lastResearchedAt` is stamped from the wall clock.
        yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 2)));
        const rerun = yield* Operation.invoke(CrmOperation.ResearchOrganization, {
          subject: Ref.make(organization),
        });
        expect(rerun.created).toBe(false);
        expect(rerun.profile.uri.toString()).toBe(profile.uri.toString());
        const after = yield* Database.query(Filter.type(ProfileOf.ProfileOf)).run;
        expect(after).toHaveLength(1);
        expect(Date.parse(after[0].lastResearchedAt)).toBeGreaterThan(Date.parse(before!));
        expect((yield* Database.query(Filter.type(Markdown.Document)).run).length).toBe(1);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
  it.effect(
    'ResearchOrganization writes researched sections, on creation and on a re-run',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { db } = yield* Database.Service;
        const organization = db.add(Obj.make(Organization.Organization, { name: 'Lumenlabs' }));
        yield* Effect.promise(() => db.flush());

        const { profile } = yield* Operation.invoke(CrmOperation.ResearchOrganization, {
          subject: Ref.make(organization),
          sections: [
            // Given twice, the last one is written to the document and to the relation's summary.
            { heading: 'Overview', body: 'Lumenlabs sells lamps.' },
            { heading: 'Overview', body: 'Lumenlabs builds lighting.' },
            { heading: 'Open items', body: '- A quote by Friday.' },
          ],
        });
        const document = yield* Database.load(profile);
        const text = yield* Database.load(document.content);
        expect(text.content).toContain('## Overview\n\nLumenlabs builds lighting.');
        expect(text.content).not.toContain('Lumenlabs sells lamps.');
        // A section the skeleton lacks goes above the ones the user fills in.
        expect(text.content.indexOf('## Open items')).toBeLessThan(text.content.indexOf('## Key Links'));

        // A re-run replaces only the sections it names; the user's notes stay, a heading in a code block among them.
        const example = '```\n## Open items\nKeep this example.\n```';
        Obj.update(text, (text) => {
          text.content = text.content.replace('## Notes\n', `## Notes\n\nMet at the fair.\n\n${example}\n`);
        });
        yield* Operation.invoke(CrmOperation.ResearchOrganization, {
          subject: Ref.make(organization),
          sections: [{ heading: 'Open items', body: 'None.' }],
        });
        expect(text.content).toContain('## Open items\n\nNone.');
        expect(text.content).not.toContain('A quote by Friday.');
        expect(text.content).toContain('Lumenlabs builds lighting.');
        expect(text.content).toContain('Met at the fair.');
        expect(text.content).toContain(example);
        const [relation] = yield* Database.query(Filter.type(ProfileOf.ProfileOf)).run;
        expect(relation.summary).toBe('Lumenlabs builds lighting.');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
