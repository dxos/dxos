//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Schema from 'effect/Schema';
import React, {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';

import { type Type } from '@dxos/echo';
import {
  Canvas,
  type CreateProps,
  FLAT_STYLE_SET,
  type NodeViewProps,
  createNodeRegistry,
  createThemeRegistry,
  defaultNodePrototypes,
  defaultNodeTypes,
  useCanvasDocument,
  useCanvasNavigation,
} from '@dxos/react-ui-canvas';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { Flex } from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import type * as Util from '@dxos/react-ui/Util';
import { type Node, nodeBase } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { ExplorerNamespace } from '../../namespace.ts';
import { shortTypename } from '../Visualization/index.ts';
import {
  ENTITY_KIND,
  FOOT_HEIGHT,
  HEADER_HEIGHT,
  LANE,
  ROW_HEIGHT,
  isDetailed,
  layoutSchema,
  visibleFields,
} from './schema-layout.ts';
import {
  type Direction,
  type SchemaEntity,
  type SchemaField,
  createSchemaModel,
  nextBox,
  searchEntities,
} from './schema-model.ts';

const EntityNode = Schema.Struct({ kind: Schema.Literal(ENTITY_KIND), ...nodeBase });

const createEntityNode = (props: CreateProps): Node => ({ kind: ENTITY_KIND, ...props });

/** Node views get no host props, so the boxes' data reaches them through context. */
const EntityContext = createContext<{
  entities: ReadonlyMap<string, SchemaEntity>;
  badges: Readonly<Record<string, string>>;
  adornments: Readonly<Record<string, ReactNode>>;
  /** Absent where the objects are not counted, so no box says how many it has. */
  counts?: Readonly<Record<string, number>>;
  /** Whether boxes list their fields. */
  detailed: boolean;
  onOpen?: (typename: string) => void;
  /** Called with the box that a click frames. */
  onFocus?: (id: string) => void;
  /** The typename of the box that is marked as chosen. */
  selected?: string;
  onSelect?: (typename: string) => void;
  /** The ids of the boxes a search found; absent when nothing is searched for. */
  matches?: ReadonlySet<string>;
}>({ entities: new Map(), badges: {}, adornments: {}, detailed: true });

const FieldRow = ({ name, kind, many, keyed, target }: SchemaField) => (
  <Flex asChild gap='sm' align='center' justify='between' classNames='px-2 text-xs' style={{ height: ROW_HEIGHT }}>
    <li data-testid='schema-diagram.field'>
      <span className='truncate'>{name}</span>
      <span className='shrink-0 text-description'>
        {target ? shortTypename(target) : kind}
        {many && (keyed ? '{}' : '[]')}
      </span>
    </li>
  </Flex>
);

const ENTITY_TEST_ID = 'schema-diagram.entity';

const ARROWS: Readonly<Record<string, Direction | undefined>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const EntityView = ({ node }: NodeViewProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const { entities, badges, adornments, counts, detailed, onOpen, onFocus, selected, onSelect, matches } =
    useContext(EntityContext);
  const { commands: navigation } = useCanvasNavigation('SchemaDiagram');
  const entity = entities.get(node.id);
  if (!entity) {
    return null;
  }
  const { kind, typename, label, icon, hue } = entity;
  const { fields, hidden } = visibleFields(entity.fields);
  const badge = badges[typename];
  const count = counts?.[typename] ?? 0;
  const frame = (id: string) => {
    const target = entities.get(id);
    if (!target) {
      return;
    }
    onFocus?.(id);
    onSelect?.(target.typename);
    // After the choice has resized the canvas (a column beside it opens), so the box lands at its centre. A step to
    // another box is a pan: the canvas's arc would zoom out and back in on the way.
    fitWhenSettled(() => navigation.fitNodes([id], { path: 'straight' }));
  };
  const handleFrame = () => frame(node.id);
  // Measured as drawn, so the key moves to the box the reader sees that way.
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // A key on a control inside the box is that control's.
    if (event.target !== event.currentTarget) {
      return;
    }
    const direction = ARROWS[event.key];
    if (!direction) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleFrame();
      }
      return;
    }
    event.preventDefault();
    const drawn = [
      ...(event.currentTarget.closest('[data-testid="scene-view"]') ?? document).querySelectorAll<HTMLElement>(
        `[data-testid="${ENTITY_TEST_ID}"]`,
      ),
    ];
    const boxes = drawn.flatMap((element) => {
      const id = element.dataset.entity;
      const { x, y, width, height } = element.getBoundingClientRect();
      return id ? [{ id, x, y, width, height }] : [];
    });
    const next = nextBox(boxes, node.id, direction);
    if (next) {
      // The camera brings the box into view; a scroll of the page to it would fight that.
      drawn.find((element) => element.dataset.entity === next)?.focus({ preventScroll: true });
      frame(next);
    }
  };
  const handleOpen = (event: MouseEvent) => {
    event.stopPropagation();
    onOpen?.(typename);
  };
  return (
    <Card.Root
      classNames={mx(
        'dx-cover gap-0 overflow-hidden border-separator p-0',
        // The canvas is no surface level of its own, so the card's relative level alone paints it as the canvas.
        'bg-card-surface',
        // Drawn inside the box, which the canvas clips to its own bounds.
        selected === typename && 'outline outline-2 -outline-offset-2 outline-focus',
        matches && !matches.has(node.id) && 'opacity-30',
      )}
      data-match={matches ? matches.has(node.id) : undefined}
      data-testid={ENTITY_TEST_ID}
      data-entity={node.id}
      data-typename={typename}
      data-kind={kind}
      tabIndex={0}
      onClick={handleFrame}
      onKeyDown={handleKeyDown}
    >
      <Flex gap='xs' align='center' classNames='shrink-0 px-2' style={{ height: HEADER_HEIGHT }}>
        <Icon.Icon icon={icon ?? (kind === 'relation' ? 'ph--link--regular' : 'ph--cube--regular')} hue={hue} />
        <Card.Title truncate classNames='grow text-sm'>
          {label}
        </Card.Title>
        {badge !== undefined && (
          <Tag.Tag hue='info' data-testid='schema-diagram.badge'>
            {badge}
          </Tag.Tag>
        )}
        {onOpen && kind === 'object' && (
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--caret-circle-right--regular'
            label={t('schema.browse.label')}
            data-testid='schema-diagram.browse'
            onClick={handleOpen}
          />
        )}
      </Flex>
      {detailed && (
        <ul className='border-t border-separator'>
          {fields.map((field) => (
            <FieldRow key={field.name} {...field} />
          ))}
          {hidden > 0 && (
            <li className='px-2 text-xs text-description'>{t('schema.more-fields.label', { count: hidden })}</li>
          )}
        </ul>
      )}
      {/* Rows a query source mounts are not counted, so a type with none says nothing in place of zero. */}
      {count > 0 && (
        <Flex
          align='center'
          // Held at the foot of the box, whatever the number of fields above it.
          classNames={mx('mt-auto shrink-0 px-2 text-xs text-description', detailed && 'border-t border-separator')}
          style={{ height: ROW_HEIGHT }}
          data-testid='schema-diagram.count'
        >
          {t('schema.object-count.label', { count })}
        </Flex>
      )}
      <Flex
        align='start'
        gap='xs'
        // Follows the count at the foot of the box, or stands there alone.
        classNames={mx('shrink-0 px-2 text-xs text-fg-subtle', count === 0 && 'mt-auto')}
        style={{ height: FOOT_HEIGHT }}
        data-testid='schema-diagram.typename'
      >
        <span className='grow truncate' style={{ lineHeight: `${ROW_HEIGHT}px` }}>
          {typename}
        </span>
        {adornments[typename]}
      </Flex>
    </Card.Root>
  );
};

