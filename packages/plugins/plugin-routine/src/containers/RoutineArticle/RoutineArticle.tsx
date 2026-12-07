//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useContext, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { type Database, Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Accordion from '@dxos/react-ui/Accordion';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { PipelinePanel, type PipelineRun, RoutineForm } from '#components';
import { RoutineOperation } from '#types';

import { RoutineNamespace } from '../../namespace.ts';
import { pipelineState } from '../../util/index.ts';
import { useRoutineRuns } from '../RoutineTraceCompanion/useRoutineRuns.ts';

export type RoutineArticleProps = AppSurface.ObjectArticleProps<Routine.Routine>;

/**
 * Article surface for a {@link Routine}. The form edits the live routine in place; each trigger's on/off state
 * is toggled inline in the trigger editor. The toolbar exposes Run.
 *
 * A routine whose action is a Script is a pipeline: the article leads with its state (built, tested, deployed),
 * the stages and result of its last run and its runs, the toolbar's Run reads Test and gains Deploy, and the form
 * moves under Settings.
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

  // A Script action makes the routine a pipeline; a registry operation resolves to something else and does not.
  const [runnable] = useObject(Routine.runnableRef(routine));
  const script = Obj.instanceOf(Script.Script, runnable) ? runnable : undefined;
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
    const triggerRef = routine.triggers[0];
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
  }, [invokePromise, db, subject, routine, registry, runningAtom]);

  const handleDeploy = useCallback(() => {
    for (const ref of routine.triggers) {
      const target = ref.target;
      if (target) {
        Obj.update(target, (target) => {
          target.enabled = !deployed;
        });
      }
    }
  }, [routine.triggers, deployed]);

  const menuActions = useArticleMenuActions({
    readonly,
    canRun,
    runningAtom,
    handleRun,
    pipeline: script ? { deployed, handleDeploy } : undefined,
  });

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...menuActions} attendableId={attendableId} classNames='dx-document' />
      </Panel.Header>
      {script ? (
        <Panel.Body asChild>
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport>
              <RoutinePipeline db={db} routine={subject} script={script} deployed={deployed} />
              <PipelineSettings db={db} routine={subject} readonly={readonly} />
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
  script: Script.Script;
  deployed: boolean;
};

/** The pipeline's state, derived from its script, its trigger and its runs in the trace feed. */
const RoutinePipeline = ({ db, routine, script, deployed }: RoutinePipelineProps) => {
  const [{ name, description }] = useObject(routine);
  const [{ name: scriptName }] = useObject(script);
  const [source] = useObject(script.source);
  const history = useRoutineRuns(db, routine);

  const runs = useMemo<PipelineRun[]>(
    () =>
      history.map((run) => ({
        id: run.pid,
        startedAt: run.startedAt,
        duration: run.duration,
        status: run.status,
        output: run.result?.output,
        error: run.result?.error,
        stages: run.result?.stages,
      })),
    [history],
  );

  // The newest run that has ended: one still running says nothing yet about whether the script works.
  const lastRun = runs.find((run) => run.status === 'success' || run.status === 'failure')?.status;
  const state = pipelineState({
    built: (source?.content ?? '').trim().length > 0,
    deployed,
    lastRun: lastRun === 'success' || lastRun === 'failure' ? lastRun : undefined,
  });

  return (
    <PipelinePanel
      state={state}
      deployed={deployed}
      description={description}
      script={scriptName ?? name}
      runs={runs}
    />
  );
};

type PipelineSettingsProps = {
  db: Database.Database;
  routine: Routine.Routine;
  readonly: boolean;
};

/** The routine's own form, folded away: a pipeline's name, script and trigger are set when it is built. */
const PipelineSettings = ({ db, routine, readonly }: PipelineSettingsProps) => {
  const { t } = UiHooks.useTranslation(RoutineNamespace.key);
  return (
    <Accordion.Root>
      <Accordion.Item value='settings'>
        <Accordion.ItemTrigger>{t('pipeline.settings.label')}</Accordion.ItemTrigger>
        <Accordion.ItemContent>
          <RoutineForm db={db} routine={routine} readonly={readonly} scroll={false} />
        </Accordion.ItemContent>
      </Accordion.Item>
    </Accordion.Root>
  );
};

//
// Hooks
//

type ArticleMenuActionsOptions = {
  readonly: boolean;
  canRun: boolean;
  runningAtom: Atom.Writable<boolean>;
  handleRun: () => void;
  /** Set for a pipeline: Run reads Test, and Deploy switches its trigger. */
  pipeline?: { deployed: boolean; handleDeploy: () => void };
};

const useArticleMenuActions = ({ readonly, canRun, runningAtom, handleRun, pipeline }: ArticleMenuActionsOptions) => {
  const deployed = pipeline?.deployed;
  const handleDeploy = pipeline?.handleDeploy;
  return useMenuBuilder(
    (get) => {
      if (readonly) {
        return MenuBuilder.make().build();
      }
      const menu = MenuBuilder.make().action(
        'run',
        {
          label: [handleDeploy ? 'pipeline.test.label' : 'run.label', { ns: RoutineNamespace.key }],
          icon: handleDeploy ? 'ph--flask--regular' : 'ph--play--regular',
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
            label: [deployed ? 'pipeline.pause.label' : 'pipeline.deploy.label', { ns: RoutineNamespace.key }],
            icon: deployed ? 'ph--pause--regular' : 'ph--rocket-launch--regular',
            disabled: !canRun,
            disposition: 'toolbar',
            testId: 'routine.toolbar.deploy',
          },
          () => handleDeploy(),
        )
        .build();
    },
    [readonly, canRun, handleRun, runningAtom, deployed, handleDeploy],
  );
};

RoutineArticle.displayName = 'RoutineArticle';
