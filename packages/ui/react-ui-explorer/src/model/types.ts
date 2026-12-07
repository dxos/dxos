//
// Copyright 2026 DXOS.org
//

import { type Port } from '@dxos/scene';
import { type Hue, hues } from '@dxos/ui-types';

/** The theme hue a stored name stands for (a type's icon annotation holds a plain string), if it is one. */
export const toHue = (name: string | undefined): Hue | undefined => hues.find((hue) => hue === name);

/** A property shown on a full card. */
export type HypercubeProperty = {
  label: string;
  value: string;
  /** When a node's properties set it, its card lays them out in two columns: `start` on the left, `end` on the right. */
  column?: 'start' | 'end';
};

/** An object in the graph, as the viewer displays it. */
export type HypercubeNode = {
  id: string;
  label: string;
  /** Schema name (e.g. `Person`); shown on full cards and used to group rows. */
  typename?: string;
  /** Phosphor icon (`ph--<icon>--<weight>`). */
  icon?: string;
  /** Icon color; usually one hue per type so cards of a type read as a set. */
  hue?: Hue;
  description?: string;
  /** Names the card's open button; a node without it has none, since not every node stands for something to open. */
  openLabel?: string;
  properties?: readonly HypercubeProperty[];
  /**
   * Outbound ports in display order, one per reference property or relation type; ids match `HypercubeEdgeGroup.port`.
   * Edges whose port is not listed leave from the header. Every node also has the implicit inbound `IN_PORT`.
   */
  ports?: readonly Port[];
};

/** The port every inbound link arrives at: the left edge of the card header. */
export const IN_PORT = 'in';

/** The port an outbound link leaves from when its own port is not drawn: the right edge of the card header. */
export const OUT_PORT = 'out';

/** `reference` is a `Ref` property on the source; `relation` is a relation object joining source and target. */
export type HypercubeEdgeKind = 'reference' | 'relation';

/** `incoming` edges point at the node (its ancestors); `outgoing` edges point away from it (its descendants). */
export type HypercubeDirection = 'incoming' | 'outgoing';

/** The edges of one kind that join a node to its neighbors in one direction. */
export type HypercubeEdgeGroup = {
  /** Unique among the node's groups in the same direction (e.g. `ref:members`, `rel:Mentions`). */
  key: string;
  /** Property or relation name (e.g. `members`, `assignee`, `Mentions`); a list card shows it above its rows. */
  label: string;
  kind: HypercubeEdgeKind;
  /** Port on the referencing object (the source end), e.g. `ref:assignee` or `rel:Mentions`. */
  port: string;
  /** True for an array of references or a set of relations; the viewer then shows the group as one list card. */
  many: boolean;
  /** Ids of the neighbors, in display order. */
  nodes: readonly string[];
};

/** Supplies nodes and their edges; implementations adapt a store (ECHO, an in-memory fixture) to the viewer. */
export interface HypercubeSource {
  getNode(id: string): HypercubeNode | undefined;
  getEdges(id: string, direction: HypercubeDirection): readonly HypercubeEdgeGroup[];
}
