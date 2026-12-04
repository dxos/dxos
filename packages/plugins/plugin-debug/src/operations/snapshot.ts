//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Plugin from '@dxos/app-framework/Plugin';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSpace from '@dxos/app-toolkit/AppSpace';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Obj, Query, Relation } from '@dxos/echo';
import { LogLevel } from '@dxos/log';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as ViewportIntrospect from '@dxos/plugin-viewport/ViewportIntrospect';
import { SpaceState } from '@dxos/protocols/buf/dxos/client/invitation_pb';
// UI-free subpath: the root barrel reaches the panel components.
import { logBuffer } from '@dxos/react-ui-debug/log-buffer';
import { AnchoredTo, type Message, Thread } from '@dxos/types';

import { DebugOperation } from '#types';

/** The shared identity summary, plus the text of a markdown document — bounded by the one open plank. */
const summarizeSubject = (data: unknown) => {
  const summary = ViewportIntrospect.summarizeSubject(data);
  return summary && Obj.isObject(data) && Obj.instanceOf(Markdown.Document, data)
    ? { ...summary, text: data.content.target?.content }
    : summary;
};

/** The comment threads on an object, with their messages loaded — the review companion's view of it. */
const collectComments = async (subject: unknown) => {
  if (!Obj.isObject(subject)) {
    return undefined;
  }
  const db = Obj.getDatabase(subject);
  if (!db) {
    return undefined;
  }
  const anchors: AnchoredTo.AnchoredTo[] = await db
    .query(Query.select(Filter.id(subject.id)).targetOf(AnchoredTo.AnchoredTo))
    .run();
  return Promise.all(
    anchors.map(async (anchor) => {
      const thread = Relation.getSource(anchor) as Thread.Thread;
      const messages: Message.Message[] = await Thread.loadMessages(thread);
      return {
        id: thread.id,
        anchorId: anchor.id,
        anchor: anchor.anchor,
        status: thread.status,
        messages: messages.map((message) => ({
          id: message.id,
          sender: message.sender.name ?? message.sender.identityDid,
          text: message.blocks
            .map((block) => (block._tag === 'text' ? block.text : undefined))
            .filter((text): text is string => text !== undefined)
            .join('\n'),
        })),
      };
    }),
  );
};

/** The app's own report of what an operation just did — read the way a user reads it, off the DOM. */
const collectToasts = () => {
  if (typeof document === 'undefined') {
    return [];
  }
  return Array.from(document.querySelectorAll('[data-scope="toast"][data-part="root"]')).map((el) => ({
    title: el.querySelector('[data-part="title"]')?.textContent ?? undefined,
    description: el.querySelector('[data-part="description"]')?.textContent ?? undefined,
    actions: Array.from(el.querySelectorAll('button')).map(
      (button) => button.getAttribute('aria-label') ?? button.textContent ?? '',
    ),
  }));
};

/** Recent error-level entries from the process-wide log buffer, which the plugin starts recording at startup. */
const collectErrors = (since: number) =>
  logBuffer
    .getRows()
    .filter(({ entry }) => entry.level >= LogLevel.ERROR && entry.timestamp >= since)
    .map(({ entry }) => ({
      timestamp: entry.timestamp,
      message: entry.message,
      error: entry.computedError,
      file: entry.meta?.F,
    }));

const DEFAULT_ERROR_WINDOW_MS = 60_000;

const handler: Operation.WithHandler<typeof DebugOperation.Snapshot> = DebugOperation.Snapshot.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ since }) {
      const manager = yield* Plugin.Service;
      const registry = yield* Capability.get(Capabilities.AtomRegistry);
      // Each source is optional: the snapshot degrades per-section rather than failing when a
      // contributing plugin (deck, graph, attention) is not active on this host.
      const layoutAtom = yield* Capability.getOption(AppCapabilities.Layout);
      const graphBuilder = yield* Capability.getOption(AppCapabilities.AppGraph);
      const translator = yield* Capability.getOption(AppCapabilities.Translator);
      const attention = yield* Capability.getOption(AttentionCapabilities.Attention);
      const client = yield* Capability.getOption(ClientCapabilities.Client);

      const translate = ViewportIntrospect.makeTranslate(Option.getOrUndefined(translator));
      const layout = Option.getOrUndefined(Option.map(layoutAtom, (atom) => registry.get(atom)));
      const graph = Option.getOrUndefined(Option.map(graphBuilder, (builder) => builder.graph));

      const planks = yield* Effect.promise(() =>
        Promise.all(
          (layout?.active ?? []).map(async (id) => {
            const node = graph ? Option.getOrUndefined(AppGraph.getNode(graph, id)) : undefined;
            return {
              id,
              label: node ? translate(node.properties?.label) : undefined,
              type: node?.type,
              subject: node ? summarizeSubject(node.data) : undefined,
              actions: graph ? ViewportIntrospect.collectGraphActions(graph, translate, id) : [],
              comments: node ? await collectComments(node.data) : undefined,
            };
          }),
        ),
      );

      const spaces = Option.match(client, {
        onNone: () => [],
        onSome: (client) => {
          const defaultSpace = AppSpace.getDefaultSpace(client);
          return client.spaces.get().map((space) => ({
            id: space.id,
            name: space.state.get() === SpaceState.SPACE_READY ? space.properties.name : undefined,
            state: SpaceState[space.state.get()],
            default: space === defaultSpace ? true : undefined,
          }));
        },
      });

      const activeModules = new Set(manager.getActive());
      const plugins = manager.getPlugins();

      return {
        layout: layout && {
          mode: layout.mode,
          sidebarOpen: layout.sidebarOpen,
          complementarySidebarOpen: layout.complementarySidebarOpen,
          dialogOpen: layout.dialogOpen,
          workspace: layout.workspace,
          active: layout.active,
          inactive: layout.inactive,
          scrollIntoView: layout.scrollIntoView,
        },
        attention: Option.getOrUndefined(attention)?.getCurrent().slice() ?? [],
        planks,
        // Interim surface source until the surface registry (INTROSPECTION.md §3.2).
        surfaces: ViewportIntrospect.listMountedSurfaces(),
        spaces,
        toasts: collectToasts(),
        errors: collectErrors(since ?? Date.now() - DEFAULT_ERROR_WINDOW_MS),
        plugins: {
          installed: plugins.length,
          enabled: manager.getEnabled().length,
          active: plugins.filter((plugin) => plugin.modules.some((module) => activeModules.has(module.id))).length,
        },
      };
    }),
  ),
);

export default handler;
