//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test } from 'vitest';

import * as Trajectory from '@dxos/compute/Trajectory';
import { type Obj } from '@dxos/echo';
import { type ContentBlock, Message } from '@dxos/types';

import { makeTrajectoryView, selectThread } from '../../chat-model/trajectory-view.ts';
import { selectLastRequest } from './last-request.ts';

const event = (payload: Trajectory.Payload, thread?: Trajectory.ThreadId, role: Trajectory.Role = 'assistant') =>
  Trajectory.make({ payload, sender: { role }, thread });

const say = (text: string, thread?: Trajectory.ThreadId, inputTokens?: number) => {
  const stats: ContentBlock.Any[] = inputTokens === undefined ? [] : [{ _tag: 'stats', usage: { inputTokens } }];
  return event({ _tag: 'message', blocks: [{ _tag: 'text', text }, ...stats] }, thread);
};

const select = (events: readonly Obj.Unknown[], thread?: Trajectory.ThreadId) => {
  const view = AtomRegistry.make().get(makeTrajectoryView(Atom.make(events)));
  const { messages, later } = selectLastRequest(selectThread(view, thread), thread);
  const texts = (messages: readonly Message.Message[]) => messages.map((message) => Message.extractText(message));
  return { messages: texts(messages), later: texts(later) };
};

const main = Trajectory.ThreadId.make('main-turn');
const light = Trajectory.ThreadId.make('light-thread');
const subagent = Trajectory.ThreadId.make('subagent');

describe('selectLastRequest', () => {
  test('leaves out running light threads, subagents and waiting prompts', ({ expect }) => {
    const events = [
      say('before'),
      event({ _tag: 'turnBegin' }, main),
      say('main', main, 1_000),
      event({ _tag: 'threadOpen', mode: 'light' }, light),
      say('light', light, 9_000),
      event({ _tag: 'threadOpen', mode: 'fresh' }, subagent),
      say('subagent', subagent, 5_000),
      event({ _tag: 'message', blocks: [{ _tag: 'text', text: 'waiting' }] }, undefined, 'user'),
    ];
    expect(select(events)).toEqual({ messages: ['before', 'main'], later: [] });
    expect(select(events, subagent)).toEqual({ messages: ['subagent'], later: [] });
  });

  test('takes the last request of main, with a light thread that joined since as later', ({ expect }) => {
    const events = [
      event({ _tag: 'turnBegin' }, main),
      say('main', main, 1_000),
      event({ _tag: 'threadOpen', mode: 'light' }, light),
      say('light', light, 9_000),
      event({ _tag: 'turnEnd', finishReason: 'stop' }, main),
      event({ _tag: 'threadMerge', mode: 'raw' }, light),
    ];
    expect(select(events)).toEqual({ messages: ['main'], later: ['light'] });

    const next = Trajectory.ThreadId.make('next-turn');
    expect(select([...events, event({ _tag: 'turnBegin' }, next), say('next', next, 2_000)])).toEqual({
      messages: ['main', 'light', 'next'],
      later: [],
    });
  });

  test('keeps out of a turn the light thread that ran beside it when it began', ({ expect }) => {
    const events = [
      say('before'),
      event({ _tag: 'threadOpen', mode: 'light' }, light),
      event({ _tag: 'turnBegin' }, main),
      say('light', light, 9_000),
      event({ _tag: 'threadMerge', mode: 'raw' }, light),
      say('main', main, 1_000),
    ];
    expect(select(events)).toEqual({ messages: ['before', 'main'], later: ['light'] });
  });
});
