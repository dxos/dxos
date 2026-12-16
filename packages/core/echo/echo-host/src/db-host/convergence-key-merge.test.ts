//
// Copyright 2026 DXOS.org
//

import { next as A } from '@automerge/automerge';
import { type DocHandle, Repo, initSubduction } from '@automerge/automerge-repo';
import { beforeAll, describe, test } from 'vitest';

import { Context } from '@dxos/context';
import { DatabaseDirectory, type EntityStructure } from '@dxos/echo-protocol';
import { type EntityMeta } from '@dxos/index-core';
import { EntityId, SpaceId, URI } from '@dxos/keys';

import { ConvergenceKeyMerger, type ConvergenceKeyMergerDeps, deriveCreationHeads } from './convergence-key-merge.ts';

const KEY = 'example.com/thing/main';
const SPACE_ID = SpaceId.random();

// Fixed ULIDs with a known ordering: A < B < C, so A is the canonical winner.
const ID_A = EntityId.make('01J00000000000000000000000');
const ID_B = EntityId.make('01J00000000000000000000001');
const ID_C = EntityId.make('01J00000000000000000000002');

const makeEntity = (convergenceKey: string, data: Record<string, unknown>): EntityStructure => ({
  system: { kind: 'object' },
  meta: { keys: [], convergenceKey },
  data,
});

type Fixture = {
  handles: Map<EntityId, DocHandle<DatabaseDirectory>>;
  group: { objectId: EntityId; documentId: string }[];
  context: ConvergenceKeyMergerDeps;
};

/**
 * One document per entity, mirroring production layout, in the given group order.
 */
const setup = (entities: [EntityId, EntityStructure][]): Fixture => {
  const repo = new Repo({ network: [] });
  const handles = new Map<EntityId, DocHandle<DatabaseDirectory>>();
  const byDocumentId = new Map<string, DocHandle<DatabaseDirectory>>();
  const group: { objectId: EntityId; documentId: string }[] = [];
  for (const [objectId, entity] of entities) {
    const handle = repo.create<DatabaseDirectory>(DatabaseDirectory.make({ objects: { [objectId]: entity } }));
    handles.set(objectId, handle);
    byDocumentId.set(handle.documentId, handle);
    group.push({ objectId, documentId: handle.documentId });
  }
  return {
    handles,
    group,
    context: {
      loadDoc: async (_ctx, documentId) => byDocumentId.get(documentId) ?? null,
      flushDoc: async () => {},
      queryByConvergenceKeys: async () => [],
      queryReferrers: async () => [],
    },
  };
};

const entityOf = (fixture: Fixture, id: EntityId): EntityStructure | undefined =>
  fixture.handles.get(id)?.doc()?.objects?.[id];

const edit = (fixture: Fixture, id: EntityId, mutate: (entity: EntityStructure) => void): void => {
  fixture.handles.get(id)?.change((doc) => {
    const entity = doc.objects?.[id];
    if (entity) {
      mutate(entity);
    }
  });
};

/** Redirect an entity in place, capturing the watermark the way the production merge does. */
const redirect = (fixture: Fixture, id: EntityId, winner: EntityId): void => {
  const handle = fixture.handles.get(id);
  if (!handle) {
    return;
  }
  const heads = A.getHeads(handle.doc());
  handle.change((doc) => {
    const entity = doc.objects?.[id];
    if (entity?.system) {
      entity.system.mergedInto = winner;
      entity.system.mergedAtHeads = [...heads];
      entity.system.deleted = true;
    }
  });
};

/** Splices a data field directly (bypassing `edit`, which only exposes the entity, not the doc). */
const spliceText = (
  fixture: Fixture,
  id: EntityId,
  field: string,
  index: number,
  del: number,
  insert?: string,
): void => {
  const handle = fixture.handles.get(id);
  if (!handle) {
    throw new Error('fixture is missing the handle');
  }
  handle.change((doc) => {
    A.splice(doc, ['objects', id, 'data', field], index, del, insert);
  });
};

// Subduction-fork `Repo` constructs a `MemorySigner` internally; WASM must be initialized first
// or the constructor throws on `memorysigner_new`.
beforeAll(async () => {
  await initSubduction();
});

