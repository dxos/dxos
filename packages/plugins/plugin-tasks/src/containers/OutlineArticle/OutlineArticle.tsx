//
// Copyright 2025 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useRef, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as AppHooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Agent from '@dxos/compute/Agent';
import { Filter, Obj, Query, Ref, Type, View } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import * as SchemaEx from '@dxos/effect/SchemaEx';
import { useIdentity } from '@dxos/halo-react';
import { URI } from '@dxos/keys';
import { log } from '@dxos/log';
import * as AgentIdentity from '@dxos/plugin-review/AgentIdentity';
import { getSpace, useQuery } from '@dxos/react-client/echo';
import { Form, omitId } from '@dxos/react-ui-form';
import { type ActionGraphProps, ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Show from '@dxos/react-ui/Show';
import { Outline as OutlineType, Task, TaskSet } from '@dxos/types';
import { createDataExtensions } from '@dxos/ui-editor';

import { Outline, type OutlineController } from '#components';
import { OutlineOperation } from '#types';

import { useMarkdownExtensions } from '../../hooks/index.ts';
import { TasksNamespace } from '../../namespace.ts';

export type OutlineArticleProps = AppSurface.ObjectArticleProps<OutlineType.Outline> & {
  /**
   * Where promoted items are filed, when the outline is embedded in an object that owns a ledger of
   * its own (a project's inline outline). Defaults to the outline's own set.
   */
  taskSet?: TaskSet.TaskSet;
  /**
   * Whether to render the outline's own toolbar. Off when embedded: the host surface owns the
   * toolbar, and a second one inside its section reads as a nested editor.
   */
  toolbar?: boolean;
};

export const OutlineArticle = ({
  role,
  attendableId,
  subject: outline,
  taskSet: taskSetProp,
  toolbar = true,
}: OutlineArticleProps) => {
  const { t } = Hooks.useTranslation(TasksNamespace.key);
  const readonly = ToolkitHooks.useReadOnly();
  const db = Obj.getDatabase(outline);
  const taskSet = readonly ? undefined : taskSetProp;

  // Link the user navigated into; the back button clears it to return to the outline.
  const [selected, setSelected] = useState<URI.URI>();
  const ref = useMemo(() => (selected && db ? db.makeRef<Obj.Unknown>(selected) : undefined), [selected, db]);
  // The document is editable markdown and every object link renders as a chip, so the target is
  // whatever the user linked — only a target with a form of its own opens in place.
  const target = useResolveRef(ref);
  const detail = target && hasDetail(target) ? target : undefined;

  // Promotion needs somewhere to file: an outline owns no task set, so it is the embedder that
  // supplies one. Without it the affordance is withheld rather than offered and then failing.
  const handleConvertToTask = useCallback(
    async (text: string) => {
      if (!db || !taskSet) {
        return undefined;
      }

      const task = TaskSet.addTask(db, taskSet, text);
      return {
        label: task.title,
        url: Obj.getURI(task).toString(),
      };
    },
    [db, taskSet],
  );

  // A view belongs to the outline whose node it is, so it goes when the outline does.
  const handleConvertToView = useCallback(
    async (text: string) => {
      if (!db) {
        return undefined;
      }

      const view = db.add(
        View.make({
          [Obj.Parent]: outline,
          query: { ast: Query.select(Filter.type(Task.Task)).ast },
          projection: { fields: [] },
        }),
      );
      return { label: text, url: Obj.getURI(view).toString() };
    },
    [db, outline],
  );

  // An item can be assigned to the assistant, where one is installed.
  const { invokePromise } = AppHooks.useOperationInvoker();
  const hasAgents = AppHooks.useCapabilities(Capabilities.ServiceProvider).some(
    ({ tag }) => tag.key === Agent.Service.key,
  );
  const [agent = AgentIdentity.DEFAULT_AGENT_IDENTITY] = AppHooks.useCapabilities(AgentIdentity.AgentIdentity);
  const handleAssign = useCallback(
    async (item: string) => {
      const { error } = await invokePromise(
        OutlineOperation.AssignItem,
        { outline: Ref.make(outline), item },
        { spaceId: db?.spaceId },
      );
      if (error) {
        log.catch(error);
      }
    },
    [invokePromise, outline, db],
  );

  const handleSelectLink = useCallback(
    (url: string) => {
      // A target that is not in memory yet is given the benefit of the doubt.
      const target = db?.makeRef<Obj.Unknown>(URI.make(url)).target;
      if (target && !hasDetail(target)) {
        return false;
      }
      setSelected(URI.make(url));
    },
    [db],
  );
  const handleBack = useCallback(() => setSelected(undefined), []);

  // Reactive: on a cold load (or a story that seeds during client init) the content ref's target
  // is not yet in memory, and a `.target` read would leave the editor permanently unmounted.
  const text = useResolveRef(outline.content);
  // Comments on the outline anchor into its text.
  const binding = useMemo(() => (text ? { object: text, path: ['content'] } : undefined), [text]);
  const markdownExtensions = useMarkdownExtensions(outline, binding);
  // Carets only: the outline's editor binds its text itself, under the same id.
  const identity = useIdentity();
  const space = getSpace(outline);
  const extensions = useMemo(
    () => [...markdownExtensions, createDataExtensions({ id: Obj.getURI(outline), messenger: space, identity })],
    [markdownExtensions, outline, space, identity],
  );

  const outlineRef = useRef<OutlineController>(null);
  const handleConvertCurrent = useCallback(() => outlineRef.current?.convertToTask(), []);

  // Membership is the ECHO parent edge; transitive `childOf` also catches legacy sub-tasks still
  // parented to their parent task.
  const tasks = useQuery(db, taskSet ? Filter.and(Filter.type(Task.Task), Filter.childOf(taskSet)) : Filter.nothing());
  // `useQuery` re-emits only when result membership changes, never on a member's property change,
  // so titles are read through atoms; a rename yields a new resolver, whose identity re-runs the
  // editor's label sync.
  const labels = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) =>
          tasks.map((task) => [Obj.getURI(task).toString(), get(Obj.atomProperty(task, 'title'))] as const),
        ),
      [tasks],
    ),
  );

  // An item that is already a link cannot be promoted again; the outline reports this as the caret moves.
  const [convertible, setConvertible] = useState(true);

  const resolveLinkLabel = useMemo(() => {
    const byUrl = new Map(labels);
    return (url: string) => byUrl.get(url);
  }, [labels]);

  const taskActions = useMenuBuilder(
    (): ActionGraphProps =>
      MenuBuilder.make()
        .action(
          'back',
          {
            label: t('back.label'),
            icon: 'ph--arrow-left--regular',
            disposition: 'toolbar',
          },
          handleBack,
        )
        .build(),
    [t, handleBack],
  );

  const outlineActions = useMenuBuilder((): ActionGraphProps => {
    const builder = MenuBuilder.make();
    // No destination set means no promotion at all, so the button is absent rather than dead.
    if (taskSet) {
      builder.action(
        'convert-to-task',
        {
          label: t('convert-to-task.menu'),
          icon: 'ph--check-circle--regular',
          disposition: 'toolbar',
          disabled: !convertible,
        },
        handleConvertCurrent,
      );
    }
    return builder.build();
  }, [t, handleConvertCurrent, taskSet, convertible]);

  if (detail) {
    return (
      <Panel.Root role={role}>
        <Panel.Header>
          <ActionToolbar {...taskActions} attendableId={attendableId} classNames='dx-document' />
        </Panel.Header>
        <Panel.Body>
          {Obj.instanceOf(Task.Task, detail) ? (
            <TaskForm task={detail} readonly={readonly} />
          ) : (
            <ViewForm view={detail} />
          )}
        </Panel.Body>
      </Panel.Root>
    );
  }

  return (
    <Show.Show when={text}>
      {(text) => (
        <Outline.Root
          ref={outlineRef}
          // The outline's URI, which keys the editor's comments as it does a Markdown document's.
          id={Obj.getURI(outline)}
          text={text}
          readonly={readonly}
          onConvertToTask={taskSet ? handleConvertToTask : undefined}
          onConvertToView={readonly ? undefined : handleConvertToView}
          agentName={hasAgents ? agent.name : undefined}
          onAssign={readonly ? undefined : handleAssign}
          onConvertibleChange={setConvertible}
          onSelectLink={handleSelectLink}
          resolveLinkLabel={resolveLinkLabel}
          extensions={extensions}
        >
          <Panel.Root role={role}>
            <Show.Show when={toolbar}>
              <Panel.Header>
                <ActionToolbar {...outlineActions} attendableId={attendableId} classNames='dx-document' />
              </Panel.Header>
            </Show.Show>
            <Panel.Body asChild>
              <Outline.Content classNames='dx-document' />
            </Panel.Body>
          </Panel.Root>
        </Outline.Root>
      )}
    </Show.Show>
  );
};

