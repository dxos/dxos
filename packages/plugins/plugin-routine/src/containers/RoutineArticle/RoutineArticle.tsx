//
// Copyright 2026 DXOS.org
//

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import * as Effect from 'effect/Effect';
import * as Atom from 'effect/reactivity/Atom';
import * as Schema from 'effect/Schema';
import React, { type ReactNode, useCallback, useContext, useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { resetFeedCursor } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Database, Obj, Ref } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Source } from '@dxos/pipeline';
import { useViewState, useViewStateActions } from '@dxos/react-ui-attention';
import { ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Tabs from '@dxos/react-ui/Tabs';

import { PipelineItems, PipelinePanel, PipelineSummary, RoutineForm, RoutineFormSection } from '#components';
import { RoutineOperation } from '#types';

import { RoutineNamespace } from '../../namespace.ts';
import { usePipeline } from './usePipeline.ts';
import { RoutineTab, routineViewAspect } from './view-state.ts';

export type RoutineArticleProps = AppSurface.ObjectArticleProps<Routine.Routine>;

/**
 * Article surface for a {@link Routine}. The toolbar leads with its tabs, then Run. Overview is the form, which edits
 * the live routine in place; each trigger's on/off state is toggled inline in the trigger editor. A routine whose
 * action is a script gets a Script tab holding that script's own article.
 *
 * A routine marked as a pipeline gets a Pipeline tab with the stages of its last run, an Items tab with how each item
 * went through them, and a last form section with
 * its state and totals whose Details switches to that tab; its toolbar's Run reads Run now and gains Enable and Reset.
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

  // The live Script, not a snapshot: the Script tab edits it.
  const runnable = useResolveRef(Routine.runnableRef(routine));
  // Offered only where a Section surface renders the script, so the tab is never an empty body. Subscribed, so a
  // renderer whose module loads after this render still brings the tab.
  Surface.useContributions(AppSurface.Section);
  const isAvailable = Surface.useIsAvailable();
  const script =
    Obj.instanceOf(Script.Script, runnable) &&
    isAvailable({ type: AppSurface.Section, data: { subject: runnable, attendableId } })
      ? runnable
      : undefined;

  // The tab is view state under the routine's URI, so it outlives the plank and the reload.
  const viewKey = Obj.getURI(subject);
  const { tab: storedTab } = useViewState(routineViewAspect, viewKey);
  const { update: updateView } = useViewStateActions(routineViewAspect, viewKey);
  const setTab = useCallback((tab: RoutineTab) => updateView((prev) => ({ ...prev, tab })), [updateView]);
  // A tab whose content went away (no longer a pipeline, an action that is no longer a script) reads as Overview.
  const tab: RoutineTab =
    ((storedTab === 'pipeline' || storedTab === 'items') && !pipeline) || (storedTab === 'script' && !script)
      ? 'overview'
      : storedTab;

  const tabs = useRoutineTabs({ pipeline, script: script !== undefined });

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
  const resettable = trigger?.spec?.kind === 'feed';
  const handleReset = useCallback(() => {
    const target = routine.triggers.at(0)?.target;
    if (!target) {
      return;
    }
    resetFeedCursor(target);
    // A script that reads through `Source.feed` keeps its own position on the feed, which the trigger's cursor does not move.
    const feed = target.spec?.kind === 'feed' ? target.spec.feed?.target : undefined;
    if (feed && db) {
      void Source.reset(feed).pipe(Effect.provide(Database.layer(db)), EffectEx.runAndForwardErrors);
    }
  }, [routine.triggers, db]);

  const menuActions = useArticleMenuActions({
    tabs,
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
    <Tabs.Root
      asChild
      orientation='horizontal'
      value={tab}
      onValueChange={(value) => setTab(Schema.decodeUnknownSync(RoutineTab)(value))}
    >
      <Panel.Root role={role}>
        <Panel.Header>
          <ActionToolbar {...menuActions} attendableId={attendableId} />
        </Panel.Header>
        {/* Rendered by hand rather than through `Tabs.Panel`, as the project article does: the tablist still owns
            the switching, and a hidden panel would keep the form and the stage chain mounted. */}
        {tab === 'overview' && (
          <Panel.Body asChild>
            {/* The form seeds its values once, so a pipeline's is remounted when Deploy flips the trigger under it. */}
            <RoutineForm
              key={pipeline ? (deployed ? 'deployed' : 'paused') : undefined}
              db={db}
              routine={subject}
              readonly={readonly}
            >
              {pipeline && <RoutinePipelineSection db={db} routine={subject} onDetails={() => setTab('pipeline')} />}
            </RoutineForm>
          </Panel.Body>
        )}
        {tab === 'pipeline' && (
          <Panel.Body>
            <RoutinePipeline db={db} routine={subject} />
          </Panel.Body>
        )}
        {tab === 'items' && (
          <Panel.Body>
            <RoutineItems db={db} routine={subject} />
          </Panel.Body>
        )}
        {tab === 'script' && script && (
          <Panel.Body asChild>
            {/* As a section, so the script shows without its own toolbar under the routine's. A section's editor
                grows with its text rather than scrolling, so the tab scrolls it. */}
            <ScrollArea.Root orientation='vertical'>
              <ScrollArea.Viewport>
                {/* A block of its own height, so the section's panel sizes to the script rather than the tab. */}
                <div>
                  <Surface.Surface type={AppSurface.Section} data={{ subject: script, attendableId }} limit={1} />
                </div>
              </ScrollArea.Viewport>
            </ScrollArea.Root>
          </Panel.Body>
        )}
      </Panel.Root>
    </Tabs.Root>
  );
};

