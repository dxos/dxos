//
// Copyright 2026 DXOS.org
//

import type * as Effect from 'effect/Effect';

/** An object a mention can link to. */
export type LinkTarget = {
  /** The object's ECHO URI, written as the link destination. */
  uri: string;
  label: string;
  icon?: string;
};

export type FindingKind = 'spelling' | 'link' | 'grammar';

/** Something the proofing pass noticed in a range of the text; offsets are relative to the text that was checked. */
export type Finding = {
  kind: FindingKind;
  from: number;
  to: number;
  /** The checked text of the range. */
  text: string;
  /** For a link finding: the object the mention can link to. */
  target?: LinkTarget;
  /** For a grammar finding: what is wrong, in a few words. */
  message?: string;
  /** For a grammar finding: the text that would replace the range. */
  replacements?: readonly string[];
};

/**
 * A line of the document that holds prose. Text the proofing pass must not read (code, links, URLs, HTML) is replaced
 * by spaces, so offsets into `text` are offsets into the line.
 */
export type Block = {
  /** Identifies the block's checkable content; equal blocks share cached findings wherever they are. */
  key: string;
  /** Offset of the block in the document text. */
  from: number;
  text: string;
  /** The masked spans of `text`; a fix that reaches into one would overwrite the code or link it hides. */
  masks?: readonly Range[];
};

/** A range of a block, in offsets relative to it. */
export type Range = { from: number; to: number };

/** A word of a block, in offsets relative to the block. */
export type Word = {
  from: number;
  to: number;
  text: string;
};

/** A check over blocks; its findings are relative to each block's start. */
export interface Rule {
  readonly id: FindingKind;
  /**
   * A slow rule (one that calls a model) is not awaited: blocks it has not seen show no findings from it until its
   * check finishes and the controller asks the editor to check again.
   */
  readonly deferred?: boolean;
  check(blocks: readonly Block[]): Effect.Effect<Map<string, Finding[]>>;
}
