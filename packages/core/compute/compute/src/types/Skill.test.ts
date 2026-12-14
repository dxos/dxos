//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Database, DXN, Obj, Ref, Type } from '@dxos/echo';
import { registryLayer } from '@dxos/echo-client';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Text } from '@dxos/schema';

import * as Operation from '../Operation.ts';
import * as Skill from './Skill.ts';

const SKILL_KEY = 'org.dxos.skill.example';

/** A type declaring {@link SKILL_KEY}, so `resolveAnnotatedSkills` has a key to look up. */
class Annotated extends Type.makeObject<Annotated>(DXN.make('org.dxos.type.test.annotated', '0.1.0'))(
  Schema.Struct({ name: Schema.optional(Schema.String) }).pipe(Skill.SkillsAnnotation.set([SKILL_KEY])),
) {}

describe('Skill', () => {
  describe('mcpPrompt', () => {
    // The flag rides in the object's meta rather than as a schema field, so a skill stored in a
    // space carries it too — `Definition` is a build-time factory type and could not.
    test('opting in is readable off the constructed skill', ({ expect }) => {
      const skill = Skill.make({ key: 'org.dxos.skill.example', name: 'Example', mcpPrompt: true });
      expect(Skill.isMcpPrompt(skill)).toBe(true);
    });

    test('a skill that does not opt in is not projected', ({ expect }) => {
      // Absence is the default, not an error: most skills are written for an in-app chat runtime
      // and assume tools an MCP client does not have.
      const skill = Skill.make({ key: 'org.dxos.skill.example', name: 'Example' });
      expect(Skill.isMcpPrompt(skill)).toBe(false);
    });

    test('opting out explicitly reads as not projected', ({ expect }) => {
      const skill = Skill.make({ key: 'org.dxos.skill.example', name: 'Example', mcpPrompt: false });
      expect(Skill.isMcpPrompt(skill)).toBe(false);
    });
  });

  describe('resolveAnnotatedSkills', () => {
    test('a key only the registry serves binds by registry URI', async ({ expect }) => {
      const uris = await resolve({ registry: [Skill.make({ key: SKILL_KEY, name: 'Registry' })] });
      expect(uris).toEqual([Skill.registryURI(SKILL_KEY)]);
    });

    test('a space copy wins over the registry, so a fork carries the user edits', async ({ expect }) => {
      const uris = await resolve({
        registry: [Skill.make({ key: SKILL_KEY, name: 'Registry' })],
        space: [Skill.make({ key: SKILL_KEY, name: 'Fork' })],
      });
      expect(uris).toHaveLength(1);
      expect(uris[0]).not.toBe(Skill.registryURI(SKILL_KEY));
    });

    test('a key neither source serves contributes nothing', async ({ expect }) => {
      expect(await resolve()).toEqual([]);
    });
  });

  describe('resources', () => {
    const SPEC_KEY = 'org.dxos.plugin.example.spec';
    const makeSkill = () =>
      Skill.make({
        key: SKILL_KEY,
        name: 'Example',
        resources: { 'rules.md': 'Be brief.', 'spec': Ref.fromURI(Skill.registryURI(SPEC_KEY)) },
      });

    test('a registry link the registry does not hold is not listed and reads as absent', async ({ expect }) => {
      const skill = makeSkill();
      const { names, spec } = await readResources(skill, []);
      expect(names).toEqual(['rules.md']);
      expect(spec).toBeUndefined();
    });

    test('a registry link reads once the registry holds its object', async ({ expect }) => {
      const skill = makeSkill();
      const spec = Obj.make(Text.Text, { [Obj.Meta]: { key: SPEC_KEY }, content: '# Example spec' });
      const result = await readResources(skill, [spec]);
      expect(result.names).toEqual(['rules.md', 'spec']);
      expect(result.spec).toBe('# Example spec');
    });
  });
});

/** The skill's readable resource names and its `spec` text, against a registry holding `registered`. */
const readResources = (skill: Skill.Skill, registered: Obj.Unknown[]) =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      return {
        names: yield* Skill.getAvailableResourceNames(skill),
        spec: yield* Skill.loadResource(skill, 'spec'),
      };
    }).pipe(
      Effect.provide(
        Layer.mergeAll(TestDatabaseLayer({ types: [Skill.Skill, Text.Text] }), registryLayer({ initial: registered })),
      ),
    ),
  );

