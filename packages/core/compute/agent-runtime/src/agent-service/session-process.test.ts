//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Schema from 'effect/Schema';

import { Alarm, Harness } from '@dxos/assistant';
import * as Process from '@dxos/compute/Process';
import { Message } from '@dxos/types';

import { AgentInput, makeInputMessage } from './session-process.ts';

const { computeAlarmDelay, isAgentWorkPending } = Harness;

describe('makeInputMessage', () => {
  it('keeps a bare string prompt as a plain user message', ({ expect }) => {
    const message = makeInputMessage('hello');
    expect(message.sender).toEqual({ role: 'user' });
    expect(Message.extractText(message)).toBe('hello');
  });

  it('keeps a bare block prompt as a plain user message', ({ expect }) => {
    const message = makeInputMessage([{ _tag: 'text', text: 'hello' }]);
    expect(message.sender).toEqual({ role: 'user' });
    expect(Message.extractText(message)).toBe('hello');
  });

  it('records the sender and properties of an attributed prompt', ({ expect }) => {
    const input = Schema.decodeUnknownSync(Schema.toType(AgentInput))({
      prompt: 'hello',
      sender: { name: 'Alice', identityDid: 'did:key:alice' },
      properties: { discord: { userId: '1234' } },
    });
    const message = makeInputMessage(input);
    expect(message.sender).toEqual({ role: 'user', name: 'Alice', identityDid: 'did:key:alice' });
    expect(message.properties).toEqual({ discord: { userId: '1234' } });
    expect(Message.extractText(message)).toBe('hello');
  });

  it('rejects a malformed sender', ({ expect }) => {
    expect(() =>
      Schema.decodeUnknownSync(Schema.toType(AgentInput))({ prompt: 'hello', sender: { name: 1 } }),
    ).toThrow();
  });
});

const NOW = new Date('2026-06-04T12:00:00.000Z').getTime();

describe('computeAlarmDelay', () => {
  it('wakes immediately when there is pending work', ({ expect }) => {
    expect(computeAlarmDelay({ hasPendingWork: true, wakeAt: NOW + 10_000, now: NOW })).toBe(0);
    expect(computeAlarmDelay({ hasPendingWork: true, wakeAt: null, now: NOW })).toBe(0);
  });

  it('schedules a future self-wake when idle', ({ expect }) => {
    expect(computeAlarmDelay({ hasPendingWork: false, wakeAt: NOW + 10_000, now: NOW })).toBe(10_000);
  });

  it('wakes immediately when a self-wake is already due', ({ expect }) => {
    expect(computeAlarmDelay({ hasPendingWork: false, wakeAt: NOW - 10_000, now: NOW })).toBe(0);
  });

  it('schedules nothing when idle and no self-wake is set', ({ expect }) => {
    expect(computeAlarmDelay({ hasPendingWork: false, wakeAt: null, now: NOW })).toBe(null);
  });
});

// The completion decision (`maybeComplete` → `ctx.succeed()`) is exercised at two levels: the
// `isAgentWorkPending` suite below covers the predicate the process consults (queue / feed queue /
// alarms / delegations / pending tool results), and `AgentService.test.ts` covers the process
// reaching a terminal state and respawning for a follow-up turn end-to-end.

describe('isAgentWorkPending', () => {
  const makeSnapshot = (overrides: Partial<Parameters<typeof isAgentWorkPending>[0]> = {}) =>
    ({
      toolResults: [],
      pendingMessages: [],
      pendingAlarms: [],
      delegations: [],
      toolCallManager: {
        hasPendingToolResults: () => false,
      },
      ...overrides,
    }) satisfies Parameters<typeof isAgentWorkPending>[0];

  it('is idle when nothing is pending', ({ expect }) => {
    expect(isAgentWorkPending(makeSnapshot())).toBe(false);
  });

  it('is pending when an undelivered tool result is queued', ({ expect }) => {
    expect(
      isAgentWorkPending(
        makeSnapshot({
          toolResults: [{ _tag: 'tool_result', pid: Process.ID.make('1'), result: 'x', isError: false }],
        }),
      ),
    ).toBe(true);
  });

  it('is pending when the feed queue has an un-acked message', ({ expect }) => {
    expect(
      isAgentWorkPending(
        makeSnapshot({
          pendingMessages: [Message.make({ sender: { role: 'user' }, blocks: [] })],
        }),
      ),
    ).toBe(true);
  });

  it('is pending when an alarm is scheduled, even a future one', ({ expect }) => {
    expect(
      isAgentWorkPending(
        makeSnapshot({
          pendingAlarms: [Alarm.make({ wakeAt: NOW + 60_000 })],
        }),
      ),
    ).toBe(true);
  });

  it('is pending when subprocess delegations are in flight', ({ expect }) => {
    expect(
      isAgentWorkPending(
        makeSnapshot({
          delegations: [{ pid: Process.ID.make('child-1'), id: 'task-1' }],
        }),
      ),
    ).toBe(true);
  });

  it('is pending when tool results have not been delivered', ({ expect }) => {
    expect(
      isAgentWorkPending(
        makeSnapshot({
          toolCallManager: { hasPendingToolResults: () => true },
        }),
      ),
    ).toBe(true);
  });
});
