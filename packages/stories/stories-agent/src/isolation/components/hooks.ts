//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useEffect, useMemo, useState } from 'react';

import { type Space } from '@dxos/client/echo';
import { Filter, Obj, Order, Query, Scope } from '@dxos/echo';
import { type Feed } from '@dxos/echo';
import { type Fact, MemoryQuery } from '@dxos/echo-memory';
import { useQuery } from '@dxos/echo-react';
import { log } from '@dxos/log';
import { Message, Task } from '@dxos/types';

import { deskMessageOf } from '../desk/index.ts';
import { CLIENTS } from '../fixtures/index.ts';
import { useDesk } from './DeskProvider.tsx';

const FACTS_INTERVAL = 500;

/** Every space the operator works in, Desk last: the scope of the master list and the exceptions. */
export const useSpaces = (): readonly Space[] => {
  const { desk } = useDesk();
  return useMemo(() => [...CLIENTS.map(({ key }) => desk.client(key).space), desk.deskSpace], [desk]);
};

/** The messages of a mailbox feed, newest first. */
export const useMessages = (space: Space, feed: Feed.Feed): readonly Message.Message[] =>
  useQuery(
    space.db,
    Query.select(Filter.type(Message.Message))
      .from(Scope.feed(Obj.getURI(feed)))
      .orderBy(Order.property('created', 'desc')),
  );

/** The ids one Desk message goes by: its own, and that of the copy in its client's mailbox, which the tasks name. */
export const useMessageIds = (id: string | undefined): ReadonlySet<string> => {
  const { desk } = useDesk();
  const [northbank, tallypay, fernlend] = CLIENTS.map(({ key }) => desk.client(key));
  const copies = [
    useMessages(northbank.space, northbank.feed),
    useMessages(tallypay.space, tallypay.feed),
    useMessages(fernlend.space, fernlend.feed),
  ];
  return useMemo(
    () =>
      new Set(
        id === undefined
          ? []
          : [
              id,
              ...copies
                .flat()
                .filter((copy) => deskMessageOf(copy) === id)
                .map((copy) => copy.id),
            ],
      ),
    [id, ...copies],
  );
};

/**
 * The tasks of several spaces, read by one query of the operator's: nothing is copied out of a client's space. The
 * query re-runs when tasks come and go, not when one changes, so each task is watched too and `version` counts changes.
 */
export const useTasks = (spaces: readonly Space[]): { tasks: readonly Task.Task[]; version: number } => {
  const { desk } = useDesk();
  const tasks = useQuery(
    desk.operator.graph,
    Query.select(Filter.type(Task.Task)).from(spaces.map(({ id }) => Scope.space({ id }))),
  );
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const unsubscribes = tasks.map((task) => Obj.subscribe(task, () => setVersion((version) => version + 1)));
    // A change between the render and the subscription would otherwise be missed.
    setVersion((version) => version + 1);
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
  }, [tasks]);
  return { tasks, version };
};

/** A space's facts, as the operator's client reads them. Memory announces no changes, so they are read on a timer. */
export const useFacts = (space: Space): readonly Fact.Fact[] => {
  const { desk } = useDesk();
  const [facts, setFacts] = useState<readonly Fact.Fact[]>([]);
  useEffect(() => {
    let last = '';
    const read = desk.operator
      .memory(space.id)
      .query(MemoryQuery.facts())
      .pipe(
        Effect.map((facts) => {
          const key = facts
            .map(({ id }) => id)
            .sort()
            .join();
          if (key !== last) {
            last = key;
            setFacts(facts);
          }
        }),
        Effect.catch((cause) => Effect.sync(() => log.warn('facts could not be read', { cause }))),
        Effect.andThen(Effect.sleep(FACTS_INTERVAL)),
      );
    const controller = new AbortController();
    Effect.runFork(Effect.forever(read), { signal: controller.signal });
    return () => controller.abort();
  }, [desk, space]);
  return facts;
};

const NO_DRAFTS: readonly Message.Message[] = [];

/** The objects a task made that are messages, in order: the proposal, then the reply. */
export const useDrafts = (task: Task.Task | undefined, version: number): readonly Message.Message[] => {
  // Kept with its task, so another task's drafts are never shown under this one while its own load.
  const [loaded, setLoaded] = useState<{ task?: string; drafts: readonly Message.Message[] }>({ drafts: NO_DRAFTS });
  useEffect(() => {
    let active = true;
    Promise.all((task?.artifacts ?? []).map((ref) => ref.tryLoad())).then(
      (artifacts) => {
        if (active) {
          setLoaded({
            task: task?.id,
            drafts: artifacts.filter((artifact) => Obj.instanceOf(Message.Message, artifact)),
          });
        }
      },
      (cause) => {
        // A client that closes ends the loads still running; nobody is waiting for them by then.
        if (active) {
          log.warn('drafts could not be read', { cause });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [task, version]);
  return loaded.task === task?.id ? loaded.drafts : NO_DRAFTS;
};
