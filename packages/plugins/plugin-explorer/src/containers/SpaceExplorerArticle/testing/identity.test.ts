//
// Copyright 2026 DXOS.org
//

import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, test } from 'vitest';

import { Obj, Type } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Person } from '@dxos/types';

import { ALIEN_LABS, COMPANY_TYPES, loadAccess } from './alienlabs/company.ts';
import { DIRECTORY_SOURCE, GITHUB_SOURCE, SLACK_SOURCE, SOURCES } from './alienlabs/mounts.ts';
import { SlackProfile } from './alienlabs/types.ts';
import { identify, lookup, objectId } from './identity.ts';
import { type MountSource, assemble } from './mapping.ts';
import * as Provenance from './Provenance.ts';
import { seedWorkspace } from './seed.ts';
import { viewOf } from './view.ts';

const { objects: COMPANY, findActor, findObject } = ALIEN_LABS;

const PERSON = Type.getTypename(Person.Person);
const TYPES = new Map(COMPANY_TYPES.map((type) => [Type.getTypename(type), type]));

/** The ids of the people of these mounts, by each key they have. */
const idsOf = async (sources: readonly MountSource[]) => {
  const ids = new Map<string, Obj.ID>();
  for (const object of assemble(sources).filter(({ typename }) => typename === PERSON)) {
    const id = await EffectEx.runPromise(identify(object));
    object.parts.flatMap(({ keys }) => keys).forEach((key) => ids.set(`${key.source} ${key.id}`, id));
  }
  return ids;
};

describe('objectId', () => {
  test('is the first 16 bytes of the hash of the typename and the key', async ({ expect }) => {
    const id = await EffectEx.runPromise(objectId(PERSON, { source: DIRECTORY_SOURCE, id: 'emp_omar' }));
    const digest = createHash('sha256')
      .update(JSON.stringify([PERSON, DIRECTORY_SOURCE, 'emp_omar']))
      .digest('hex');
    const bits = [...id].reduce(
      (value, char) => (value << 5n) | BigInt('0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(char)),
      0n,
    );
    expect(bits.toString(16).padStart(32, '0')).toBe(digest.slice(0, 32));
    expect(findObject(PERSON, { source: DIRECTORY_SOURCE, id: 'emp_omar' })?.id).toBe(id);
  });

  test('does not change for a person of the directory when the GitHub mount is added', async ({ expect }) => {
    const mounts = (...names: string[]) => SOURCES.filter(({ mount }) => names.includes(mount.name));
    const before = await idsOf(mounts('directory'));
    const after = await idsOf(mounts('directory', 'github'));
    expect(before.size).toBeGreaterThan(0);
    for (const [key, id] of before) {
      expect(after.get(key)).toBe(id);
    }
  });

  test('tells every object of the company from every other', ({ expect }) => {
    expect(new Set(COMPANY.map(({ id }) => id)).size).toBe(COMPANY.length);
  });
});

describe('a reader space', () => {
  let builder: EchoTestBuilder;

  beforeAll(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterAll(async () => {
    await builder.close();
  });

  /** A space with what the reader has of the people, who refer to nothing; of everything where no reader is named. */
  const seed = async (reader?: string) => {
    const peer = await builder.createPeer({ types: [...COMPANY_TYPES] });
    const db = await peer.createDatabase();
    const all = viewOf(await loadAccess(), findActor(reader));
    const view = reader
      ? { ...all, objects: all.objects.map((object) => (object?.typename === PERSON ? object : undefined)) }
      : all;
    seedWorkspace(db, view);
    await db.flush({ indexes: true });
    return { db, view };
  };

  test('every key of every object finds it', async ({ expect }) => {
    const { db, view } = await seed();
    const found = await Promise.all(
      view.objects.flatMap((object, index) => {
        const type = object && TYPES.get(object.typename);
        return type
          ? object.keys.map(async (key) => ({
              id: COMPANY[index].id,
              found: (await EffectEx.runPromise(lookup(db, type, key)))?.id,
            }))
          : [];
      }),
    );
    expect(found.length).toBeGreaterThan(COMPANY.length);
    expect(found.filter(({ id, found }) => id !== found)).toEqual([]);
  });

  test('gives a person the same id for two readers, by any key', async ({ expect }) => {
    const [omar, petra] = [await seed('emp_omar'), await seed('emp_petra')];
    const by = (db: typeof omar.db, source: string, id: string) =>
      EffectEx.runPromise(lookup(db, Person.Person, { source, id }));
    const one = await by(omar.db, GITHUB_SOURCE, 'fxa');
    const other = await by(petra.db, SLACK_SOURCE, 'U0FELIX');
    expect(one?.id).toBeDefined();
    expect(other?.id).toBe(one?.id);
  });

  test('holds the conflicts of the fixture on the object, field and facet', async ({ expect }) => {
    const { db } = await seed('emp_omar');
    const dario = await EffectEx.runPromise(lookup(db, Person.Person, { source: SLACK_SOURCE, id: 'U0DKESSLER' }));
    expect(dario && Obj.isObject(dario) && Obj.getLabel(dario)).toBe('Dario Kessler');
    const provenance = dario && Provenance.of(dario);
    expect(provenance?.fields.jobTitle).toMatchObject({ mount: 'directory' });
    expect(provenance?.conflicts).toMatchObject([
      { field: 'jobTitle', value: 'VP Sales, Americas', origin: { mount: 'crm', table: 'users', column: 'title' } },
      { facet: SlackProfile.id, value: { handle: 'dkessler' }, origin: { mount: 'slack', table: 'users' } },
    ]);
  });
});
