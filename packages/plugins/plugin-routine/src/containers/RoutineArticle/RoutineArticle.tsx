//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { filterReadyFeedItems } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trigger from '@dxos/compute/Trigger';
import { Annotation, type Database, Feed, Filter, Obj, Query, Ref } from '@dxos/echo';
import { useObject, useQuery } from '@dxos/echo-react';
import { EID } from '@dxos/keys';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { PipelinePanel, RoutineForm } from '#components';
import { RoutineOperation } from '#types';

import { RoutineNamespace } from '../../namespace.ts';
import { pipelineState } from '../../util/index.ts';
import { type RoutineRun } from '../RoutineTraceCompanion/runs.ts';
import { useRoutineRuns } from '../RoutineTraceCompanion/useRoutineRuns.ts';

export type RoutineArticleProps = AppSurface.ObjectArticleProps<Routine.Routine>;

/**
 * Article surface for a {@link Routine}. The form edits the live routine in place; each trigger's on/off state
 * is toggled inline in the trigger editor. The toolbar exposes Run.
 *
 * A routine whose action is a Script is a pipeline: the article shows its state and the
 * stages of its last run as a chain of cards, under the same form, and the toolbar's Run reads Run now and gains Enable
 * and Reset.
 *
 * TODO(wittjosiah): Disable editing while the routine is running (you shouldn't mutate running code). This was
 * previously wired as "read-only when enabled" via a routine-level toggle, but that is not how we want to
 * achieve it — reintroduce a run-state-based lock instead.
 */
export const RoutineArticle = ({ role, attendableId, subject }: RoutineArticleProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const readonly = ToolkitHooks.useReadOnly();
  const registry = useContext(RegistryContext);
  // Subscribe so the run affordance tracks the routine's action (`spec`).
  const [routine] = useObject(subject);
  const db = Obj.getDatabase(subject);

  const pipeline = routine.pipeline === true;
  // MVP enforces at most one trigger, so it alone says whether the routine is deployed.
  const [trigger] = useObject(routine.triggers.at(0));
  const deployed = trigger?.enabled === true;

  const runningAtom = useMemo(() => Atom.make(false), []);

  // Require both a spec and at least one trigger: manual runs are attributed to the first trigger
  // so they appear in history, and without a trigger the run would be invisible there.
  const canRun = useMemo(() => Boolean(routine.spec) && routine.triggers.length > 0, [routine.spec, routine.triggers]);

  const handleRun = useCallback(() => {
    if (!invokePromise || !db) {
      return;
    }

    // Thread the routine's first trigger as trace attribution so the run appears in history.
    // Manual runs bypass the trigger dispatcher (which normally stamps meta.trigger), so we
    // do it here — history filters on trigger entity id, and without this the run is invisible.
    // A pipeline over a feed runs through the dispatcher, which attributes the batch itself; attributing
    // this operation too would add a run with no stages on top of it.
    const triggerRef = pipeline && trigger?.spec?.kind === 'feed' ? undefined : routine.triggers[0];
    registry.set(runningAtom, true);
    void invokePromise(
      RoutineOperation.RunRoutine,
      { routine: Ref.make(subject) },
      {
        spaceId: db.spaceId,
        notify: { error: ['run-error.message', { ns: RoutineNamespace.key }] },
        ...(triggerRef ? { tracing: { trigger: triggerRef } } : {}),
      },
    ).finally(() => registry.set(runningAtom, false));
  }, [invokePromise, db, subject, routine, registry, runningAtom, pipeline, trigger?.spec?.kind]);

  const handleDeploy = useCallback(async () => {
    // A remote trigger runs on EDGE, which invokes only a deployed function: publish the action first, and stay
    // paused if that fails.
    if (!deployed && db && routine.triggers.some((ref) => ref.target?.remote === true)) {
      const result = await invokePromise(
        RoutineOperation.PublishRoutine,
        { routine: Ref.make(subject) },
        { spaceId: db.spaceId, notify: { error: ['publish-error.message', { ns: RoutineNamespace.key }] } },
      );
      if (result?.error) {
        return;
      }
    }
    for (const ref of routine.triggers) {
      const target = ref.target;
      if (target) {
        Obj.update(target, (target) => {
          target.enabled = !deployed;
        });
      }
    }
  }, [invokePromise, db, subject, routine.triggers, deployed]);

  // Only a feed trigger keeps a position to rewind; a deployed pipeline then reads its feed again from the start.
  // Rewound where it runs: the EDGE dispatcher keeps a remote trigger's position, not the trigger object.
  const resettable = trigger?.spec?.kind === 'feed';
  const handleReset = useCallback(() => {
    if (db) {
      void invokePromise(RoutineOperation.ResetRoutine, { routine: Ref.make(subject) }, { spaceId: db.spaceId });
    }
  }, [invokePromise, db, subject]);

  const menuActions = useArticleMenuActions({
    readonly,
    canRun,
    runningAtom,
    handleRun,
    pipeline: pipeline ? { deployed, handleDeploy, handleReset: resettable ? handleReset : undefined } : undefined,
  });

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...menuActions} attendableId={attendableId} classNames='dx-document' />
      </Panel.Header>
      {pipeline ? (
        <Panel.Body asChild>
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport>
              {/* The form seeds its values once, so it is remounted when Deploy flips the trigger under it. */}
              <RoutineForm
                key={deployed ? 'deployed' : 'paused'}
                db={db}
                routine={subject}
                readonly={readonly}
                scroll={false}
              />
              <RoutinePipeline db={db} routine={subject} deployed={deployed} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      ) : (
        <Panel.Body asChild>
          <RoutineForm db={db} routine={subject} readonly={readonly} />
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

//
// Pipeline
//

type RoutinePipelineProps = {
  db: Database.Database;
  routine: Routine.Routine;
  deployed: boolean;
};

/** The pipeline's state, derived from its action, its trigger and its runs in the trace feed. */
const RoutinePipeline = ({ db, routine, deployed }: RoutinePipelineProps) => {
  const [runnable] = useObject(Routine.runnableRef(routine));
  const script = Obj.instanceOf(Script.Script, runnable) ? runnable : undefined;
  const [source] = useObject(script?.source);
  const runs = useRoutineRuns(db, routine);
  const [trigger] = useObject(routine.triggers.at(0));
  const remote = useRemoteTriggerState(trigger?.remote === true ? routine.triggers.at(0)?.target : undefined);
  const pending = usePendingItems(db, routine, remote);

  // The newest run that has ended: one still running says nothing yet about whether the script works. A run on EDGE
  // that failed before it reported a run of its own (it could not start, say) is known only from EDGE's status.
  const last = runs.find((run) => run.status === 'success' || run.status === 'failure');
  const remoteError = remote?.lastResult && failureMessage(remote.lastResult);
  const lastRun = last?.status === 'success' || last?.status === 'failure' ? last.status : undefined;
  const state = pipelineState({
    // A script is built once it has source; any other action is built by being set.
    built: script ? (source?.content ?? '').trim().length > 0 : routine.spec !== undefined,
    deployed,
    lastRun: remoteError ? 'failure' : lastRun,
  });
  const outputs = useMemo(() => committed(runs), [runs]);
  // A run that reported no stages (it had no items, or failed before its first) leaves the last chain standing.
  const staged = runs.find((run) => run.stages !== undefined);

  const { invokePromise } = Hooks.useOperationInvoker();
  const sourceObject = pending?.source;
  const sourceIcon = sourceObject ? Obj.getIcon(sourceObject) : undefined;
  const handleOpenSource = useCallback(() => {
    if (sourceObject) {
      void invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(sourceObject)] });
    }
  }, [invokePromise, sourceObject]);

  return (
    <PipelinePanel
      state={state}
      stages={last?.stages ?? staged?.stages}
      error={remoteError ?? last?.error}
      runs={runs.length}
      source={pending?.label}
      sourceIcon={sourceIcon?.icon}
      sourceHue={sourceIcon?.hue}
      onOpenSource={sourceObject ? handleOpenSource : undefined}
      pending={pending?.pending}
      total={pending?.total}
      outputs={outputs}
    />
  );
};

