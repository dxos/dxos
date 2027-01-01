//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Schema from 'effect/Schema';
import React, { type KeyboardEvent, createContext, useContext, useMemo } from 'react';

import {
  Canvas,
  type CreateProps,
  FLAT_STYLE_SET,
  GridComponent,
  type NodeViewProps,
  createNodeRegistry,
  createThemeRegistry,
  defaultNodePrototypes,
  defaultNodeTypes,
  graphDocument,
  initialKeys,
  portId,
  useCanvasNavigation,
} from '@dxos/react-ui-canvas';
import * as Card from '@dxos/react-ui/Card';
import { Flex } from '@dxos/react-ui/Layout';
import { type Node, type Point, type Scene, type Size, linkMarkers, nodeBase } from '@dxos/scene';
import { mx } from '@dxos/ui-theme';

import { ObjectRow, shortName } from './parts.tsx';
import { type Neighbour } from './view.ts';

const CARD_KIND = 'neighbour-card';
const CAPTION_KIND = 'neighbour-caption';

/** The most neighbours drawn; the list beside the canvas has the rest. */
export const MAX_CARDS = 12;

/** The most cards of a side that stand in one column, which is as many as the canvas shows at a readable size. */
const MAX_COLUMN = 6;

const CARD: Size = { width: 204, height: 40 };
const GUTTER = 156;
const PITCH = { x: CARD.width + GUTTER, y: 56 };

/** How far from the object's card its arrows part, which leaves each a level run for its caption. */
const TRUNK = 20;

const CAPTION: Size = { width: 112, height: 16 };

const OBJECT_ID = 'object';

type Direction = Neighbour['direction'];

type Entity = { id: string; typename: string; title: string };

/** A neighbour as it is drawn: one card for an object, whatever number of refs join it that way. */
export type NeighbourCard = Entity & { key: string; direction: Direction; caption: string };

/** Where a card stands, and the bends of the arrow that joins it to the object's card, from that card outwards. */
export type PlacedCard = NeighbourCard & { center: Point; captionCenter: Point; bends: Point[] };

/** One card for each neighbour and direction, captioned with every ref or relation that joins the two. */
export const cardsOf = (neighbours: readonly Neighbour[]): NeighbourCard[] => {
  const cards = new Map<string, NeighbourCard>();
  for (const { direction, via, relation, id, typename, title } of neighbours) {
    const key = `${direction}:${id}`;
    const name = relation ? shortName(via) : via;
    const card = cards.get(key);
    if (!card) {
      cards.set(key, { key, direction, id, typename, title, caption: name });
    } else if (!card.caption.split(', ').includes(name)) {
      cards.set(key, { ...card, caption: `${card.caption}, ${name}` });
    }
  }
  return [...cards.values()];
};

/** Takes a card of each type in turn, so that a type with many does not leave the others out. */
const mixTypes = (cards: readonly NeighbourCard[]): NeighbourCard[] => {
  const taken = new Map<string, number>();
  return cards
    .map((card) => {
      const turn = taken.get(card.typename) ?? 0;
      taken.set(card.typename, turn + 1);
      return { card, turn };
    })
    .sort((left, right) => left.turn - right.turn)
    .map(({ card }) => card);
};

/** The first cards of each type and direction, `max` in all: a direction with few leaves its share to the other. */
export const capCards = (cards: readonly NeighbourCard[], max = MAX_CARDS): NeighbourCard[] => {
  const incoming = mixTypes(cards.filter(({ direction }) => direction === 'in'));
  const outgoing = mixTypes(cards.filter(({ direction }) => direction === 'out'));
  const half = Math.floor(max / 2);
  const shown = Math.min(incoming.length, Math.max(half, max - outgoing.length));
  return [...incoming.slice(0, shown), ...outgoing.slice(0, max - shown)];
};

/**
 * Incoming cards on the left of the object, outgoing on the right. A second column stands half a row off the first, so
 * its arrows run level through the gaps between the first column's cards.
 */
