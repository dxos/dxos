//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import { Annotation } from '@dxos/echo';
import { EID, EntityId, SpaceId, URI } from '@dxos/keys';

import { makeProcess } from '../../testing/index.ts';
import { getProcessSession } from './process-session.ts';

const spaceId = SpaceId.random();
const chatId = EntityId.random();
const feedId = EntityId.random();
const chatUri = EID.make({ spaceId, entityId: chatId });
const feedUri = EID.make({ spaceId, entityId: feedId });

const processOf = ({ session, conversation }: { session?: string; conversation?: string }) =>
  makeProcess({
    pid: Process.ID.make('agent-1'),
    state: Process.State.RUNNING,
    name: 'Agent',
    params: {
      name: 'Agent',
      annotations: Annotation.buildDictionary((dictionary) => {
        if (session !== undefined) {
          Annotation.setDictionary(dictionary, Process.SessionAnnotation, URI.make(session));
        }
      }),
    },
    environment: conversation !== undefined ? { conversation: URI.make(conversation) } : {},
  });

describe('getProcessSession', () => {
  test('prefers the annotated session over the conversation feed', ({ expect }) => {
    expect(getProcessSession(processOf({ session: chatUri, conversation: feedUri }))).toBe(chatId);
  });

  test('reads a space-relative reference as the same session', ({ expect }) => {
    expect(getProcessSession(processOf({ session: EID.make({ entityId: chatId }) }))).toBe(chatId);
  });

  test('falls back to the conversation feed', ({ expect }) => {
    expect(getProcessSession(processOf({ conversation: feedUri }))).toBe(feedId);
    expect(getProcessSession(processOf({}))).toBeUndefined();
  });
});