/** Resolves against a database holding `space` and a registry holding `registry`. */
const resolve = ({ registry = [], space = [] }: { registry?: Skill.Skill[]; space?: Skill.Skill[] } = {}) =>
  EffectEx.runPromise(
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      space.forEach((skill) => db.add(skill));
      const subject = db.add(Obj.make(Annotated, {}));
      yield* Database.flush();
      const refs = yield* Skill.resolveAnnotatedSkills(subject);
      return refs.map((ref) => ref.uri);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(TestDatabaseLayer({ types: [Annotated, Skill.Skill] }), registryLayer({ initial: registry })),
      ),
    ),
  );

describe('toolName', () => {
  const makeOp = (key: string) =>
    Operation.make({
      meta: { key: DXN.make(key as any), name: 'Display Copy' },
      input: Schema.Void,
      output: Schema.Void,
    });

  test('strips the constant operation prefix and kebab-cases each segment', ({ expect }) => {
    expect(Skill.toolNameFromKey('org.dxos.operation.compute.create')).toBe('compute-create');
    expect(Skill.toolNameFromKey('org.dxos.operation.compute.addArtifact')).toBe('compute-add-artifact');
    expect(Skill.toolNameFromKey('org.dxos.operation.assistantToolkit.runInstructions')).toBe(
      'assistant-toolkit-run-instructions',
    );
  });

  // The name must not track display copy: that was what made rewording a label rename the tool.
  test('is independent of meta.name', ({ expect }) => {
    const op = Operation.make({
      meta: { key: DXN.make('com.example.operation.compute.create'), name: 'Something Else Entirely' },
      input: Schema.Void,
      output: Schema.Void,
    });
    expect(Skill.toolName(op)).toBe('com-example-operation-compute-create');
  });

  test('a key outside the prefix keeps every segment', ({ expect }) => {
    expect(Skill.toolName(makeOp('com.example.operation.random'))).toBe('com-example-operation-random');
  });

  test('the namespace segment separates verbs that used to collide', ({ expect }) => {
    const names = ['markdown', 'script', 'sheet'].map((ns) =>
      Skill.toolName(makeOp(`org.dxos.operation.${ns}.create`)),
    );
    expect(new Set(names).size).toBe(3);
  });
});

describe('findToolNameCollisions', () => {
  const makeOp = (key: string) =>
    Operation.make({ meta: { key: DXN.make(key as any) }, input: Schema.Void, output: Schema.Void });

  // One operation bound by two skills reaches the check twice; that is the same tool, not a clash.
  test('a repeated binding of one operation is not a collision', ({ expect }) => {
    const op = makeOp('org.dxos.operation.compute.create');
    expect(Skill.findToolNameCollisions([op, op]).size).toBe(0);
  });

  test('reports nothing for distinct names', ({ expect }) => {
    const collisions = Skill.findToolNameCollisions([
      makeOp('org.dxos.operation.compute.create'),
      makeOp('org.dxos.operation.compute.remove'),
    ]);
    expect(collisions.size).toBe(0);
  });

  // Kebab-casing is not injective: a camelCase segment and an already-hyphenated one converge. No key
  // carries a hyphen today — the `operation-key-shape` rule forbids it — so this constructs the pair
  // rather than borrowing a real one, and stands as the regression test if one ever slips back in.
  test('catches a camelCase segment converging with an already-hyphenated one', ({ expect }) => {
    const collisions = Skill.findToolNameCollisions([
      makeOp('org.dxos.operation.computeSearch.fetch'),
      makeOp('org.dxos.operation.compute-search.fetch'),
    ]);
    expect([...collisions.keys()]).toEqual(['compute-search-fetch']);
    expect(collisions.get('compute-search-fetch')).toHaveLength(2);
  });
});

describe('tryToolNameFromKey', () => {
  test('derives the same name as toolNameFromKey for a well-formed key', ({ expect }) => {
    expect(Skill.tryToolNameFromKey('org.dxos.operation.compute.create')).toBe('compute-create');
  });

  // Registry records arrive as JSON, so a key that cannot yield a valid name must cost only its own
  // tool — the throwing variant would abort every tool in the projection.
  test('returns undefined for a key that cannot yield a valid name', ({ expect }) => {
    expect(Skill.tryToolNameFromKey('org.dxos.operation.9bad.go')).toBeUndefined();
    expect(Skill.tryToolNameFromKey('')).toBeUndefined();
    expect(() => Skill.toolNameFromKey('org.dxos.operation.9bad.go')).toThrow();
  });
});
