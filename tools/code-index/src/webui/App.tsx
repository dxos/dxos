/** @jsxImportSource solid-js */
//
// Copyright 2026 DXOS.org
//

import type { ComponentType } from 'react';
import { For, Show, createEffect, createResource, createSignal, on, onCleanup, onMount } from 'solid-js';

import * as IndexState from '../workspace/IndexState.ts';
import type * as Protocol from '../workspace/Protocol.ts';
import { Canvas } from './Canvas.tsx';
import { api } from './client.ts';
import { registerCommands, registerState } from './commands.ts';
import { compareFromUrl } from './compareParam.ts';
import { pickedModel, pickModel } from './modelChoice.ts';
import { CommandMenuIsland } from './react/CommandMenu.tsx';
import { ExplorerIsland } from './react/Explorer.tsx';
import { mount } from './react/Island.ts';
import { IssueButtonIsland } from './react/IssueButton.tsx';
import { type Tab, TabBarIsland } from './react/TabBar.tsx';
import { ThreadIsland, type ThreadIslandProps } from './react/Thread.tsx';
import { currentProject, lastProject, openProject } from './routing.ts';
import { type Session, openSession } from './session.ts';

/**
 * The shell. Chat on the left, and — as soon as the agent has published anything — the canvas
 * beside it. The split is driven by the canvas being non-empty rather than by a toggle: the agent
 * is told the canvas is the only thing the user sees, so a session that has displayed something is
 * a session that should be showing it.
 */

/** The React island, kept in step with Solid's signals by re-rendering it on every change. */
const Chat = (props: { session: Session }) => {
  let container: HTMLDivElement | undefined;
  const [island, setIsland] = createSignal<ReturnType<typeof mount<ThreadIslandProps>>>();

  onMount(() => {
    if (container) {
      setIsland(mount(container, ThreadIsland));
    }
  });

  createEffect(() => {
    island()?.render({
      items: props.session.state().items,
      busy: props.session.busy(),
      onSend: props.session.send,
    });
  });

  onCleanup(() => island()?.dispose());

  return <div ref={container} class='dx-grow flex flex-col' />;
};

/** A React island whose props follow Solid's signals: `props` is re-read, and the island re-rendered, on every change. */
const Island = <Props extends object>(props: { component: ComponentType<Props>; props: Props; class?: string }) => {
  let container: HTMLDivElement | undefined;
  const [island, setIsland] = createSignal<ReturnType<typeof mount<Props>>>();
  onMount(() => container && setIsland(mount(container, props.component)));
  createEffect(() => island()?.render(props.props));
  onCleanup(() => island()?.dispose());
  return <div ref={container} class={props.class} />;
};

/** Green while the server answers, red once it is gone; grey until the first answer or failure. */
const ConnectionDot = () => {
  const [connected, setConnected] = createSignal<boolean>();
  onCleanup(api.watchConnection(setConnected));
  const label = () =>
    connected() === undefined ? 'Connecting to server…' : connected() ? 'Server connected' : 'Server disconnected';
  return (
    <span
      data-testid='connection'
      data-connected={String(connected() ?? false)}
      class='flex items-center gap-1.5 px-1 text-xs text-fg-muted'
      title={label()}
      role='status'
      aria-label={label()}
    >
      <span
        class={`inline-block size-2 rounded-full bg-current ${
          connected() === undefined ? 'text-fg-muted' : connected() ? 'text-success-text' : 'text-error-text'
        }`}
      />
    </span>
  );
};

const TAB_KEY = 'code-index:tab';

/** The tab last shown in this browser; storage can be absent (a private window), which means the agent tab. */
const storedTab = (): Tab => {
  // A link to a comparison is a link to the tree.
  if (compareFromUrl()) {
    return 'tree';
  }
  try {
    return localStorage.getItem(TAB_KEY) === 'tree' ? 'tree' : 'agent';
  } catch {
    return 'agent';
  }
};

