//
// Copyright 2026 DXOS.org
//

import { type Space } from '@dxos/react-client/echo';

import { Script } from '#types';

/** Seeds a script for Storybook stories. */
export const createScript = (space: Space): Script.Script =>
  space.db.add(Script.make({ name: 'Test', source: 'export default () => 42;' }));
