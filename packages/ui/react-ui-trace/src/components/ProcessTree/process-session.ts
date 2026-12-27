//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import * as Process from '@dxos/compute/Process';
import { Annotation } from '@dxos/echo';

import { entityKey } from '../../util/index.ts';

/**
 * Entity id the process knows its session by, which is the session object or its feed: `Process.SessionAnnotation`
 * holds the session or, for a conversation without one, its feed; the environment always holds the feed. A child
 * inherits its parent's.
 */
export const getProcessSession = (process: Pick<Process.Data, 'params' | 'environment'>): string | undefined => {
  const uri =
    Annotation.getDictionary(process.params.annotations, Process.SessionAnnotation).pipe(Option.getOrUndefined) ??
    process.environment.conversation;
  return uri === undefined ? undefined : entityKey(uri.toString());
};
