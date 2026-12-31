//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Ref } from '@dxos/echo';
import { Channel, Message, Person, PullRequest, Repo, Task } from '@dxos/types';

import * as Gateway from '../Gateway.ts';
import { type Mount } from '../mapping.ts';
import { type ServiceCalls, defineCalls } from '../workspace.ts';
import { DISCORD_MOUNT, GITHUB_MOUNT, HUB_ACCOUNTS, HUB_MOUNT, LINEAR_MOUNT } from './mounts.ts';
import { HubAccount, InvitationCode, Team, Thread, WorkflowRun } from './types.ts';

/** The five services, by mount. PostHog is called to read alone, so it has no operations. */
export const SERVICES = {
  hub: { hue: 'amber', calls: defineCalls('hub', 'Hub') },
  github: { hue: 'violet', calls: defineCalls('github', 'GitHub') },
  linear: { hue: 'indigo', calls: defineCalls('linear', 'Linear') },
  discord: { hue: 'pink', calls: defineCalls('discord', 'Discord') },
  posthog: { hue: 'orange', calls: defineCalls('posthog', 'PostHog') },
} as const;

const person = Ref.Ref(Person.Person);
const repo = Ref.Ref(Repo.Repo);
const team = Ref.Ref(Team);
const issue = Ref.Ref(Task.Task);
const pullRequest = Ref.Ref(PullRequest.PullRequest);
const run = Ref.Ref(WorkflowRun);
const channel = Ref.Ref(Channel.Channel);

const service = (mount: Mount, calls: ServiceCalls, methods: readonly Omit<Gateway.Method, 'effect'>[]) =>
  Gateway.define({
    namespace: 'network.dxos.operation',
    mount,
    calls,
    methods: methods.map((method) => ({ ...method, effect: 'write' })),
  });

/** What may be asked of the services. Each changes something, so each is checked and none is ever sent. */
export const OPERATIONS: readonly Gateway.ServiceOperation[] = [
  ...service(HUB_MOUNT, SERVICES.hub.calls, [
    {
      name: 'suspendAccount',
      description: 'Stops an account from being used.',
      argument: 'accounts',
      resources: HUB_ACCOUNTS,
      input: { accounts: Schema.String, person },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: HubAccount,
    },
    {
      name: 'setPlan',
      description: 'Changes the plan of an account.',
      argument: 'accounts',
      resources: HUB_ACCOUNTS,
      input: { accounts: Schema.String, person, plan: Schema.String },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: HubAccount,
    },
    {
      name: 'issueInvitation',
      description: 'Makes another invitation like this one.',
      argument: 'codes',
      resources: 'hub:codes',
      input: { codes: Schema.String, invitation: Ref.Ref(InvitationCode), maxRedemptions: Schema.Number },
      about: { argument: 'invitation', of: InvitationCode },
      gives: InvitationCode,
    },
  ]),
  ...service(GITHUB_MOUNT, SERVICES.github.calls, [
    {
      name: 'mergePullRequest',
      description: 'Merges a pull request.',
      argument: 'repo',
      resources: 'github:repos:',
      input: { repo, pullRequest },
      about: { argument: 'pullRequest', of: PullRequest.PullRequest },
      gives: PullRequest.PullRequest,
    },
    {
      name: 'requestReview',
      description: 'Asks a person to review a pull request.',
      argument: 'repo',
      resources: 'github:repos:',
      input: { repo, pullRequest, reviewer: person },
      about: { argument: 'pullRequest', of: PullRequest.PullRequest },
      gives: PullRequest.PullRequest,
    },
    {
      name: 'commentOnIssue',
      description: 'Comments on an issue.',
      argument: 'repo',
      resources: 'github:repos:',
      input: { repo, issue, text: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
    {
      name: 'rerunWorkflow',
      description: 'Runs a workflow again.',
      argument: 'repo',
      resources: 'github:repos:',
      input: { repo, run },
      about: { argument: 'run', of: WorkflowRun },
      gives: WorkflowRun,
    },
    {
      name: 'cancelWorkflowRun',
      description: 'Stops a run.',
      argument: 'repo',
      resources: 'github:repos:',
      input: { repo, run },
      about: { argument: 'run', of: WorkflowRun },
      gives: WorkflowRun,
    },
  ]),
  ...service(LINEAR_MOUNT, SERVICES.linear.calls, [
    {
      name: 'updateIssue',
      description: 'Changes an issue.',
      argument: 'team',
      resources: 'linear:team:',
      input: { team, issue, status: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
    {
      name: 'assignIssue',
      description: 'Gives an issue to a person.',
      argument: 'team',
      resources: 'linear:team:',
      input: { team, issue, assignee: person },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
    {
      name: 'commentOnIssue',
      description: 'Comments on an issue.',
      argument: 'team',
      resources: 'linear:team:',
      input: { team, issue, text: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
  ]),
  ...service(DISCORD_MOUNT, SERVICES.discord.calls, [
    {
      name: 'postMessage',
      description: 'Says something in a channel.',
      argument: 'channel',
      resources: 'discord:channels:',
      input: { channel, text: Schema.String },
      about: { argument: 'channel', of: Channel.Channel },
      gives: Message.Message,
      returns: 'message',
    },
    {
      name: 'replyInThread',
      description: 'Says something in a thread.',
      argument: 'channel',
      resources: 'discord:channels:',
      input: { channel, thread: Ref.Ref(Thread), text: Schema.String },
      about: { argument: 'thread', of: Thread },
      gives: Message.Message,
      returns: 'message',
    },
  ]),
];
