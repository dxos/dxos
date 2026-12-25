//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import { type Database, Filter } from '@dxos/echo';
import { Connection } from '@dxos/link';

import { type Design } from '#model';

import { DASHBOARD_NODE_TYPE, SEGMENTS, isDashboardSubject, isQaConnection } from '../connection.ts';
import { QaNamespace } from '../namespace.ts';

const ICONS: Record<Design, string> = {
  overview: 'ph--check-square-offset--regular',
  tests: 'ph--tree-view--regular',
  flows: 'ph--path--regular',
  demos: 'ph--video-camera--regular',
};

const makeNode = (design: Design, db: Database.Database) =>
  AppGraphNode.make({
    id: SEGMENTS[design],
    type: DASHBOARD_NODE_TYPE,
    data: { type: DASHBOARD_NODE_TYPE, design, db },
    properties: {
      label: [`dashboard.${design}.label`, { ns: QaNamespace.key }],
      icon: ICONS[design],
      selectable: true,
      draggable: false,
      droppable: false,
    },
  });

/** The development group with the dashboards, in a space that has a connection to the QA service. */
export const createDashboardExtensions = Effect.fnUntraced(function* () {
  return yield* Effect.all([
    AppGraphBuilder.createExtension({
      id: GraphPath.GroupSegments.development,
      match: AppNodeMatcher.whenSpace,
      connector: (space) =>
        Effect.succeed([
          AppNode.makeGroup({
            id: GraphPath.GroupSegments.development,
            type: GraphPath.GroupTypes.development,
            label: ['nav-tree-group-development.label', { ns: QaNamespace.key }],
            icon: 'ph--code--regular',
            space,
            position: 700,
          }),
        ]),
    }),
    AppGraphBuilder.createExtension({
      id: 'qaDashboard',
      url: { key: SEGMENTS.overview, kind: 'singleton', path: [GraphPath.GroupSegments.development] },
      match: AppNodeMatcher.whenNavTreeGroup(GraphPath.GroupTypes.development),
      connector: (space, get) =>
        Effect.succeed(
          get(space.db.query(Filter.type(Connection.Connection)).atom).some(isQaConnection)
            ? [makeNode('overview', space.db)]
            : [],
        ),
    }),
    ...(['tests', 'flows', 'demos'] as const).map((design) =>
      AppGraphBuilder.createExtension({
        id: `qaDashboard.${design}`,
        url: {
          key: SEGMENTS[design],
          kind: 'singleton',
          path: [GraphPath.GroupSegments.development, SEGMENTS.overview],
        },
        match: (node) =>
          isDashboardSubject(node.data) && node.data.design === 'overview'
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
