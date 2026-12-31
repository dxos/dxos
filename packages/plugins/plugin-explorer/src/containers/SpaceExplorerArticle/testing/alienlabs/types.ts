//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Ref, Type } from '@dxos/echo';
import { Organization, Person, PullRequest } from '@dxos/types';

import * as Facet from '../Facet.ts';

// The types the company ontology declares beside those of @dxos/types. The label, icon and user-type annotations
// are the story's: the explorer lists a type and titles its cards by them.

/** A team of the company (directory), or of its issue tracker (linear). */
export class Team extends Type.makeObject<Team>(DXN.make('io.alienlabs.type.team', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    description: Schema.String.pipe(Schema.optional),
    /** The tracker's short key, such as `ENG`. */
    key: Schema.String.pipe(Schema.optional),
    private: Schema.Boolean.pipe(Schema.optional),
  }).pipe(
    Schema.annotate({ title: 'Team' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--users-three--regular', hue: 'sky' }),
    Annotation.UserType.set(),
  ),
) {}

/** A body of tracked work, which may be for one customer. */
export class Project extends Type.makeObject<Project>(DXN.make('io.alienlabs.type.project', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    state: Schema.String,
    targetDate: Schema.String.pipe(Schema.optional),
    /** The domain of the customer the project is for. */
    customerDomain: Schema.String.pipe(Schema.optional),
    team: Ref.Ref(Team),
    lead: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Project' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--kanban--regular', hue: 'indigo' }),
    Annotation.UserType.set(),
  ),
) {}

/** A sales pipeline. */
export class Pipeline extends Type.makeObject<Pipeline>(DXN.make('io.alienlabs.type.pipeline', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    slug: Schema.String,
  }).pipe(
    Schema.annotate({ title: 'Pipeline' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--funnel--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A person at a customer. */
export class Contact extends Type.makeObject<Contact>(DXN.make('io.alienlabs.type.contact', '0.1.0'))(
  Schema.Struct({
    fullName: Schema.String,
    email: Schema.String,
    jobTitle: Schema.String,
    organization: Ref.Ref(Organization.Organization),
  }).pipe(
    Schema.annotate({ title: 'Contact' }),
    Annotation.LabelAnnotation.set(['fullName']),
    Annotation.IconAnnotation.set({ icon: 'ph--address-book--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A sale in progress; `amount` is annual contract value in whole US dollars. */
export class Deal extends Type.makeObject<Deal>(DXN.make('io.alienlabs.type.deal', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    stage: Schema.String,
    amount: Schema.Number,
    closeDate: Schema.String,
    organization: Ref.Ref(Organization.Organization),
    pipeline: Ref.Ref(Pipeline),
    owner: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Deal' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--handshake--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** A note a seller wrote on a deal. */
export class Note extends Type.makeObject<Note>(DXN.make('io.alienlabs.type.note', '0.1.0'))(
  Schema.Struct({
    body: Schema.String,
    createdAt: Schema.String,
    deal: Ref.Ref(Deal),
    pipeline: Ref.Ref(Pipeline),
    author: Ref.Ref(Person.Person),
  }).pipe(
    Schema.annotate({ title: 'Note' }),
    Annotation.LabelAnnotation.set(['body']),
    Annotation.IconAnnotation.set({ icon: 'ph--note-pencil--regular', hue: 'purple' }),
    Annotation.UserType.set(),
  ),
) {}

/** Who opened a pull request; a relation, since the type itself holds the author's login as text. */
export class AuthoredBy extends Type.makeRelation<AuthoredBy>(DXN.make('io.alienlabs.relation.authoredBy', '0.1.0'))({
  source: PullRequest.PullRequest,
  target: Person.Person,
})(Schema.Struct({}).pipe(Schema.annotate({ title: 'Authored by' }))) {}

//
// Facets: what a system knows of an object whose type another system owns.
//

/** What a person is paid, which the directory keeps on the person's own row. */
export const Compensation = Facet.make({
  id: 'io.alienlabs.facet.compensation',
  label: 'Compensation',
  of: Person.Person,
  fields: { band: Schema.String, baseSalary: Schema.Number, currency: Schema.String, equity: Schema.Number },
});

/** A person's account on GitHub. */
export const GithubAccount = Facet.make({
  id: 'io.alienlabs.facet.githubAccount',
  label: 'GitHub account',
  of: Person.Person,
  fields: { login: Schema.String, name: Schema.String, avatarUrl: Schema.String },
});

/** A person's profile in the Slack workspace. */
export const SlackProfile = Facet.make({
  id: 'io.alienlabs.facet.slackProfile',
  label: 'Slack profile',
  of: Person.Person,
  fields: { handle: Schema.String, title: Schema.String, timezone: Schema.String },
});

/** A person's seat in the Linear workspace. */
export const LinearUser = Facet.make({
  id: 'io.alienlabs.facet.linearUser',
  label: 'Linear user',
  of: Person.Person,
  fields: { displayName: Schema.String, admin: Schema.Boolean },
});

/** A person's seat in the CRM. */
export const CrmUser = Facet.make({
  id: 'io.alienlabs.facet.crmUser',
  label: 'CRM user',
  of: Person.Person,
  fields: { name: Schema.String, role: Schema.String },
});

/** What a colleague wrote about a person in the graph itself; no system holds it. */
export const PersonRemarks = Facet.make({
  id: 'io.alienlabs.facet.remarks',
  label: 'Remarks',
  of: Person.Person,
  fields: { text: Schema.String, tags: Schema.Array(Schema.String) },
});

/** What a colleague wrote about a company in the graph itself; no system holds it. */
export const AccountRemarks = Facet.make({
  id: 'io.alienlabs.facet.accountRemarks',
  label: 'Account remarks',
  of: Organization.Organization,
  fields: { text: Schema.String, tags: Schema.Array(Schema.String) },
});

/** Every facet of the company ontology. */
export const FACETS: readonly Facet.Any[] = [
  Compensation,
  GithubAccount,
  SlackProfile,
  LinearUser,
  CrmUser,
  PersonRemarks,
  AccountRemarks,
];

/** When an object was last looked over by a person; an instance annotation that is no facet. */
export const ReviewedAnnotation = Annotation.make({
  id: 'io.alienlabs.annotation.reviewed',
  schema: Schema.String,
});
