//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import type * as Atom from 'effect/reactivity/Atom';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import type * as Translations from '@dxos/app-framework/Translations';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as PathResolution from '@dxos/app-graph/PathResolution';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as ReadOnly from '@dxos/app-toolkit/ReadOnly';
import * as Operation from '@dxos/compute/Operation';
import { type Database, Filter, Obj } from '@dxos/echo';
import { EntityId, SpaceId } from '@dxos/keys';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as DeckCapabilities from '@dxos/plugin-deck/DeckCapabilities';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { makeTemplate } from '@dxos/react-ui-slides/dialect';
import { isNonNullable } from '@dxos/util';
import * as Position from '@dxos/util/Position';

import { contentTitle, slideSourcesAtom } from '#deck';
import { meta } from '#meta';
import { DefaultTemplate, Presentation, PresenterOperation, SlideEditorViewState } from '#types';

import { isPresenting } from '../paths.ts';

/**
 * A Presentation is a folder of its sections (its node lists `sections` through the type's container
 * annotation); owned slides are labelled by name, else the title their content gives, else position.
 */
export const createSectionsExtension = () =>
  AppGraphBuilder.createExtension({
    id: 'presentationSections',
    match: (node) => (Obj.instanceOf(Presentation.Presentation, node.data) ? Option.some(node.data) : Option.none()),
    connector: (presentation, get) => {
      const db = Obj.getDatabase(presentation);
      if (!db) {
        return Effect.succeed([]);
      }

      // The deck's sources, so the folder lists the same slides in the same order (pending ones aside).
      return Effect.succeed(
        get(slideSourcesAtom(presentation))
          .map((source, position) => {
            if (source.kind === 'pending' || source.kind === 'markdown' || !source.slide) {
              return undefined;
            }
            // The node is the Slide, so opening it opens the slide (and its companion assistant has the slide).
            const node = AppNode.makeObject({ get, db, object: source.slide, navigable: true });
            if (!node) {
              return node;
            }

            const title = get(Obj.atomProperty(source.slide, 'title'));
            const label: Translations.Label = title ||
              (source.kind === 'text'
                ? get(Obj.atomProperty(source.text, 'name')) ||
                  contentTitle(get(Obj.atomProperty(source.text, 'content')))
                : Obj.getLabel(source.object)) || [
                'slide-fallback.label',
                { ns: meta.profile.key, count: position + 1 },
              ];
            return { ...node, properties: { ...node.properties, label } };
          })
          .filter(isNonNullable),
      );
    },
  });

/** The segment of the folder of a presentation's pages, under the presentation's node. */
export const TEMPLATES_SEGMENT = 'templates';

/** The type of that folder's node. */
export const TEMPLATES_TYPE = `${meta.profile.key}.templates`;

/** The URL key of a page in a presentation's folder of pages. */
export const TEMPLATE_URL_KEY = 'template';

/** The URL key the space plugin gives an object in its collection tree, which is where a presentation is found. */
const OBJECT_URL_KEY = 'object';

/**
 * Finds the node of a page by the segment a URL names it by: the presentation's own node, found as an object of the
 * space, with the folder and the page after it. A layout's segment names its presentation; a kept page's owner is it.
 */
export const makeTemplatePathResolver =
  (getBuilder: () => AppGraphBuilder.GraphBuilder, getDatabase: (spaceId: string) => Database.Database | undefined) =>
  ({ id, workspace }: AppGraphBuilder.PathResolveParams) =>
    Effect.gen(function* () {
      const db = getDatabase(workspace);
      const layout = DefaultTemplate.parseSegment(id);
      const template =
        db && !layout && EntityId.isValid(id)
          ? yield* Effect.promise(() => db.query(Filter.id(id)).firstOrUndefined())
          : undefined;
      const presentationId = layout?.presentationId ?? (template && Obj.getParent(template)?.id);
      if (!db || !presentationId) {
        return null;
      }
      const [presentation] = yield* PathResolution.resolveUrl(getBuilder(), {
        workspace,
        pairs: [{ key: OBJECT_URL_KEY, id: presentationId, workspace }],
      });
      return presentation ? `${presentation.nodeId}/${TEMPLATES_SEGMENT}/${id}` : null;
    });

