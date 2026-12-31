//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Annotation, DXN, Ref, Type } from '@dxos/echo';
import { Channel, Message, Person, PullRequest, Repo, Task } from '@dxos/types';

import * as Facet from '../Facet.ts';

// The types the DXOS workspace declares beside those of @dxos/types: what its services hold that has no type yet.

const text = Schema.String.pipe(Schema.optional);
const number = Schema.Number.pipe(Schema.optional);
const flag = Schema.Boolean.pipe(Schema.optional);

/** A team of the organization on GitHub, or of the issue tracker. */
export class Team extends Type.makeObject<Team>(DXN.make('network.dxos.type.team', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    description: text,
    /** The tracker's short key. */
    key: text,
    private: flag,
  }).pipe(
    Schema.annotate({ title: 'Team' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--users-three--regular', hue: 'sky' }),
    Annotation.UserType.set(),
  ),
) {}

/** A body of tracked work. */
export class Project extends Type.makeObject<Project>(DXN.make('network.dxos.type.project', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    state: text,
    targetDate: text,
    url: text,
    team: Schema.optional(Ref.Ref(Team)),
    lead: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Project' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--kanban--regular', hue: 'indigo' }),
    Annotation.UserType.set(),
  ),
) {}

/** A document written beside the issues. */
export class Document extends Type.makeObject<Document>(DXN.make('network.dxos.type.document', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    url: text,
    updatedAt: text,
    project: Schema.optional(Ref.Ref(Project)),
    creator: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Document' }),
    Annotation.LabelAnnotation.set(['title']),
    Annotation.IconAnnotation.set({ icon: 'ph--file-text--regular', hue: 'indigo' }),
    Annotation.UserType.set(),
  ),
) {}

/** One version of a repository, with which all its packages are published. */
export class Release extends Type.makeObject<Release>(DXN.make('network.dxos.type.release', '0.1.0'))(
  Schema.Struct({
    tag: Schema.String,
    name: text,
    notes: text,
    publishedAt: text,
    prerelease: flag,
    url: text,
    repository: Schema.optional(Ref.Ref(Repo.Repo)),
  }).pipe(
    Schema.annotate({ title: 'Release' }),
    Annotation.LabelAnnotation.set(['name', 'tag']),
    Annotation.IconAnnotation.set({ icon: 'ph--tag--regular', hue: 'green' }),
    Annotation.UserType.set(),
  ),
) {}

