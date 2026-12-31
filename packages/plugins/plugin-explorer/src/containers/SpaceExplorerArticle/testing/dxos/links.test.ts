//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type Row } from '../mapping.ts';
import { linkRows, normalizeName, refreshLinks, suggestLinks } from './links.ts';
import { type PersonLink, type Snapshot, SOURCES } from './snapshot.ts';

const { hub: HUB, github: GITHUB, linear: LINEAR, discord: DISCORD } = SOURCES;

type Accounts = { hub?: Row[]; github?: Row[]; emails?: Row[]; linear?: Row[]; discord?: Row[] };

const snapshotOf = ({ hub = [], github = [], emails = [], linear = [], discord = [] }: Accounts): Snapshot => ({
  taken: '',
  mounts: {
    [HUB]: { account: hub },
    [GITHUB]: { members: github, member_emails: emails },
    [LINEAR]: { users: linear },
    [DISCORD]: { authors: discord },
  },
  windows: {},
  failed: {},
});

const suggest = (accounts: Accounts, ...links: PersonLink[]) =>
  suggestLinks(snapshotOf(accounts), { links }).map(({ keys }) => keys.map(({ id }) => id));

describe('a suggested link', () => {
  test('joins names that are the same but for case, accents and punctuation', ({ expect }) => {
    expect(normalizeName('Zoë  O’Tarn-Vale')).toBe('zoeotarnvale');
    expect(
      suggest({
        linear: [{ id: 'lin-zoe', name: 'Zoë Tarn' }],
        discord: [{ id: '1', username: 'unlike', displayName: 'zoe.tarn' }],
      }),
    ).toEqual([['lin-zoe', '1']]);
  });

  test('joins no part of a name, and no two that are only close', ({ expect }) => {
    const linear = [{ id: 'lin-zoe', name: 'Zoe Tarn', displayName: 'zoetarn' }];
    expect(suggest({ linear, discord: [{ id: '1', username: 'zoe', displayName: 'Zoe Tarne' }] })).toEqual([]);
  });

  test('joins a handle to the mailbox of an address, but not two mailboxes', ({ expect }) => {
    const hub = [{ identityDid: 'did:halo:SAMPLE', email: 'zoetarn@example.com' }];
    expect(suggest({ hub, github: [{ login: 'zoe-tarn' }] })).toEqual([['did:halo:SAMPLE', 'zoe-tarn']]);
    expect(suggest({ hub, linear: [{ id: 'lin-zoe', email: 'zoetarn@example.org' }] })).toEqual([]);
  });

  test('is by a nickname and by the name of a commit too', ({ expect }) => {
    expect(
      suggest({
        github: [{ login: 'zt' }],
        emails: [{ login: 'zt', name: 'Zoe Tarn', email: 'z@example.com' }],
        discord: [{ id: '1', username: 'unlike', nickname: 'Zoe Tarn' }],
      }),
    ).toEqual([['zt', '1']]);
  });

  test('is not made where two of one service go by the name, on either side', ({ expect }) => {
    const linear = [{ id: 'lin-zoe', name: 'Zoe' }];
    const discord: Row[] = [
      { id: '1', username: 'zoe' },
      { id: '2', username: 'other', displayName: 'Zoe' },
    ];
    expect(suggest({ linear, discord })).toEqual([]);
    expect(suggest({ linear: [...linear, { id: 'lin-2', name: 'ZOE' }], discord: [discord[0]] })).toEqual([]);
  });

  test('is not made of a tagged address, a mailbox of many or a bot', ({ expect }) => {
    const hub = [
      { identityDid: 'did:halo:SAMPLE1', email: 'zoe+tarn@example.com' },
      { identityDid: 'did:halo:SAMPLE2', email: 'support@example.com' },
    ];
    const github = [{ login: 'zoe-tarn' }, { login: 'support' }, { login: 'crow' }];
    expect(suggest({ hub, github, discord: [{ id: '1', username: 'crow', bot: true }] })).toEqual([]);
  });

  test('is not made of accounts that are joined by a key already', ({ expect }) => {
    const github = [{ login: 'zoe' }];
    expect(suggest({ github, linear: [{ id: 'lin-zoe', name: 'Zoe', githubLogin: 'zoe' }] })).toEqual([]);
  });

  test('is left out with all that it would join two accounts of one service through', ({ expect }) => {
    // One user of Discord has the names of two members of the tracker.
    const linear = [
      { id: 'lin-zoe', name: 'Zoe' },
      { id: 'lin-wim', name: 'Wim' },
    ];
    expect(suggest({ linear, discord: [{ id: '1', username: 'zoe', displayName: 'Wim' }] })).toEqual([]);
  });
});

describe('a link kept by hand', () => {
  const accounts: Accounts = {
    github: [{ login: 'zoe' }],
    linear: [
      { id: 'lin-zoe', name: 'Zoe' },
      { id: 'lin-tarn', name: 'Z. Tarn' },
    ],
  };
  const manual: PersonLink = {
    keys: [
      { source: GITHUB, id: 'zoe' },
      { source: LINEAR, id: 'lin-tarn' },
    ],
    source: 'manual',
  };

  test('takes the place of a suggestion that says otherwise', ({ expect }) => {
    expect(suggest(accounts)).toEqual([['zoe', 'lin-zoe']]);
    expect(suggest(accounts, manual)).toEqual([]);
    const { source: _, ...unmarked } = manual;
    expect(suggest(accounts, unmarked)).toEqual([]);
  });

  test('stays as it was when the suggestions are made anew', ({ expect }) => {
    const stale: PersonLink = { keys: [{ source: GITHUB, id: 'gone' }], source: 'suggested' };
    const unmarked: PersonLink = { email: 'Wim@example.com', keys: [{ source: DISCORD, id: '7' }] };
    const once = refreshLinks(snapshotOf(accounts), { links: [stale, unmarked] });
    expect(once.links).toEqual([
      unmarked,
      {
        keys: [
          { source: GITHUB, id: 'zoe' },
          { source: LINEAR, id: 'lin-zoe' },
        ],
        source: 'suggested',
      },
    ]);
    expect(refreshLinks(snapshotOf(accounts), once)).toEqual(once);
    expect(refreshLinks(snapshotOf(accounts), { links: [stale, manual] }).links).toEqual([manual]);
  });

  test('that rejects joins nothing, and is not suggested again', ({ expect }) => {
    const [suggested] = suggestLinks(snapshotOf(accounts), { links: [] });
    const rejected: PersonLink = { ...suggested, source: 'rejected' };
    expect(suggest(accounts, rejected)).toEqual([]);
    expect(linkRows({ links: [rejected] })).toEqual([]);
  });

  test('joins two accounts of one service through one of another', ({ expect }) => {
    const keys = [
      { source: DISCORD, id: '1' },
      { source: DISCORD, id: '2' },
      { source: GITHUB, id: 'zoe' },
    ];
    expect(linkRows({ links: [{ keys }] })).toEqual([
      { [GITHUB]: 'zoe', [DISCORD]: '2' },
      { [DISCORD]: '1', [GITHUB]: 'zoe' },
    ]);
  });
});
