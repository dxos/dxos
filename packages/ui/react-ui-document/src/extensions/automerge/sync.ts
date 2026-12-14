//
// Copyright 2026 DXOS.org
//

import { next as A, type Heads, type Span } from '@automerge/automerge';
import { type Plot, type Schema } from 'wordgard/doc';
import { Wordgard } from 'wordgard/editor';
import { type GardState, Transaction } from 'wordgard/state';

import { type Doc } from '@dxos/echo-doc';
import { getDeep } from '@dxos/util';

import { diffDocs } from './diff.ts';
import { docToSpans, getMarkExpansion, spansToDoc } from './spans.ts';

/** Marks transactions that apply the shared document to the editor, so they are not written back. */
const syncAnnotation = Transaction.Annotation.define<boolean>('automerge.sync');

/** The rich-text spans stored at the accessor's path, or `undefined` when the field holds no text yet. */
const readSpans = (accessor: Doc.Accessor): Span[] | undefined => {
  const doc = accessor.handle.doc();
  const path = accessor.path.slice();
  return typeof getDeep(doc, path) === 'string' ? A.spans(doc, path) : undefined;
};

/**
 * Writes spans to the field at `path`; Automerge diffs them against the stored spans.
 * The field must have been created with its object: two peers that each created it would hold competing values,
 * and merging keeps only one of them, losing the other peer's text.
 */
const applySpans = (root: A.Doc<unknown>, path: Doc.KeyPath, spans: Span[], schema: Schema): void => {
  if (typeof getDeep(root, path.slice()) !== 'string') {
    throw new Error(`No rich-text field at ${path.join('.')}: create it (as '') when the object is created.`);
  }
  A.updateSpans(root, path.slice(), spans, { defaultExpand: 'after', perMarkExpand: getMarkExpansion(schema) });
};

/** Replaces the rich text stored at the accessor's path with a document (e.g., to import HTML). */
export const updateDoc = (accessor: Doc.Accessor, doc: Plot.Doc): void =>
  accessor.handle.change((root) => applySpans(root, accessor.path, docToSpans(doc), doc.schema));

/**
 * Returns a document source for `GardState.create` that starts the editor from the shared document,
 * or `undefined` when the shared document is empty (the editor's own initial content is then written to it).
 */
export const automergeDoc = (accessor: Doc.Accessor): ((schema: Schema) => Plot.Doc) | undefined => {
  const spans = readSpans(accessor);
  return spans && spans.length > 0 ? (schema) => spansToDoc(schema, spans) : undefined;
};

/**
 * Keeps a Wordgard editor and an Automerge rich-text field in step.
 *
 * Local edits are written by diffing the editor's document, as spans, against the field at the heads the
 * editor last saw (`changeAt`), so Automerge merges them with any concurrent changes. Changes to the field
 * are applied by rebuilding the document from its spans and replacing the smallest range that differs.
 */
class AutomergeSync implements Wordgard.Plugin.Value {
  readonly #editor: Wordgard;
  readonly #accessor: Doc.Accessor;
  #lastHeads: Heads;
  /** The document the shared field last held as far as the editor knows: anything else is a local edit to write. */
  #synced: Plot.Doc;
  #initialized = false;
  #connected = false;
  #writing = false;
  #scheduled = false;

  constructor(editor: Wordgard, accessor: Doc.Accessor) {
    this.#editor = editor;
    this.#accessor = accessor;
    this.#lastHeads = A.getHeads(accessor.handle.doc());
    this.#synced = editor.state.doc;
  }

  connect(): void {
    this.#connected = true;
    this.#accessor.handle.addListener('change', this.#onChange);
    this.#schedule();
  }

  disconnect(): void {
    this.#connected = false;
    this.#accessor.handle.removeListener('change', this.#onChange);
  }

  update(update: Wordgard.Update): void {
    // Not gated on the batch's own `docChanged`: an edit and its undoing net to none, yet a reconcile between them may
    // have written the edit; `#writeLocal` skips a document already written.
    if (update.transactions.some((tr) => tr.docChanged && !tr.annotation(syncAnnotation))) {
      this.#writeLocal();
    }
  }

  /** Writes the editor's local edits, which the editor's state holds before it flushes them to its DOM. */
  #writeLocal(): void {
    const { state } = this.#editor;
    if (this.#initialized && state.doc !== this.#synced) {
      this.#write(state);
    }
  }

  #onChange = () => {
    if (!this.#writing) {
      this.#schedule();
    }
  };

  #schedule(): void {
    if (!this.#scheduled) {
      this.#scheduled = true;
      // Deferred: the change may arrive while the editor is mid-update.
      queueMicrotask(() => {
        this.#scheduled = false;
        this.#reconcile();
      });
    }
  }

  #write(state: GardState): void {
    const { handle } = this.#accessor;
    const spans = docToSpans(state.doc);
    this.#synced = state.doc;
    this.#writing = true;
    try {
      const heads = handle.changeAt(this.#lastHeads, (root) =>
        applySpans(root, this.#accessor.path, spans, state.schema),
      );
      if (heads) {
        this.#lastHeads = heads;
      }
    } finally {
      this.#writing = false;
    }

    // Changes made concurrently by other peers were merged above but have not reached the editor yet.
    if (!A.equals(this.#lastHeads, A.getHeads(handle.doc()))) {
      this.#schedule();
    }
  }

  #reconcile(): void {
    if (!this.#connected) {
      return;
    }

    // Edits dispatched but not yet flushed would otherwise be replaced by the shared document below.
    this.#writeLocal();

    const heads = A.getHeads(this.#accessor.handle.doc());
    const spans = readSpans(this.#accessor);
    const state = this.#editor.state;
    if (!this.#initialized) {
      this.#initialized = true;
      if (!spans || spans.length === 0) {
        // An empty editor writes nothing, so peers that open an empty document together do not each add a block.
        if (!state.doc.eq(spansToDoc(state.schema, []))) {
          this.#write(state);
        } else {
          this.#synced = state.doc;
          this.#lastHeads = heads;
        }
        return;
      }
    }

    const newDoc = spansToDoc(state.schema, spans ?? []);
    this.#lastHeads = heads;
    const change = diffDocs(state.doc, newDoc);
    if (!change) {
      this.#synced = state.doc;
      return;
    }

    const annotations = [syncAnnotation.of(true), Transaction.remote.of(true), Transaction.addToHistory.of(false)];
    let transaction: Transaction;
    try {
      transaction = state.update({ changes: change, annotations });
    } catch {
      // The minimal replacement can cut through structure the change set cannot express; replace everything.
      transaction = state.update({ changes: { from: 0, to: state.doc.length, insert: newDoc.content }, annotations });
    }
    // The shared document as applied, not the editor's after dispatch: edits appended to it are local, still to write.
    this.#synced = transaction.state.doc;
    this.#editor.dispatch(transaction);
  }
}

/** Binds the editor to an Automerge rich-text field (e.g., the content of an ECHO object). */
export const automerge = (accessor: Doc.Accessor): GardState.Extension =>
  Wordgard.Plugin.define((editor) => new AutomergeSync(editor, accessor)).extension;