export const placeCards = (cards: readonly NeighbourCard[]): PlacedCard[] =>
  (['in', 'out'] as const).flatMap((direction) => {
    const side = direction === 'in' ? -1 : 1;
    const cardsOfSide = cards.filter((card) => card.direction === direction);
    const inner = cardsOfSide.length > MAX_COLUMN ? Math.ceil(cardsOfSide.length / 2) : cardsOfSide.length;
    return cardsOfSide.map((card, index) => {
      const column = index < inner ? 0 : 1;
      const row = column === 0 ? index : index - inner + 0.5;
      const y = (row - (inner - 1) / 2) * PITCH.y;
      const trunk = side * (CARD.width / 2 + TRUNK);
      return {
        ...card,
        center: { x: side * (column + 1) * PITCH.x, y },
        captionCenter: {
          x: side * ((column + 0.5) * PITCH.x + (column === 0 ? TRUNK / 2 : 0)),
          y,
        },
        bends:
          y === 0
            ? []
            : [
                { x: trunk, y: 0 },
                { x: trunk, y },
              ],
      };
    });
  });

const createLayout = (placed: readonly PlacedCard[]): Scene.LayoutRecord2D => {
  const elements: Record<string, Scene.ElementRecord2D> = {};
  const keys = initialKeys(placed.length * 3 + 1);
  placed.forEach(({ key, direction, center, captionCenter, bends }, index) => {
    const outgoing = direction === 'out';
    const object = { node: OBJECT_ID, port: portId(outgoing ? 'right' : 'left') };
    const neighbour = { node: key, port: portId(outgoing ? 'left' : 'right') };
    elements[`link:${key}`] = {
      id: `link:${key}`,
      kind: 'link',
      z: keys[index],
      source: outgoing ? object : neighbour,
      target: outgoing ? neighbour : object,
      path: 'spline',
      points: outgoing ? bends : [...bends].reverse(),
      ...linkMarkers({ head: 'arrow' }),
    };
    elements[`caption:${key}`] = {
      id: `caption:${key}`,
      kind: CAPTION_KIND,
      z: keys[placed.length + index],
      center: captionCenter,
      size: CAPTION,
    };
    elements[key] = { id: key, kind: CARD_KIND, z: keys[placed.length * 2 + index], center, size: CARD };
  });
  elements[OBJECT_ID] = {
    id: OBJECT_ID,
    kind: CARD_KIND,
    z: keys[placed.length * 3],
    center: { x: 0, y: 0 },
    size: CARD,
  };
  return { id: 'neighbours', dim: '2d', elements };
};

/** Node views get no host props, so what the cards show reaches them through context. */
const CardContext = createContext<{
  object?: Entity;
  cards: ReadonlyMap<string, NeighbourCard>;
  onSelect?: NeighbourCanvasProps['onSelect'];
}>({ cards: new Map() });

const CardView = ({ node }: NodeViewProps) => {
  const { object, cards, onSelect } = useContext(CardContext);
  const neighbour = cards.get(node.id);
  const entity = neighbour ?? object;
  if (!entity) {
    return null;
  }
  const { id, typename, title } = entity;
  const handleSelect = () => onSelect?.({ id, typename });
  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleSelect();
    }
  };
  return (
    <Card.Root
      classNames={mx(
        'dx-cover gap-0 overflow-hidden border-separator bg-card-surface p-0',
        // Drawn inside the box, which the canvas clips to its own bounds.
        neighbour
          ? 'cursor-pointer hover:bg-hover-surface'
          : 'outline outline-2 -outline-offset-2 outline-accent-surface',
      )}
      {...(neighbour && {
        'role': 'button',
        'tabIndex': 0,
        'data-testid': 'company.neighbours.card',
        'data-id': id,
        'data-typename': typename,
        'data-direction': neighbour.direction,
        'onClick': handleSelect,
        'onKeyDown': handleKeyDown,
      })}
    >
      <Flex align='center' gap='sm' classNames='h-full px-2'>
        <ObjectRow typename={typename} title={title} />
      </Flex>
    </Card.Root>
  );
};

