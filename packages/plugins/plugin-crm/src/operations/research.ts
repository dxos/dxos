//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj, Query, Ref, Relation } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { Text } from '@dxos/schema';
import { type Organization, type Person, ProfileOf } from '@dxos/types';

/** One profile document section; empty bodies render as a heading the user/agent fills in. */
export type ProfileSection = {
  readonly heading: string;
  readonly body?: string;
};

export type ProfileContent = {
  readonly title: string;
  readonly summary: string;
  readonly sections: ReadonlyArray<ProfileSection>;
};

/**
 * Finds the existing ProfileOf relation whose target is the given subject. Scoped to the subject
 * by the query rather than filtered in memory, so the cost does not grow with the space's total
 * profile count (ProcessMailbox calls this once per new contact).
 */
export const findProfileRelation = (subject: Obj.Unknown) =>
  Effect.gen(function* () {
    const relations = yield* Database.query(Query.select(Filter.id(subject.id)).targetOf(ProfileOf.ProfileOf)).run;
    return relations.at(0);
  });

/** Researched text for one `##` section of a profile; the `Overview` section's text is also the relation's summary. */
export type ProfileSectionText = {
  readonly heading: string;
  readonly body: string;
};

const OVERVIEW = 'Overview';

/**
 * Creates the profile document + ProfileOf relation for a subject, or refreshes the relation's
 * `lastResearchedAt` when a profile already exists. The document is parented to its subject so it
 * shares the subject's lifetime (cascade delete).
 *
 * `sections` is researched text written into the document, on creation or on a later run: each
 * replaces the body of its section and leaves the others as the user left them. Without it an
 * existing document is not touched.
 */
export const upsertProfile = (
  subject: Person.Person | Organization.Organization,
  content: ProfileContent,
  sections: ReadonlyArray<ProfileSectionText> = [],
) =>
  Effect.gen(function* () {
    const overview = latestSections(sections).find((section) => sameHeading(section.heading, OVERVIEW))?.body;
    const existing = yield* findProfileRelation(subject);
    if (existing) {
      const source = Relation.getSource(existing);
      invariant(Obj.instanceOf(Markdown.Document, source), 'ProfileOf source must be a markdown document.');
      if (sections.length > 0) {
        const text = yield* Database.load(source.content);
        MarkdownContent.writeMarkdown(
          source,
          text,
          applyProfileSections(MarkdownContent.readMarkdown(source, text), sections),
        );
      }
      Relation.update(existing, (existing) => {
        existing.lastResearchedAt = new Date().toISOString();
        if (overview !== undefined) {
          existing.summary = overview;
        }
      });
      return { profile: Ref.make(source), created: false };
    }

    const profile = Obj.make(Markdown.Document, {
      name: content.title,
      content: Ref.make(Text.make({ content: applyProfileSections(renderProfile(content), sections) })),
      [Obj.Parent]: subject,
    });
    yield* Database.add(profile);
    yield* Database.add(
      ProfileOf.make({
        [Relation.Source]: profile,
        [Relation.Target]: subject,
        sources: [],
        lastResearchedAt: new Date().toISOString(),
        summary: overview ?? content.summary,
      }),
    );

    return { profile: Ref.make(profile), created: true };
  });

const sameHeading = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

/** One section per heading, the last given winning, so the document and the relation's summary agree. */
const latestSections = (sections: ReadonlyArray<ProfileSectionText>): ProfileSectionText[] =>
  sections.filter(
    (section, index) => !sections.slice(index + 1).some((later) => sameHeading(later.heading, section.heading)),
  );

/** A fence line: up to three spaces, then three or more backticks or tildes, then the info string (opening only). */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/** The section researched text goes before when the profile lacks it, so it sits above the sections the user fills. */
const INSERT_BEFORE = 'Key Links';

/**
 * Writes researched text into a profile's markdown: each section's body replaces the body under its `##` heading, and a
 * section the profile lacks is added before `Key Links` (or at the end). Everything else is kept as it was.
 */
