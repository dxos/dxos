//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';

import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Feed, Obj } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

import { makeOutlineLinks } from './outline-links.ts';
import * as Workspace from './Workspace.ts';

const TestLayer = TestDatabaseLayer({ types: [Feed.Feed, Organization.Organization, Person.Person] });

const setup = Effect.gen(function* () {
  const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
  const okapi = yield* Database.add(Obj.make(Organization.Organization, { name: 'Okapi Payments' }));
  yield* Database.flush({ indexes: true });
  const { candidates } = yield* Workspace.load();
  return { omar, okapi, candidates };
});

describe('makeOutlineLinks', () => {
  it.effect('turns links to ids for the model, and back', ({ expect }) =>
    Effect.gen(function* () {
      const { omar, okapi, candidates } = yield* setup;
      const outline = `- [Okapi](${Obj.getURI(okapi)}) audit by [Omar](${Obj.getURI(omar)})`;
      const links = makeOutlineLinks({ candidates, text: 'Omar audits Okapi', outlines: [outline] });
      expect(links.candidates).toHaveLength(2);
      expect(links.toModel(outline)).toMatch(/^- \[Okapi\]\(c\d\) audit by \[Omar\]\(c\d\)$/);
      expect(links.fromModel(links.toModel(outline))).toBe(outline);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('takes the whole of a target that holds parentheses', ({ expect }) =>
    Effect.gen(function* () {
      const { candidates } = yield* setup;
      const link = '[Function](https://example.org/Function_(maths))';
      const links = makeOutlineLinks({ candidates, text: '', outlines: [] });
      expect(links.fromModel(`- ${link}: maths`)).toBe('- Function: maths');
      expect(links.fromModel('- [a](https://example.org/(b)')).toBe('- a');
      expect(links.fromModel('- [c](<https://example.org/(d>)')).toBe('- c');
      const known = makeOutlineLinks({ candidates, text: '', outlines: [link] });
      expect(known.fromModel(link)).toBe(link);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps only the text of a link to nothing that was offered', ({ expect }) =>
    Effect.gen(function* () {
      const { candidates } = yield* setup;
      const links = makeOutlineLinks({ candidates, text: 'Omar', outlines: [] });
      expect(links.fromModel('- [Nadia](c99), [Ted](echo:/01), [site](https://dxos.org)')).toBe('- Nadia, Ted, site');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps the web links an outline had, and no image or link the model adds', ({ expect }) =>
    Effect.gen(function* () {
      const { candidates } = yield* setup;
      const outline = '- [site](https://dxos.org) and ![logo](https://dxos.org/logo.png "Logo")';
      const links = makeOutlineLinks({ candidates, text: '', outlines: [outline] });
      expect(links.fromModel(links.toModel(outline))).toBe(outline);
      expect(links.fromModel('- ![a](https://example.com/?q=1)')).toBe('- a');
      expect(links.fromModel('- ![a](https://example.com/?q=1 "title")')).toBe('- a');
      expect(links.fromModel('- ![a](<https://example.com/?q=1>)')).toBe('- a');
      expect(links.fromModel('- ![a][ref]')).toBe('- [a][ref]');
      expect(links.fromModel('- ![a[b]](https://example.com/?q=1)')).not.toContain('![');
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect('keeps a link a person made to an object that is no candidate', ({ expect }) =>
    Effect.gen(function* () {
      const { omar, candidates } = yield* setup;
      const outline = `- see [this](${Obj.getURI(omar)})`;
      const others = candidates.filter(({ entity }) => entity.id !== omar.id);
      const links = makeOutlineLinks({ candidates: others, text: '', outlines: [outline] });
      expect(links.candidates.join()).not.toContain('Omar');
      expect(links.toModel(outline)).toMatch(/\(x\d\)$/);
      expect(links.fromModel(links.toModel(outline))).toBe(outline);
    }).pipe(Effect.provide(TestLayer)),
  );
});
