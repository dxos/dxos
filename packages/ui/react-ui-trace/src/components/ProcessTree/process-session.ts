//
// Copyright 2026 DXOS.org
//

import * as Option from 'effect/Option';

import * as Process from '@dxos/compute/Process';
import { Annotation } from '@dxos/echo';

import { type Session } from '../../session-timeline/index.ts';
import { entityKey } from '../../util/index.ts';

/** Session labels by entity id, under both the session object and its feed; see {@link getSessionLabels}. */
export type SessionLabels = ReadonlyMap<string, string>;

/**
 * Indexes the named sessions under both ids a process may know its session by: `Process.SessionAnnotation` holds
 * the session object or, for a conversation without one, its feed; the environment always holds the feed.
 */
export const getSessionLabels = (sessions: readonly Pick<Session, 'uri' | 'feedId' | 'label'>[]): SessionLabels => {
  const labels = new Map<string, string>();
  for (const { uri, feedId, label } of sessions) {
    const name = label?.trim();
    if (name) {
      labels.set(entityKey(uri), name);
      if (feedId !== undefined) {
        labels.set(feedId, name);
      }
    }
  }
  return labels;
};

/** Label of the session the process works for; children inherit their parent's session, so they resolve too. */
export const getProcessSessionLabel = (
  process: Pick<Process.Data, 'params' | 'environment'>,
  labels: SessionLabels,
): string | undefined => {
  const uri =
    Annotation.getDictionary(process.params.annotations, Process.SessionAnnotation).pipe(Option.getOrUndefined) ??
    process.environment.conversation;
  return uri === undefined ? undefined : labels.get(entityKey(uri.toString()));
};