/** What the runs' sinks committed, all runs together; undefined when no run drained a pipeline to a sink. */
const committed = (runs: readonly RoutineRun[]): number | undefined => {
  const sinks = runs.flatMap((run) => run.stages ?? []).filter((stage) => stage.kind === 'sink');
  return sinks.length > 0 ? sinks.reduce((total, stage) => total + stage.out, 0) : undefined;
};

/** What the user knows a feed as: the object that holds it (a mailbox), else the feed itself. */
const sourceOf = (feed: Feed.Feed): Obj.Unknown => Obj.getParent(feed) ?? feed;

/** A feed's name, or that of the object that holds it, since a mailbox's feed carries no name of its own. */
const sourceLabel = (feed: Feed.Feed): string | undefined => Obj.getLabel(feed) ?? Obj.getLabel(sourceOf(feed));

const NO_FEED = Query.select(Filter.nothing());

/** A feed trigger's items, and those past its cursor that a deployed pipeline has yet to process. */
type PendingItems = {
  readonly pending: number;
  readonly total: number;
  readonly label?: string;
  /** The object to show and open as the pipeline's source. */
  readonly source?: Obj.Unknown;
};

const NO_TRIGGER_STATES = Atom.make((): readonly Trigger.State[] => []);

/**
 * A trigger's state on the EDGE dispatcher, which a remote trigger runs on: its position in its feed and its last
 * result. Undefined for no trigger, and until the dispatcher's status is first read.
 */
const useRemoteTriggerState = (trigger: Trigger.Trigger | undefined): Trigger.State | undefined => {
  const spaceId = trigger ? Obj.getDatabase(trigger)?.spaceId : undefined;
  const [manager, setManager] = useState<Trigger.Manager>();
  const resolveManager = Hooks.useSpaceCallback(spaceId, [Trigger.ManagerService], () =>
    Effect.gen(function* () {
      return yield* Trigger.ManagerService;
    }),
  );
  useEffect(() => {
    if (spaceId) {
      resolveManager().then(setManager, () => setManager(undefined));
    }
  }, [resolveManager, spaceId]);
  const states = useAtomValue(manager?.triggers ?? NO_TRIGGER_STATES);
  // The dispatcher names a trigger by a space-relative reference, so it is matched by id.
  return states.find(
    (state) => state.environment === 'edge' && EID.getEntityId(EID.parse(state.trigger.uri)) === trigger?.id,
  );
};