describe('ConvergenceKeyMerger.mergeGroup', () => {
  test('an edit landing while another document loads is folded and covered by the watermark', async ({ expect }) => {
    // The loser loads first; the edit lands during the winner's load. The merge must compute
    // from the post-edit state — reading at load time would put the edit below the tombstone's
    // watermark, where no later fold ever looks.
    const fixture = setup([
      [ID_B, makeEntity(KEY, { title: 'b' })],
      [ID_A, makeEntity(KEY, { title: 'a' })],
    ]);
    let loads = 0;
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      loadDoc: async (ctx, documentId) => {
        loads++;
        if (loads === 2) {
          edit(fixture, ID_B, (entity) => {
            entity.data.description = 'landed during load';
          });
        }
        return fixture.context.loadDoc(ctx, documentId);
      },
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );

    const winner = entityOf(fixture, ID_A);
    const loser = entityOf(fixture, ID_B);
    expect(winner?.data.title).toBe('a');
    expect(winner?.data.description).toBe('landed during load');
    expect(loser?.system?.mergedInto).toBe(ID_A);
    expect(loser?.system?.deleted).toBe(true);
    // Idempotent: the watermark covers the edit, so a re-run writes nothing.
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(false);
  });

  test('a straggler edit on a chain member collapsed in the same pass reaches the final winner', async ({ expect }) => {
    // C was already merged into B; a straggler edit landed on C's tombstone. The same pass then
    // merges B into A — the fold must follow C -> B -> A through the redirect written moments
    // earlier, and must not advance C's watermark on an aborted fold.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
      [ID_C, makeEntity(KEY, { title: 'c' })],
    ]);
    redirect(fixture, ID_C, ID_B);
    edit(fixture, ID_C, (entity) => {
      entity.data.description = 'straggler';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    const winner = entityOf(fixture, ID_A);
    expect(winner?.data.description).toBe('straggler');
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);
    // C's original redirect is preserved; resolution reaches A transitively.
    expect(entityOf(fixture, ID_C)?.system?.mergedInto).toBe(ID_B);
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(false);
  });

  test('the fold writes the value from the same state as the diff and the watermark', async ({ expect }) => {
    // A first straggler edit is followed by a second one landing during the winner's doc load.
    // Value, diff, and watermark must come from one state — folding the first value while
    // watermarking past the second would replace the newest edit with an older one, permanently.
    const fixture = setup([
      [ID_C, makeEntity(KEY, { title: 'c' })],
      [ID_A, makeEntity(KEY, { title: 'a' })],
    ]);
    redirect(fixture, ID_C, ID_A);
    edit(fixture, ID_C, (entity) => {
      entity.data.description = 'v1';
    });
    let loads = 0;
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      loadDoc: async (ctx, documentId) => {
        loads++;
        if (loads === 2) {
          edit(fixture, ID_C, (entity) => {
            entity.data.description = 'v2';
          });
        }
        return fixture.context.loadDoc(ctx, documentId);
      },
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );

    expect(entityOf(fixture, ID_A)?.data.description).toBe('v2');
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(false);
  });

  test('a fold blocked by a deleted winner leaves the watermark alone for a later pass', async ({ expect }) => {
    // The redirect target is user-deleted, so the straggler edit cannot fold — but the restored
    // tombstone must still be re-asserted, and the edit must stay above the watermark so it
    // folds once the winner is restored.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_C, makeEntity(KEY, { title: 'c' })],
    ]);
    redirect(fixture, ID_C, ID_A);
    edit(fixture, ID_A, (entity) => {
      if (entity.system) {
        entity.system.deleted = true;
      }
    });
    edit(fixture, ID_C, (entity) => {
      if (entity.system) {
        entity.system.deleted = false; // A `db.add` restore.
      }
      entity.data.description = 'straggler';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);
    expect(entityOf(fixture, ID_C)?.system?.deleted).toBe(true);
    expect(entityOf(fixture, ID_A)?.data.description).toBeUndefined();

    edit(fixture, ID_A, (entity) => {
      if (entity.system) {
        entity.system.deleted = false;
      }
    });
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);
    expect(entityOf(fixture, ID_A)?.data.description).toBe('straggler');
  });

  test('a winner whose stored meta predates the keys array still absorbs foreign keys', async ({ expect }) => {
    // Parsed from JSON because the on-disk shape (a key without a `keys` array) has no static type.
    const legacyWinner: EntityStructure = JSON.parse(
      JSON.stringify({ system: { kind: 'object' }, meta: { convergenceKey: KEY }, data: { title: 'a' } }),
    );
    const fixture = setup([
      [ID_A, legacyWinner],
      [
        ID_B,
        {
          ...makeEntity(KEY, { title: 'b' }),
          meta: { keys: [{ source: 'example.com', id: '1' }], convergenceKey: KEY },
        },
      ],
    ]);

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    expect(entityOf(fixture, ID_A)?.meta?.keys).toEqual([{ source: 'example.com', id: '1' }]);
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);
  });

  test('a loser re-keyed during the durability flush is not tombstoned', async ({ expect }) => {
    // Re-keying declares a different identity; converting it into a redirect would destroy an
    // entity the user just split off.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      flushDoc: async () => {
        edit(fixture, ID_B, (entity) => {
          entity.meta.convergenceKey = 'example.com/thing/other';
        });
      },
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group);

    const rekeyed = entityOf(fixture, ID_B);
    expect(rekeyed?.system?.mergedInto).toBeUndefined();
    expect(rekeyed?.system?.deleted).toBeFalsy();
  });

  test('losers are not tombstoned under a winner deleted during the flush', async ({ expect }) => {
    // Deletion is respected, not merged: tombstoning the losers under a deleted winner would
    // make every copy invisible at once.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      flushDoc: async () => {
        edit(fixture, ID_A, (entity) => {
          if (entity.system) {
            entity.system.deleted = true;
          }
        });
      },
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group);

    const survivor = entityOf(fixture, ID_B);
    expect(survivor?.system?.mergedInto).toBeUndefined();
    expect(survivor?.system?.deleted).toBeFalsy();
  });

  test('loser tombstones are flushed before the group reports serviced', async ({ expect }) => {
    // The orchestrator clears the durable intent when the group reports serviced, so the
    // tombstones must already be on disk — an intent must never die before the tombstone it
    // claims exists. The winner's fold flushes first, then every loser document, each already
    // carrying its tombstone at flush time.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
      [ID_C, makeEntity(KEY, { title: 'c' })],
    ]);
    const flushed: string[] = [];
    const tombstonedAtFlush = new Map<EntityId, boolean>();
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      flushDoc: async (_ctx, documentId) => {
        flushed.push(documentId);
        const member = fixture.group.find((entry) => entry.documentId === documentId);
        if (member) {
          tombstonedAtFlush.set(member.objectId, entityOf(fixture, member.objectId)?.system?.deleted === true);
        }
      },
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );

    const documentIdOf = (id: EntityId) => fixture.handles.get(id)?.documentId;
    expect(flushed[0]).toBe(documentIdOf(ID_A));
    expect(new Set(flushed.slice(1))).toEqual(new Set([documentIdOf(ID_B), documentIdOf(ID_C)]));
    expect(tombstonedAtFlush.get(ID_B)).toBe(true);
    expect(tombstonedAtFlush.get(ID_C)).toBe(true);
  });

  test('a stale surviving watermark from a concurrent merge never re-folds already-folded edits', async ({
    expect,
  }) => {
    // Two peers merge the same pair concurrently: each records its own `mergedAtHeads`, and
    // automerge keeps one value plus a conflict. Diffing from the union of both means an edit
    // the other peer already folded is never re-presented — a re-fold from the stale surviving
    // watermark would overwrite the newer winner edit ('v3') with the loser's old value ('v2').
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'v1' })],
    ]);
    const handleB = fixture.handles.get(ID_B);
    if (!handleB) {
      throw new Error('fixture is missing the loser handle');
    }

    // Peer 2's view: sees a later edit ('v2'), merges, and records a watermark covering it.
    let fork = A.clone(handleB.doc());
    fork = A.change(fork, (doc) => {
      const entity = doc.objects?.[ID_B];
      if (entity) {
        entity.data.title = 'v2';
      }
    });
    const peer2Watermark = A.getHeads(fork);
    fork = A.change(fork, (doc) => {
      const entity = doc.objects?.[ID_B];
      if (entity?.system) {
        entity.system.mergedInto = ID_A;
        entity.system.mergedAtHeads = [...peer2Watermark];
        entity.system.deleted = true;
      }
    });

    // Peer 1's view (this host): never saw 'v2'. The extra edits pump the op counter so peer 1's
    // register write deterministically survives the conflict — leaving the STALE watermark.
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'n1';
    });
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'n2';
    });
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'n3';
    });
    const peer1Watermark = A.getHeads(handleB.doc());
    redirect(fixture, ID_B, ID_A);

    // The concurrent states meet; peer 2's fold ('v2') replicated onto the winner too, and a
    // user has since edited the winner to 'v3'.
    handleB.update((doc) => A.merge(doc, fork));
    edit(fixture, ID_A, (entity) => {
      entity.data.title = 'v2';
    });
    edit(fixture, ID_A, (entity) => {
      entity.data.title = 'v3';
    });

    // Precondition for the scenario: the stale watermark survived, the other rides as a conflict.
    const loser = entityOf(fixture, ID_B);
    expect([...(loser?.system?.mergedAtHeads ?? [])]).toEqual(peer1Watermark);
    expect(loser?.system && A.getConflicts(loser.system, 'mergedAtHeads')).toBeDefined();

    // Nothing is above the union, so the pass folds nothing and 'v3' stands.
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(false);
    expect(entityOf(fixture, ID_A)?.data.title).toBe('v3');

    // The union must not over-suppress: a genuinely new straggler edit, above both watermarks,
    // still folds — without re-presenting the already-folded title.
    edit(fixture, ID_B, (entity) => {
      entity.data.description = 'late';
    });
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);
    expect(entityOf(fixture, ID_A)?.data.description).toBe('late');
    expect(entityOf(fixture, ID_A)?.data.title).toBe('v3');
  });

  test('a fold flushes the advanced watermark before the group reports serviced', async ({ expect }) => {
    // Same dual on the fold path: the watermark advance claims the fold happened, so it must be
    // durable before the intent that would retry it is cleared.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    redirect(fixture, ID_B, ID_A);
    edit(fixture, ID_B, (entity) => {
      entity.data.title = 'straggler';
    });
    const flushed: string[] = [];
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      flushDoc: async (_ctx, documentId) => {
        flushed.push(documentId);
      },
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );

    expect(entityOf(fixture, ID_A)?.data.title).toBe('straggler');
    const documentIdOf = (id: EntityId) => fixture.handles.get(id)?.documentId;
    expect(flushed).toEqual([documentIdOf(ID_A), documentIdOf(ID_B)]);
  });
});

