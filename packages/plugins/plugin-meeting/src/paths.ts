//
// Copyright 2026 DXOS.org
//

import * as GraphPath from '@dxos/app-toolkit/GraphPath';

import { Meeting } from '#types';

export const { getSectionPath: getMeetingsPath } = GraphPath.createTypeSectionPaths(Meeting.Meeting, {
  groupId: GraphPath.GroupSegments.communications,
});