/** What a failed run reports, as one line; undefined for a run that succeeded. */
const failureMessage = (exit: Exit.Exit<unknown>): string | undefined => {
  if (Exit.isSuccess(exit)) {
    return undefined;
  }
  const error = Cause.squash(exit.cause);
  return error instanceof Error ? error.message : String(error);
};

/**
 * How far a feed trigger's cursor is through its feed. Undefined for other triggers. A remote trigger's cursor is the
 * EDGE dispatcher's, which the trigger object does not carry.
 */
const usePendingItems = (
  db: Database.Database,
  routine: Routine.Routine,
  remote: Trigger.State | undefined,
): PendingItems | undefined => {
  const [trigger] = useObject(routine.triggers.at(0));
  const spec = trigger?.spec?.kind === 'feed' ? trigger.spec : undefined;
  // Subscribed so the feed's arrival re-renders; the query needs the live object rather than its snapshot.
  useObject(spec?.feed);
  const feed = spec?.feed?.target;
  const items = useQuery(db, feed ? Query.select(Filter.everything()).from(feed) : NO_FEED);
  // The cursor is an annotation, which an object's snapshot does not carry, so it is read on each change.
  const target = routine.triggers.at(0)?.target;
  const stored = useSyncExternalStore(
    useCallback((onChange: () => void) => (target ? Obj.subscribe(target, onChange) : () => {}), [target]),
    () => (target ? Annotation.get(target, Feed.CursorAnnotation).pipe(Option.getOrUndefined) : undefined),
  );
  const label = feed ? sourceLabel(feed) : undefined;
  // A new item gets its place in the feed by a change of the item itself, which the query does not report.
  const positioned = useSyncExternalStore(
    useCallback(
      (onChange: () => void) => {
        const unsubscribes = items
          .filter((item) => Feed.getCursor(item) === undefined)
          .map((item) => Obj.subscribe(item, onChange));
        return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
      },
      [items],
    ),
    () => items.filter((item) => Feed.getCursor(item) !== undefined).length,
  );
  return useMemo(() => {
    if (!spec) {
      return undefined;
    }
    const position = trigger?.remote === true ? remote?.feedCursor : stored;
    const cursor = position !== undefined && position !== Feed.START ? Feed.Cursor.make(position) : undefined;
    return {
      source: feed ? sourceOf(feed) : undefined,
      label,
      pending: filterReadyFeedItems(items, cursor).length,
      total: filterReadyFeedItems(items, undefined).length,
    };
  }, [spec, label, items, stored, positioned, trigger?.remote, remote?.feedCursor]);
};

//
// Hooks
//

type ArticleMenuActionsOptions = {
  readonly: boolean;
  canRun: boolean;
  runningAtom: Atom.Writable<boolean>;
  handleRun: () => void;
  /** Set for a pipeline: Run reads Run now, Enable switches its trigger, and Reset rewinds it to its feed's start. */
  pipeline?: { deployed: boolean; handleDeploy: () => Promise<void>; handleReset?: () => void };
};

const useArticleMenuActions = ({ readonly, canRun, runningAtom, handleRun, pipeline }: ArticleMenuActionsOptions) => {
  const deployed = pipeline?.deployed;
  const handleDeploy = pipeline?.handleDeploy;
  const handleReset = pipeline?.handleReset;
  return useMenuBuilder(
    (get) => {
      if (readonly) {
        return MenuBuilder.make().build();
      }
      const menu = MenuBuilder.make().action(
        'run',
        {
          label: [handleDeploy ? 'pipeline.run.label' : 'run.label', { ns: RoutineNamespace.key }],
          icon: 'ph--play--regular',
          disabled: get(runningAtom) || !canRun,
          disposition: 'toolbar',
          testId: 'routine.toolbar.run',
        },
        () => handleRun(),
      );
      if (!handleDeploy) {
        return menu.build();
      }
      return menu
        .action(
          'deploy',
          {
            label: [deployed ? 'pipeline.disable.label' : 'pipeline.enable.label', { ns: RoutineNamespace.key }],
            icon: deployed ? 'ph--toggle-right--regular' : 'ph--toggle-left--regular',
            disabled: !deployed && !canRun,
            disposition: 'toolbar',
            testId: 'routine.toolbar.deploy',
          },
          () => void handleDeploy(),
        )
        .action(
          'reset',
          {
            label: ['pipeline.reset.label', { ns: RoutineNamespace.key }],
            icon: 'ph--arrow-counter-clockwise--regular',
            disabled: !handleReset,
            disposition: 'toolbar',
            testId: 'routine.toolbar.reset',
          },
          () => handleReset?.(),
        )
        .build();
    },
    [readonly, canRun, handleRun, runningAtom, deployed, handleDeploy, handleReset],
  );
};

RoutineArticle.displayName = 'RoutineArticle';