/** The box a click framed, and where the camera then held it: its zoom and the point of the view its centre is at. */
type Focus = { id: string; zoom?: number; x?: number; y?: number };

/**
 * Holds the framed box where it is when the set of types changes, which is another drawing with another arrangement.
 * Without one, or when the box is not in the new drawing, the canvas fits the drawing as it does at first.
 */
const FocusKeeper = ({ focusRef }: { focusRef: RefObject<Focus | undefined> }) => {
  const { draw } = useCanvasDocument('SchemaDiagram');
  const { atoms, commands } = useCanvasNavigation('SchemaDiagram');
  const scene = useAtomValue(draw.scene);
  const camera = useAtomValue(atoms.camera);
  const restoredRef = useRef(false);

  // The canvas places its camera once it is mounted, which is after this is; so the box is put back a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const focus = focusRef.current;
      const node = focus && scene.nodes[focus.id];
      if (!node) {
        focusRef.current = undefined;
      } else if (focus.zoom !== undefined && focus.x !== undefined && focus.y !== undefined) {
        commands.moveTo(
          { zoom: focus.zoom, x: focus.x - node.center.x * focus.zoom, y: focus.y - node.center.y * focus.zoom },
          0,
        );
      }
      restoredRef.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const focus = focusRef.current;
    const node = focus && scene.nodes[focus.id];
    if (restoredRef.current && node) {
      focusRef.current = {
        id: focus.id,
        zoom: camera.zoom,
        x: node.center.x * camera.zoom + camera.x,
        y: node.center.y * camera.zoom + camera.y,
      };
    }
  }, [scene, camera]);

  return null;
};

