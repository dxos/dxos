//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { afterEach, beforeEach, describe, test } from 'vitest';

import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as PathResolution from '@dxos/app-graph/PathResolution';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as ContainerModel from '@dxos/app-toolkit/ContainerModel';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { makeTemplate } from '@dxos/react-ui-slides/dialect';
import { Text } from '@dxos/schema';
import { isNonNullable } from '@dxos/util';

import { slideSourcesAtom } from '#deck';
import { DefaultTemplate, Presentation } from '#types';

import { PresenterNamespace } from '../namespace.ts';
import {
  TEMPLATE_URL_KEY,
  TEMPLATES_SEGMENT,
  createSectionsExtension,
  createSlideActionsExtension,
  createTemplateActionsExtension,
  createTemplatesExtension,
  makeTemplatePathResolver,
} from './app-graph-builder.ts';

const ROOT_ID = 'root';

describe('presentation sections', () => {
  let builder: EchoTestBuilder;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
  });

  afterEach(async () => {
    await builder.close();
  });

  const setup = async () => {
    const { db } = await builder.createDatabase({
      types: [Presentation.Presentation, Presentation.Slide, Presentation.Template, Text.Text, Markdown.Document],
    });
    const presentation = db.add(Presentation.make({ name: 'Deck', slides: ['# One\n\nBody', 'No heading'] }));
    const notes = db.add(Markdown.make({ name: 'Notes', content: '# Notes' }));
    Presentation.link(presentation, notes);
    await db.flush({ indexes: true });

    const registry = AtomRegistry.make();
    const readOnly = Atom.make(false);
    const graphBuilder = AppGraphBuilder.make({ registry });
    AppGraphBuilder.addExtension(
      graphBuilder,
      AppGraphBuilder.createExtensionRaw({
        id: 'presentationRoot',
        connector: (node) =>
          Atom.make((get) =>
            Option.getOrUndefined(get(node))?.id === ROOT_ID
              ? [AppNode.makeObject({ get, db, object: presentation, navigable: true })].filter(isNonNullable)
              : [],
          ),
      }),
    );
    AppGraphBuilder.addExtension(graphBuilder, Effect.runSync(createSectionsExtension()));
    AppGraphBuilder.addExtension(
      graphBuilder,
      Effect.runSync(
        createTemplatesExtension(
          makeTemplatePathResolver(
            () => graphBuilder,
            () => db,
          ),
        ),
      ),
    );
    AppGraphBuilder.addExtension(graphBuilder, Effect.runSync(createSlideActionsExtension(Atom.make(false))));
    AppGraphBuilder.addExtension(graphBuilder, Effect.runSync(createTemplateActionsExtension(readOnly)));

    const graph = graphBuilder.graph;
    const presentationId = `${ROOT_ID}/${presentation.id}`;
    AppGraph.expandSync(graph, ROOT_ID, 'child');
    await AppGraphBuilder.flush(graphBuilder);
    AppGraph.expandSync(graph, presentationId, 'child');
    await AppGraphBuilder.flush(graphBuilder);

    const nodes = () => registry.get(graph.connections(presentationId, 'child'));
    // The slides; the folder of pages stands after them.
    const children = () => nodes().filter((node) => node.data !== TEMPLATES_SEGMENT);
    const parent = () => Option.getOrUndefined(AppGraph.getNode(graph, presentationId));
    /** The folder of pages, opened, with what it lists and the actions it offers. */
    const templates = async () => {
      const folder = nodes().find((node) => node.data === TEMPLATES_SEGMENT);
      if (!folder) {
        throw new Error('The presentation has no folder of pages.');
      }
      AppGraph.expandSync(graph, folder.id, 'child');
      AppGraph.expandSync(graph, folder.id, 'action');
      await AppGraphBuilder.flush(graphBuilder);
      return {
        folder,
        pages: () => registry.get(graph.connections(folder.id, 'child')),
        actions: () => registry.get(graph.actions(folder.id)).filter(AppGraphNode.isAction),
      };
    };

    return { db, registry, readOnly, graph, graphBuilder, presentation, notes, nodes, children, parent, templates };
  };

  test('a slide toggles hidden from its node, linked objects included', async ({ expect }) => {
    const { registry, graph, graphBuilder, children } = await setup();
    for (const node of [children()[0], children()[2]]) {
      const slide = node?.data;
      if (!Obj.instanceOf(Presentation.Slide, slide)) {
        throw new Error('The node is not a slide.');
      }
      const toggle = () =>
        registry
          .get(graph.actions(node.id))
          .filter(AppGraphNode.isAction)
          .find(({ id }) => id.endsWith(`/${PresenterNamespace.key}.toggle-hidden`));
      AppGraph.expandSync(graph, node.id, 'action');
      await AppGraphBuilder.flush(graphBuilder);
      const hide = toggle();
      if (!hide) {
        throw new Error('The slide has no toggle-hidden action.');
      }
      expect(hide.properties.label).toEqual(['hide-slide.label', { ns: PresenterNamespace.key }]);
      await EffectEx.runPromise(hide.data());
      expect(slide.hidden).toBe(true);
      await AppGraphBuilder.flush(graphBuilder);
      expect(toggle()?.properties.label).toEqual(['show-slide.label', { ns: PresenterNamespace.key }]);
    }
  });

  const slideIds = (presentation: Presentation.Presentation) => presentation.slides.map((ref) => ref.target?.id);

  test('children are the slides, labelled by heading, fallback or the linked object', async ({ expect }) => {
    const { presentation, notes, children } = await setup();
    const nodes = children();
    expect(nodes.map((node) => node.data.id)).toEqual(slideIds(presentation));
    expect(nodes.map((node) => node.properties.label)).toEqual([
      'One',
      ['slide-fallback.label', { ns: PresenterNamespace.key, count: 2 }],
      'Notes',
    ]);
    expect(Obj.instanceOf(Presentation.Slide, nodes[2].data) && nodes[2].data.content.target?.id).toBe(notes.id);
  });

  test('rearranging the children writes slides', async ({ expect }) => {
    const { presentation, graphBuilder, children, parent } = await setup();
    const order = slideIds(presentation);
    parent()?.properties.onRearrange(
      children()
        .map((child) => child.data)
        .reverse(),
    );
    expect(slideIds(presentation)).toEqual([...order].reverse());

    await AppGraphBuilder.flush(graphBuilder);
    expect(children().map((child) => child.data.id)).toEqual([...order].reverse());
  });

  test('slides are owned, so they are deleted rather than unlinked', async ({ expect }) => {
    const { presentation, parent } = await setup();
    const container = AppNode.getListOf(parent());
    expect(container?.removeLabel).toEqual(['remove-section.label', { ns: PresenterNamespace.key }]);
    for (const ref of presentation.slides) {
      const slide = ref.target;
      expect(slide && container && ContainerModel.isRemovable(container, slide)).toBe(false);
    }
  });

  test('a slide whose content was deleted leaves the children, which match the deck', async ({ expect }) => {
    const { db, registry, graphBuilder, presentation, notes, children } = await setup();
    const deck = () => registry.get(slideSourcesAtom(presentation));
    registry.subscribe(slideSourcesAtom(presentation), () => {});
    db.remove(notes);
    await db.flush();
    await expect.poll(() => deck().map((source) => source.kind)).toEqual(['text', 'text']);
    await AppGraphBuilder.flush(graphBuilder);
    expect(children().map((child) => child.data.id)).toEqual(deck().map((source) => source.id));
  });

  const stored = (nodes: readonly AppGraphNode.Node[]) =>
    nodes.filter((node) => Obj.instanceOf(Presentation.Template, node.data)).map((node) => node.data.id);

  test('its pages stand in a folder under it, which rearranging its slides leaves out', async ({ expect }) => {
    const { db, graphBuilder, presentation, nodes, children, parent, templates } = await setup();
    expect(children().map((node) => node.data.id)).toEqual(slideIds(presentation));

    const template = Presentation.addTemplate(presentation, makeTemplate({ name: 'Cover' }));
    await db.flush();
    await AppGraphBuilder.flush(graphBuilder);

    const { folder, pages } = await templates();
    expect(folder.properties.label).toEqual(['templates.label', { ns: PresenterNamespace.key }]);
    expect(stored(pages())).toEqual([template.id]);

    const order = slideIds(presentation);
    parent()?.properties.onRearrange(
      nodes()
        .map((child) => child.data)
        .reverse(),
    );
    expect(slideIds(presentation)).toEqual([...order].reverse());
  });

  test('the folder lists every layout that is a page, after the pages the presentation keeps', async ({ expect }) => {
    const { db, graphBuilder, presentation, templates } = await setup();
    const { pages } = await templates();
    // A presentation with no page of its own still has the folder, which is where one is added.
    expect(stored(pages())).toEqual([]);
    const defaults = () => pages().filter((node) => DefaultTemplate.isData(node.data));
    expect(defaults().map((node) => node.data.layout)).toEqual(DefaultTemplate.LAYOUT_NAMES);
    expect(DefaultTemplate.LAYOUT_NAMES).not.toContain('none');
    expect(defaults()[0].properties.label).toEqual(['layout.default.label', { ns: PresenterNamespace.key }]);
    expect(defaults().every((node) => node.data.presentation === presentation)).toBe(true);

    const template = Presentation.addTemplate(presentation, makeTemplate({ name: 'Cover' }));
    await db.flush();
    await AppGraphBuilder.flush(graphBuilder);
    expect(pages().map((node) => node.data.id ?? node.data.layout)).toEqual([
      template.id,
      ...DefaultTemplate.LAYOUT_NAMES,
    ]);
  });

  test('a page in the folder has a URL of its own that leads back to it', async ({ expect }) => {
    const { db, presentation } = await setup();
    const template = Presentation.addTemplate(presentation, makeTemplate({ name: 'Cover' }));
    await db.flush();

    // The space's collection tree, cut down to the presentation; the space finds it by its id, as it does any object.
    const collections = `${ROOT_ID}/${db.spaceId}/content/collections`;
    const registry = AtomRegistry.make();
    const graphBuilder = AppGraphBuilder.make({ registry });
    AppGraphBuilder.addExtension(graphBuilder, [
      ...Effect.runSync(
        AppGraphBuilder.createExtension({
          id: 'space',
          match: (node) => (node.id === ROOT_ID ? Option.some(node) : Option.none()),
          connector: () => Effect.succeed([{ id: db.spaceId, type: 'space', data: null }]),
        }),
      ),
      ...Effect.runSync(
        AppGraphBuilder.createExtension({
          id: 'content',
          match: (node) => (node.id === `${ROOT_ID}/${db.spaceId}` ? Option.some(node) : Option.none()),
          connector: () => Effect.succeed([{ id: 'content', type: 'group', data: null }]),
        }),
      ),
      ...Effect.runSync(
        AppGraphBuilder.createExtension({
          id: 'collections',
          match: (node) => (node.id === `${ROOT_ID}/${db.spaceId}/content` ? Option.some(node) : Option.none()),
          connector: () => Effect.succeed([{ id: 'collections', type: 'group', data: null }]),
        }),
      ),
      ...Effect.runSync(
        AppGraphBuilder.createExtension({
          id: 'objects',
          url: {
            key: 'object',
            kind: 'item',
            path: ['content', 'collections'],
            resolve: ({ id }) => Effect.succeed(`${collections}/${id}`),
          },
          match: (node) => (node.id === collections ? Option.some(node) : Option.none()),
          connector: (_, get) =>
            Effect.succeed(
              [AppNode.makeObject({ get, db, object: presentation, navigable: true })].filter(isNonNullable),
            ),
        }),
      ),
      ...Effect.runSync(
        createTemplatesExtension(
          makeTemplatePathResolver(
            () => graphBuilder,
            () => db,
          ),
        ),
      ),
    ]);

    const folder = `${collections}/${presentation.id}/${TEMPLATES_SEGMENT}`;
    for (const page of [template.id, DefaultTemplate.segment(presentation, 'cover')]) {
      const nodeId = `${folder}/${page}`;
      const { workspace, ...pair } = Option.getOrThrow(PathResolution.representNode(graphBuilder, nodeId));
      expect(pair).toEqual({ key: TEMPLATE_URL_KEY, id: page });
      const [resolved] = await EffectEx.runPromise(
        PathResolution.resolveUrl(graphBuilder, { workspace, pairs: [{ ...pair, workspace }] }),
      );
      expect(resolved?.nodeId).toBe(nodeId);
    }
    // The presentation itself is still an object the space addresses.
    expect(Option.getOrThrow(PathResolution.representNode(graphBuilder, `${collections}/${presentation.id}`)).key).toBe(
      'object',
    );
  });

  test('a page is added from the folder and opened; a read-only host offers no such action', async ({ expect }) => {
    const { db, registry, readOnly, graphBuilder, presentation, templates } = await setup();
    const { folder, pages, actions } = await templates();
    const add = actions().find(({ id }) => id.endsWith(`/${PresenterNamespace.key}.add-template`));
    if (!add) {
      throw new Error('The folder has no action that adds a page.');
    }
    expect(add.properties.label).toEqual(['add-template.label', { ns: PresenterNamespace.key }]);

    // No handler stands behind the service here: the action is run for what it writes and what it asks to open.
    const opened: unknown[] = [];
    const service: Operation.OperationService = {
      invoke: (operation, ...[input]) => {
        opened.push({ key: operation.meta.key, input });
        return Effect.fail(new Operation.NoHandlerError(operation.meta.key));
      },
      schedule: () => Effect.void,
      invokePromise: async () => ({}),
    };
    await EffectEx.runPromise(add.data().pipe(Effect.provideService(Operation.Service, service), Effect.ignore));
    await db.flush();
    await AppGraphBuilder.flush(graphBuilder);

    const [added] = presentation.templates ?? [];
    expect(presentation.templates).toHaveLength(1);
    expect(stored(pages())).toEqual([added.target?.id]);
    expect(Presentation.getPage(await added.load())).toEqual(makeTemplate());
    expect(opened).toEqual([
      { key: LayoutOperation.Open.meta.key, input: { subject: [`${folder.id}/${added.target?.id}`] } },
    ]);

    registry.set(readOnly, true);
    await AppGraphBuilder.flush(graphBuilder);
    expect(actions()).toEqual([]);
  });
});