OutlineArticle.displayName = 'OutlineArticle';

/** Whether a link's target has a form that opens in place of the outline. */
const hasDetail = (object: Obj.Unknown): object is Task.Task | View.View =>
  Obj.instanceOf(Task.Task, object) || Obj.instanceOf(View.View, object);

/** Configures which objects a view node lists, with the editor the space plugin contributes for any view. */
const ViewForm = ({ view }: { view: View.View }) => {
  const data = useMemo(() => ({ subject: view }), [view]);
  return (
    <ScrollArea.Root orientation='vertical'>
      <ScrollArea.Viewport>
        <Layout.Container classNames='dx-document p-4'>
          <Surface.Surface type={AppSurface.ObjectProperties} data={data} limit={1} />
        </Layout.Container>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};

const TaskForm = ({ task, readonly }: { task: Task.Task; readonly?: boolean }) => {
  const schema = useMemo(() => omitId(Type.getSchema(Task.Task)), []);
  const [snapshot] = useObject(task);

  const handleSave = useCallback(
    (values: Record<string, unknown>, { changed }: { changed: Record<string, boolean> }) => {
      Obj.update(task, (task) => {
        for (const path of Object.keys(changed).filter((path) => changed[path])) {
          if (SchemaEx.isJsonPath(path)) {
            Obj.setValue(task, SchemaEx.splitJsonPath(path), values[path]);
          }
        }
      });
    },
    [task],
  );

  return (
    <Form.Root
      schema={schema}
      values={snapshot}
      readonly={readonly}
      autoSave={!readonly}
      onSave={readonly ? undefined : handleSave}
    >
      <Form.Viewport scroll width='document'>
        <Form.Content>
          <Form.Fields />
        </Form.Content>
      </Form.Viewport>
    </Form.Root>
  );
};
