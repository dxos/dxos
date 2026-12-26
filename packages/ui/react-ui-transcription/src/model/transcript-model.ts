//
// Copyright 2025 DXOS.org
//

import { type EditorState, Text, type TransactionSpec } from '@codemirror/state';
import { type EditorView } from '@codemirror/view';

import { Event } from '@dxos/async';
import { invariant } from '@dxos/invariant';
import { log } from '@dxos/log';

export type Chunk = { id: string };

/**
 * Covert block to a set of markdown lines.
 */
export type ChunkRenderer<T extends Chunk> = (chunk: T, index: number, debug?: boolean) => string[];

/**
 * Abstract representation of the document model.
 */
export interface ChunkDocument {
  lineCount(): number;
  replaceLines(from: number, remove: number, insert: string[]): void;
}

/**
 * CodeMirror-backed {@link ChunkDocument}.
 */
/** The part of an {@link EditorView} a {@link EditorChunkDocument} uses. */
export type ChunkDocumentView = { readonly state: EditorState; dispatch(spec: TransactionSpec): void };

export class EditorChunkDocument implements ChunkDocument {
  constructor(private readonly _view: ChunkDocumentView) {}

  /** The document must always have at least one line. */
  lineCount(): number {
    return this._view.state.doc.lines - 1;
  }

  replaceLines(from: number, remove: number, insert: string[]): void {
    log('replaceLines', { count: this._view.state.doc.lines, from, remove, insert });

    const numLines = this._view.state.doc.lines;
    const posFrom = this._view.state.doc.line(from).from;
    const posTo = remove === 0 ? posFrom : this._view.state.doc.line(Math.min(numLines, from + remove)).from;

    // The removed range ends at the start of the line after it, so each inserted line ends with its own newline.
    const text = insert.map((line) => `${line}\n`).join('');

    this._view.dispatch({
      changes: { from: posFrom, to: posTo, insert: text },
    });
  }
}

type ChunkChange<T extends Chunk> =
  | {
      type: 'append';
      index: number;
      chunk: T;
    }
  | {
      type: 'update';
      index: number;
      chunk: T;
    }
  | {
      type: 'delete';
      index: number;
      id: string;
    };

/**
 * Each Chunk can be converted into a set of lines.
 * Chunks can be added, updated or deleted from the Queue.
 * A Document is an immutable projection that represents a flat list of lines corresponding to the Queue.
 *
 * Ideally we would implement a custom virtual Text model for the View, but this currently isn't possible in Codemirror.
 * Instead this model tracks changes and syncs them with the ChunkDocument.
 */
export class TranscriptModel<T extends Chunk> {
  /** Emits when the document is updated. */
  public readonly update = new Event<void>();

  /** Ordered set of chunks. */
  private readonly _chunks: T[] = [];

  /** Map of chunk IDs to their current line counts. */
  private readonly _chunkLineCounts = new Map<string, number>();

  /** Map of line numbers to chunk IDs. */
  private readonly _lineToChunk = new Map<number, T>();

  /** Track chunk changes since last sync. */
  private readonly _changes: Array<ChunkChange<T>> = [];

  constructor(
    private readonly _renderer: ChunkRenderer<T>,
    initialChunks: T[] = [],
  ) {
    initialChunks.forEach((chunk) => {
      this.appendChunk(chunk);
    });
  }

  toJSON(): { chunks: number; changes: number } {
    return {
      chunks: this._chunks.length,
      changes: this._changes.length,
    };
  }

  get doc() {
    return Text.of([...this._chunks.flatMap((chunk, index) => this._render(chunk, index)), '']);
  }

  get chunks() {
    return this._chunks;
  }

  /** A chunk's rendering as physical lines, since a renderer may return an element that holds a newline. */
  private _render(chunk: T, index: number): string[] {
    return this._renderer(chunk, index).flatMap((line) => line.split('\n'));
  }

  /**
   * Get the block ID at the given line number.
   */
  getChunkAtLine(line: number): T | undefined {
    return this._lineToChunk.get(line);
  }

  reset(): this {
    this._chunks.length = 0;
    this._chunkLineCounts.clear();
    this._lineToChunk.clear();
    this.update.emit();
    return this;
  }

  appendChunk(chunk: T): this {
    const index = this._chunks.length;
    this._chunks.push(chunk);
    this._changes.push({ type: 'append', index, chunk });
    this.update.emit();
    return this;
  }

  updateChunk(chunk: T): this {
    const index = this._chunks.findIndex((c) => c.id === chunk.id);
    invariant(index !== -1);
    this._chunks[index] = chunk;
    this._changes.push({ type: 'update', index, chunk });
    this.update.emit();
    return this;
  }

  deleteBlock(id: string): this {
    const index = this._chunks.findIndex((c) => c.id === id);
    invariant(index !== -1);
    this._chunks.splice(index, 1);
    this._changes.push({ type: 'delete', index, id });
    this.update.emit();
    return this;
  }

  /**
   * Makes the next {@link sync} write every chunk, for a new and empty document: the changes were tracked for the
   * last one.
   */
  restart(): this {
    this._chunkLineCounts.clear();
    this._lineToChunk.clear();
    this._changes.splice(
      0,
      this._changes.length,
      ...this._chunks.map((chunk, index): ChunkChange<T> => ({ type: 'append', index, chunk })),
    );
    return this;
  }

  /**
   * Syncs the tracked changes with the ChunkDocument.
   */
  sync(document: ChunkDocument): this {
    log('sync', { changes: this._changes });

    // Line counts as the document stands after each change, since a change can move or resize the lines of the
    // next; a chunk appended in this batch and not yet written takes no lines.
    const counts = this._chunkLineCounts;
    const lineStart = (index: number): number =>
      this._chunks.slice(0, index).reduce((line, chunk) => line + (counts.get(chunk.id) ?? 0), 1);

    // Process each change in order.
    for (const change of this._changes) {
      switch (change.type) {
        case 'append': {
          // Rendered as it is now, since a later update in this batch may have replaced it.
          const chunk = this._chunks.find((current) => current.id === change.chunk.id) ?? change.chunk;
          const lines = this._render(chunk, change.index);
          document.replaceLines(document.lineCount() + 1, 0, lines);
          counts.set(chunk.id, lines.length);
          break;
        }

        case 'update': {
          const previousLineCount = counts.get(change.chunk.id);
          if (previousLineCount === undefined) {
            // Appended in this batch, which wrote its latest rendering.
            break;
          }
          const newLines = this._render(change.chunk, change.index);
          document.replaceLines(lineStart(change.index), previousLineCount, newLines);
          counts.set(change.chunk.id, newLines.length);
          break;
        }

        case 'delete': {
          const previousLineCount = counts.get(change.id) ?? 0;
          document.replaceLines(lineStart(change.index), previousLineCount, []);
          counts.delete(change.id);
          break;
        }
      }
    }

    // Clear the line-to-block mapping.
    this._lineToChunk.clear();

    // Update all block line counts and line-to-block mapping after processing changes.
    let currentLine = 1;
    for (const [index, chunk] of this._chunks.entries()) {
      const lineCount = this._render(chunk, index).length;
      this._chunkLineCounts.set(chunk.id, lineCount);
      this._lineToChunk.set(currentLine, chunk);
      currentLine += lineCount;
    }

    // Clean up deleted blocks.
    const chunkIds = new Set(this._chunks.map((chunk) => chunk.id));
    for (const id of this._chunkLineCounts.keys()) {
      if (!chunkIds.has(id)) {
        this._chunkLineCounts.delete(id);
      }
    }

    // Clear changes after sync.
    this._changes.length = 0;
    return this;
  }
}