describe('ConvergenceKeyMerger reference rewriting', () => {
  const REFERRER_KEY = 'example.com/thing/referrer';
  const ID_REF = EntityId.make('01J00000000000000000000009');

  /** A fixture whose third entity is a referrer outside the merge group. */
  const setupWithReferrer = (referrerData: Record<string, unknown>) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
      [ID_REF, makeEntity(REFERRER_KEY, referrerData)],
    ]);
    const group = fixture.group.slice(0, 2);
    const referrers = (propPaths: string[][]) => async (_spaceId: SpaceId, targetId: EntityId) =>
      targetId === ID_B ? [{ objectId: ID_REF, documentId: fixture.group[2].documentId, propPaths }] : [];
    return { fixture, group, referrers };
  };

  const localRef = (id: EntityId) => ({ '/': `echo:///${id}` });

  test('referrers of a loser are repointed at the winner, nested and array paths included', async ({ expect }) => {
    const { fixture, group, referrers } = setupWithReferrer({
      owner: localRef(ID_B),
      nested: { link: localRef(ID_B) },
      // The sibling entry names an id outside the group, so over-rewriting would be visible.
      items: [localRef(ID_B), localRef(ID_C)],
    });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner'], ['nested', 'link'], ['items', '0']]),
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group)).toBe(true);

    const referrer = entityOf(fixture, ID_REF);
    expect(referrer?.data.owner).toEqual(localRef(ID_A));
    expect((referrer?.data.nested as { link: unknown }).link).toEqual(localRef(ID_A));
    expect((referrer?.data.items as unknown[])[0]).toEqual(localRef(ID_A));
    expect((referrer?.data.items as unknown[])[1]).toEqual(localRef(ID_C));
  });

  test('a space-qualified reference keeps its qualification', async ({ expect }) => {
    const { fixture, group, referrers } = setupWithReferrer({
      owner: { '/': `echo://${SPACE_ID}/${ID_B}` },
    });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner']]),
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual({ '/': `echo://${SPACE_ID}/${ID_A}` });
  });

  test('a stale index row — the path no longer holds a ref to the loser — writes nothing', async ({ expect }) => {
    const { fixture, group, referrers } = setupWithReferrer({
      owner: localRef(ID_A),
      title: 'not a ref',
    });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner'], ['title'], ['gone']]),
    };
    const before = A.getHeads(fixture.handles.get(ID_REF)!.doc());

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(A.getHeads(fixture.handles.get(ID_REF)!.doc())).toEqual(before);
  });

  test('a tombstoned referrer is left alone', async ({ expect }) => {
    const { fixture, group, referrers } = setupWithReferrer({ owner: localRef(ID_B) });
    edit(fixture, ID_REF, (entity) => {
      if (entity.system) {
        entity.system.deleted = true;
      }
    });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner']]),
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual(localRef(ID_B));
  });

  test('a merged-away referrer is never written', async ({ expect }) => {
    // Writing to a redirected referrer would land above its own fold watermark and be carried
    // into its winner as if it were a straggler's edit — the reason the skip rule exists.
    const { fixture, group, referrers } = setupWithReferrer({ owner: localRef(ID_B) });
    edit(fixture, ID_REF, (entity) => {
      if (entity.system) {
        entity.system.mergedInto = ID_A;
      }
    });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner']]),
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual(localRef(ID_B));
  });

  test('referrers of a loser whose tombstone was declined are not repointed', async ({ expect }) => {
    // The loser is re-keyed while the winner's flush is in flight, so the tombstone callback
    // declines and B stays live with no redirect. Rewriting its referrers would sever their
    // linkage to a live entity with no redirect to resolve back through.
    const { fixture, group, referrers } = setupWithReferrer({ owner: localRef(ID_B) });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner']]),
      flushDoc: async () => {
        edit(fixture, ID_B, (entity) => {
          if (entity.meta) {
            entity.meta.convergenceKey = 'example.com/thing/forked';
          }
        });
      },
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBeUndefined();
    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual(localRef(ID_B));
  });

  test('a referrer inside the merge group reuses its lease and is rewritten', async ({ expect }) => {
    // The winner itself refers to the loser: the rewrite must reuse the group's lease (never
    // double-dispose it) and repoint the ref like any other referrer's.
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a', prev: localRef(ID_B) })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: async (_spaceId, targetId) =>
        targetId === ID_B ? [{ objectId: ID_A, documentId: fixture.group[0].documentId, propPaths: [['prev']] }] : [],
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );

    expect(entityOf(fixture, ID_A)?.data.prev).toEqual(localRef(ID_A));
  });

  test('a referrer lookup failure does not fail the merge', async ({ expect }) => {
    const { fixture, group } = setupWithReferrer({ owner: localRef(ID_B) });
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: async () => {
        throw new Error('index fault');
      },
    };

    expect(await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group)).toBe(true);
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);
    // The ref stays behind and still resolves through the redirect.
    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual(localRef(ID_B));
  });

  test('servicing a re-indexed loser re-covers referrers that arrived after the merge', async ({ expect }) => {
    // The merge already happened (B redirected to A); a late referrer to B indexes afterwards and
    // re-presents the key. The fold pass must rewrite it even with no data edits to fold.
    const { fixture, group, referrers } = setupWithReferrer({ owner: localRef(ID_B) });
    redirect(fixture, ID_B, ID_A);
    const context: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      queryReferrers: referrers([['owner']]),
    };

    await new ConvergenceKeyMerger(context).mergeGroup(Context.default(), SPACE_ID, KEY, group);

    expect(entityOf(fixture, ID_REF)?.data.owner).toEqual(localRef(ID_A));
  });
});

