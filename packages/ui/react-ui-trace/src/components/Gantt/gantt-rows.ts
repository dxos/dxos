//
// Copyright 2026 DXOS.org
//

// Kept out of `Gantt.tsx`: react-refresh only fast-refreshes a module whose exports are all
// components, so a layout function exported beside them forces a full reload on every edit.

import { type GanttGroup, type GanttLane } from './Gantt.tsx';

export type Row = {
  lane: GanttLane;
  depth: number;
  index: number;
  groupId: string | undefined;
};

/** A group's rows, contiguous — which is what lets one rectangle enclose them. */
export type Band = {
  group: GanttGroup;
  first: number;
  last: number;
};

/**
 * Rows in reading order: the ungrouped lanes, then each group's band, a nested group's band directly
 * after its parent's. Within a band the lanes come in the order given, each nested under its
 * `parentId`.
 *
 * A band is contiguous by construction, which is the whole reason the order is settled here rather
 * than left to the caller: one rectangle can only enclose a run of adjacent rows.
 */
export const orderRows = (
  groups: readonly GanttGroup[],
  lanes: readonly GanttLane[],
): { rows: Row[]; bands: Band[] } => {
  const rows: Row[] = [];
  const bands: Band[] = [];

  /** A group's lanes, nested under one another by `parentId`; a parent in another group is ignored. */
  const pushLanes = (members: readonly GanttLane[], parentId: string | undefined, depth: number): void => {
    for (const lane of members.filter((member) => member.parentId === parentId)) {
      rows.push({ lane, depth, index: rows.length, groupId: lane.groupId });
      pushLanes(members, lane.id, depth + 1);
    }
  };

  const visitGroup = (group: GanttGroup, depth: number): void => {
    const first = rows.length;
    pushLanes(
      lanes.filter((lane) => lane.groupId === group.id),
      undefined,
      depth,
    );
    if (rows.length > first) {
      bands.push({ group, first, last: rows.length - 1 });
    }
    for (const child of groups.filter((candidate) => candidate.parentId === group.id)) {
      visitGroup(child, depth + 1);
    }
  };

  pushLanes(
    lanes.filter((lane) => lane.groupId === undefined),
    undefined,
    0,
  );
  for (const group of groups.filter((group) => group.parentId === undefined)) {
    visitGroup(group, 0);
  }
  return { rows, bands };
};

/** A row with the rows drawn indented beneath it. */
export type RowNode = {
  id: string;
  row?: Row;
  children: RowNode[];
  /** Whether lanes of its own are among the children, so it can be closed; a nested group merely follows its row. */
  collapsible: boolean;
};

/** The tree joins ids into paths with `+`, so a lane's id is encoded; the root's holds a character that encoding escapes. */
const ROOT_ID = 'gantt:root';
const nodeId = (laneId: string): string => encodeURIComponent(laneId);

/**
 * The rows as a tree under a root node. Nesting is read from the drawn indent, so a nested group's lanes sit under the
 * row they follow and the tree lists exactly the rows the chart draws, in the same order.
 */
export const nestRows = (rows: readonly Row[]): RowNode => {
  const root: RowNode = { id: ROOT_ID, children: [], collapsible: false };
  const open: { depth: number; node: RowNode }[] = [];
  for (const row of rows) {
    while (open.length > 0 && open[open.length - 1].depth >= row.depth) {
      open.pop();
    }
    const node: RowNode = { id: nodeId(row.lane.id), row, children: [], collapsible: false };
    const parent = open[open.length - 1]?.node ?? root;
    parent.children.push(node);
    parent.collapsible ||= parent.row !== undefined && row.lane.parentId === parent.row.lane.id;
    open.push({ depth: row.depth, node });
  }
  return root;
};

/**
 * Those of `collapsed` that can still be closed: a lane that has lost its own lanes shows no control to open it again,
 * so it must not keep hiding what follows it.
 */
export const closedLanes = ({ row, collapsible, children }: RowNode, collapsed: ReadonlySet<string>): Set<string> =>
  new Set([
    ...(row && collapsible && collapsed.has(row.lane.id) ? [row.lane.id] : []),
    ...children.flatMap((child) => [...closedLanes(child, collapsed)]),
  ]);

/** The rows and bands left once everything beneath the collapsed lanes is hidden. */
export const collapseRows = (
  { rows, bands }: { rows: Row[]; bands: Band[] },
  collapsed: ReadonlySet<string>,
): { rows: Row[]; bands: Band[] } => {
  const visible: Row[] = [];
  let hiddenBelow: number | undefined;
  for (const row of rows) {
    if (hiddenBelow !== undefined && row.depth > hiddenBelow) {
      continue;
    }
    hiddenBelow = collapsed.has(row.lane.id) ? row.depth : undefined;
    visible.push({ ...row, index: visible.length });
  }
  return {
    rows: visible,
    bands: bands.flatMap(({ group }) => {
      const members = visible.filter(({ groupId }) => groupId === group.id);
      return members.length > 0 ? [{ group, first: members[0].index, last: members[members.length - 1].index }] : [];
    }),
  };
};
