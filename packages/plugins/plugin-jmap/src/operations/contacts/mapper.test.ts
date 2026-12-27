//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Obj } from '@dxos/echo';

import { JMAP_DOMAIN } from '../../constants.ts';
import { makeContactCard } from '../../testing/contacts-fixtures.ts';
import { mapContactCard } from './mapper.ts';

describe('mapContactCard', () => {
  test('maps an RFC 9553 card to Person props keyed by the card id', ({ expect }) => {
    const props = mapContactCard(
      makeContactCard(1, {
        name: {
          components: [
            { kind: 'surname', value: 'Lovelace' },
            { kind: 'given', value: 'Ada' },
          ],
        },
        nicknames: { n1: { name: 'Countess' } },
        emails: {
          home: { address: 'ada@home.example', contexts: { private: true }, pref: 2 },
          work: { address: 'ada@work.example', contexts: { work: true }, pref: 1 },
        },
        phones: { p1: { number: '+44 20 7946 0000', features: { mobile: true, voice: true } } },
        organizations: { o1: { name: 'Analytical Engines', units: [{ name: 'Research' }] } },
        titles: { t1: { name: 'Mathematician', kind: 'title', organizationId: 'o1' } },
        addresses: {
          a1: {
            components: [
              { kind: 'number', value: '12' },
              { kind: 'name', value: 'St James Square' },
              { kind: 'apartment', value: 'Flat 3' },
              { kind: 'locality', value: 'London' },
              { kind: 'postcode', value: 'SW1Y 4JH' },
              { kind: 'country', value: 'United Kingdom' },
            ],
            contexts: { private: true },
          },
        },
        links: {
          l1: { uri: 'https://ada.example', label: 'Website' },
          l2: { uri: 'mailto:ignored@example.com' },
        },
        notes: { n1: { note: 'First programmer.' } },
        anniversaries: { b1: { kind: 'birth', date: { year: 1815, month: 12, day: 10 } } },
        media: {
          m1: { kind: 'photo', uri: 'data:image/png;base64,AAAA' },
          m2: { kind: 'photo', uri: 'https://ada.example/photo.jpg' },
        },
      }),
    );
    if (!props) {
      throw new Error('expected props');
    }

    expect(props[Obj.Meta].keys).toEqual([{ source: JMAP_DOMAIN, id: 'card-1' }]);
    expect(props.fullName).toBe('Ada Lovelace');
    expect(props.nickname).toBe('Countess');
    // Ordered by `pref`, labelled by context.
    expect(props.emails).toEqual([
      { label: 'work', value: 'ada@work.example' },
      { label: 'private', value: 'ada@home.example' },
    ]);
    expect(props.phoneNumbers).toEqual([{ label: 'mobile', value: '+44 20 7946 0000' }]);
    expect(props.jobTitle).toBe('Mathematician');
    expect(props.department).toBe('Research');
    expect(props.addresses).toEqual([
      {
        label: 'private',
        value: {
          street: '12 St James Square',
          extended: 'Flat 3',
          locality: 'London',
          postalCode: 'SW1Y 4JH',
          country: 'United Kingdom',
        },
      },
    ]);
    expect(props.urls).toEqual([{ label: 'Website', value: 'https://ada.example' }]);
    expect(props.notes).toBe('First programmer.');
    expect(props.birthday).toBe('1815-12-10');
    // The inline `data:` photo is skipped in favour of the linkable one.
    expect(props.image).toBe('https://ada.example/photo.jpg');
  });

  test('reads pre-RFC drafts: `fullName` string, `type` components, flat address parts', ({ expect }) => {
    const props = mapContactCard(
      makeContactCard(2, {
        name: null,
        fullName: 'Grace Hopper',
        addresses: { a1: { street: '1 Navy Way', locality: 'Arlington', country: 'USA' } },
        anniversaries: { b1: { kind: 'birth', date: { month: 12, day: 9 } } },
      }),
    );
    expect(props?.fullName).toBe('Grace Hopper');
    expect(props?.addresses?.[0]?.value).toEqual({ street: '1 Navy Way', locality: 'Arlington', country: 'USA' });
    expect(props?.birthday).toBe('--12-09');

    const typed = mapContactCard(
      makeContactCard(3, {
        name: {
          components: [
            { type: 'given', value: 'Alan' },
            { type: 'surname', value: 'Turing' },
          ],
        },
      }),
    );
    expect(typed?.fullName).toBe('Alan Turing');
  });

  test('omits absent fields rather than setting them undefined', ({ expect }) => {
    const props = mapContactCard({ id: 'bare', emails: { e1: { address: 'bare@example.com' } } });
    expect(props).toBeDefined();
    expect(Object.keys(props ?? {}).sort()).toEqual(['emails']);
    expect(props?.emails).toEqual([{ value: 'bare@example.com' }]);
  });

  test('skips cards that are not people', ({ expect }) => {
    expect(mapContactCard(makeContactCard(4, { kind: 'group' }))).toBeUndefined();
    expect(mapContactCard(makeContactCard(5, { kind: 'org' }))).toBeUndefined();
  });
});
