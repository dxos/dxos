//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  matchName,
  matchNoun,
  normalizeName,
  organizationAliases,
  personAliases,
  sessionAliases,
  titleAliases,
} from './annotate-nouns.script.ts';

const PEOPLE = [
  'Omar Haddad',
  'Mo Haddad',
  'Felix Andersen',
  'Lucía Ferreira',
  'Gil Ferreira',
  'Hana Sato',
  'Ben Achterberg',
  'Tomás Vidal',
  'Inês Duarte',
  'Inés Baptista',
];
const ORGANIZATIONS = [
  'Okapi Payments',
  'Northpine Robotics',
  'Meridian Health Data',
  'Stripe',
  'Cloudflare',
  'Alien Labs',
];

const aliases = [
  ...PEOPLE.flatMap((name) => personAliases(name, name)),
  ...ORGANIZATIONS.flatMap((name) => organizationAliases(name, name)),
];

/** The name a quote resolves to, `ambiguous`, or `none`. */
const resolve = (quote: string): string => {
  const match = matchName(aliases, quote);
  return match._tag === 'match' ? match.entity : match._tag;
};

describe('matchName', () => {
  test('normalizes accents, case and possessives', ({ expect }) => {
    expect(normalizeName("Lucía's")).toEqual('lucia');
    expect(normalizeName('Northpine’s')).toEqual('northpine');
  });

  test.for([
    ['Omar Haddad', 'Omar Haddad'],
    ['Omar', 'Omar Haddad'],
    ['Andersen', 'Felix Andersen'],
    ['Lucia', 'Lucía Ferreira'],
    ['Tomas', 'Tomás Vidal'],
    ['Okapi', 'Okapi Payments'],
    ["Northpine's", 'Northpine Robotics'],
    ['Meridian', 'Meridian Health Data'],
    ['MHD', 'Meridian Health Data'],
    ["MHD's", 'Meridian Health Data'],
    ['Hanna Sato', 'Hana Sato'],
    ['Ben Achterburg', 'Ben Achterberg'],
    ['Cloudfare', 'Cloudflare'],
  ])('%s names %s', ([quote, name], { expect }) => {
    expect(resolve(quote)).toEqual(name);
  });

  test.for([['Haddad'], ['Ferreira'], ['Ines']])('%s names more than one person', ([quote], { expect }) => {
    expect(resolve(quote)).toEqual('ambiguous');
  });

  test.for([['Friday'], ['Cairn'], ['R2'], ['Mhd'], ['Labs'], ['Health']])(
    '%s names nothing',
    ([quote], { expect }) => {
      expect(resolve(quote)).toEqual('none');
    },
  );

  test('an agent is named by the first word of its meeting session', ({ expect }) => {
    const session = 'Kai in Q3 revenue review';
    expect(matchName(sessionAliases(session, session), 'Kai')).toEqual({ _tag: 'match', entity: session, exact: true });
    expect(matchName(sessionAliases(session, session), 'Review')).toEqual({ _tag: 'none' });
  });

  test.for([['Kai'], ["Kai's"], ['kai']])('%s names the agent wherever it is said', ([quote], { expect }) => {
    const session = 'Kai in Q3 revenue review';
    const names = [...aliases, ...sessionAliases(session, session)];
    expect(matchNoun(names, [], quote, true)).toMatchObject({ _tag: 'match', entity: session });
    expect(matchNoun(names, [], quote, false)).toMatchObject({ _tag: 'match', entity: session });
  });
});

describe('matchNoun', () => {
  // The titles of the DXOS Architecture sample space, and two that are everyday words.
  const TITLES = [
    'Composer',
    'DXOS',
    'EDGE',
    'ECHO design',
    'Plugin metrics',
    'Overview',
    'Review',
    'Stripe',
    'DXOS: Composer to EDGE',
  ];
  const [whole, words] = TITLES.map((title) => titleAliases(title, title)).reduce<[typeof aliases, typeof aliases]>(
    ([whole, words], [full, capitals]) => [
      [...whole, ...full],
      [...words, ...capitals],
    ],
    [[], []],
  );

  /** The title or name a quote resolves to, `ambiguous`, or `none`. */
  const resolveNoun = (quote: string, initial = false): string => {
    const match = matchNoun(aliases, [whole, words], quote, initial);
    return match._tag === 'match' ? match.entity : match._tag;
  };

  test.for([
    ['Composer', 'Composer'],
    ["Composer's", 'Composer'],
    ['Plugin Metrics', 'Plugin metrics'],
    ['ECHO Design', 'ECHO design'],
    ['ECHO', 'ECHO design'],
    // The whole title of one object, though another's title has the word.
    ['DXOS', 'DXOS'],
    ['EDGE', 'EDGE'],
    ['Review', 'Review'],
  ])('%s names the object titled %s', ([quote, title], { expect }) => {
    expect(resolveNoun(quote)).toEqual(title);
  });

  test('a name is preferred to a title', ({ expect }) => {
    expect(resolveNoun('Stripe')).toEqual('Stripe');
    expect(matchNoun(aliases, [whole, words], 'Stripe')).toMatchObject({ exact: true });
  });

  test.for([['Composer'], ['Review'], ['Overview']])('%s opening a sentence names no title', ([quote], { expect }) => {
    expect(resolveNoun(quote, true)).toEqual('none');
  });

  test('a word in capitals opening a sentence still names its title', ({ expect }) => {
    expect(resolveNoun('DXOS', true)).toEqual('DXOS');
    expect(resolveNoun('ECHO', true)).toEqual('ECHO design');
  });

  test('a name opening a sentence is still linked', ({ expect }) => {
    expect(resolveNoun('Omar', true)).toEqual('Omar Haddad');
  });

  test.for([['Composed'], ['Preview'], ['Echo'], ['Design'], ['Metrics'], ['Dxos Design']])(
    '%s names no title',
    ([quote], { expect }) => {
      expect(resolveNoun(quote)).toEqual('none');
    },
  );

  test('of two kinds that share a title the earlier is named, and two of one kind are ambiguous', ({ expect }) => {
    const [document] = titleAliases('document', 'Composer');
    const [drawing] = titleAliases('drawing', 'Composer');
    expect(matchNoun([], [document, drawing], 'Composer')).toMatchObject({ _tag: 'match', entity: 'document' });
    expect(matchNoun([], [[...document, ...drawing]], 'Composer')).toMatchObject({ _tag: 'ambiguous' });
  });

  test('a word several titles capitalize names none of them', ({ expect }) => {
    const [, design] = titleAliases('ECHO design', 'ECHO design');
    const [, queries] = titleAliases('ECHO queries', 'ECHO queries');
    expect(matchNoun([], [[], [...design, ...queries]], 'ECHO')).toMatchObject({ _tag: 'ambiguous' });
  });
});