describe('ConvergenceKeyMerger.mergeDuplicates', () => {
  test('a throwing group is reported un-serviced without blocking the rest of the batch', async ({ expect }) => {
    const spaceId = SpaceId.random();
    const goodKey = 'example.com/thing/good';
    const badKey = 'example.com/thing/bad';
    const good = setup([
      [ID_A, makeEntity(goodKey, { title: 'a' })],
      [ID_B, makeEntity(goodKey, { title: 'b' })],
    ]);
    const makeRow = (objectId: EntityId, documentId: string, convergenceKey: string): EntityMeta => ({
      recordId: 0,
      objectId,
      queueId: '',
      queueNamespace: '',
      spaceId,
      documentId,
      entityKind: 'object',
      typeDXN: URI.make('dxn:example.com/type/Test'),
      deleted: false,
      source: null,
      target: null,
      parent: null,
      convergenceKey,
      annotations: null,
      version: 0,
      createdAt: null,
      updatedAt: null,
      queuePosition: null,
      queueBranch: null,
    });
    const rows = [
      ...good.group.map(({ objectId, documentId }) => makeRow(objectId, documentId, goodKey)),
      makeRow(ID_C, 'automerge:unloadable-1', badKey),
      makeRow(EntityId.make('01J00000000000000000000003'), 'automerge:unloadable-2', badKey),
    ];

    const merger = new ConvergenceKeyMerger({
      queryByConvergenceKeys: async (_spaceId, keys) =>
        rows.filter(({ convergenceKey }) => convergenceKey !== null && keys.includes(convergenceKey)),
      loadDoc: async (ctx, documentId) => {
        if (String(documentId).startsWith('automerge:unloadable')) {
          throw new Error('storage fault');
        }
        return good.context.loadDoc(ctx, documentId);
      },
      flushDoc: async () => {},
      queryReferrers: async () => [],
    });
    const result = await merger.mergeDuplicates(Context.default(), new Map([[spaceId, new Set([goodKey, badKey])]]));

    expect(result.mergedGroups).toBe(1);
    expect(result.serviced.get(spaceId)?.has(goodKey)).toBe(true);
    expect(result.serviced.get(spaceId)?.has(badKey)).toBe(false);
    expect(entityOf(good, ID_B)?.system?.mergedInto).toBe(ID_A);
  });
});

