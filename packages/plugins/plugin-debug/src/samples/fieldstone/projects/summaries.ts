//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { Database, EID, type Obj } from '@dxos/echo';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';

import { type Provides as TeamProvides } from '../team/index.ts';
import { type Artifacts } from './docs.ts';
import { type InboxCrmLinks } from './projects.ts';

const HOUR = 60 * 60 * 1000;

const link = (label: string, object: Obj.Unknown) => `[${label}](${EID.make({ entityId: object.id })})`;

export type ThreadSummariesInput = {
  readonly team: TeamProvides;
  readonly inboxCrm: InboxCrmLinks;
  readonly artifacts: Artifacts;
};

/**
 * Summaries of the inbox threads behind the projects, filed in the mailbox's annotations feed against each
 * thread's newest message. Written here rather than with the mail because they link the projects' documents
 * as well as the people and organizations they name, and the documents do not exist until this partial runs.
 */
export const makeThreadSummaries = Effect.fnUntraced(function* ({ team, inboxCrm, artifacts }: ThreadSummariesInput) {
  const { orgs, people, threads, mailbox } = inboxCrm;
  const texts: Record<keyof InboxCrmLinks['threads'], string> = {
    meridianSecurity: `${link('Meridian', orgs.meridian)}'s paid plan waited on their vendor security review. ${link('Anika', team.people.anika)} documented that no PHI reaches Cairn, so no BAA is needed; ${link('Ted', people.ted)}'s follow-ups on SOC 2 (Type I, report due within weeks, against the ${link('SOC 2 policy set', artifacts.soc2Policies)}) and bucket access were answered. **${link('Kenji', people.kenji)} signed off** after the review call.`,
    okapiIncident: `Two ${link('Okapi', orgs.okapi)} builds on different runner images shared a cache key and one overwrote the other. Root cause: the key ignored the runner image. Fixes: image digest in the key and rejecting hash-mismatched writes, both in production and listed in the ${link('Cairn 1.8 release notes', artifacts.releaseNotes)}. ${link('Nadia', people.nadia)} asked for the alert to reach Okapi's on-call too; customer alerts ship with 1.8 as a PagerDuty webhook.`,
    stripeBilling: `${link('June', team.people.june)} is moving Cairn to per-seat plus metered storage on ${link('Stripe', orgs.stripe)}. Existing subscriptions switch without proration. A working session fixed prepay credits on the metered line; the migration runs over two weeks. Prices and rules are in the ${link('Billing migration plan', artifacts.billingPlan)}.`,
  };

  const keys = ['meridianSecurity', 'okapiIncident', 'stripeBilling'] as const;
  const summaries = keys.map((key) => {
    const thread = threads[key];
    const newest = thread[thread.length - 1];
    return Mailbox.makeSummary({
      message: newest,
      text: texts[key],
      created: new Date(Date.parse(newest.created) + HOUR).toISOString(),
    });
  });

  const { db } = yield* Database.Service;
  yield* SampleSpace.appendToFeed(Mailbox.findOrCreateAnnotations(mailbox, db), summaries);
});
