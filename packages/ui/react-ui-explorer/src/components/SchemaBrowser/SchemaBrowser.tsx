//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Schema from 'effect/Schema';
import React, {
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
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

import { translationKey } from '#translations';

import { SchemaFields } from '../SchemaFields/index.ts';
import {
  ENTITY_KIND,
  FOOT_HEIGHT,
  HEADER_HEIGHT,
  LANE,
  ROW_HEIGHT,
  type SchemaCenter,
  isDetailed,
  layoutSchema,
  visibleFields,
} from './schema-layout.ts';
import {
  type Direction,
  type SchemaEntity,
  type SchemaModel,
  createSchemaModel,
  getNeighborhood,
  nextBox,
  searchEntities,
  toFieldItem,
} from './schema-model.ts';
import { type OperationSignature, createOperationModel, createOperationsModel } from './schema-operations.ts';
import { SchemaColumn } from './SchemaColumn.tsx';

const EntityNode = Schema.Struct({ kind: Schema.Literal(ENTITY_KIND), ...nodeBase });

const createEntityNode = (props: CreateProps): Node => ({ kind: ENTITY_KIND, ...props });

/** Node views get no host props, so the boxes' data reaches them through context. */
const EntityContext = createContext<{
  entities: ReadonlyMap<string, SchemaEntity>;
  badges: Readonly<Record<string, string>>;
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
}>({ entities: new Map(), badges: {}, detailed: true });

const ENTITY_TEST_ID = 'schema-browser.entity';

const ARROWS: Readonly<Record<string, Direction | undefined>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

const EntityView = ({ node }: NodeViewProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const { entities, badges, counts, detailed, onOpen, onFocus, selected, onSelect, matches } =
    useContext(EntityContext);
  const { commands: navigation } = useCanvasNavigation('SchemaBrowser');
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
        'dx-cover gap-0 overflow-hidden border-separator p-0 hover:border-focus',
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
          <Tag.Tag hue='info' data-testid='schema-browser.badge'>
            {badge}
          </Tag.Tag>
        )}
        {onOpen && kind === 'object' && (
          <Button.Root
            variant='ghost'
            iconOnly
            icon='ph--caret-circle-right--regular'
            label={t('schema.browse.label')}
            data-testid='schema-browser.browse'
            onClick={handleOpen}
          />
        )}
      </Flex>
      {detailed && (
        <SchemaFields
          classNames='border-t border-separator px-2'
          // A type can be gone to only where it is drawn, and is not the box the field is in.
          fields={fields.map(toFieldItem).map(({ target, ...field }) => ({
            ...field,
            target: target !== undefined && target !== node.id && entities.has(target) ? target : undefined,
          }))}
          rowHeight={ROW_HEIGHT}
          hidden={hidden}
          onTargetClick={frame}
        />
      )}
      {/* Rows a query source mounts are not counted, so a type with none says nothing in place of zero. */}
      {count > 0 && (
        <Flex
          align='center'
          // Held at the foot of the box, whatever the number of fields above it.
          classNames={mx('mt-auto shrink-0 px-2 text-xs text-description', detailed && 'border-t border-separator')}
          style={{ height: ROW_HEIGHT }}
          data-testid='schema-browser.count'
        >
          {t('schema.object-count.label', { count })}
        </Flex>
      )}
      <Flex
        align='start'
        // Follows the count at the foot of the box, or stands there alone.
        classNames={mx('shrink-0 px-2 text-xs text-fg-subtle', count === 0 && 'mt-auto')}
        style={{ height: FOOT_HEIGHT }}
        data-testid='schema-browser.typename'
      >
        <span className='truncate' style={{ lineHeight: `${ROW_HEIGHT}px` }}>
          {typename}
        </span>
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
  const { draw } = useCanvasDocument('SchemaBrowser');
  const { atoms, commands } = useCanvasNavigation('SchemaBrowser');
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
  const { commands } = useCanvasNavigation('SchemaBrowser');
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
  const { commands } = useCanvasNavigation('SchemaBrowser');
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
export const SchemaBrowserView = Schema.Struct({
  cameras: Schema.optional(
    Schema.Record(Schema.String, Schema.Struct({ x: Schema.Number, y: Schema.Number, zoom: Schema.Number })),
  ),
});
export type SchemaBrowserView = Schema.Schema.Type<typeof SchemaBrowserView>;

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
      ring: false,
    },
  },
  defaultNodePrototypes,
);

