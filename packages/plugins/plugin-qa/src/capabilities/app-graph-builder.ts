//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { type Database, Filter } from '@dxos/echo';
import { Connection } from '@dxos/link';

import { type Design } from '#model';

import { DASHBOARD_NODE_TYPE, isDashboardSubject, isQaConnection } from '../connection.ts';
import { QaNamespace } from '../namespace.ts';

/** Each node's id, which must equal its URL key: a singleton's path ends in its key. */
const SEGMENTS: Record<Design, string> = { triage: 'qa', grid: 'qa-tests', trends: 'qa-trends' };

const ICONS: Record<Design, string> = {
  triage: 'ph--check-square-offset--regular',
  grid: 'ph--table--regular',
  trends: 'ph--chart-line--regular',
};

const makeNode = (design: Design, db: Database.Database) =>
  AppGraphNode.make({
    id: SEGMENTS[design],
    type: DASHBOARD_NODE_TYPE,
    data: { type: DASHBOARD_NODE_TYPE, design, db },
    properties: {
      label: [`dashboard.${design}.label`, { ns: QaNamespace.key }],
      icon: ICONS[design],
      position: 110,
      selectable: true,
      draggable: false,
      droppable: false,
    },
  });

/** The dashboards of a space that has a connection to the QA service: triage in the system group, the others under it. */
export const createDashboardExtensions = Effect.fnUntraced(function* () {
  return yield* Effect.all([
    AppGraphBuilder.createExtension({
      id: 'qaDashboard',
      url: { key: SEGMENTS.triage, kind: 'singleton', path: [GraphPath.GroupSegments.system] },
      match: AppNodeMatcher.whenNavTreeGroup(GraphPath.GroupTypes.system),
      connector: (space, get) =>
        Effect.succeed(
          get(space.db.query(Filter.type(Connection.Connection)).atom).some(isQaConnection)
            ? [makeNode('triage', space.db)]
            : [],
        ),
    }),
    ...(['grid', 'trends'] as const).map((design) =>
      AppGraphBuilder.createExtension({
        id: `qaDashboard.${design}`,
        url: { key: SEGMENTS[design], kind: 'singleton', path: [GraphPath.GroupSegments.system, SEGMENTS.triage] },
        match: (node) =>
          isDashboardSubject(node.data) && node.data.design === 'triage'
            ? Option.some(node.data.db)
            : Option.none<Database.Database>(),
        connector: (db) => Effect.succeed([makeNode(design, db)]),
      }),
    ),
  ]);
});

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return Capability.contribute(AppCapabilities.AppGraphBuilder, yield* createDashboardExtensions());
  }),
);
