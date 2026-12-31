//
// Copyright 2026 DXOS.org
//

// Which accounts of different services are one person, where no service gives a key that says so. The fetch script runs
// this too, so nothing here is imported at run time but plain modules.

import { type Key, type Row, matchKeys } from '../mapping.ts';
import { type PersonLink, type PersonLinks, type Snapshot, SOURCES, normalizeAddress } from './snapshot.ts';

const EMAIL = 'email';
const PERSON = 'person';

/** The form in which a name, a handle and the local part of an address are compared. */
export const normalizeName = (name: string): string =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** What many people are called, or a mailbox no one person has. */
const GENERIC = new Set([
  'admin',
  'contact',
  'demo',
  'dev',
  'guest',
  'hello',
  'info',
  'mail',
  'me',
  'support',
  'team',
  'test',
  'user',
]);

const isTelling = (name: string): boolean => name.length > 2 && !GENERIC.has(name);

/** An account of a service, with what it goes by. */
type Account = {
  source: string;
  /** The first is that of the service itself. */
  keys: Key[];
  names: Set<string>;
  /** The local parts of its addresses, which match a name and never each other. */
  mailboxes: Set<string>;
};

const keysOf = (entries: Readonly<Record<string, Row[string] | undefined>>): Key[] =>
  Object.entries(entries).flatMap(([source, id]) => (id ? [{ source, id: String(id) }] : []));

const accountsOf = ({ mounts }: Snapshot): Account[] => {
  const rowsOf = (source: string, table: string) => mounts[source]?.[table] ?? [];
  const account = (
    source: string,
    keys: Key[],
    names: readonly (Row[string] | undefined)[],
    addresses: readonly (Row[string] | undefined)[] = [],
  ): Account => {
    const normalized = (values: readonly (Row[string] | undefined)[]) =>
      new Set(values.map((value) => normalizeName(String(value ?? ''))).filter(isTelling));
    // An address with a tag is one of many of its owner, and is mostly of a test.
    const mailboxes = addresses.map((value) => String(value ?? '').split('@')[0]).filter((name) => !name.includes('+'));
    return { source, keys, names: normalized(names), mailboxes: normalized(mailboxes) };
  };
  return [
    ...rowsOf(SOURCES.hub, 'account').map(({ identityDid, name, email }) =>
      account(SOURCES.hub, keysOf({ [SOURCES.hub]: identityDid, [EMAIL]: email }), [name], [email]),
    ),
    ...rowsOf(SOURCES.github, 'members').map(({ login, name }) => {
      const commits = rowsOf(SOURCES.github, 'member_emails').filter((row) => row.login === login);
      const addresses = commits.map(({ email }) => email);
      return account(
        SOURCES.github,
        [...keysOf({ [SOURCES.github]: login }), ...addresses.flatMap((email) => keysOf({ [EMAIL]: email }))],
        [login, name, ...commits.map((row) => row.name)],
        addresses,
      );
    }),
    ...rowsOf(SOURCES.linear, 'users').map(({ id, githubLogin, email, name, displayName }) =>
      account(
        SOURCES.linear,
        keysOf({ [SOURCES.linear]: id, [SOURCES.github]: githubLogin, [EMAIL]: email }),
        [name, displayName],
        [email],
      ),
    ),
    ...rowsOf(SOURCES.discord, 'authors')
      .filter(({ bot }) => bot !== true)
      .map(({ id, username, displayName, nickname }) =>
        account(SOURCES.discord, keysOf({ [SOURCES.discord]: id }), [username, displayName, nickname]),
      ),
  ];
};

const textOf = ({ source, id }: Key): string => `${source} ${id}`;

const isHandKept = ({ source }: PersonLink): boolean => source !== 'suggested';

const linkKeys = ({ email, keys }: PersonLink): Key[] => [
  ...(email ? [{ source: EMAIL, id: normalizeAddress(email) }] : []),
  ...keys,
];

/**
 * Links between accounts that go by the same name: exactly so once both are normalized, and where nobody else goes by
 * it in either service. Those that would make one person of two accounts of a service are all left out, since at least
 * one of them is wrong. What is kept by hand is taken as true, and a link it rejects is not suggested.
 */
