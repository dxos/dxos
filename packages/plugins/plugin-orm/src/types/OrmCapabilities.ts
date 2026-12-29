//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Effect from 'effect/Effect';
import type * as Atom from 'effect/reactivity/Atom';
import type * as Scope from 'effect/Scope';

import { type Obj, type Type } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { type SpaceId } from '@dxos/keys';

import { OrmNamespace } from '../namespace.ts';

/** What a source reads with; the key is the access token of the space's connection. */
export type AttachOptions = { key?: string };

/**
 * Gives a mapped object the fields that only its whole row holds, which a query for a list leaves out. The object is
 * changed in place and tells no view of it, so a view reads the fields when this ends; undefined for an object that is
 * no row of the mount, or whose row is gone.
 */
export type Complete = (object: Obj.Unknown) => Effect.Effect<Obj.Unknown | undefined, unknown>;

/** What a source gives the space it is attached to. */
export type Attached = { complete: Complete };

/** An external source that a plugin describes, mounted into each space that holds its connection. */
export type Source = {
  /** Names the source among the mounts of a space. */
  id: string;
  /** The name a person reads, as in a log line. */
  name: string;
  /** A space holds the source while it holds a connection of this connector. */
  connectorId: string;
  /** The types of the rows, which the database must know before it can read one. */
  types: readonly Type.AnyEntity[];
  /** Attaches the source to a space's database for as long as the scope is open. */
  attach: (db: EchoDatabase, options: AttachOptions) => Effect.Effect<Attached, unknown, Scope.Scope>;
};

export const Source = OrmNamespace.make<Source>()('source');

/** A source that is attached to a space. */
export type Mount = { source: string; spaceId: SpaceId };

/** The mounts that are attached now. */
export const Mounted = OrmNamespace.makeSingleton<Atom.Atom<readonly Mount[]>>()('mounted');

/** Reads the whole row of an object of any attached source; undefined for an object none of them holds. */
export const Complete = OrmNamespace.makeSingleton<Complete>()('complete');
