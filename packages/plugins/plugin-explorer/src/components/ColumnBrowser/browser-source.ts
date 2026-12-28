//
// Copyright 2026 DXOS.org
//

import type * as Atom from 'effect/reactivity/Atom';

import { type Entity, type Type } from '@dxos/echo';

import { type RelationEnd } from '../SchemaDiagram/index.ts';

/** The objects a column lists. */
export type BrowserPage = {
  entities: Entity.Unknown[];
  /** Whether there are more than were asked for. */
  truncated: boolean;
};

/** A page that is still being read is undefined, so that it is told from one that is empty. */
export type BrowserPageAtom = Atom.Atom<BrowserPage | undefined>;

export type BrowserPageOptions = {
  /** Words that must each be somewhere in the object's text, in any case. */
  filter: string;
  limit: number;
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
  targets(ids: readonly string[], path: string, options: BrowserPageOptions): BrowserPageAtom;
  /** The objects of a type that refer to one of the given objects at that path. */
  incoming(ids: readonly string[], typename: string, path: string, options: BrowserPageOptions): BrowserPageAtom;
  /** The relations of a type that have one of the given objects at that end. */
  relations(ids: readonly string[], typename: string, end: RelationEnd, options: BrowserPageOptions): BrowserPageAtom;
  /** The titles of the objects that those listed refer to by a ref of their own that is not a list, by id. */
  titles(entities: readonly Entity.Unknown[]): Atom.Atom<Readonly<Record<string, string>>>;
}