//
// Pipeline
//

/** The pipeline's state and totals as the form's last section; Details switches to the Pipeline tab. */
const RoutinePipelineSection = ({
  db,
  routine,
  onDetails,
}: {
  db: Database.Database;
  routine: Routine.Routine;
  onDetails: () => void;
}) => {
  const { t } = UiHooks.useTranslation(RoutineNamespace.key);
  const pipeline = usePipeline(db, routine);

  return (
    <RoutineFormSection title={t('pipeline.title')}>
      <PipelineSummary {...pipeline} onDetails={onDetails} />
    </RoutineFormSection>
  );
};

/** The Pipeline tab: the stages of the newest run, source at the top and sink at the bottom. */
const RoutinePipeline = ({ db, routine }: { db: Database.Database; routine: Routine.Routine }) => (
  <PipelinePanel {...usePipeline(db, routine)} />
);

/** The Items tab: one card per item the pipeline's runs reported on, with how it went through each stage. */
const RoutineItems = ({ db, routine }: { db: Database.Database; routine: Routine.Routine }) => {
  const { t } = UiHooks.useTranslation(RoutineNamespace.key);
  const { state, runs, items = [] } = usePipeline(db, routine);
  return (
    <Layout.Flex
      column
      classNames='dx-fill min-w-0 min-h-0'
      data-testid='routine.pipeline.items.panel'
      data-state={state}
      data-runs={runs}
    >
      {items.length === 0 ? (
        <Status.Empty>{t('pipeline.items.empty.label')}</Status.Empty>
      ) : (
        <PipelineItems items={items} />
      )}
    </Layout.Flex>
  );
};

//
// Hooks
//

/** The view tabs: Overview always, Pipeline and Items for a pipeline, Script for a routine whose action is a script. */
const useRoutineTabs = ({ pipeline, script }: { pipeline: boolean; script: boolean }) => {
  const { t } = UiHooks.useTranslation(RoutineNamespace.key);
  return useMemo(
    () => (
      <Tabs.List>
        <Tabs.Trigger value='overview' data-testid='routine.tab.overview'>
          {t('tab.overview.label')}
        </Tabs.Trigger>
        {pipeline && (
          <Tabs.Trigger value='pipeline' data-testid='routine.tab.pipeline'>
            {t('tab.pipeline.label')}
          </Tabs.Trigger>
        )}
        {pipeline && (
          <Tabs.Trigger value='items' data-testid='routine.tab.items'>
            {t('tab.items.label')}
          </Tabs.Trigger>
        )}
        {script && (
          <Tabs.Trigger value='script' data-testid='routine.tab.script'>
            {t('tab.script.label')}
          </Tabs.Trigger>
        )}
      </Tabs.List>
    ),
    [t, pipeline, script],
  );
};

type ArticleMenuActionsOptions = {
  /** The view tabs, rendered as the bar's leading item. */
  tabs: ReactNode;
  readonly: boolean;
  canRun: boolean;
  runningAtom: Atom.Writable<boolean>;
  handleRun: () => void;
  /** Set for a pipeline: Run reads Run now, Reset rewinds it to its feed's start, and the Enable switch turns its trigger on. */
  pipeline?: { deployed: boolean; handleDeploy: () => Promise<void>; handleReset?: () => void };
};

const useArticleMenuActions = ({
  tabs,
  readonly,
  canRun,
  runningAtom,
  handleRun,
  pipeline,
}: ArticleMenuActionsOptions) => {
  const deployed = pipeline?.deployed;
  const handleDeploy = pipeline?.handleDeploy;
  const handleReset = pipeline?.handleReset;
  return useMenuBuilder(
    (get) => {
      // The tabs lead and a gap pushes the routine's own actions to the end of the bar.
      const leading = MenuBuilder.make()
        .action(
          'tabs',
          { variant: 'custom', label: ['tabs.label', { ns: RoutineNamespace.key }], render: () => tabs },
          () => {},
        )
        .separator('gap');
      if (readonly) {
        return leading.build();
      }
      const menu = leading.action(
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
      // Enable is a switch, the bar's last control: its state is whether the trigger is on.
      return menu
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
        .switch(
          'deploy',
          {
            label: ['pipeline.enable.label', { ns: RoutineNamespace.key }],
            iconOnly: false,
            checked: deployed === true,
            disabled: !deployed && !canRun,
            testId: 'routine.toolbar.deploy',
          },
          () => void handleDeploy(),
        )
        .build();
    },
    [tabs, readonly, canRun, handleRun, runningAtom, deployed, handleDeploy, handleReset],
  );
};

RoutineArticle.displayName = 'RoutineArticle';
