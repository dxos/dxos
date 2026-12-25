//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Process from '@dxos/compute/Process';
import { Annotation } from '@dxos/echo';
import { EID, EntityId, SpaceId, URI } from '@dxos/keys';

import { makeProcess } from '../../testing/index.ts';
import { getProcessSessionLabel, getSessionLabels } from './process-session.ts';

const spaceId = SpaceId.random();
const chatId = EntityId.random();
const feedId = EntityId.random();
const chatUri = EID.make({ spaceId, entityId: chatId });
const feedUri = EID.make({ spaceId, entityId: feedId });

const labels = getSessionLabels([{ uri: chatUri, feedId, label: 'Trip planning' }]);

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

describe('getProcessSessionLabel', () => {
  test('resolves a process annotated with its session object', ({ expect }) => {
    expect(getProcessSessionLabel(processOf({ session: chatUri, conversation: feedUri }), labels)).toBe(
      'Trip planning',
    );
  });

  test('matches a space-relative reference to the session', ({ expect }) => {
    expect(getProcessSessionLabel(processOf({ session: EID.make({ entityId: chatId }) }), labels)).toBe(
      'Trip planning',
    );
  });

  test('resolves a process that knows only its conversation feed', ({ expect }) => {
    expect(getProcessSessionLabel(processOf({ session: feedUri }), labels)).toBe('Trip planning');
    expect(getProcessSessionLabel(processOf({ conversation: feedUri }), labels)).toBe('Trip planning');
  });

  test('has no label outside a session or for an unnamed one', ({ expect }) => {
    expect(getProcessSessionLabel(processOf({}), labels)).toBeUndefined();
    const unnamed = getSessionLabels([{ uri: chatUri, feedId, label: ' ' }]);
    expect(getProcessSessionLabel(processOf({ session: chatUri }), unnamed)).toBeUndefined();
  });
});
