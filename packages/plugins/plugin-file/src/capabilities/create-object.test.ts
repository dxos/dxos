//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Blob, Collection, Filter, Obj, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as ClientEvents from '@dxos/plugin-client/ClientEvents';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceEvents from '@dxos/plugin-space/SpaceEvents';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as Harness from '@dxos/plugin-testing/Harness';
import { File } from '@dxos/types';

import * as FilePlugin from '#meta';
import { FileCapabilities } from '#types';

await Harness.preload({
  plugins: [ClientPlugin.make({ types: [Collection.Collection] }), SpacePlugin.make({}), FilePlugin.make()],
});

describe('create File entry', () => {
  test('one drop of several files stores each in the target, in drop order', async ({ expect }) => {
    const harness = await Harness.createComposerTestApp({
      plugins: [ClientPlugin.make({ types: [Collection.Collection] }), SpacePlugin.make({}), FilePlugin.make()],
    });
    await using _harness = harness;
    harness.capabilities.contribute({
      module: 'test',
      interface: FileCapabilities.Backend,
      implementation: { name: 'Inline (ECHO)', storage: Blob.Storage.inline },
    });
    const { defaultSpace } = await EffectEx.runAndForwardErrors(
      initializeIdentity(harness.get(ClientCapabilities.Client)),
    );
    await harness.waitForEvent(ClientEvents.SpacesAvailable);

    // The dialog fires this when it opens; the entry is contributed only then.
    await harness.fire(SpaceEvents.CreateObjectRequested);
    const entry = harness
      .getAll(SpaceCapabilities.CreateObjectEntry)
      .find(({ id }) => id === Type.getTypename(File.File));
    if (!entry) {
      throw new Error('plugin-file contributes no create entry for File');
    }
    const collection = defaultSpace.db.add(Collection.make({ name: 'Uploads', objects: [] }));
    const files = ['a.txt', 'b.txt', 'c.txt'].map(
      (name) => new globalThis.File([new TextEncoder().encode(name)], name, { type: 'text/plain' }),
    );

    const result = await harness.runPromise(entry.createObject({ files }, { db: defaultSpace.db, target: collection }));

    expect(result.object && Obj.getLabel(result.object)).toBe('a.txt');
    const stored = await defaultSpace.db.query(Filter.type(File.File)).run();
    expect(stored.map((file) => file.name).sort()).toEqual(['a.txt', 'b.txt', 'c.txt']);
    const listed = await Promise.all(collection.objects.map((ref) => ref.load()));
    expect(listed.map((object) => Obj.getLabel(object))).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });
});
