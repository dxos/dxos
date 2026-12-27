//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { type UserState } from '../../calls/index.ts';
import { AGENT_JOINING_ID } from '../../calls/participants.ts';
import { SCREENSHARE_SUFFIX } from './Participant.tsx';
import { AGENT_TILE_KEY, tileKey } from './ParticipantGrid.tsx';

const user = (id: string): UserState => ({ id, name: id, raisedHand: false, speaking: false, tracks: {} });

describe('tileKey', () => {
  test("the agent's joining placeholder and its live tile share one key, so the tile is not remounted", ({
    expect,
  }) => {
    expect(tileKey(user(AGENT_JOINING_ID))).toBe(AGENT_TILE_KEY);
    expect(tileKey(user('dxos-agent-transcription'))).toBe(AGENT_TILE_KEY);
  });

  test("people and an agent's screen share keep their own keys", ({ expect }) => {
    expect(tileKey(user('device-1'))).toBe('device-1');
    const share = `dxos-agent-transcription${SCREENSHARE_SUFFIX}`;
    expect(tileKey(user(share))).toBe(share);
  });
});
