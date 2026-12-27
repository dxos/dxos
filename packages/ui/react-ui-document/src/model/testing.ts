//
// Copyright 2026 DXOS.org
//

import { next as A, type Heads } from '@automerge/automerge';

import { type Doc } from '@dxos/echo-doc';

export type TestDoc = { content?: string };

/** A document whose rich-text field exists from the start, as an object created with it would have. */
export const createHandle = () => new TestHandle(A.from<TestDoc>({ content: '' }));

export const path = ['content'];

/** An in-memory Automerge handle; `merge` delivers another peer's changes, as replication would. */
export class TestHandle implements Doc.Handle<TestDoc> {
  #doc: A.Doc<TestDoc>;
  readonly #listeners = new Set<() => void>();

  constructor(doc: A.Doc<TestDoc> = A.from<TestDoc>({})) {
    this.#doc = doc;
  }

  doc(): A.Doc<TestDoc> {
    return this.#doc;
  }

  change(callback: A.ChangeFn<TestDoc>): void {
    this.#doc = A.change(this.#doc, callback);
    this.#notify();
  }

  changeAt(heads: Heads, callback: A.ChangeFn<TestDoc>): Heads | undefined {
    const { newDoc, newHeads } = A.changeAt(this.#doc, heads, callback);
    this.#doc = newDoc;
    this.#notify();
    return newHeads ?? undefined;
  }

  merge(other: TestHandle): void {
    this.#doc = A.merge(this.#doc, A.clone(other.doc()));
    this.#notify();
  }

  fork(): TestHandle {
    return new TestHandle(A.clone(this.#doc));
  }

  addListener(_event: 'change', listener: () => void): void {
    this.#listeners.add(listener);
  }

  removeListener(_event: 'change', listener: () => void): void {
    this.#listeners.delete(listener);
  }

  #notify(): void {
    this.#listeners.forEach((listener) => listener());
  }
}

export const accessorOf = (handle: TestHandle): Doc.Accessor<TestDoc> => ({ handle, path });