/** One session in the sidebar: opens on click; the hover button asks before deleting it. */
const ProjectRow = (props: {
  project: Protocol.ProjectRecord;
  current: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) => {
  const [confirming, setConfirming] = createSignal(false);
  return (
    <div
      data-testid='project-row'
      class={`group flex items-center rounded ${props.current ? 'bg-activeSurface' : 'hover:bg-hoverSurface'}`}
    >
      <Show
        when={confirming()}
        fallback={
          <>
            <button class='min-w-0 flex-1 truncate px-2 py-1 text-left text-sm' onClick={() => props.onOpen()}>
              {props.project.title}
            </button>
            <button
              data-testid='project-delete'
              class='text-fg-muted hover:text-baseText invisible px-2 py-1 text-xs group-hover:visible focus:visible'
              title='Delete session'
              aria-label={`Delete ${props.project.title}`}
              onClick={() => setConfirming(true)}
            >
              ✕
            </button>
          </>
        }
      >
        <div
          class='flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-xs'
          onKeyDown={(event) => event.key === 'Escape' && setConfirming(false)}
        >
          <span class='min-w-0 flex-1 truncate'>Delete session?</span>
          <button
            data-testid='project-delete-confirm'
            class='text-error-text font-medium'
            onClick={() => props.onDelete()}
          >
            Delete
          </button>
          <button class='text-fg-muted hover:text-baseText' onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      </Show>
    </div>
  );
};

/**
 * The model the next prompt goes to. A server on a local model has nothing to pick, so it shows the model alone; one on
 * Anthropic offers Composer's models, the server's default first.
 */
const ModelPicker = (props: { model: string; choices: readonly Protocol.Choice[] }) => (
  <Show when={props.choices.length > 0} fallback={<p class='truncate'>{props.model}</p>}>
    <select
      data-testid='model-picker'
      aria-label='Model'
      class='-ms-1 max-w-full truncate border-none bg-transparent p-0 text-xs text-fg-muted hover:text-baseText'
      onChange={(event) => pickModel(event.currentTarget.value === props.model ? undefined : event.currentTarget.value)}
    >
      {/* Selected per option: a `value` on the select is set before its options exist, and falls back to the first. */}
      <For each={props.choices}>
        {(choice) => (
          <option value={choice.name} selected={choice.name === (pickedModel() ?? props.model)}>
            {choice.label}
          </option>
        )}
      </For>
    </select>
  </Show>
);

/** The indexer's line in the footer: a coloured dot and what it is doing. */
const IndexLine = (props: { state: IndexState.State }) => {
  const tone = () => {
    switch (props.state._tag) {
      case 'Indexing':
      case 'Starting':
        return 'text-warning-text animate-pulse';
      case 'Failed':
        return 'text-error-text';
      default:
        return 'text-success-text';
    }
  };
  return (
    <Show when={IndexState.describe(props.state)}>
      {(text) => (
        <p data-testid='index-status' class='flex items-center gap-1.5' title={text()}>
          <span class={`inline-block size-1.5 shrink-0 rounded-full bg-current ${tone()}`} />
          <span class='truncate'>{text()}</span>
        </p>
      )}
    </Show>
  );
};

const Sidebar = (props: {
  current: string | undefined;
  projects: readonly Protocol.ProjectRecord[];
  onCreate: () => void;
  onDelete: (projectId: string) => void;
}) => {
  const [status, setStatus] = createSignal<IndexState.Status>();
  // The counts move only when a pass finishes, which is what the revision says; refetched then.
  const [info] = createResource(
    () => `revision:${status()?.revision ?? -1}`,
    () => api.info(),
  );
  onCleanup(api.watchIndex(setStatus));

  return (
    <aside class='border-separator flex w-56 shrink-0 flex-col border-r'>
      <header class='border-separator flex items-center justify-between border-b px-3 py-2'>
        <h1 class='text-sm font-medium'>code-index</h1>
        <button class='text-fg-muted hover:text-baseText text-xs' onClick={() => props.onCreate()}>
          + new
        </button>
      </header>
      <nav class='flex-1 overflow-y-auto p-1'>
        <For each={props.projects}>
          {(project) => (
            <ProjectRow
              project={project}
              current={project.id === props.current}
              onOpen={() => openProject(project.id)}
              onDelete={() => props.onDelete(project.id)}
            />
          )}
        </For>
      </nav>
      <footer data-testid='footer' class='border-separator text-fg-muted border-t px-3 py-2 text-xs'>
        <Show when={info.latest}>
          {(server) => (
            <>
              <ModelPicker model={server().model} choices={server().choices ?? []} />
              <p class='truncate'>
                {server().files.toLocaleString()} files · {server().quads.toLocaleString()} quads
              </p>
              {/* Wrapped so a count of 0, which `Show` treats as falsy, is still shown. */}
              <Show when={((count) => (count !== undefined ? { count } : undefined))(server().declarations)}>
                {(declarations) => <p class='truncate'>{declarations().count.toLocaleString()} declarations</p>}
              </Show>
            </>
          )}
        </Show>
        <Show when={status()}>{(current) => <IndexLine state={current().state} />}</Show>
      </footer>
    </aside>
  );
};

export const App = () => {
  const [projects, { refetch }] = createResource(() => api.listProjects());

  // With no project in the URL, the last one this browser opened is adopted; with none of those
  // either, a fresh project is created so the page is never a dead end.
  //
  // The source is wrapped in an object because `createResource` treats a falsy source as "not
  // ready" and never calls the fetcher — and "no project in the URL" is exactly the case that has
  // work to do.
  const [resolved] = createResource(
    () => ({ fromUrl: currentProject() }),
    async ({ fromUrl }) => {
      if (fromUrl) {
        return fromUrl;
      }
      const remembered = lastProject();
      const projects = await api.listProjects();
      const chosen = projects.find((project) => project.id === remembered) ?? projects[0];
      const project = chosen ?? (await api.createProject());
      openProject(project.id, { replace: true });
      return project.id;
    },
  );

  const [tab, setTab] = createSignal<Tab>(storedTab());
  const selectTab = (next: Tab) => {
    setTab(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      // Storage refused; the tab still switches, it just is not remembered.
    }
  };

  onCleanup(
    registerCommands([
      { id: 'view.agent', label: 'Show agent', icon: 'ph--chat-circle--regular', run: () => selectTab('agent') },
      { id: 'view.tree', label: 'Show tree', icon: 'ph--tree-structure--regular', run: () => selectTab('tree') },
      { id: 'session.new', label: 'New session', icon: 'ph--plus--regular', run: () => void create() },
    ]),
  );
  onCleanup(registerState('shell', () => ({ tab: tab(), project: resolved() })));

  const create = async () => {
    const project = await api.createProject();
    await refetch();
    openProject(project.id);
  };

  // A deleted current session hands the page to the next one, or a fresh one if it was the last.
  const remove = async (projectId: string) => {
    await api.deleteProject(projectId);
    const remaining = (await refetch()) ?? [];
    if (projectId === resolved()) {
      const next = remaining[0] ?? (await api.createProject());
      if (remaining.length === 0) {
        await refetch();
      }
      openProject(next.id, { replace: true });
    }
  };

  return (
    <div class='flex h-screen flex-col'>
      <header class='border-separator flex shrink-0 items-center justify-between border-b px-2 py-1'>
        <Island component={TabBarIsland} props={{ value: tab(), onChange: selectTab }} />
        <span class='flex items-center gap-1'>
          <Island component={IssueButtonIsland} props={{}} />
          <ConnectionDot />
        </span>
      </header>
      {/* The session list belongs to the agent: sessions are agent conversations, and the tree has none. */}
      <div class={tab() === 'agent' ? 'flex dx-grow' : 'hidden'}>
        <Sidebar
          current={resolved()}
          projects={projects.latest ?? []}
          onCreate={() => void create()}
          onDelete={(projectId) => void remove(projectId)}
        />
        <div class='flex dx-grow'>
          {/* `keyed` is load-bearing: a different project is a different session, and re-keying is
              what disposes the old subscription and opens the new one. */}
          <Show when={resolved()} keyed fallback={<main class='text-fg-muted p-4 text-sm'>Opening…</main>}>
            {(projectId) => {
              const session = openSession(projectId);
              // A session named after its first prompt is renamed by an event in its log, not a reply.
              createEffect(
                on(
                  () => session.state().title,
                  () => void refetch(),
                  { defer: true },
                ),
              );
              return (
                <main class='flex min-w-0 flex-1'>
                  <div class='flex min-w-0 flex-1 flex-col'>
                    <Chat session={session} />
                  </div>
                  <Show when={session.state().canvas.length > 0}>
                    <div class='border-separator flex min-w-0 flex-1 border-l'>
                      <Canvas canvas={session.state().canvas} onClear={session.clearCanvas} />
                    </div>
                  </Show>
                </main>
              );
            }}
          </Show>
        </div>
      </div>
      <Island component={CommandMenuIsland} props={{}} class='contents' />
      {/* Kept mounted while hidden, so the tree keeps what is open and Cmd+P works from either tab. */}
      <Island
        component={ExplorerIsland}
        props={{ onActivate: () => selectTab('tree') }}
        class={tab() === 'tree' ? 'flex dx-grow' : 'hidden'}
      />
    </div>
  );
};
