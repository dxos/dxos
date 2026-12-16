//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Context from 'effect/Context';
import type * as Effect from 'effect/Effect';

import type * as Service from '@dxos/compute/Service';

/** A rich service: an API that keeps state of its own in the consumer's host. */
export type Api = {
  /** The theme. Read from where it is kept the first time, and from this service's own state after that. */
  readonly theme: Effect.Effect<string, Service.Failure>;
  readonly setTheme: (theme: string) => Effect.Effect<void, Service.Failure>;
  /** How many times the theme was fetched from where it is kept, which shows the reads this service answered itself. */
  readonly fetches: Effect.Effect<number>;
};

/**
 * The tag of the rich service. It is a plain Effect tag, so it never leaves its host: a provider
 * builds it there, from a contract or from nothing at all.
 */
export class Tag extends Context.Service<Tag, Api>()('org.dxos.stories.services.preferences') {}

export const DEFAULT_THEME = 'light';

export const THEME_KEY = 'theme';