describe('ConvergenceKeyMerger.mergeDuplicates over version documents', () => {
  test('duplicates held at several versions merge on their oldest documents, which `links` names', async ({
    expect,
  }) => {
    const spaceId = SpaceId.random();
    const V1 = URI.make('dxn:com.example.type.test:0.1.0');
    const V2 = URI.make('dxn:com.example.type.test:0.2.0');
    // Each duplicate is held twice, once per version, as version documents hold it.
    const v1 = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const v2 = setup([
      [ID_A, makeEntity(KEY, { name: 'a' })],
      [ID_B, makeEntity(KEY, { name: 'b' })],
    ]);
    const row = (objectId: EntityId, documentId: string, typeDXN: URI.URI): EntityMeta => ({
      recordId: 0,
      objectId,
      queueId: '',
      queueNamespace: '',
      spaceId,
      documentId,
      entityKind: 'object',
      typeDXN,
      deleted: false,
      source: null,
      target: null,
      parent: null,
      convergenceKey: KEY,
      annotations: null,
      version: 0,
      createdAt: null,
      updatedAt: null,
      queuePosition: null,
      queueBranch: null,
    });
    const documentOf = (fixture: Fixture, id: EntityId) => {
      const handle = fixture.handles.get(id);
      if (!handle) {
        throw new Error('fixture is missing the handle');
      }
      return handle.documentId;
    };
    const rows = [
      row(ID_A, documentOf(v1, ID_A), V1),
      row(ID_A, documentOf(v2, ID_A), V2),
      row(ID_B, documentOf(v2, ID_B), V2),
      row(ID_B, documentOf(v1, ID_B), V1),
    ];
    const merger = new ConvergenceKeyMerger({
      queryByConvergenceKeys: async () => rows,
      loadDoc: async (ctx, documentId) =>
        (await v1.context.loadDoc(ctx, documentId)) ?? (await v2.context.loadDoc(ctx, documentId)),
      flushDoc: async () => {},
      queryReferrers: async () => [],
    });
    const result = await merger.mergeDuplicates(Context.default(), new Map([[spaceId, new Set([KEY])]]));

    // The merge is written to the oldest documents only; translation carries it to the newer ones.
    expect(result.serviced.get(spaceId)?.has(KEY)).toBe(true);
    expect(entityOf(v1, ID_B)?.system?.mergedInto).toBe(ID_A);
    expect(entityOf(v2, ID_B)?.system?.mergedInto).toBeUndefined();
    expect(entityOf(v2, ID_A)?.data).not.toHaveProperty('name', 'b');

    // The merged pair stays serviced on a later pass, whose rows still name both versions.
    const again = await merger.mergeDuplicates(Context.default(), new Map([[spaceId, new Set([KEY])]]));
    expect(again.serviced.get(spaceId)?.has(KEY)).toBe(true);
  });
});

