//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import { useCallback, useMemo } from 'react';

import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as Agent from '@dxos/compute/Agent';
import * as Process from '@dxos/compute/Process';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, Filter, Obj, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { EID, URI } from '@dxos/keys';
import { type Space } from '@dxos/react-client/echo';
import {
  type ProcessDescription,
  type ProcessGroup,
  getProcessSession,
  getTracedProcessInfo,
  useProcessTriggers,
} from '@dxos/react-ui-trace';

/** Drawn for a process whose operation declares no icon, so every process row has one. */
const PROCESS_ICON = 'ph--cpu--regular';

export type UseProcessDescriptionsOptions = {
  processes: readonly Process.Process[];
  /** What this client knows of an operation by its key; must be referentially stable. */
  resolveOperation: (key: string) => { name?: string; icon?: string } | undefined;
};

/**
 * Names each process and files it under the objects it works for, drawn as the navigator draws them: an agent's turn
 * under its agent and session, a triggered run under the object it reads and its routine, and any other process under
 * the object it targets.
 */
export const useProcessDescriptions = (
  space: Space,
  { processes, resolveOperation }: UseProcessDescriptionsOptions,
): ((process: Process.Process) => ProcessDescription | undefined) => {
  // Queried as well as the chats, since a chat's parent resolves only once it is loaded.
  const agents = useQuery(space.db, Filter.type(Agent.Agent));
  const chats = useQuery(space.db, Filter.type(Agent.Session));
  const routines = useQuery(space.db, Filter.type(Routine.Routine));
  const triggers = useQuery(space.db, Filter.type(Trigger.Trigger));
  const processTriggers = useProcessTriggers(space);

  // Compared as a string, since the process list is rebuilt on every update but its targets rarely change.
  const targetKeys = [...new Set(processes.map(getTarget))].filter((uri) => uri !== undefined).join(' ');
  const objectsAtom = useMemo(
    () =>
      Atom.make((get): ObjectGroups => {
        const toGroup = (object: Obj.Unknown): ProcessGroup | undefined => {
          const node = AppNode.makeObject({ get, db: space.db, object });
          return node
            ? {
                id: object.id,
                label: node.properties.label,
                icon: node.properties.icon,
                iconHue: node.properties.iconHue,
              }
            : undefined;
        };
        const toGroups = (...objects: (Obj.Unknown | undefined)[]): ProcessGroup[] =>
          objects.flatMap((object) => (object && toGroup(object)) ?? []);

        const sessions = new Map<string, ProcessGroup[]>();
        for (const chat of chats) {
          // The queries report which objects there are, not what changes in them.
          get(Obj.atom(chat));
          const agent = agents.find((agent) => agent.id === Obj.getParent(chat)?.id);
          const groups = toGroups(agent, chat);
          sessions.set(chat.id, groups);
          const feedId = Agent.feedEntityId(chat);
          if (feedId !== undefined) {
            sessions.set(feedId, groups);
          }
        }

        const routineByTrigger = new Map(
          routines.flatMap((routine) => {
            get(Obj.atom(routine));
            return routine.triggers.map((ref) => [entityKey(ref.uri.toString()), routine]);
          }),
        );
        const runs = new Map<string, TriggeredRun>();
        for (const trigger of triggers) {
          // By property, since a feed trigger's cursor moves with every run.
          get(Obj.atomProperty(trigger, 'spec'));
          get(Obj.atomProperty(trigger, 'input'));
          get(Obj.atomProperty(trigger, 'runnable'));
          const routine = routineByTrigger.get(trigger.id);
          const subject = getSubject(get, trigger) ?? (routine && Obj.getParent(routine));
          const runnable = trigger.runnable && get(trigger.runnable.atom);
          runs.set(trigger.id, {
            groups: toGroups(subject, routine),
            script: Obj.instanceOf(Script.Script, runnable) ? toGroup(runnable) : undefined,
          });
        }

        const targets = new Map<string, ProcessGroup[]>();
        for (const uri of targetKeys.split(' ').filter(Boolean)) {
          const target = get(space.db.makeRef<Obj.Unknown>(URI.make(uri)).atom);
          targets.set(uri, Obj.isObject(target) ? toGroups(target) : []);
        }
        return { sessions, runs, targets };
      }),
    [space, agents, chats, routines, triggers, targetKeys],
  );
  const { sessions, runs, targets } = useAtomValue(objectsAtom);

  return useCallback(
    (process) => {
      const sessionId = getProcessSession(process);
      const session = sessionId === undefined ? undefined : sessions.get(sessionId);
      if (Process.isHarnessHost(process)) {
        // A sub-agent is a child, which no group names, so its row takes its session's place.
        const own = process.parentPid === null ? undefined : session?.at(-1);
        return { icon: PROCESS_ICON, ...own, groups: session };
      }

      const operation = resolveOperation(process.key);
      // The trace reaches a live run late, and is all there is to tell a finished one's trigger.
      const trigger = getAnnotation(process, Process.TriggerAnnotation) ?? processTriggers.get(process.pid);
      const run = trigger === undefined ? undefined : runs.get(entityKey(trigger));
      if (run?.script) {
        const { label, icon, iconHue } = run.script;
        return { label, icon, iconHue, groups: run.groups };
      }
      const target = getTarget(process);
      return {
        label: isKeyName(process) ? operation?.name : undefined,
        icon: operation?.icon ?? PROCESS_ICON,
        groups: run?.groups ?? session ?? (target === undefined ? undefined : targets.get(target)),
      };
    },
    [sessions, runs, targets, processTriggers, resolveOperation],
  );
};