/**
 * Fits once the canvas has the size it will keep: Home also closes the column beside it, and a fit to the old size is
 * followed by a second move to the new one.
 */
const fitWhenSettled = (fit: () => void): (() => void) => {
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(fit);
  });
  return () => cancelAnimationFrame(frame);
};

/** Fits the whole drawing whenever `home` changes, and lets go of the box that was framed. */
const HomeFitter = ({ home, focusRef }: { home?: number; focusRef: RefObject<Focus | undefined> }) => {
  const { commands } = useCanvasNavigation('SchemaDiagram');
  const shownRef = useRef(home);
  useEffect(() => {
    if (shownRef.current !== home) {
      shownRef.current = home;
      focusRef.current = undefined;
      return fitWhenSettled(commands.fit);
    }
  }, [home]);

  return null;
};

/** Fits the boxes a search found whenever they change; a search that is cleared leaves the camera where it is. */
const MatchFitter = ({
  matches,
  focusRef,
}: {
  matches?: ReadonlySet<string>;
  focusRef: RefObject<Focus | undefined>;
}) => {
  const { commands } = useCanvasNavigation('SchemaDiagram');
  const key = matches ? [...matches].join(' ') : undefined;
  const hasMatches = matches !== undefined && matches.size > 0;
  // A canvas that mounts with a search still on fits what it found, in place of the whole drawing.
  const shownRef = useRef(hasMatches ? undefined : key);
  useEffect(() => {
    if (shownRef.current === key) {
      return;
    }
    shownRef.current = key;
    focusRef.current = undefined;
    if (hasMatches) {
      return fitWhenSettled(() => commands.fitNodes(matches));
    }
  }, [key]);

  return null;
};

/** Where a viewer left each drawing of the diagram, as another set of types is another arrangement. */
export const SchemaDiagramView = Schema.Struct({
  cameras: Schema.optional(
    Schema.Record(Schema.String, Schema.Struct({ x: Schema.Number, y: Schema.Number, zoom: Schema.Number })),
  ),
});
export type SchemaDiagramView = Schema.Schema.Type<typeof SchemaDiagramView>;

/** A space draws a few sets of types while it loads, and a viewer a few more by the toolbar. */
const MAX_CAMERAS = 8;

