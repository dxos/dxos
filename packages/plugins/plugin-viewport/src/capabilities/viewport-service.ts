//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraph from '@dxos/app-graph/AppGraph';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Service from '@dxos/compute/Service';
import * as AttentionCapabilities from '@dxos/plugin-attention/AttentionCapabilities';

import { ViewportIntrospect } from '#introspect';
import { ViewportService } from '#types';

/**
 * The browser host's view of its own window. Each call reads the capabilities afresh, since the deck,
 * graph and attention plugins can contribute after this service is built.
 */
const make = (capabilities: Context.Service.Shape<typeof Capability.Service>): ViewportService.Service => {
  const read = Effect.gen(function* () {
    const registry = yield* Capability.getOption(Capabilities.AtomRegistry);
    const layoutAtom = yield* Capability.getOption(AppCapabilities.Layout);
    const builder = yield* Capability.getOption(AppCapabilities.AppGraph);
    const translator = yield* Capability.getOption(AppCapabilities.Translator);
    const attention = yield* Capability.getOption(AttentionCapabilities.Attention);
    return {
      layout: Option.getOrUndefined(
        Option.flatMap(registry, (registry) => Option.map(layoutAtom, (atom) => registry.get(atom))),
      ),
      graph: Option.getOrUndefined(Option.map(builder, (builder) => builder.graph)),
      translate: ViewportIntrospect.makeTranslate(Option.getOrUndefined(translator)),
      attention: Option.match(attention, { onNone: () => [], onSome: (attention) => attention.getCurrent() }),
    };
  }).pipe(Effect.provideService(Capability.Service, capabilities));

  return {
    queryGraph: Effect.fnUntraced(function* (query: ViewportService.GraphQuery) {
      const { graph, translate } = yield* read;
      if (!graph) {
        return yield* Effect.fail(new ViewportService.NotFoundError({ message: 'No app graph in this host.' }));
      }
      return yield* ViewportIntrospect.queryGraph(ViewportIntrospect.makeGraphReader(graph), translate, query);
    }),

    visibleSurfaces: Effect.fnUntraced(function* (query: ViewportService.VisibleSurfacesQuery) {
      const { layout, graph, translate, attention } = yield* read;
      return ViewportIntrospect.listVisibleSurfaces({
        layout,
        attention,
        window: { width: window.innerWidth, height: window.innerHeight },
        elements: ViewportIntrospect.readSurfaceElements(document),
        describe: (id) => {
          const node = graph ? Option.getOrUndefined(AppGraph.getNode(graph, id)) : undefined;
          return (
            node && {
              type: node.type,
              label: translate(node.properties?.label),
              subject: ViewportIntrospect.summarizeSubject(node.data),
            }
          );
        },
        limit: query.limit,
        includeHidden: query.includeHidden,
      });
    }),

    screenshot: Effect.fnUntraced(function* ({ id, role, maxWidth, maxHeight }: ViewportService.ScreenshotQuery) {
      const element = ViewportIntrospect.findSurfaceElement(document, id, role);
      if (!element) {
        return yield* Effect.fail(
          new ViewportService.NotFoundError({
            message: 'No surface with that id is mounted.',
            context: { id, role },
          }),
        );
      }
      const image = yield* ViewportIntrospect.captureElement(element, { maxWidth, maxHeight });
      return { id, role, mediaType: 'image/png' as const, ...image };
    }),
  };
};

/** Browser-only: the tag has no provider in any other host, so operations requiring it never run remotely. */
const ViewportServiceProvider = Service.provide(ViewportService.ViewportService, {
  lifecycle: 'application',
  requires: [Capability.Service],
  make: () =>
    Layer.effect(
      ViewportService.ViewportService,
      Effect.gen(function* () {
        return make(yield* Capability.Service);
      }),
    ),
});

export default Capability.makeModule(() =>
  Effect.succeed(Capability.contribute(Capabilities.ServiceProvider, ViewportServiceProvider)),
);