/** A workflow of GitHub Actions. */
export class Workflow extends Type.makeObject<Workflow>(DXN.make('network.dxos.type.workflow', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    path: text,
    state: text,
    repository: Schema.optional(Ref.Ref(Repo.Repo)),
  }).pipe(
    Schema.annotate({ title: 'Workflow' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--flow-arrow--regular', hue: 'green' }),
    Annotation.UserType.set(),
  ),
) {}

/** One run of a workflow. */
export class WorkflowRun extends Type.makeObject<WorkflowRun>(DXN.make('network.dxos.type.workflowRun', '0.1.0'))(
  Schema.Struct({
    title: Schema.String,
    event: text,
    status: text,
    conclusion: text,
    /** The commit it ran on, by its hash: no table holds commits. */
    commit: text,
    branch: text,
    attempt: number,
    startedAt: text,
    url: text,
    workflow: Schema.optional(Ref.Ref(Workflow)),
    pullRequest: Schema.optional(Ref.Ref(PullRequest.PullRequest)),
    startedBy: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Workflow run' }),
    Annotation.LabelAnnotation.set(['title']),
    Annotation.IconAnnotation.set({ icon: 'ph--play-circle--regular', hue: 'green' }),
    Annotation.UserType.set(),
  ),
) {}

/** A package on npm. */
export class Package extends Type.makeObject<Package>(DXN.make('network.dxos.type.package', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    description: text,
    latest: text,
    repository: Schema.optional(Ref.Ref(Repo.Repo)),
  }).pipe(
    Schema.annotate({ title: 'Package' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--package--regular', hue: 'red' }),
    Annotation.UserType.set(),
  ),
) {}

/** One published version of a package. */
export class PackageVersion extends Type.makeObject<PackageVersion>(
  DXN.make('network.dxos.type.packageVersion', '0.1.0'),
)(
  Schema.Struct({
    /** The name of the package with the version. */
    name: Schema.String,
    version: Schema.String,
    publishedAt: text,
    distTags: text,
    package: Ref.Ref(Package),
    /** Absent for a version that no release was made of, such as a nightly one. */
    release: Schema.optional(Ref.Ref(Release)),
  }).pipe(
    Schema.annotate({ title: 'Package version' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--cube--regular', hue: 'red' }),
    Annotation.UserType.set(),
  ),
) {}

/** A thread of a channel; the one of @dxos/types needs a feed of its own and has no name for a card. */
export class Thread extends Type.makeObject<Thread>(DXN.make('network.dxos.type.thread', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    messageCount: number,
    createdAt: text,
    channel: Schema.optional(Ref.Ref(Channel.Channel)),
    owner: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Thread' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--chats--regular', hue: 'pink' }),
    Annotation.UserType.set(),
  ),
) {}

/** What an account may use. */
export class Plan extends Type.makeObject<Plan>(DXN.make('network.dxos.type.plan', '0.1.0'))(
  Schema.Struct({ name: Schema.String, limits: text, createdAt: text }).pipe(
    Schema.annotate({ title: 'Plan' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--stack--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** An invitation to make an account, called by a hash since the code itself can be redeemed. */
export class InvitationCode extends Type.makeObject<InvitationCode>(
  DXN.make('network.dxos.type.invitationCode', '0.1.0'),
)(
  Schema.Struct({
    name: Schema.String,
    createdAt: text,
    redeemedAt: text,
    revokedAt: text,
    maxRedemptions: number,
    redemptionCount: number,
    redeemedBy: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Invitation code' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--ticket--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** Someone who asked for an account. */
export class WaitlistEntry extends Type.makeObject<WaitlistEntry>(DXN.make('network.dxos.type.waitlistEntry', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    status: text,
    createdAt: text,
    person: Schema.optional(Ref.Ref(Person.Person)),
  }).pipe(
    Schema.annotate({ title: 'Waitlist entry' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--hourglass--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** A kind of event the application sends. */
export class EventDefinition extends Type.makeObject<EventDefinition>(
  DXN.make('network.dxos.type.eventDefinition', '0.1.0'),
)(
  Schema.Struct({ name: Schema.String, description: text, createdAt: text, lastSeenAt: text }).pipe(
    Schema.annotate({ title: 'Event' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--pulse--regular', hue: 'orange' }),
    Annotation.UserType.set(),
  ),
) {}

/** A page of insights. */
export class Dashboard extends Type.makeObject<Dashboard>(DXN.make('network.dxos.type.dashboard', '0.1.0'))(
  Schema.Struct({ name: Schema.String, description: text, pinned: flag, createdAt: text }).pipe(
    Schema.annotate({ title: 'Dashboard' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--squares-four--regular', hue: 'orange' }),
    Annotation.UserType.set(),
  ),
) {}

/** A saved question about the events. */
export class Insight extends Type.makeObject<Insight>(DXN.make('network.dxos.type.insight', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    description: text,
    updatedAt: text,
    dashboard: Schema.optional(Ref.Ref(Dashboard)),
  }).pipe(
    Schema.annotate({ title: 'Insight' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--chart-line--regular', hue: 'orange' }),
    Annotation.UserType.set(),
  ),
) {}

/** What a user sent from the feedback form of the application. It holds none of what they wrote. */
export class Feedback extends Type.makeObject<Feedback>(DXN.make('network.dxos.type.feedback', '0.1.0'))(
  Schema.Struct({
    name: Schema.String,
    /** Which way it came. */
    channel: text,
    status: text,
    sentAt: text,
    url: text,
    sender: Schema.optional(Ref.Ref(Person.Person)),
    /** The issue the feedback was filed as. */
    issue: Schema.optional(Ref.Ref(Task.Task)),
  }).pipe(
    Schema.annotate({ title: 'Feedback' }),
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--megaphone--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/** Who opened a pull request. */
export class AuthoredBy extends Type.makeRelation<AuthoredBy>(DXN.make('network.dxos.relation.authoredBy', '0.1.0'))({
  source: PullRequest.PullRequest,
  target: Person.Person,
})(Schema.Struct({}).pipe(Schema.annotate({ title: 'Authored by' }))) {}

/** Who opened an issue, which need not be who it is assigned to. */
export class OpenedBy extends Type.makeRelation<OpenedBy>(DXN.make('network.dxos.relation.openedBy', '0.1.0'))({
  source: Task.Task,
  target: Person.Person,
})(Schema.Struct({}).pipe(Schema.annotate({ title: 'Opened by' }))) {}

/** The pull request attached to an issue. */
export class ImplementedBy extends Type.makeRelation<ImplementedBy>(
  DXN.make('network.dxos.relation.implementedBy', '0.1.0'),
)({
  source: Task.Task,
  target: PullRequest.PullRequest,
})(Schema.Struct({}).pipe(Schema.annotate({ title: 'Implemented by' }))) {}

//
// Facets.
//

/** A person's place on the waitlist of the hub. */
export const HubWaitlist = Facet.make({
  id: 'network.dxos.hub.waitlist',
  label: 'Hub waitlist',
  of: Person.Person,
  fields: {
    status: text,
    createdAt: text,
  },
});

/** A person's account at the hub, which holds the personal data of a user. */
export const HubAccount = Facet.make({
  id: 'network.dxos.hub.account',
  label: 'Hub account',
  of: Person.Person,
  fields: {
    email: text,
    emailVerified: flag,
    plan: text,
    status: text,
    createdAt: text,
    invitationsRemaining: number,
  },
});

/** A person's account on GitHub. */
export const GithubAccount = Facet.make({
  id: 'com.github.account',
  label: 'GitHub account',
  of: Person.Person,
  fields: { login: Schema.String, name: text, createdAt: text },
});

/** A person's seat in the Linear workspace. */
export const LinearUser = Facet.make({
  id: 'app.linear.user',
  label: 'Linear user',
  of: Person.Person,
  fields: { displayName: Schema.String, admin: flag, active: flag, createdAt: text },
});

/** A person as the Discord server knows them. */
export const DiscordUser = Facet.make({
  id: 'com.discord.user',
  label: 'Discord user',
  of: Person.Person,
  fields: { handle: Schema.String, displayName: text },
});

/** What a person did in the application: counts and times, and neither a place nor a network address. */
export const PosthogPerson = Facet.make({
  id: 'com.posthog.person',
  label: 'PostHog person',
  of: Person.Person,
  fields: { events: Schema.Number, firstSeen: text, lastSeen: text },
});

/** What npm holds of a release. */
export const NpmRelease = Facet.make({
  id: 'com.npmjs.release',
  label: 'npm release',
  of: Release,
  fields: { version: Schema.String, packages: Schema.Number, distTags: text },
});

/** Every facet of the DXOS workspace. */
export const FACETS: readonly Facet.Any[] = [
  HubAccount,
  HubWaitlist,
  GithubAccount,
  LinearUser,
  DiscordUser,
  PosthogPerson,
  NpmRelease,
];

/** Every type of the DXOS workspace, and its two relations. */
export const TYPES: readonly Type.AnyEntity[] = [
  Person.Person,
  Team,
  Repo.Repo,
  PullRequest.PullRequest,
  Task.Task,
  Project,
  Document,
  Release,
  Package,
  PackageVersion,
  Workflow,
  WorkflowRun,
  Channel.Channel,
  Thread,
  Message.Message,
  Plan,
  InvitationCode,
  WaitlistEntry,
  EventDefinition,
  Insight,
  Dashboard,
  Feedback,
  AuthoredBy,
  OpenedBy,
  ImplementedBy,
];