/**
 * The pages a presentation's slides are laid out on, in a folder of their own under it: the pages it keeps, then the
 * layouts every presentation has, which are no objects and so are neither renamed nor deleted. The folder is no
 * object either, so rearranging the presentation's children, which writes its slides, leaves the pages out.
 */
export const createTemplatesExtension = (resolve: AppGraphBuilder.PathResolver) =>
  AppGraphBuilder.createExtension({
    id: 'presentationTemplates',
    // The space addresses an object by its id alone, and finds no page in the folder that way.
    url: {
      key: TEMPLATE_URL_KEY,
      kind: 'item',
      path: [GraphPath.GroupSegments.content, GraphPath.Segments.collections],
      resolve,
      represents: (tail) => tail.at(-2) === TEMPLATES_SEGMENT,
    },
    match: (node) => (Obj.instanceOf(Presentation.Presentation, node.data) ? Option.some(node.data) : Option.none()),
    connector: (presentation, get) => {
      const db = Obj.getDatabase(presentation);
      if (!db) {
        return Effect.succeed([]);
      }

      const templates = (get(Obj.atomProperty(presentation, 'templates')) ?? [])
        .map((ref) => get(Obj.atomReactive(ref)))
        .filter(isNonNullable)
        .filter((template) => !Obj.isDeleted(template));
      return Effect.succeed([
        AppGraphNode.make({
          id: TEMPLATES_SEGMENT,
          type: TEMPLATES_TYPE,
          data: TEMPLATES_SEGMENT,
          properties: {
            label: ['templates.label', { ns: meta.profile.key }],
            icon: 'ph--layout--regular',
            role: 'branch',
            position: Position.last,
            presentation,
          },
          nodes: [
            ...templates
              // A page is not moved out of its presentation, whose slides name it.
              .map((template) =>
                AppNode.makeObject({ get, db, object: template, navigable: true, draggable: false, droppable: false }),
              )
              .filter(isNonNullable),
            ...DefaultTemplate.LAYOUT_NAMES.map((layout) =>
              AppGraphNode.make({
                id: DefaultTemplate.segment(presentation, layout),
                type: DefaultTemplate.TYPE,
                data: DefaultTemplate.make(presentation, layout),
                properties: {
                  label: [`layout.${layout}.label`, { ns: meta.profile.key }],
                  icon: 'ph--layout--regular',
                  draggable: false,
                  droppable: false,
                  testId: 'presenter.default-template',
                },
              }),
            ),
          ],
        }),
      ]);
    },
  });

/** A page is added to a presentation from its folder of pages, and opens in the page editor. */
export const createTemplateActionsExtension = (readOnly: Atom.Atom<boolean>) =>
  AppGraphBuilder.createExtension({
    id: 'presentationTemplateActions',
    match: (node, get) => {
      const presentation = node.properties.presentation;
      return !get(readOnly) && node.type === TEMPLATES_TYPE && Obj.instanceOf(Presentation.Presentation, presentation)
        ? Option.some({ presentation, nodeId: node.id })
        : Option.none();
    },
    actions: ({ presentation, nodeId }) =>
      Effect.succeed([
        {
          id: `${meta.profile.key}.add-template`,
          data: Effect.fnUntraced(function* () {
            const template = Presentation.addTemplate(presentation, makeTemplate());
            yield* Operation.invoke(LayoutOperation.Open, { subject: [`${nodeId}/${template.id}`] });
          }),
          properties: {
            label: ['add-template.label', { ns: meta.profile.key }],
            icon: 'ph--plus--regular',
            disposition: 'list-item-primary',
            testId: 'presenter.add-template',
          },
        },
      ]),
  });

/** An owned slide's companion shows the rendered slide beside its editor. */
export const createSlidePreviewExtension = (readOnly: Atom.Atom<boolean>) =>
  AppGraphBuilder.createExtension({
    id: 'slidePreview',
    relation: AppNode.companion,
    // Only a markdown slide has an editor to preview beside.
    match: (node, get) => {
      if (get(readOnly)) {
        return Option.none();
      }
      const content = Obj.instanceOf(Presentation.Slide, node.data) ? node.data.content.target : undefined;
      return Obj.instanceOf(Presentation.Slide, node.data) && content && Presentation.isOwnedContent(node.data, content)
        ? Option.some(node.data)
        : Option.none();
    },
    connector: () =>
      Effect.succeed([
        AppNode.makeCompanion({
          variant: SlideEditorViewState.COMPANION_VARIANT,
          label: ['slide-preview.label', { ns: meta.profile.key }],
          icon: 'ph--presentation--regular',
          data: SlideEditorViewState.COMPANION_VARIANT,
        }),
      ]),
  });