/** The flat look with a hairline link, so that many links in one gutter stay apart. */
export const SCHEMA_THEMES = createThemeRegistry({
  styleSets: { [FLAT_STYLE_SET.id]: { ...FLAT_STYLE_SET, link: { ...FLAT_STYLE_SET.link, width: 1 } } },
});

/** The gap a fit leaves round the drawing, in the canvas's major cells; the same on screen whatever the lane is. */
const FIT_MARGIN = 10 / LANE;

/** Parallel links run a lane apart, so full-size crow's feet beside each other overlap. */
const LINK_END_SCALE = 0.5;

const NO_BADGES: Readonly<Record<string, string>> = {};

/** A canvas of every type, or one type with those joined to it where a pane has the width of one box. */
export type SchemaBrowserLayout = 'canvas' | 'column';

export type SchemaBrowserProps = Util.ThemedClassName<{
  layout?: SchemaBrowserLayout;
  /** The object and relation types to draw. */
  types: readonly Type.AnyEntity[];
  /** A short label shown on a type's box, by typename. */
  badges?: Readonly<Record<string, string>>;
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
  view?: SchemaBrowserView;
  onViewChange?: (view: SchemaBrowserView) => void;
  /** Whether the boxes list their fields, on a larger lattice; where unset, a few types do and many do not. */
  detailed?: boolean;
  /** Called with whether the boxes list their fields, which a host that leaves `detailed` unset does not know. */
  onDetailedChange?: (detailed: boolean) => void;
  /** What the lines of the canvas are: the refs and relations of the types, or the operations that take and give them. */
  layer?: SchemaGraphLayer;
  /** What can be done with the types, which the kinetic layer draws. */
  operations?: readonly OperationSignature[];
}>;

/**
 * The types of a space and how they are joined: an entity-relationship diagram on a canvas, or in a narrow pane one type
 * between those that refer to it and those it refers to.
 */
export const SchemaBrowser = ({ layout = 'canvas', ...props }: SchemaBrowserProps) =>
  layout === 'column' ? <SchemaColumn {...props} /> : <TypesCanvas {...props} />;

SchemaBrowser.displayName = 'SchemaBrowser';

const TypesCanvas = ({
  types,
  layer = 'semantic',
  operations = NO_OPERATIONS,
  ...props
}: Omit<SchemaBrowserProps, 'layout'>) => {
  const whole = useMemo(() => createSchemaModel(types), [types]);
  const model = useMemo(
    () => (layer === 'kinetic' ? createOperationsModel(whole, operations) : whole),
    [whole, layer, operations],
  );
  return <SchemaCanvas model={model} arrangement={layer === 'kinetic' ? layer : undefined} {...props} />;
};

/** What joins the types of a graph: their refs and relations, or the operations that take or give them. */
export type SchemaGraphLayer = 'semantic' | 'kinetic';

/** Which way the types stand from the one in the middle. */
export type SchemaGraphOrientation = 'horizontal' | 'vertical';

const NO_OPERATIONS: readonly OperationSignature[] = [];

export type SchemaGraphProps = Util.ThemedClassName<{
  /** The types the graph may draw, of which it draws the ones joined to `typename`. */
  types: readonly Type.AnyEntity[];
  /** The type in the middle. */
  typename: string;
  layer?: SchemaGraphLayer;
  /** Boxes with their fields either side of the type, or their headers alone above and below it, which is compact. */
  orientation?: SchemaGraphOrientation;
  /** What can be done with the types, which the kinetic layer draws. */
  operations?: readonly OperationSignature[];
}> &
  Pick<SchemaBrowserProps, 'badges' | 'counts' | 'onOpen' | 'onSelect'>;

/**
 * One type and the types joined to it: by its refs and relations, with those that point at it on its left and those it
 * points at on its right, or by the operations that take or give it, each of which is a line to the other types it names.
 */
