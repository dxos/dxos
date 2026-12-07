//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useContext, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { resetFeedCursor } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import { type Database, Obj, Ref } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { Attention } from '@dxos/react-ui-attention/types';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { PipelineSummary, RoutineForm, RoutineFormSection } from '#components';
import { RoutineOperation } from '#types';

import { RoutineNamespace } from '../../namespace.ts';
import { PIPELINE_COMPANION } from '../../paths.ts';
import { usePipeline } from '../RoutinePipelineCompanion/usePipeline.ts';

export type RoutineArticleProps = AppSurface.ObjectArticleProps<Routine.Routine>;

/**
 * Article surface for a {@link Routine}. The form edits the live routine in place; each trigger's on/off state
 * is toggled inline in the trigger editor. The toolbar exposes Run.
 *
 * A routine marked as a pipeline gets a last form section with its state and totals, whose Details opens the
 * stages of its last run in the pipeline companion, and the toolbar's Run reads Run now and gains Enable and Reset.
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

  // Only a feed trigger keeps a position to rewind; a deployed pipeline then reads its feed again from the start.
  const resettable = trigger?.spec?.kind === 'feed';
  const handleReset = useCallback(() => {
    const target = routine.triggers.at(0)?.target;
    if (target) {
      resetFeedCursor(target);
    }
  }, [routine.triggers]);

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
      <Panel.Body asChild>
        {/* The form seeds its values once, so a pipeline's is remounted when Deploy flips the trigger under it. */}
        <RoutineForm
          key={pipeline ? (deployed ? 'deployed' : 'paused') : undefined}
          db={db}
          routine={subject}
          readonly={readonly}
        >
          {pipeline && <RoutinePipelineSection db={db} routine={subject} />}
        </RoutineForm>
      </Panel.Body>
    </Panel.Root>
  );
};

//
// Pipeline
//

/** The pipeline's state and totals as the form's last section; Details opens its stages in the companion. */
const RoutinePipelineSection = ({ db, routine }: { db: Database.Database; routine: Routine.Routine }) => {
  const { t } = UiHooks.useTranslation(RoutineNamespace.key);
  const { invokePromise } = Hooks.useOperationInvoker();
  const pipeline = usePipeline(db, routine);
  // Opening an open companion leaves it open, so Details never doubles as a close.
  const handleDetails = useCallback(
    () => void invokePromise(LayoutOperation.UpdateCompanion, { subject: Attention.linkedSegment(PIPELINE_COMPANION) }),
    [invokePromise],
  );

  return (
    <RoutineFormSection title={t('pipeline.title')}>
      <PipelineSummary {...pipeline} onDetails={handleDetails} />
    </RoutineFormSection>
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
  /** Set for a pipeline: Run reads Run now, Enable switches its trigger, and Reset rewinds it to its feed's start. */
  pipeline?: { deployed: boolean; handleDeploy: () => void; handleReset?: () => void };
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
          () => handleDeploy(),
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