export const suggestLinks = (snapshot: Snapshot, { links }: PersonLinks): PersonLink[] => {
  const accounts = accountsOf(snapshot);
  const manual = links.filter((entry) => isHandKept(entry) && entry.source !== 'rejected');
  const rejected = links
    .filter(({ source }) => source === 'rejected')
    .map((entry) => new Set(linkKeys(entry).map(textOf)));
  const entries = (suggested: readonly PersonLink[]) =>
    [
      ...accounts.map(({ keys }) => keys),
      // PostHog has no name to go by, but may tie an address to an account.
      ...(snapshot.mounts[SOURCES.posthog]?.persons ?? []).map(({ distinctId, identityDid, email }) =>
        keysOf({ [SOURCES.posthog]: distinctId, [SOURCES.hub]: identityDid, [EMAIL]: email }),
      ),
      ...manual.map(linkKeys),
      ...suggested.map(linkKeys),
    ].map((keys) => ({ typename: PERSON, keys }));
  /** Who each account belongs to, by its place in the list. */
  const ownersOf = (suggested: readonly PersonLink[]) => {
    const owners = new Map<number, number>();
    matchKeys(entries(suggested)).forEach((group, owner) => group.forEach((index) => owners.set(index, owner)));
    return owners;
  };

  const owners = ownersOf([]);
  const byName = new Map<string, number[]>();
  accounts.forEach(({ names, mailboxes }, index) => {
    for (const name of new Set([...names, ...mailboxes])) {
      byName.set(name, [...(byName.get(name) ?? []), index]);
    }
  });
  const found = new Map<string, PersonLink>();
  for (const [name, holders] of byName) {
    const isUnique = ({ source }: Account) =>
      new Set(holders.filter((index) => accounts[index].source === source).map((index) => owners.get(index))).size ===
      1;
    holders.forEach((left, position) => {
      for (const right of holders.slice(position + 1)) {
        const pair = [accounts[left], accounts[right]];
        const keys = pair.map((entry) => entry.keys[0]);
        if (
          pair[0].source !== pair[1].source &&
          pair.every(isUnique) &&
          pair.some(({ names }) => names.has(name)) &&
          owners.get(left) !== owners.get(right) &&
          !rejected.some((by) => pair.every((entry) => entry.keys.some((key) => by.has(textOf(key)))))
        ) {
          found.set(keys.map(textOf).join(' '), { keys, source: 'suggested' });
        }
      }
    });
  }

  const suggested = [...found.values()];
  const joined = ownersOf(suggested);
  const isClash = (owner: number | undefined) => {
    const before = new Map<string, Set<number | undefined>>();
    accounts.forEach(({ source }, index) => {
      if (joined.get(index) === owner) {
        before.set(source, (before.get(source) ?? new Set()).add(owners.get(index)));
      }
    });
    return [...before.values()].some((persons) => persons.size > 1);
  };
  const placeOf = new Map(accounts.map(({ keys }, index) => [textOf(keys[0]), index]));
  return suggested.filter(({ keys }) => !isClash(joined.get(placeOf.get(textOf(keys[0])) ?? -1)));
};

/** The links with the suggestions made anew, and each entry that is kept by hand as it was. */
export const refreshLinks = (snapshot: Snapshot, links: PersonLinks): PersonLinks => ({
  links: [...links.links.filter(isHandKept), ...suggestLinks(snapshot, links)],
});

/**
 * The links as rows, each of two keys under columns named by their sources. A row has one key of a source, so two of
 * the same source are joined through one of another.
 */
export const linkRows = ({ links }: PersonLinks): Row[] =>
  links
    .filter(({ source }) => source !== 'rejected')
    .flatMap((entry) => {
      const [first, ...rest] = linkKeys(entry);
      const other = rest.find(({ source }) => source !== first.source);
      return rest.flatMap((key): Row[] => {
        const to = key.source === first.source ? other : first;
        return to ? [{ [to.source]: to.id, [key.source]: key.id }] : [];
      });
    });
