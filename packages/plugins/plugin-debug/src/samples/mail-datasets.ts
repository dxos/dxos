//
// Copyright 2026 DXOS.org
//

import { type Actor, Message } from '@dxos/types';

import { type DebugOperation } from '#types';

import * as PipelineInbox from './crm/inbox.ts';
import { CONTACT_SEEDS } from './fieldstone/inbox-crm/contacts.ts';
import { THREADS, type Who } from './fieldstone/inbox-crm/mail.ts';
import { PEOPLE_SEEDS, teamEmail } from './fieldstone/team/people.ts';
import * as FollowUpsSpace from './follow-ups/FollowUpsSpace.ts';
import * as TriageSpace from './triage/TriageSpace.ts';

//
// The sample spaces' own mail, read as one received message per seed, for `DebugOperation.AddSampleMail`. Each
// dataset reads its space's seeds, so a sample space and the generator never drift apart. Mail the mailbox's owner
// sent is left out: an inbox filled for a pipeline should hold only mail that arrived.
//

/** One received message, before it is dated. */
export type MailSeed = {
  readonly sender: Actor.Actor;
  readonly subject: string;
  readonly body: string;
  /** The recipient, as synced mail stores it in `properties.to`. */
  readonly to?: string;
  readonly listUnsubscribe?: string;
};

const actor = (name: string, email: string): Actor.Actor => ({ role: 'user', name, email });

const triage = (): ReadonlyArray<MailSeed> =>
  TriageSpace.EMAIL_SEEDS.map((seed) => ({
    sender: seed.from,
    subject: seed.subject,
    body: seed.body,
    to: TriageSpace.RECIPIENT,
  }));

const followUps = (): ReadonlyArray<MailSeed> =>
  FollowUpsSpace.EMAIL_SEEDS.filter((seed) => seed.from.email !== FollowUpsSpace.MAILBOX_ADDRESS).map((seed) => ({
    sender: seed.from,
    subject: seed.subject,
    body: seed.body,
    to: FollowUpsSpace.MAILBOX_ADDRESS,
    listUnsubscribe: seed.listUnsubscribe,
  }));

const crm = (): ReadonlyArray<MailSeed> =>
  PipelineInbox.EMAIL_SEEDS.filter((seed) => seed.from !== 'owner').map((seed) => ({
    sender: PipelineInbox.senderOf(seed),
    subject: seed.subject,
    body: seed.body,
    to: PipelineInbox.OWNER.email,
  }));

/** The Fieldstone owner, whose sent mail is left out. */
const FIELDSTONE_OWNER: Who = 'astrid';

const fieldstoneActor = (who: Who): Actor.Actor => {
  const teammate = PEOPLE_SEEDS.find((seed) => seed.key === who);
  if (teammate) {
    return actor(teammate.fullName, teamEmail(teammate.key));
  }
  const contact = CONTACT_SEEDS.find((seed) => seed.key === who);
  return actor(contact?.fullName ?? who, contact?.email ?? `${who}@example.com`);
};

const fieldstone = (): ReadonlyArray<MailSeed> => {
  const owner = fieldstoneActor(FIELDSTONE_OWNER);
  return THREADS.flatMap((thread) =>
    thread.mail.flatMap((mail, position) => {
      // The agent's own reports are left out with the owner's: neither arrives from outside.
      if (mail.from === FIELDSTONE_OWNER || mail.from === 'scribe') {
        return [];
      }
      return [
        {
          sender: fieldstoneActor(mail.from),
          subject: position > 0 ? `Re: ${thread.subject}` : thread.subject,
          body: mail.body,
          to: `${owner.name} <${owner.email}>`,
        },
      ];
    }),
  );
};

/** Each dataset's received mail, read from its sample space. */
export const MAIL_DATASETS: Record<DebugOperation.SampleMailDataset, () => ReadonlyArray<MailSeed>> = {
  'triage': triage,
  'follow-ups': followUps,
  'crm': crm,
  'fieldstone': fieldstone,
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** Half an hour per message, so a handful reads as this morning's mail and hundreds as the past week's. */
const windowFor = (count: number): number => Math.min(Math.max(count * HOUR * 0.5, 2 * HOUR), 7 * 24 * HOUR);

/** The earliest `now` at which `count` messages fit, one millisecond apart at least, after `after`. */
export const earliestNowAfter = (after: number, count: number): number => after + count + 1;

const slug = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

export type GenerateOptions = {
  readonly seeds: ReadonlyArray<MailSeed>;
  readonly count: number;
  /** The newest message is dated before this time (ms). */
  readonly now: number;
  /**
   * When set, every message is dated after this time (ms), in the minutes before `now`: a feed's cursor sits at or
   * before its newest message, so mail added to a processed feed must be newer than what it already holds. `now` must
   * be at least `count` ms past it ({@link earliestNowAfter}), so each message gets a distinct millisecond.
   */
  readonly after?: number;
  /** Uniform in [0, 1); a seeded source makes the output repeatable. */
  readonly random?: () => number;
};

/**
 * `count` new messages from `seeds`, oldest first, spread over the hours or days before `now`, or over the minutes
 * between `after` and `now` when `after` is set. Each call starts at a
 * random seed and every pass after the first suffixes the subject with its pass number, so neither a re-run nor a
 * count past the dataset's length repeats a message exactly. Each message is its own thread.
 */
export const generateMail = ({
  seeds,
  count,
  now,
  after,
  random = Math.random,
}: GenerateOptions): Message.Message[] => {
  if (seeds.length === 0) {
    return [];
  }
  if (after !== undefined && now < earliestNowAfter(after, count)) {
    throw new Error(`Mail dated after ${after} needs \`now\` at least ${count} ms later; got ${now}.`);
  }
  const from = after === undefined ? now - windowFor(count) : Math.max(after + 1, now - count * MINUTE);
  const window = now - from;
  const step = window / count;
  const start = Math.floor(random() * seeds.length);
  const run = Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');

  return Array.from({ length: count }, (_, index) => {
    const seed = seeds[(start + index) % seeds.length];
    const pass = Math.floor(index / seeds.length);
    const subject = pass === 0 ? seed.subject : `${seed.subject} (${pass + 1})`;
    const threadId = `thread-${slug(subject)}-${run}-${index}`;
    // Within its own slot, so the messages stay in order and the newest still precedes `now`.
    const created = new Date(from + step * (index + random() * 0.9)).toISOString();
    return Message.make({
      created,
      sender: seed.sender,
      blocks: [{ _tag: 'text', text: seed.body }],
      threadId,
      properties: {
        subject,
        threadId,
        ...(seed.to ? { to: seed.to } : {}),
        ...(seed.listUnsubscribe ? { listUnsubscribe: seed.listUnsubscribe } : {}),
      },
    });
  });
};