describe('ConvergenceKeyMerger.mergeDuplicates over one object', () => {
  test('a lone object held at several versions is serviced, since its own versions are not duplicates', async ({
    expect,
  }) => {
    const spaceId = SpaceId.random();
    const fixture = setup([[ID_A, makeEntity(KEY, { title: 'a' })]]);
    const [{ documentId }] = fixture.group;
    const rows: EntityMeta[] = ['dxn:example.com/type/Test:0.1.0', 'dxn:example.com/type/Test:0.2.0'].map(
      (typeDXN) => ({
        recordId: 0,
        objectId: ID_A,
        queueId: '',
        queueNamespace: '',
        spaceId,
        documentId,
        entityKind: 'object',
        typeDXN: URI.make(typeDXN),
        deleted: false,
        source: null,
        target: null,
        parent: null,
        convergenceKey: KEY,
        annotations: null,
        version: 0,
        createdAt: null,
        updatedAt: null,
        queuePosition: null,
        queueBranch: null,
      }),
    );
    const merger = new ConvergenceKeyMerger({ ...fixture.context, queryByConvergenceKeys: async () => rows });
    const result = await merger.mergeDuplicates(Context.default(), new Map([[spaceId, new Set([KEY])]]));

    expect(result.serviced.get(spaceId)?.has(KEY)).toBe(true);
  });
});