type TriggeredRun = { groups: ProcessGroup[]; script?: ProcessGroup };

type ObjectGroups = {
  /** By session id and by feed id. */
  sessions: ReadonlyMap<string, ProcessGroup[]>;
  /** By trigger id. */
  runs: ReadonlyMap<string, TriggeredRun>;
  /** By target URI. */
  targets: ReadonlyMap<string, ProcessGroup[]>;
};

/** The object a trigger's runs read: the owner of the feed that fires it, else the first object its input names. */
const getSubject = (get: Atom.AtomContext, { spec, input }: Trigger.Trigger): Obj.Unknown | undefined => {
  if (spec?.kind === 'feed' && spec.feed) {
    const feed = get(spec.feed.atom);
    const owner = feed && Obj.getParent(feed);
    if (owner) {
      return owner;
    }
  }
  for (const [name, value] of Object.entries(input ?? {})) {
    // What the routine itself is made of, rather than what it works on.
    if (name === 'instructions' || name === 'cursor' || !Ref.isRef(value)) {
      continue;
    }
    const object = get(value.atom);
    if (Obj.isObject(object)) {
      return object;
    }
  }
  return undefined;
};

const getTarget = (process: Process.Process): string | undefined => getAnnotation(process, Process.TargetAnnotation);

const getAnnotation = (process: Process.Process, annotation: Annotation.Annotation<URI.URI>): string | undefined =>
  Annotation.getDictionary(process.params.annotations, annotation).pipe(
    Option.map((uri) => uri.toString()),
    Option.getOrUndefined,
  );

/** Whether the process's name is only its operation's key, or has the key in it, which is no name to show a reader. */
const isKeyName = (process: Process.Process): boolean =>
  getTracedProcessInfo(process) !== undefined ||
  !process.params.name ||
  process.params.name.includes(process.key.replace(/^dxn:/, '').replace(/:\d+\.\d+\.\d+$/, ''));

/** Entity id of an ECHO URI, so the space-relative and absolute forms of one reference compare equal. */
const entityKey = (uri: string): string => {
  const eid = EID.tryParse(uri);
  return (eid && EID.getEntityId(eid)) ?? uri;
};