/** A short name for a drawing, whose ids together are long. */
const hashOf = (text: string): string => {
  let hash = 5381;
  for (let index = 0; index < text.length; index++) {
    hash = (hash * 33 + text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
};

/** The canvas's node types with the box of a type among them. */
export const schemaNodes = createNodeRegistry(
  {
    ...defaultNodeTypes,
    [ENTITY_KIND]: {
      name: 'Type',
      icon: 'ph--cube--regular',
      schema: EntityNode,
      component: EntityView,
      create: createEntityNode,
      defaultSize: { width: 3, height: 3 },
      resizable: false,
      palette: false,
      portsPerSide: 1,
      bare: true,
    },
  },
  defaultNodePrototypes,
);

/** The flat look with a hairline link, so that many links in one gutter stay apart. */
const SCHEMA_THEMES = createThemeRegistry({
  styleSets: { [FLAT_STYLE_SET.id]: { ...FLAT_STYLE_SET, link: { ...FLAT_STYLE_SET.link, width: 1 } } },
});

/** The gap a fit leaves round the drawing, in the canvas's major cells; the same on screen whatever the lane is. */
const FIT_MARGIN = 10 / LANE;

/** Parallel links run a lane apart, so full-size crow's feet beside each other overlap. */
const LINK_END_SCALE = 0.5;

const NO_BADGES: Readonly<Record<string, string>> = {};
const NO_ADORNMENTS: Readonly<Record<string, ReactNode>> = {};

export type SchemaDiagramProps = Util.ThemedClassName<{
  /** The object and relation types to draw. */
  types: readonly Type.AnyEntity[];
  /** A short label shown on a type's box, by typename. */
  badges?: Readonly<Record<string, string>>;
  /** Whatever a host adds at the foot of a type's box, by typename; it is one row high. */
  adornments?: Readonly<Record<string, ReactNode>>;
  /** How many objects there are of each type, by typename. */
  counts?: Readonly<Record<string, number>>;
  /** Puts a button on each object type's box. */
  onOpen?: (typename: string) => void;
  /** The typename of the box that is marked as chosen. */
  selected?: string;
  /** Called with the typename of a box that is clicked, which marks no box without it. */
  onSelect?: (typename: string) => void;
  /** Fits the whole diagram again each time it changes. */
  home?: number;
  /** Text to find boxes by; the ones found stay bright and are fitted in the canvas, and the rest are dimmed. */
  search?: string;
  /** Where the diagram opens; read when it mounts, and reported as the viewer moves. */
  view?: SchemaDiagramView;
  onViewChange?: (view: SchemaDiagramView) => void;
  /** Whether the boxes list their fields, on a larger lattice; where unset, a few types do and many do not. */
  detailed?: boolean;
  /** Called with whether the boxes list their fields, which a host that leaves `detailed` unset does not know. */
  onDetailedChange?: (detailed: boolean) => void;
}>;

/**
 * An entity-relationship diagram of a set of types, laid out in memory whenever they change and drawn read-only on a
 * canvas that pans and zooms.
 */
export const SchemaDiagram = ({
  classNames,
  types,
  badges = NO_BADGES,
  adornments = NO_ADORNMENTS,
  counts,
  onOpen,
  selected,
  onSelect,
  home,
  search = '',
  view,
  onViewChange,
  detailed: detailedProp,
  onDetailedChange,
}: SchemaDiagramProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const model = useMemo(() => createSchemaModel(types), [types]);
  const matches = useMemo(
    () => (search.trim() ? new Set(searchEntities(model.entities, search)) : undefined),
    [model, search],
  );
  const detailed = detailedProp ?? isDetailed(model.entities);
  useEffect(() => onDetailedChange?.(detailed), [detailed, onDetailedChange]);
  const document = useMemo(() => layoutSchema(model, schemaNodes, detailed), [model, detailed]);
  // Kept outside the canvas, which is made again for another set of types.
  const focusRef = useRef<Focus>(undefined);
  // The same types on the other lattice are another drawing, with a camera of its own. The lattice the diagram would
  // choose is named by the types alone, as it was before there was a choice, so a camera kept then is still found.
  const drawing = useMemo(() => {
    const ids = model.entities.map(({ id }) => id);
    return (detailed === isDetailed(model.entities) ? ids : [detailed ? 'detailed' : 'compact', ...ids]).join();
  }, [model, detailed]);
  const cameraKey = useMemo(() => hashOf(drawing), [drawing]);
  const handleCameraChange = useCallback(
    (camera: { x: number; y: number; zoom: number }) => {
      const { [cameraKey]: _, ...others } = view?.cameras ?? {};
      const kept = Object.entries(others).slice(1 - MAX_CAMERAS);
      onViewChange?.({
        cameras: { ...Object.fromEntries(kept), [cameraKey]: { x: camera.x, y: camera.y, zoom: camera.zoom } },
      });
    },
    [cameraKey, view, onViewChange],
  );
  const context = useMemo(
    () => ({
      entities: new Map(model.entities.map((entity) => [entity.id, entity])),
      badges,
      adornments,
      counts,
      detailed,
      onOpen,
      onFocus: (id: string) => {
        focusRef.current = { id };
      },
      selected,
      onSelect,
      matches,
    }),
    [model, badges, adornments, counts, detailed, onOpen, selected, onSelect, matches],
  );

  if (model.entities.length === 0) {
    return (
      <Flex center classNames={mx('h-full text-description', classNames)} role='status'>
        {t('schema.empty.message')}
      </Flex>
    );
  }

  return (
    <EntityContext.Provider value={context}>
      <Canvas.Root
        // The canvas fits a drawing once, when it mounts, and another set of types is another drawing.
        key={drawing}
        classNames={classNames}
        document={document}
        nodes={schemaNodes}
        grid={LANE}
        margin={FIT_MARGIN}
        themes={SCHEMA_THEMES}
        theme='flat'
        backgroundGrid='none'
        linkEndScale={LINK_END_SCALE}
        // The canvas restores a camera only where it does not fit the drawing.
        initialDisplay={{ snap: false, guides: false, fit: !view?.cameras?.[cameraKey] }}
        initialCamera={view?.cameras?.[cameraKey]}
        onCameraChange={onViewChange && handleCameraChange}
        readonly
      >
        <Canvas.Viewport />
        <FocusKeeper focusRef={focusRef} />
        <HomeFitter home={home} focusRef={focusRef} />
        <MatchFitter matches={matches} focusRef={focusRef} />
      </Canvas.Root>
    </EntityContext.Provider>
  );
};

SchemaDiagram.displayName = 'SchemaDiagram';