describe('ConvergenceKeyMerger.mergeDuplicates over one document each', () => {
  test('duplicates each held at a different version are left pending rather than merged across versions', async ({
    expect,
  }) => {
    const spaceId = SpaceId.random();
    const fixture = setup([
      [ID_A, makeEntity(KEY, { name: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const typeOf = (objectId: EntityId) =>
      URI.make(objectId === ID_A ? 'dxn:example.com/type/Test:0.2.0' : 'dxn:example.com/type/Test:0.1.0');
    const rows: EntityMeta[] = fixture.group.map(({ objectId, documentId }) => ({
      recordId: 0,
      objectId,
      queueId: '',
      queueNamespace: '',
      spaceId,
      documentId,
      entityKind: 'object',
      typeDXN: typeOf(objectId),
      deleted: false,
      source: null,
      target: null,
      parent: null,
      convergenceKey: KEY,
      annotations: null,
      version: 0,
      createdAt: null,
      updatedAt: null,
      queuePosition: null,
      queueBranch: null,
    }));
    const merger = new ConvergenceKeyMerger({ ...fixture.context, queryByConvergenceKeys: async () => rows });
    const result = await merger.mergeDuplicates(Context.default(), new Map([[spaceId, new Set([KEY])]]));

    expect(result.serviced.get(spaceId)?.has(KEY)).toBe(false);
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBeUndefined();
    expect(entityOf(fixture, ID_A)?.data).not.toHaveProperty('title');
  });
});

describe('ConvergenceKeyMerger creation-heads replay', () => {
  test('deriveCreationHeads finds the frontier right after an entity is created, undefined for a foreign id', async ({
    expect,
  }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { title: 'a' })],
      [ID_B, makeEntity(KEY, { title: 'b' })],
    ]);
    const doc = fixture.handles.get(ID_A)?.doc();
    if (!doc) {
      throw new Error('fixture is missing the winner doc');
    }
    const [firstChange] = A.getChangesMetaSince(doc, []);

    expect(deriveCreationHeads(doc, ID_A)).toEqual([firstChange.hash]);

    // A later edit does not move the creation frontier.
    edit(fixture, ID_A, (entity) => {
      entity.data.title = 'a2';
    });
    const docAfterEdit = fixture.handles.get(ID_A)?.doc();
    if (!docAfterEdit) {
      throw new Error('fixture is missing the winner doc');
    }
    expect(deriveCreationHeads(docAfterEdit, ID_A)).toEqual([firstChange.hash]);

    // An id this document never held: the earliest-change scan runs out without a match, which is
    // the trigger for `#replayLoserEdits`'s per-candidate fallback to the flat merge result.
    expect(deriveCreationHeads(doc, EntityId.make('01J00000000000000000000099'))).toBeUndefined();
  });

  test('a loser-only edit the winner never touched survives via the creation-heads replay', async ({ expect }) => {
    // Mirrors a migration's fan-out: both copies are created with every field set to the SAME
    // baseline, so the flat merge's "smallest-id candidate that defines the field" rule sees the
    // winner as trivially defining `note` and would otherwise drop the loser's edit (M0-REPORT.md
    // item 4, reproduced against the real engine in `fan-out-engine.test.ts` E5a).
    const fixture = setup([
      [ID_A, makeEntity(KEY, { note: 'baseline', tag: 'baseline' })],
      [ID_B, makeEntity(KEY, { note: 'baseline', tag: 'baseline' })],
    ]);
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'loser edit';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    expect(entityOf(fixture, ID_A)?.data.note).toBe('loser edit');
    expect(entityOf(fixture, ID_A)?.data.tag).toBe('baseline'); // untouched field: unaffected.
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);
    // Losers are never erased: the edit stays readable on the tombstoned copy too.
    expect(entityOf(fixture, ID_B)?.data.note).toBe('loser edit');
  });

  test("an extracted object's duplicates are redirected without a data write, which translation carries", async ({
    expect,
  }) => {
    const key = `lens:${'0'.repeat(32)}:${ID_C}:address`;
    const fixture = setup([
      [ID_A, makeEntity(key, { city: 'London', title: 'winner' })],
      [ID_B, makeEntity(key, { city: 'London' })],
    ]);
    edit(fixture, ID_B, (entity) => {
      entity.data.city = 'Paris';
      entity.data.extra = 'loser only';
    });
    const winner = fixture.handles.get(ID_A);
    if (!winner) {
      throw new Error('fixture is missing the handle');
    }
    const before = A.getHeads(winner.doc());

    const merger = new ConvergenceKeyMerger(fixture.context);
    expect(await merger.mergeGroup(Context.default(), SPACE_ID, key, fixture.group)).toBe(true);
    expect(entityOf(fixture, ID_A)?.data).toEqual({ city: 'London', title: 'winner' });
    expect(entityOf(fixture, ID_A)?.system?.mergedFrom).toEqual([ID_B]);
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);
    // The winner's only change records the merge: no replay change, no data fold.
    expect(A.getChangesMetaSince(winner.doc(), before)).toHaveLength(1);

    // A late edit to the redirected copy is not folded either.
    edit(fixture, ID_B, (entity) => {
      entity.data.city = 'Berlin';
    });
    await merger.mergeGroup(Context.default(), SPACE_ID, key, fixture.group);
    expect(entityOf(fixture, ID_A)?.data.city).toBe('London');
  });

  test('a field both sides edited becomes a real Automerge conflict on the winner', async ({ expect }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { note: 'baseline' })],
      [ID_B, makeEntity(KEY, { note: 'baseline' })],
    ]);
    edit(fixture, ID_A, (entity) => {
      entity.data.note = 'winner value';
    });
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'loser value';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    const winner = entityOf(fixture, ID_A);
    const conflicts = winner?.data && A.getConflicts(winner.data, 'note');
    expect(conflicts).toBeDefined();
    expect(Object.values(conflicts ?? {}).sort()).toEqual(['loser value', 'winner value']);
    // The presented value is whichever the engine's own deterministic tie-break picks; both sides'
    // edits are what matters here, not which one is on top.
    expect(['winner value', 'loser value']).toContain(winner?.data.note);
  });

  test('an edit the winner made inside a list or map is never overwritten by a loser edit to the same field', async ({
    expect,
  }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { tags: ['a'], address: { street: 'Main' } })],
      [ID_B, makeEntity(KEY, { tags: ['a'], address: { street: 'Main' } })],
    ]);
    edit(fixture, ID_A, (entity) => {
      entity.data.tags.push('winner');
      entity.data.address.street = 'Winner St';
    });
    edit(fixture, ID_B, (entity) => {
      entity.data.tags.push('loser');
      entity.data.address.street = 'Loser St';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    // Lists and maps keep the flat merge's result, the winner's: the loser's edits to them stay on its tombstone.
    const winner = entityOf(fixture, ID_A);
    expect(winner?.data.tags).toEqual(['a', 'winner']);
    expect(winner?.data.address.street).toBe('Winner St');
  });

  test('an edit only the loser made inside a list or map survives the merge', async ({ expect }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { tags: ['a'], address: { street: 'Main' } })],
      [ID_B, makeEntity(KEY, { tags: ['a'], address: { street: 'Main' } })],
    ]);
    edit(fixture, ID_B, (entity) => {
      entity.data.tags.push('loser');
      entity.data.address.street = 'Loser St';
    });

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    const winner = entityOf(fixture, ID_A);
    expect(winner?.data.tags).toEqual(['a', 'loser']);
    expect(winner?.data.address.street).toBe('Loser St');
  });

  test('a text field both copies edited replays whole-value, never splicing the loser text in twice', async ({
    expect,
  }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { body: 'Hello world' })],
      [ID_B, makeEntity(KEY, { body: 'Hello world' })],
    ]);
    spliceText(fixture, ID_B, 'body', 0, 0, '>>>');

    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    expect(String(entityOf(fixture, ID_A)?.data.body)).toBe('>>>Hello world');
  });

  test('a retried merge (crash between the replay flush and the loser tombstone) does not replay twice', async ({
    expect,
  }) => {
    const fixture = setup([
      [ID_A, makeEntity(KEY, { note: 'baseline' })],
      [ID_B, makeEntity(KEY, { note: 'baseline' })],
    ]);
    edit(fixture, ID_B, (entity) => {
      entity.data.note = 'loser edit';
    });

    // Attempt #1: the winner's flush lands (so the replay is durable) but the winner is then found
    // deleted, so `#mergeCandidates` returns without tombstoning the loser — the one window where
    // the same live candidate pair can be merged a second time.
    const crashOnce: ConvergenceKeyMergerDeps = {
      ...fixture.context,
      flushDoc: async (ctx, documentId) => {
        await fixture.context.flushDoc(ctx, documentId);
        edit(fixture, ID_A, (entity) => {
          if (entity.system) {
            entity.system.deleted = true;
          }
        });
      },
    };
    expect(await new ConvergenceKeyMerger(crashOnce).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group)).toBe(
      true,
    );
    expect(entityOf(fixture, ID_A)?.data.note).toBe('loser edit'); // the replay landed durably.
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBeUndefined(); // not tombstoned yet.

    // Restore the winner and retry with a normal `flushDoc` — the SAME live pair merges again.
    edit(fixture, ID_A, (entity) => {
      if (entity.system) {
        entity.system.deleted = false;
      }
    });
    expect(
      await new ConvergenceKeyMerger(fixture.context).mergeGroup(Context.default(), SPACE_ID, KEY, fixture.group),
    ).toBe(true);

    expect(entityOf(fixture, ID_A)?.data.note).toBe('loser edit');
    expect(entityOf(fixture, ID_B)?.system?.mergedInto).toBe(ID_A);

    // The idempotence marker: exactly one replay change for this loser, not two.
    const winnerDoc = fixture.handles.get(ID_A)?.doc();
    if (!winnerDoc) {
      throw new Error('fixture is missing the winner doc');
    }
    const replays = A.getChangesMetaSince(winnerDoc, []).filter((meta) => meta.message === `merge-replay: ${ID_B}`);
    expect(replays.length).toBe(1);
  });
});
