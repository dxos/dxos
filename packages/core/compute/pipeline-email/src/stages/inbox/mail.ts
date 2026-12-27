//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import { Database, Feed, Filter, Ref } from '@dxos/echo';
import { normalizeEmail, parseAddressList } from '@dxos/extractor-lib';
import { Message, type Organization, Person } from '@dxos/types';

/** Characters of each message's text a prompt quotes. */
const MAX_TEXT = 2000;

/** The messages as a model reads them, in the order given, each with its sender, date and subject. */
export const transcript = (messages: readonly Message.Message[]): string =>
  messages
    .map((item) =>
      [
        `FROM: ${item.sender?.name ?? ''} <${item.sender?.email ?? ''}>`,
        `DATE: ${item.created}`,
        `SUBJECT: ${item.properties?.subject ?? ''}`,
        '',
        Message.extractText(item).slice(0, MAX_TEXT),
      ].join('\n'),
    )
    .join('\n\n---\n\n');

/** A message's sender and recipients, normalized; `to` and `cc` hold address lists such as "Bob <bob@x.com>, …". */
const addressesOf = (message: Message.Message): string[] =>
  [
    message.sender?.email,
    ...[message.properties?.to, message.properties?.cc].flatMap((list) =>
      parseAddressList(list).map(({ email }) => email),
    ),
  ].flatMap((address) => {
    const email = normalizeEmail(address);
    return email === undefined ? [] : [email];
  });

/**
 * All the mail with a set of addresses, either way, oldest first: what a stage reads about an organization's people.
 * It spans the whole feed, so it is read in full; no model is called.
 */
export const correspondence = (
  feed: Feed.Feed,
): Effect.Effect<(addresses: ReadonlySet<string>) => readonly Message.Message[], never, Database.Service> =>
  Feed.query(feed, Filter.type(Message.Message)).run.pipe(
    Effect.map((messages) => {
      const sorted = messages.toSorted((left, right) => Date.parse(left.created) - Date.parse(right.created));
      return (addresses: ReadonlySet<string>) =>
        sorted.filter((message) => addressesOf(message).some((address) => addresses.has(address)));
    }),
  );

/** A sender's organization, with the addresses of everyone the space links to it. */
export type SenderOrganization = {
  readonly organization: Organization.Organization;
  /** The emails of the organization's people, normalized. */
  readonly members: ReadonlySet<string>;
};

/**
 * The organization of a message's sender: the Person whose email matches, then that person's organization. A sender
 * who is not a contact has none, so a newsletter or a cold pitch reaches no organization. Read when the message
 * reaches the stage, so a contact an earlier stage saved in the same run is found.
 */
export const organizationOf = (
  message: Message.Message,
): Effect.Effect<SenderOrganization | undefined, never, Database.Service> =>
  Effect.gen(function* () {
    const email = normalizeEmail(message.sender?.email);
    if (email === undefined) {
      return undefined;
    }
    const people = yield* Database.query(Filter.type(Person.Person)).run;
    const person = people.find((person) => person.emails?.some((entry) => normalizeEmail(entry.value) === email));
    const organization = person?.organization
      ? Option.getOrUndefined(yield* Database.load(person.organization).pipe(Effect.option))
      : undefined;
    if (organization === undefined) {
      return undefined;
    }
    const members = new Set(
      people
        .filter((other) => other.organization !== undefined && Ref.hasEntityId(organization.id)(other.organization))
        .flatMap((other) => (other.emails ?? []).flatMap((entry) => normalizeEmail(entry.value) ?? [])),
    );
    return { organization, members };
  });
