//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';

import { type Entity, type Type, type URI } from '@dxos/echo';

import { type RelationEnd } from '../SchemaBrowser/index.ts';

/** The objects a column lists. */
export type BrowserPage = {
  entities: Entity.Unknown[];
  /** Whether there are more than were asked for. */
  truncated: boolean;
  /** Whether the filter was matched against the first objects alone, so that others may match too. */
  searchedFirst?: boolean;
  /** Whether a source refused the query or did not answer; what others answered with is listed still. */
  failed?: boolean;
  /** What the source that failed said went wrong. */
  reason?: string;
  /** How many objects that belong here could not be read. */
  missing?: number;
};

/** A page that is still being read is undefined, so that it is told from one that is empty. */
export type BrowserPageAtom = Atom.Atom<BrowserPage | undefined>;

export type BrowserPageOptions = {
  /** Words that must each be somewhere in the object's text, in any case. */
  filter: string;
  limit: number;
};

/** An object a column starts from. Where it is held shows in its URI, which is what refs to it name. */
export type BrowserAnchor = { id: string; uri: URI.URI };

/** Marks on objects that are kept apart from them, so that an object of another system's database has them too. */
export type BrowserStars = {
  /** Whether the object of that id has a star. */
  starred(id: string): Atom.Atom<boolean>;
  set(entity: Entity.Unknown, starred: boolean): void;
};

/** What a browser reads from, so that it does not depend on where the objects are held. */
export interface BrowserSource {
  /** The types objects may have, and the relations between them. */
  readonly types: readonly Type.AnyEntity[];
  /** How many objects there are of each type, by typename. */
  readonly counts: Atom.Atom<Readonly<Record<string, number>>>;
  /** The objects of a type. */
  query(typename: string, options: BrowserPageOptions): BrowserPageAtom;
  /** What the given objects refer to at that path (see `getTypeRefs`), each once, in the order of the refs. */
  targets(anchors: readonly BrowserAnchor[], path: string, options: BrowserPageOptions): BrowserPageAtom;
  /** The objects of a type that refer to one of the given objects at that path. */
  incoming(
    anchors: readonly BrowserAnchor[],
    typename: string,
    path: string,
    options: BrowserPageOptions,
  ): BrowserPageAtom;
  /** The relations of a type that have one of the given objects at that end. */
  relations(
    anchors: readonly BrowserAnchor[],
    typename: string,
    end: RelationEnd,
    options: BrowserPageOptions,
  ): BrowserPageAtom;
  /** The titles of the objects that those listed refer to by a ref of their own that is not a list, by the URI of the ref. */
  titles(entities: readonly Entity.Unknown[]): Atom.Atom<Readonly<Record<string, string>>>;
  /** Absent where the objects cannot be starred. */
  readonly stars?: BrowserStars;
}
