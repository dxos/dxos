//
// Copyright 2026 DXOS.org
//

import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import { describe, onTestFinished, test } from 'vitest';

import * as Skill from '@dxos/compute/Skill';
import { DXN, Filter, Obj, Query, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { makeOpenAlexService } from '@dxos/echo-orm/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { Publication } from '#types';

import * as OpenAlexMount from '../mount/OpenAlexMount.ts';
import * as OpenAlexSkill from './OpenAlexSkill.ts';

describe('OpenAlexSkill', () => {
  test('gives the query tool and names every type of the catalog', ({ expect }) => {
    const skill = OpenAlexSkill.make();
    expect(skill.tools).toEqual(Skill.toolDefinitions({ operations: [SpaceOperation.QueryObjects] }));
    // The query tool asks by type, and a relation is found from one of its ends.
    for (const type of OpenAlexMount.types.filter((type) => !Type.isRelation(type))) {
      expect(skill.instructions.source.target?.content).toContain(Type.getTypename(type));
    }
  });

  // The shape the query tool sends: a bare typename, with and without text.
  test('a query by typename reaches the catalog, and a query by text alone does not', async ({ expect }) => {
    const builder = await new EchoTestBuilder().open();
    onTestFinished(async () => {
      await builder.close();
    });
    const { db } = await builder.createDatabase({ types: OpenAlexMount.types });
    const service = makeOpenAlexService({ institutions: 5, authors: 30, works: 60 });
    const scope = Scope.makeUnsafe();
    onTestFinished(() => EffectEx.runPromise(Scope.close(scope, Exit.void)));
    await EffectEx.runPromise(OpenAlexMount.attach(db, { fetch: service.fetch }).pipe(Scope.provide(scope)));

    const typed = Filter.type(DXN.make(Type.getTypename(Publication.Publication)));
    const [first] = await db.query(Query.select(typed).limit(1)).run();
    const [word] = Obj.getLabel(first)?.split(' ') ?? [];
    expect(word).toBeTruthy();

    const text = Filter.text(word, { type: 'full-text' });
    const found = await db.query(Query.select(text).select(typed).limit(10)).run();
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((row) => Obj.getLabel(row)?.includes(word))).toBe(true);

    expect(await db.query(Query.select(text).limit(10)).run()).toHaveLength(0);
  });
});
