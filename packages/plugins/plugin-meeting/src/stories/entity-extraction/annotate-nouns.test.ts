//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import {
  matchName,
  normalizeName,
  organizationAliases,
  personAliases,
  sessionAliases,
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
});