export const SchemaGraph = ({
  types,
  typename,
  layer = 'semantic',
  orientation = 'horizontal',
  operations = NO_OPERATIONS,
  ...props
}: SchemaGraphProps) => {
  const whole = useMemo(() => createSchemaModel(types), [types]);
  const model = useMemo(
    () => (layer === 'kinetic' ? createOperationModel(whole, typename, operations) : getNeighborhood(whole, typename)),
    [whole, typename, layer, operations],
  );
  const stacked = orientation === 'vertical';
  const center = useMemo(() => ({ id: typename, stacked }), [typename, stacked]);
  return (
    <SchemaCanvas model={model} center={center} selected={typename} {...(stacked && { detailed: false })} {...props} />
  );
};

SchemaGraph.displayName = 'SchemaGraph';

type SchemaCanvasProps = Omit<SchemaBrowserProps, 'layout' | 'types' | 'layer' | 'operations'> & {
  model: SchemaModel;
  /** Names the lines where they are not the types' own, as the same boxes joined by other lines are another drawing. */
  arrangement?: string;
  /** The type the others stand round; without one the types are arranged by their edges. */
  center?: SchemaCenter;
};

/**
 * A diagram of a model's types and what joins them, laid out in memory whenever they change and drawn read-only on a
 * canvas that pans and zooms.
 */
const SchemaCanvas = ({
  classNames,
  model,
  center,
  arrangement,
  badges = NO_BADGES,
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
}: SchemaCanvasProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  const matches = useMemo(
    () => (search.trim() ? new Set(searchEntities(model.entities, search)) : undefined),
    [model, search],
  );
  const detailed = detailedProp ?? isDetailed(model.entities);
  useEffect(() => onDetailedChange?.(detailed), [detailed, onDetailedChange]);
  const document = useMemo(() => layoutSchema(model, schemaNodes, detailed, center), [model, detailed, center]);
  // Kept outside the canvas, which is made again for another set of types.
  const focusRef = useRef<Focus>(undefined);
  // The same types on the other lattice are another drawing, with a camera of its own. The lattice the diagram would
  // choose is named by the types alone, as it was before there was a choice, so a camera kept then is still found.
  const types = useMemo(
    () =>
      [
        ...model.entities.map(({ id }) => id),
        // Round one type the same boxes may be joined by other lines, which is another drawing.
        ...(center === undefined
          ? []
          : [center.id, center.stacked ? 'stacked' : 'star', ...model.edges.map(({ id }) => id)]),
        ...(arrangement === undefined ? [] : [arrangement, ...model.edges.map(({ id }) => id)]),
      ].join(),
    [model, center, arrangement],
  );
  const drawing = useMemo(
    () => (detailed === isDetailed(model.entities) ? types : [detailed ? 'detailed' : 'compact', types].join()),
    [model, detailed, types],
  );
  const cameraKey = useMemo(() => hashOf(drawing), [drawing]);
  // The same types with or without their fields are another arrangement, which is fitted and not opened where the
  // viewer last left it, so that showing or hiding the fields leaves the drawing in the middle.
  const typesRef = useRef<string>(undefined);
  const refit = useMemo(() => typesRef.current === types, [drawing]);
  useEffect(() => {
    typesRef.current = types;
  }, [types]);
  const initialCamera = refit ? undefined : view?.cameras?.[cameraKey];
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
  // A host that marks no box leaves the mark to the canvas, which then keeps the box that was last clicked.
  const [clicked, setClicked] = useState<string>();
  const marked = selected ?? clicked;
  const handleSelect = useCallback(
    (typename: string) => {
      setClicked(typename);
      onSelect?.(typename);
    },
    [onSelect],
  );
  const context = useMemo(
    () => ({
      entities: new Map(model.entities.map((entity) => [entity.id, entity])),
      badges,
      counts,
      detailed,
      onOpen,
      onFocus: (id: string) => {
        focusRef.current = { id };
      },
      selected: marked,
      onSelect: handleSelect,
      matches,
    }),
    [model, badges, counts, detailed, onOpen, marked, handleSelect, matches],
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
        initialDisplay={{ snap: false, guides: false, fit: !initialCamera }}
        initialCamera={initialCamera}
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

SchemaCanvas.displayName = 'SchemaCanvas';