/** A slide can be hidden from (or shown in) the presentation, from the navtree and the context menu. */
export const createSlideActionsExtension = (readOnly: Atom.Atom<boolean>) =>
  AppGraphBuilder.createExtension({
    id: 'slideActions',
    match: (node, get) =>
      !get(readOnly) && Obj.instanceOf(Presentation.Slide, node.data) ? Option.some(node.data) : Option.none(),
    actions: (slide, get) => {
      const hidden = get(Obj.atomProperty(slide, 'hidden')) === true;
      return Effect.succeed([
        {
          id: `${meta.profile.key}.toggle-hidden`,
          data: () =>
            Effect.sync(() =>
              Obj.update(slide, (slide) => {
                slide.hidden = !slide.hidden || undefined;
              }),
            ),
          properties: {
            label: [hidden ? 'show-slide.label' : 'hide-slide.label', { ns: meta.profile.key }],
            icon: hidden ? 'ph--eye--regular' : 'ph--eye-slash--regular',
            disposition: 'list-item',
            testId: 'presenter.toggle-hidden',
          },
        },
      ]);
    },
  });

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const readOnly = yield* ReadOnly.atom;
    const companionExtensions = yield* AppGraphBuilder.createExtension({
      id: 'root',
      relation: AppNode.companion,
      // TODO(wittjosiah): This is a hack to work around presenter previously relying on "variant". Remove.
      match: AppNodeMatcher.whenEchoType(Markdown.Document),
      connector: (object: Markdown.Document) =>
        Effect.succeed([
          AppNode.makeCompanion({
            variant: 'presenter',
            label: 'Presenter',
            icon: 'ph--presentation--regular',
            data: { type: meta.profile.key, object },
          }),
        ]),
      actions: (object: Markdown.Document) => {
        if (!Obj.getDatabase(object)) {
          return Effect.succeed([]);
        }

        return Effect.succeed([
          {
            id: PresenterOperation.SetPresenting.meta.key,
            // The menu item flips, so it reads the current state and states the one it wants.
            data: Effect.fnUntraced(function* () {
              const ephemeral = yield* Capabilities.getAtomValue(DeckCapabilities.EphemeralState);
              yield* Operation.invoke(PresenterOperation.SetPresenting, {
                object,
                state: !isPresenting(ephemeral, object),
              });
            }),
            properties: {
              label: ['toggle-presentation.label', { ns: meta.profile.key }],
              icon: 'ph--presentation--regular',
              disposition: 'list-item',
              testId: 'presenter.present',
              keyBinding: {
                macos: 'shift+meta+p',
                windows: 'shift+alt+p',
              },
            },
          },
        ]);
      },
    });

    const sectionsExtensions = yield* createSectionsExtension();
    const capabilities = yield* Capability.Service;
    // Looked up when a URL is resolved, by which time the graph and the client are there.
    const templatesExtensions = yield* createTemplatesExtension(
      makeTemplatePathResolver(
        () => capabilities.get(AppCapabilities.AppGraph),
        (spaceId) =>
          SpaceId.isValid(spaceId) ? capabilities.get(ClientCapabilities.Client).spaces.get(spaceId)?.db : undefined,
      ),
    );
    const templateActionsExtensions = yield* createTemplateActionsExtension(readOnly);
    const slidePreviewExtensions = yield* createSlidePreviewExtension(readOnly);
    const slideActionsExtensions = yield* createSlideActionsExtension(readOnly);

    return Capability.contribute(AppCapabilities.AppGraphBuilder, [
      ...companionExtensions,
      ...sectionsExtensions,
      ...templatesExtensions,
      ...templateActionsExtensions,
      ...slidePreviewExtensions,
      ...slideActionsExtensions,
    ]);
  }),
);
