//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import * as Agent from '@dxos/compute/Agent';
import * as Project from '@dxos/compute/Project';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import { Task } from '@dxos/types';

/** An event about an object: the only kind that is routed, since the others name their session themselves. */
export type ObjectEvent = Agent.Event & { readonly target: Extract<Agent.EventTarget, { readonly kind: 'object' }> };

/** One answer of the router. */
export type Destination =
  /** `about` is what the session is readied for before the turn; the object it is the companion of when absent. */
  | { readonly kind: 'session'; readonly session: Agent.Session; readonly about?: Obj.Unknown }
  /** A session that does not exist yet; linked to `about`, so the next event about it reaches the same one. */
  | { readonly kind: 'new'; readonly about: Obj.Unknown };

/**
 * Decides which sessions an event about an object goes to. It creates and starts nothing, and no destination drops the
 * event. Injected as `AgentService.Options.router` (see `AGENT-SERVICE.mdl` in `@dxos/compute`).
 */
export interface EventRouter {
  readonly route: (event: ObjectEvent) => Effect.Effect<readonly Destination[], never, Database.Service>;
}

/**
 * The default: the session that works on the object, else a new one. A session works on an object when it has it on its
 * task list or is its companion; an object a project owns counts as the project. A session that only holds the object in
 * its context does not match, since anything dropped in a chat lands there.
 */
export const byObject: EventRouter = {
  route: Effect.fnUntraced(function* ({ target: { object } }) {
    const parent = Obj.getParent(object);
    const subject = Obj.instanceOf(Project.Project, parent) ? parent : object;
    const assigned = newest(yield* assignedSessions(object));
    if (assigned) {
      return [{ kind: 'session', session: assigned, about: object }];
    }
    const session = newest(yield* companionSessions(subject));
    return [session ? { kind: 'session', session } : { kind: 'new', about: subject }];
  }),
};

/** The sessions with `object` on their task list. */
const assignedSessions = (object: Obj.Unknown): Effect.Effect<readonly Agent.Session[], never, Database.Service> =>
  Obj.instanceOf(Task.Task, object)
    ? Database.query(Query.select(Filter.id(object.id)).referencedBy(Agent.Session, 'tasks')).run.pipe(Effect.orDie)
    : Effect.succeed([]);

/** The sessions `subject` itself parents, not those of objects under it, leaving out those bridged from a conversation elsewhere (a Discord thread). */
const companionSessions = (subject: Obj.Unknown): Effect.Effect<readonly Agent.Session[], never, Database.Service> =>
  Database.query(Filter.and(Filter.type(Agent.Session), Filter.childOf(subject, { transitive: false }))).run.pipe(
    Effect.orDie,
    Effect.map((sessions) => sessions.filter((session) => Obj.getMeta(session).keys.length === 0)),
  );

/** Entity ids are ULIDs, so id order is creation order. */
const newest = (sessions: readonly Agent.Session[]): Agent.Session | undefined =>
  [...sessions].sort((left, right) => left.id.localeCompare(right.id)).at(-1);
