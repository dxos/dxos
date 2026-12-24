//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { afterEach, beforeEach, describe, onTestFinished, test, vi } from 'vitest';

import { Feed, Obj, Relation } from '@dxos/echo';
import { toCursorRange } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { Doc } from '@dxos/echo-doc';
import { invariant } from '@dxos/invariant';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Text } from '@dxos/schema';
import { AnchoredTo, Message, Thread } from '@dxos/types';

import { type ReviewCapabilities } from '#types';

import { createCommentSource } from './comment-source.ts';

const CONTENT = 'Comment threads now run on feeds.';
const PHRASE = 'run on feeds';

describe('createCommentSource', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  test('resolving a thread removes its comment from the editor', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Markdown.Document, Text.Text, Thread.Thread, Message.Message, Feed.Feed, AnchoredTo.AnchoredTo],
    });
    const doc = db.add(Markdown.make({ name: 'Notes', content: CONTENT }));
    const text = await doc.content.load();
    const accessor = Doc.createAccessor(text, ['content']);
    const start = CONTENT.indexOf(PHRASE);
    const thread = db.add(Thread.make({ status: 'active' }));
    db.add(
      Relation.make(AnchoredTo.AnchoredTo, {
        [Relation.Source]: thread,
        [Relation.Target]: doc,
        anchor: toCursorRange(accessor, start, start + PHRASE.length),
      }),
    );
    await db.flush({ indexes: true });

    const registry = AtomRegistry.make();
    const stateAtom = Atom.make<ReviewCapabilities.CommentState>({ toolbar: {}, drafts: {} }).pipe(Atom.keepAlive);
    const source = createCommentSource({ registry, stateAtom }, { subject: doc, accessor }, vi.fn());
    invariant(source, 'a document in a database has a comment source');
    const sink = vi.fn();
    onTestFinished(source.subscribe(sink));
    await expect.poll(() => source.getComments().length).toBe(1);

    sink.mockClear();
    Obj.update(thread, (thread) => {
      thread.status = 'resolved';
    });
    await expect.poll(() => sink.mock.calls.length).toBeGreaterThan(0);
    expect(source.getComments()).toEqual([]);
  });

  test('undoing the deletion of a draft’s text brings the draft back with its anchor', async ({ expect }) => {
    const { db } = await builder.createDatabase({
      types: [Markdown.Document, Text.Text, Thread.Thread, Message.Message, Feed.Feed, AnchoredTo.AnchoredTo],
    });
    const doc = db.add(Markdown.make({ name: 'Notes', content: CONTENT }));
    const text = await doc.content.load();
    const accessor = Doc.createAccessor(text, ['content']);
    const start = CONTENT.indexOf(PHRASE);
    const cursor = toCursorRange(accessor, start, start + PHRASE.length);

    // A draft is a thread and anchor the store holds until its first message is sent.
    const thread = Thread.make({ status: 'active' });
    const draft = Relation.make(AnchoredTo.AnchoredTo, {
      [Relation.Source]: thread,
      [Relation.Target]: doc,
      anchor: cursor,
    });
    const objectId = Obj.getURI(doc);
    const registry = AtomRegistry.make();
    const stateAtom = Atom.make<ReviewCapabilities.CommentState>({
      toolbar: {},
      drafts: { [objectId]: [draft] },
    }).pipe(Atom.keepAlive);

    const source = createCommentSource({ registry, stateAtom }, { subject: doc, accessor }, vi.fn());
    invariant(source, 'a document in a database has a comment source');
    const drafts = () => registry.get(stateAtom).drafts[objectId] ?? [];
    // The editor subscribes for as long as it shows the document.
    onTestFinished(source.subscribe(() => {}));

    source.onDelete({ id: thread.id });
    expect(drafts()).toEqual([]);

    source.onUpdate({ id: thread.id, cursor });
    expect(drafts()).toEqual([draft]);
    expect(draft.anchor).toBe(cursor);
    expect(thread.name).toBe(PHRASE);
  });

  test('a replacement source restores the draft, which carries the new anchor when the store notifies', async ({
    expect,
  }) => {
    const { db } = await builder.createDatabase({
      types: [Markdown.Document, Text.Text, Thread.Thread, Message.Message, Feed.Feed, AnchoredTo.AnchoredTo],
    });
    const doc = db.add(Markdown.make({ name: 'Notes', content: CONTENT }));
    const text = await doc.content.load();
    const accessor = Doc.createAccessor(text, ['content']);
    const start = CONTENT.indexOf(PHRASE);
    const original = toCursorRange(accessor, start, start + PHRASE.length);
    const restored = toCursorRange(accessor, start, start + 'run'.length);

    const thread = Thread.make({ status: 'active' });
    const draft = Relation.make(AnchoredTo.AnchoredTo, {
      [Relation.Source]: thread,
      [Relation.Target]: doc,
      anchor: original,
    });
    const objectId = Obj.getURI(doc);
    const registry = AtomRegistry.make();
    const stateAtom = Atom.make<ReviewCapabilities.CommentState>({
      toolbar: {},
      drafts: { [objectId]: [draft] },
    }).pipe(Atom.keepAlive);

    const first = createCommentSource({ registry, stateAtom }, { subject: doc, accessor }, vi.fn());
    invariant(first, 'a document in a database has a comment source');
    const unsubscribeFirst = first.subscribe(() => {});
    first.onDelete({ id: thread.id });
    unsubscribeFirst();

    // Comments hidden and shown again replace the source before the undo.
    const second = createCommentSource({ registry, stateAtom }, { subject: doc, accessor }, vi.fn());
    invariant(second, 'a document in a database has a comment source');
    const anchorsWhenNotified: (string | undefined)[] = [];
    onTestFinished(second.subscribe(() => anchorsWhenNotified.push(draft.anchor)));

    second.onUpdate({ id: thread.id, cursor: restored });
    expect(registry.get(stateAtom).drafts[objectId]).toEqual([draft]);
    expect(anchorsWhenNotified.at(-1)).toBe(restored);
    expect(thread.name).toBe('run');
  });
});