/** The name of a ref or relation, over the canvas's own surface so that its arrow does not strike it through. */
const CaptionView = ({ node }: NodeViewProps) => {
  const { cards } = useContext(CardContext);
  const caption = cards.get(node.id.slice('caption:'.length))?.caption;
  return (
    <Flex center classNames='dx-cover pointer-events-none'>
      <span className='truncate bg-base-surface px-1 text-xs leading-4 text-fg-muted' title={caption}>
        {caption}
      </span>
    </Flex>
  );
};

const nodeType = (kind: string, component: typeof CardView) => ({
  name: kind,
  icon: 'ph--cube--regular',
  schema: Schema.Struct({ kind: Schema.Literal(kind), ...nodeBase }),
  component,
  create: (props: CreateProps): Node => ({ kind, ...props }),
  defaultSize: { width: 4, height: 1 },
  resizable: false,
  palette: false,
  portsPerSide: 1,
  bare: true,
});

const NODES = createNodeRegistry(
  {
    ...defaultNodeTypes,
    [CARD_KIND]: nodeType(CARD_KIND, CardView),
    [CAPTION_KIND]: nodeType(CAPTION_KIND, CaptionView),
  },
  defaultNodePrototypes,
);

/** The flat look with a hairline link, in keeping with the cards' borders. */
const THEMES = createThemeRegistry({
  styleSets: { [FLAT_STYLE_SET.id]: { ...FLAT_STYLE_SET, link: { ...FLAT_STYLE_SET.link, width: 1 } } },
});

/** The canvas draws no grid of its own while it is read-only, so this one follows its camera. */
const CameraGrid = () => {
  const { atoms } = useCanvasNavigation('NeighbourCanvas');
  const { x, y, zoom } = useAtomValue(atoms.camera);
  return (
    <GridComponent
      classNames='stroke-fg'
      size={24}
      scale={zoom}
      offset={{ x: x * zoom, y: y * zoom }}
      showAxes={false}
    />
  );
};

export type NeighbourCanvasProps = {
  object: Entity;
  neighbours: readonly Neighbour[];
  onSelect: (selection: { id: string; typename: string }) => void;
};

/** An object among the objects one step away, as cards that arrows named by their ref or relation join. */
export const NeighbourCanvas = ({ object, neighbours, onSelect }: NeighbourCanvasProps) => {
  const all = useMemo(() => cardsOf(neighbours), [neighbours]);
  const placed = useMemo(() => placeCards(capCards(all)), [all]);
  const document = useMemo(() => graphDocument(createLayout(placed)), [placed]);
  const context = useMemo(
    () => ({ object, cards: new Map(placed.map((card) => [card.key, card])), onSelect }),
    [object, placed, onSelect],
  );
  const hidden = all.length - placed.length;
  return (
    <div
      className='relative h-80 overflow-hidden border-t border-separator bg-base-surface'
      data-testid='company.neighbours.graph'
    >
      <CardContext.Provider value={context}>
        <Canvas.Root
          // The canvas fits a drawing once, when it mounts, and other neighbours are another drawing.
          key={[object.id, ...placed.map(({ key }) => key)].join()}
          document={document}
          nodes={NODES}
          themes={THEMES}
          theme='flat'
          margin={0.5}
          linkEndScale={0.75}
          initialDisplay={{ snap: false, guides: false, fit: true }}
          // Leaves the wheel to the item view, which scrolls past the canvas.
          wheelFocusRequired
          transparent
          readonly
        >
          <CameraGrid />
          <Canvas.Viewport />
        </Canvas.Root>
      </CardContext.Provider>
      {hidden > 0 && (
        <span
          className='absolute bottom-2 end-3 text-xs text-fg-subtle'
          data-testid='company.neighbours.more'
        >{`+${hidden} more`}</span>
      )}
    </div>
  );
};