export const applyProfileSections = (markdown: string, sections: ReadonlyArray<ProfileSectionText>): string => {
  if (sections.length === 0) {
    return markdown;
  }
  const head: string[] = [];
  const blocks: { heading: string; lines: string[] }[] = [];
  // A `## ` line inside a fenced block (an example in the user's notes) is text, not a section.
  // The open fence's marker: only a run of the same character, at least as long and with nothing after it, closes it.
  let open: string | undefined;
  for (const line of markdown.split('\n')) {
    const fence = FENCE.exec(line);
    const inFence = open !== undefined || fence !== null;
    if (fence && open === undefined) {
      open = fence[1];
    } else if (fence && fence[1][0] === open?.[0] && fence[1].length >= open.length && fence[2].trim() === '') {
      open = undefined;
    }
    const heading = inFence ? null : /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      blocks.push({ heading: heading[1], lines: [] });
    } else {
      (blocks.at(-1)?.lines ?? head).push(line);
    }
  }
  for (const section of latestSections(sections)) {
    const lines = ['', section.body.trim(), ''];
    const block = blocks.find((block) => sameHeading(block.heading, section.heading));
    if (block) {
      block.lines = lines;
    } else {
      const index = blocks.findIndex((block) => sameHeading(block.heading, INSERT_BEFORE));
      blocks.splice(index < 0 ? blocks.length : index, 0, { heading: section.heading.trim(), lines });
    }
  }
  return [...head, ...blocks.flatMap((block) => [`## ${block.heading}`, ...block.lines])].join('\n');
};

/** Renders the profile document body from the deterministic section template. */
export const renderProfile = ({ title, summary, sections }: ProfileContent): string =>
  [
    `# ${title}`,
    '',
    '## Overview',
    '',
    summary,
    ...sections.flatMap((section) => ['', `## ${section.heading}`, ...(section.body ? ['', section.body] : [])]),
    '',
  ].join('\n');

/** Best available display name for a person, falling back through the label fields to an email. */
export const personDisplayName = (person: Person.Person): string =>
  person.preferredName ?? person.fullName ?? person.nickname ?? person.emails?.[0]?.value ?? 'Unknown person';

/** Builds a person's profile content, seeded from the fields already known to ECHO. */
export const personProfileContent = (
  person: Person.Person,
  organization?: Organization.Organization,
): ProfileContent => {
  const name = personDisplayName(person);
  const role = [person.jobTitle, organization?.name ?? undefined].filter(Boolean).join(' at ');
  const details = [
    ...(person.emails ?? []).map((email) => `- Email: ${email.value}`),
    ...(person.phoneNumbers ?? []).map((phone) => `- Phone: ${phone.value}`),
    ...(person.jobTitle ? [`- Job title: ${person.jobTitle}`] : []),
  ];
  const links = (person.urls ?? []).map((url) => `- ${url.value}`);
  return {
    title: name,
    summary: role.length > 0 ? `${name} — ${role}.` : `${name}.`,
    sections: [
      { heading: 'Details', body: details.length > 0 ? details.join('\n') : undefined },
      { heading: 'Organization', body: organization ? organizationLine(organization) : undefined },
      { heading: 'Key Links', body: links.length > 0 ? links.join('\n') : undefined },
      { heading: 'Notes' },
      { heading: 'Sources' },
    ],
  };
};

/** Builds an organization's profile content, listing the people the space already links to it. */
export const organizationProfileContent = (
  organization: Organization.Organization,
  people: ReadonlyArray<Person.Person>,
): ProfileContent => {
  const name = organization.name ?? organization.website ?? 'Unknown organization';
  return {
    title: name,
    summary: organization.description ?? `${name}.`,
    sections: [
      { heading: 'Details', body: organization.website ? `- Website: ${organization.website}` : undefined },
      {
        heading: 'People',
        body: people.length > 0 ? people.map((person) => `- ${personDisplayName(person)}`).join('\n') : undefined,
      },
      { heading: 'Key Links' },
      { heading: 'Notes' },
      { heading: 'Sources' },
    ],
  };
};

const organizationLine = (organization: Organization.Organization): string =>
  [organization.name, organization.website ? `(${organization.website})` : undefined].filter(Boolean).join(' ');
