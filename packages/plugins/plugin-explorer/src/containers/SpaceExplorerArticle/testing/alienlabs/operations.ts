//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import { Ref } from '@dxos/echo';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import * as Gateway from '../Gateway.ts';
import { type Mount } from '../mapping.ts';
import { type ServiceCalls, defineCalls } from '../workspace.ts';
import { CRM_MOUNT, DIRECTORY_MOUNT, GITHUB_MOUNT, LINEAR_MOUNT, SLACK_MOUNT } from './mounts.ts';
import { Compensation, Deal, Pipeline, Team } from './types.ts';

/** The five services, by mount. */
export const SERVICES = {
  directory: { hue: 'amber', calls: defineCalls('directory', 'Directory') },
  github: { hue: 'violet', calls: defineCalls('github', 'GitHub') },
  linear: { hue: 'indigo', calls: defineCalls('linear', 'Linear') },
  slack: { hue: 'pink', calls: defineCalls('slack', 'Slack') },
  crm: { hue: 'cyan', calls: defineCalls('crm', 'CRM') },
} as const;

const person = Ref.Ref(Person.Person);
const repo = Ref.Ref(Repo.Repo);
const team = Ref.Ref(Team);
const issue = Ref.Ref(Task.Task);
const channel = Ref.Ref(Channel.Channel);
const pipeline = Ref.Ref(Pipeline);
const deal = Ref.Ref(Deal);

const service = (mount: Mount, calls: ServiceCalls, methods: readonly Gateway.Method[]) =>
  Gateway.define({ namespace: 'io.alienlabs.operation', mount, calls, methods });

/** What each service lets be asked of it. */
export const OPERATIONS: readonly Gateway.ServiceOperation[] = [
  ...service(DIRECTORY_MOUNT, SERVICES.directory.calls, [
    {
      name: 'readPerson',
      description: 'Reads a person.',
      argument: 'directory',
      resources: 'directory:staff',
      input: { directory: Schema.String, person },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
    },
    {
      name: 'readTeam',
      description: 'Reads a team.',
      argument: 'directory',
      resources: 'directory:staff',
      input: { directory: Schema.String, team },
      about: { argument: 'team', of: Team },
      gives: Team,
    },
    {
      name: 'readCompensation',
      description: 'Reads what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      input: { payroll: Schema.String, person },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: Compensation,
    },
    {
      name: 'updateCompensation',
      description: 'Changes what a person is paid.',
      argument: 'payroll',
      resources: 'directory:hr',
      effect: 'write',
      input: { payroll: Schema.String, person, baseSalary: Schema.Number },
      about: { argument: 'person', of: Person.Person },
      gives: Person.Person,
      facet: Compensation,
    },
  ]),
  ...service(GITHUB_MOUNT, SERVICES.github.calls, [
    {
      name: 'readRepo',
      description: 'Reads a repository.',
      argument: 'repo',
      resources: 'github:repo:',
      input: { repo },
      about: { argument: 'repo', of: Repo.Repo },
      gives: Repo.Repo,
    },
    {
      name: 'listPullRequests',
      description: 'Lists the pull requests of a repository.',
      argument: 'repo',
      resources: 'github:repo:',
      input: { repo },
      about: { argument: 'repo', of: Repo.Repo },
      gives: PullRequest.PullRequest,
      returns: 'list',
    },
    {
      name: 'mergePullRequest',
      description: 'Merges a pull request.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
      input: { repo, pullRequest: Ref.Ref(PullRequest.PullRequest) },
      about: { argument: 'pullRequest', of: PullRequest.PullRequest },
      gives: PullRequest.PullRequest,
    },
    {
      name: 'commentOnIssue',
      description: 'Comments on an issue.',
      argument: 'repo',
      resources: 'github:repo:',
      effect: 'write',
      input: { repo, issue, text: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
  ]),
  ...service(LINEAR_MOUNT, SERVICES.linear.calls, [
    {
      name: 'listIssues',
      description: 'Lists the issues of a team.',
      argument: 'team',
      resources: 'linear:team:',
      input: { team },
      about: { argument: 'team', of: Team },
      gives: Task.Task,
      returns: 'list',
    },
    {
      name: 'updateIssue',
      description: 'Changes an issue.',
      argument: 'team',
      resources: 'linear:team:',
      effect: 'write',
      input: { team, issue, status: Schema.String },
      about: { argument: 'issue', of: Task.Task },
      gives: Task.Task,
    },
  ]),
  ...service(SLACK_MOUNT, SERVICES.slack.calls, [
    {
      name: 'readChannelHistory',
      description: 'Reads what was said in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
      input: { channel },
      about: { argument: 'channel', of: Channel.Channel },
      gives: Message.Message,
      returns: 'list',
    },
    {
      name: 'postMessage',
      description: 'Says something in a channel.',
      argument: 'channel',
      resources: 'slack:channel:',
      effect: 'write',
      input: { channel, text: Schema.String },
      about: { argument: 'channel', of: Channel.Channel },
      gives: Message.Message,
      returns: 'message',
    },
  ]),
  ...service(CRM_MOUNT, SERVICES.crm.calls, [
    {
      name: 'readDeal',
      description: 'Reads a deal.',
      argument: 'pipeline',
      resources: 'crm:pipeline:',
      input: { pipeline, deal },
      about: { argument: 'deal', of: Deal },
      gives: Deal,
    },
    {
      name: 'updateDealStage',
      description: 'Moves a deal to another stage.',
      argument: 'pipeline',
      resources: 'crm:pipeline:',
      effect: 'write',
      input: { pipeline, deal, stage: Schema.String },
      about: { argument: 'deal', of: Deal },
      gives: Deal,
    },
    {
      name: 'readCompany',
      description: 'Reads a company.',
      argument: 'accounts',
      resources: 'crm:accounts',
      input: { accounts: Schema.String, company: Ref.Ref(Organization.Organization) },
      about: { argument: 'company', of: Organization.Organization },
      gives: Organization.Organization,
    },
  ]),
];
