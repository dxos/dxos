//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppGraphBuilder from '@dxos/app-graph/AppGraphBuilder';
import * as AppGraphNode from '@dxos/app-graph/AppGraphNode';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppNode from '@dxos/app-toolkit/AppNode';
import * as AppNodeMatcher from '@dxos/app-toolkit/AppNodeMatcher';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Filter, Query, Type } from '@dxos/echo';
import * as GraphNodeMatcher from '@dxos/graph/GraphNodeMatcher';
import { Connection } from '@dxos/link';
import { PullRequest } from '@dxos/types';

import { GitHubOperation } from '#types';

import {
  GITHUB_CONNECTOR_IDS,
  IMPORT_PULL_REQUEST_DIALOG,
  PULL_REQUESTS_NODE_TYPE,
  PULL_REQUESTS_SEGMENT,
} from '../constants.ts';
import { GitHubNamespace } from '../namespace.ts';

/**
 * The pull requests page in the space's Development group, once the space has a GitHub connection or
 * holds a pull request. The group is contributed here as well as by plugin-qa, since either plugin may
 * be enabled without the other; the graph merges the two by id.
 */
export const createPullRequestsExtensions = Effect.fnUntraced(function* () {
  return yield* Effect.all([
    AppGraphBuilder.createExtension({
      id: GraphPath.GroupSegments.development,
      match: AppNodeMatcher.whenSpace,
      connector: (space) =>
        Effect.succeed([
          AppNode.makeGroup({
            id: GraphPath.GroupSegments.development,
            type: GraphPath.GroupTypes.development,
            label: ['nav-tree-group-development.label', { ns: GitHubNamespace.key }],
            icon: 'ph--code--regular',
            space,
            position: 700,
          }),
        ]),
    }),
    AppGraphBuilder.createExtension({
      id: 'pullRequests',
      url: { key: PULL_REQUESTS_SEGMENT, kind: 'singleton', path: [GraphPath.GroupSegments.development] },
      match: AppNodeMatcher.whenNavTreeGroup(GraphPath.GroupTypes.development),
      connector: (space, get) => {
        const connected = get(space.db.query(Filter.type(Connection.Connection)).atom).some(
          ({ connectorId }) => connectorId !== undefined && GITHUB_CONNECTOR_IDS.includes(connectorId),
        );
        const visible =
          connected || get(space.db.query(Query.select(Filter.type(PullRequest.PullRequest)).limit(1)).atom).length > 0;
        return Effect.succeed(
          visible
            ? [
                AppGraphNode.make({
                  id: PULL_REQUESTS_SEGMENT,
                  type: PULL_REQUESTS_NODE_TYPE,
                  data: PULL_REQUESTS_NODE_TYPE,
                  properties: {
                    label: ['typename.label_other', { ns: Type.getTypename(PullRequest.PullRequest) }],
                    icon: 'ph--git-pull-request--regular',
                    space,
                    selectable: true,
                    draggable: false,
                    droppable: false,
                  },
                }),
              ]
            : [],
        );
      },
    }),
  ]);
});

/**
 * Contributes "Import pull request" to the root, so the commands dialog carries it: a reviewer who
 * has a link in hand should not have to sync a repository to read the change.
 */
export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    const importAction = yield* AppGraphBuilder.createExtension({
      id: 'importPullRequest',
      match: GraphNodeMatcher.whenRoot,
      actions: () =>
        Effect.succeed([
          AppGraphNode.makeAction({
            id: GitHubOperation.ImportPullRequest.meta.key,
            data: Effect.fnUntraced(function* () {
              yield* Operation.invoke(LayoutOperation.UpdateDialog, {
                subject: IMPORT_PULL_REQUEST_DIALOG,
                blockAlign: 'start',
              });
            }),
            properties: {
              label: ['import-pull-request.label', { ns: GitHubNamespace.key }],
              icon: 'ph--git-pull-request--regular',
            },
          }),
        ]),
    });

    return Capability.contribute(AppCapabilities.AppGraphBuilder, [
      importAction,
      yield* createPullRequestsExtensions(),
    ]);
  }),
);
