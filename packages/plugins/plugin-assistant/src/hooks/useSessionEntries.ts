//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import * as AsyncResult from 'effect/reactivity/AsyncResult';
import * as Atom from 'effect/reactivity/Atom';
import * as Semaphore from 'effect/Semaphore';
import { useMemo } from 'react';

import * as AppNode from '@dxos/app-toolkit/AppNode';
import { AiContext } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import { Database, Filter, Obj, type Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';
import { type Space } from '@dxos/react-client/echo';
import { type SessionEntry, type SessionObject, type SessionRelation, getProcessSession } from '@dxos/react-ui-trace';

/** Each session's bindings are a read of its feed, so a space with many sessions must not start them all at once. */
const BINDING_READS = 4;

const UNRESOLVED_ICON = 'ph--link-break--regular';

/**
 * Every session in the space, newest first, with the state of its process and the objects it is associated with: the
 * one it accompanies, those on its checklist, and those bound into its context.
 */
export const useSessionEntries = (
  space: Space,
  processesAtom: Atom.Atom<readonly Process.Process[]>,
): readonly SessionEntry[] => {
  const sessions = useQuery(space.db, Filter.type(Agent.Session));

  // Outlives a change in the list of sessions, so a new one does not re-read the others' feeds.
  const { stateAtom, boundAtom } = useMemo(() => {
    const semaphore = Semaphore.makeUnsafe(BINDING_READS);
    const statesAtom = Atom.make((get) => getSessionStates(get(processesAtom)));
    const stateAtom = Atom.family((session: Agent.Session) =>
      Atom.make((get) => {
        const states = get(statesAtom);
        const feedId = Agent.feedEntityId(session);
        return states.get(session.id) ?? (feedId === undefined ? undefined : states.get(feedId));
      }),
    );
    const boundAtom = Atom.family((session: Agent.Session) =>
      Atom.make((get) => {
        // A session binds objects while it works, so its bindings are read again when its process changes state.
        get(stateAtom(session));
        const feed = get(session.feed.atom);
        return feed
          ? AiContext.boundObjects(feed).pipe(Effect.provide(Database.layer(space.db)), semaphore.withPermits(1))
          : Effect.succeed<Ref.Ref<Obj.Unknown>[]>([]);
      }),
    );
    return { stateAtom, boundAtom };
  }, [space, processesAtom]);

  const entriesAtom = useMemo(
    () =>
      Atom.make((get): readonly SessionEntry[] => {
        const describe = (object: Obj.Unknown) => {
          const node = AppNode.makeObject({ get, db: space.db, object });
          return {
            id: object.id,
            uri: Obj.getURI(object).toString(),
            label: node?.properties.label ?? object.id,
            icon: node?.properties.icon,
            iconHue: node?.properties.iconHue,
          };
        };

        return [...sessions]
          .sort((left, right) => right.id.localeCompare(left.id))
          .map((session) => {
            get(Obj.atom(session));
            const objects = new Map<string, SessionObject>();
            const add = (id: string, relation: SessionRelation, item: () => Omit<SessionObject, 'relations'>) => {
              const existing = objects.get(id);
              objects.set(
                id,
                existing
                  ? { ...existing, relations: [...existing.relations, relation] }
                  : { ...item(), relations: [relation] },
              );
            };
            const addRef = (ref: Ref.Ref<Obj.Unknown>, relation: SessionRelation) => {
              const object = get(ref.atom);
              const uri = ref.uri.toString();
              const id = object?.id ?? entityKey(uri);
              // The harness binds a session into its own context.
              if (id !== session.id) {
                add(id, relation, () => (object ? describe(object) : { id, uri, label: id, icon: UNRESOLVED_ICON }));
              }
            };

            const subject = Agent.getCompanionSubject(session);
            if (subject) {
              add(subject.id, 'companion', () => describe(subject));
            }
            session.tasks.forEach((ref) => addRef(ref, 'task'));
            AsyncResult.getOrElse(get(boundAtom(session)), () => []).forEach((ref) => addRef(ref, 'context'));
            return { ...describe(session), state: get(stateAtom(session)), objects: [...objects.values()] };
          });
      }),
    [space, sessions, stateAtom, boundAtom],
  );

  return useAtomValue(entriesAtom);
};

/** State of each session's latest process, by the id the process knows the session by (the session's or its feed's). */
const getSessionStates = (processes: readonly Process.Process[]): ReadonlyMap<string, Process.State> => {
  const latest = new Map<string, Process.Process>();
  for (const process of processes) {
    const id = Process.isHarnessHost(process) ? getProcessSession(process) : undefined;
    if (id !== undefined && process.startedAt >= (latest.get(id)?.startedAt ?? 0)) {
      latest.set(id, process);
    }
  }
  return new Map([...latest].map(([id, process]) => [id, process.state]));
};

/** Entity id of an ECHO URI, so the space-relative and absolute forms of one reference compare equal. */
const entityKey = (uri: string): string => {
  const eid = EID.tryParse(uri);
  return (eid && EID.getEntityId(eid)) ?? uri;
};
