//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import type * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { EntityId } from '@dxos/keys';
import { LANE_TAG } from '@dxos/react-ui-assistant/types';
import { Message } from '@dxos/types';

import { arrangeLanes, laneHues } from './lanes.ts';
import { projectThread } from './thread.ts';

/** Message ids by the short names the cases use. */
const ids = new Map<string, string>();
const idOf = (name: string) => ids.get(name) ?? (ids.set(name, EntityId.random()), ids.get(name) ?? name);

const message = (name: string, role: 'user' | 'assistant', value: string) =>
  Message.make({ id: idOf(name), sender: { role }, blocks: [{ _tag: 'text', text: value }] });

const lane = (
  id: string,
  status: Reducer.LaneStatus,
  {
    overlapped = true,
    backgrounded = false,
    kind = id === 'a' ? 'turn' : 'light',
    beside,
    purpose,
    waitingOn,
  }: {
    overlapped?: boolean;
    backgrounded?: boolean;
    kind?: Reducer.Lane['kind'];
    beside?: string[];
    purpose?: string;
    waitingOn?: string;
  } = {},
): Reducer.Lane => ({
  id: Trajectory.ThreadId.make(id),
  kind,
  status,
  owner: { role: 'assistant' },
  created: '2026-10-21T00:00:00.000Z',
  ...(purpose !== undefined ? { purpose } : {}),
  ...(waitingOn !== undefined ? { waitingOn: Trajectory.ThreadId.make(waitingOn) } : {}),
  ...(overlapped ? { overlapped } : {}),
  ...(backgrounded ? { backgrounded } : {}),
  ...(beside ? { beside: beside.map((other) => Trajectory.ThreadId.make(other)) } : {}),
});

/** Each row's text; the pinned row of lanes working out of view as `pinned:<lanes>`. */
const texts = (messages: readonly Message.Message[]) =>
  messages.map((entry) => {
    const value = Message.extractText(entry);
    return value.startsWith(`<${LANE_TAG}>`)
      ? `pinned:${[...value.matchAll(/"lane":\{"id":"(\w)"/g)].map((match) => match[1]).join('')}`
      : value;
  });

describe('arrangeLanes', () => {
  // A runs on main; B and C were sent while it ran. Their events interleave in the feed.
  const messages = [
    message('a1', 'user', 'research'),
    message('b1', 'user', '17 x 23'),
    message('a2', 'assistant', 'computing'),
    message('b2', 'assistant', '391'),
    message('c1', 'user', 'translate'),
    message('q1', 'user', 'queued'),
  ];
  const laneOf = new Map([
    [idOf('a1'), 'a'],
    [idOf('a2'), 'a'],
    [idOf('b1'), 'b'],
    [idOf('b2'), 'b'],
    [idOf('c1'), 'c'],
  ]);

  test('a chat whose lanes never overlapped is left as it is', ({ expect }) => {
    const arranged = arrangeLanes({ messages, tail: 1, lanes: [lane('a', 'done', { overlapped: false })], laneOf });
    expect(arranged.messages).to.deep.eq(messages);
    expect(arranged.lanes.size).to.eq(0);
  });

  test('a lane is titled by its request, without what the system wrote before it', ({ expect }) => {
    const note = Message.make({
      sender: { role: 'user' },
      blocks: [{ _tag: 'text', text: 'Mode: supervisor.', disposition: 'synthetic' }],
    });
    const arranged = arrangeLanes({
      messages: [note, ...messages],
      tail: 1,
      lanes: [
        lane('a', 'done'),
        { ...lane('b', 'running'), purpose: '[image.png](echo://SPACE/OBJ…' },
        lane('c', 'waiting'),
      ],
      laneOf: new Map([...laneOf, [note.id, 'a']]),
    });
    const titles = new Set([...arranged.lanes.values()].map(({ title }) => title));
    expect(titles).toContain('research');
    expect(titles).toContain('image.png');
  });

  test('requests that ran at once read as one block each, in the order they were made', ({ expect }) => {
    const arranged = arrangeLanes({
      messages,
      tail: 1,
      lanes: [lane('a', 'running', { backgrounded: true }), lane('b', 'done'), lane('c', 'waiting')],
      laneOf,
    });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', '17 x 23', '391', 'translate', 'queued']);
  });

  test('the newest request takes no gutter; every older one does, main included', ({ expect }) => {
    const lanes = [lane('a', 'running', { backgrounded: true }), lane('b', 'done')];
    const two = arrangeLanes({ messages: messages.slice(0, 4), tail: 0, lanes, laneOf });
    expect(two.lanes.get(idOf('a1'))?.first).to.eq(idOf('a1'));
    expect(two.lanes.has(idOf('a2'))).to.eq(true);
    expect(two.lanes.has(idOf('b1'))).to.eq(false);

    // A third request makes the second an older one, and changes no colour already worn.
    const three = arrangeLanes({ messages, tail: 1, lanes: [...lanes, lane('c', 'running')], laneOf });
    expect(three.lanes.get(idOf('a1'))?.hue).to.eq(two.lanes.get(idOf('a1'))?.hue);
    expect(three.lanes.get(idOf('b1'))?.hue).not.to.eq(three.lanes.get(idOf('a1'))?.hue);
    expect(three.lanes.has(idOf('c1'))).to.eq(false);
  });

  test('requests that ran at different times are separate groups, each with a newest one', ({ expect }) => {
    const later = [message('d1', 'user', 'd'), message('e1', 'user', 'e'), message('d2', 'assistant', 'd done')];
    const arranged = arrangeLanes({
      messages: [...messages.slice(0, 4), ...later],
      tail: 0,
      lanes: [lane('a', 'done'), lane('b', 'done'), lane('d', 'done', { kind: 'turn' }), lane('e', 'done')],
      laneOf: new Map([...laneOf, [idOf('d1'), 'd'], [idOf('d2'), 'd'], [idOf('e1'), 'e']]),
    });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', '17 x 23', '391', 'd', 'd done', 'e']);
    expect([...arranged.lanes.keys()]).to.deep.eq(['a1', 'a2', 'd1', 'd2'].map(idOf));
  });

  test('a request that ended without another row still counts as beside the newer one', ({ expect }) => {
    const rows = [
      message('a1', 'user', 'research'),
      message('a2', 'assistant', 'computing'),
      ...messages.slice(1, 2),
      message('b2', 'assistant', '391'),
    ];
    const arranged = arrangeLanes({
      messages: rows,
      tail: 0,
      lanes: [lane('a', 'failed'), lane('b', 'done', { beside: ['a'] })],
      laneOf,
    });
    expect([...arranged.lanes.keys()]).to.deep.eq(['a1', 'a2'].map(idOf));
  });

  test('a light thread a newer request moved past is its answer, above the newest request', ({ expect }) => {
    const arranged = arrangeLanes({
      messages: [...messages.slice(0, 5), message('b3', 'assistant', 'b answer')],
      tail: 0,
      lanes: [lane('a', 'done'), lane('b', 'done', { backgrounded: true }), lane('c', 'running')],
      laneOf: new Map([...laneOf, [idOf('b3'), 'b']]),
    });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', 'b answer', 'translate']);
    expect(arranged.lanes.get(idOf('b3'))?.first).to.eq(idOf('b3'));
  });

  test('a thread working out of view is one row pinned after the transcript, before the queued tail', ({ expect }) => {
    const arranged = arrangeLanes({
      messages,
      tail: 1,
      lanes: [
        lane('a', 'running'),
        lane('b', 'running', { backgrounded: true, kind: 'fresh' }),
        lane('c', 'waiting', { backgrounded: true, kind: 'fresh' }),
      ],
      laneOf,
    });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', 'pinned:bc', 'queued']);
    expect(arranged.laneCards).to.eq(arranged.messages[2].id);
    // A delegated lane is named as a thread of the chat.
    expect(Message.extractText(arranged.messages[2])).to.include('"owner":"thread"');
  });

  test('a finished thread leaves the pinned rows and shows its answer where it completed', ({ expect }) => {
    const arranged = arrangeLanes({
      messages: [...messages.slice(0, 4), message('b3', 'assistant', 'answer'), message('m2', 'assistant', 'later')],
      tail: 0,
      lanes: [lane('a', 'done'), lane('b', 'done', { backgrounded: true, kind: 'fresh' })],
      laneOf: new Map([...laneOf, [idOf('b3'), 'b'], [idOf('m2'), 'a']]),
    });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', 'answer', 'later']);
    // The answer carries the thread's header and colour.
    expect(arranged.lanes.get(idOf('b3'))?.first).to.eq(idOf('b3'));
  });

  test('turns on main take no colour, so a thread keeps its colour however many turns main runs', ({ expect }) => {
    const threads = [lane('x', 'running', { kind: 'fresh' }), lane('y', 'running', { kind: 'fresh' })];
    const hues = laneHues([lane('a', 'done'), ...threads]);
    expect(hues.has('a')).to.eq(false);
    expect(laneHues([lane('a', 'done'), lane('a2', 'done', { kind: 'turn' }), ...threads])).to.deep.eq(hues);
  });

  test('tool calls that another request interleaved with fold into one run once they are in their block', ({
    expect,
  }) => {
    const call = (name: string, tag: 'toolCall' | 'toolResult', toolCallId: string) =>
      Message.make({
        id: idOf(name),
        sender: { role: tag === 'toolCall' ? 'assistant' : 'tool' },
        blocks: [
          tag === 'toolCall'
            ? { _tag: tag, toolCallId, name: 'eval', input: '{}', providerExecuted: false }
            : { _tag: tag, toolCallId, name: 'eval', result: '1', providerExecuted: false },
        ],
      });
    const feedMessages = [
      message('t1', 'user', 'research'),
      call('t2', 'toolCall', 'x1'),
      message('u1', 'user', 'quick'),
      call('u2', 'toolCall', 'y1'),
      call('t3', 'toolResult', 'x1'),
      call('t4', 'toolCall', 'x2'),
      call('u3', 'toolResult', 'y1'),
    ];
    // The newest call is still in the stream, so the trajectory names no lane for it.
    const streaming = call('u4', 'toolCall', 'y2');
    const recorded = new Map(
      ['t1', 't2', 't3', 't4', 'u1', 'u2', 'u3'].map((name) => [idOf(name), name.startsWith('t') ? 'a' : 'b']),
    );
    const arrange = () => {
      const projection = projectThread({ feedMessages, pendingMessages: [streaming], laneOf: recorded });
      return arrangeLanes({ ...projection, lanes: [lane('a', 'running'), lane('b', 'running')] });
    };
    const arranged = arrange();
    expect(arranged.messages.map((entry) => [entry.id, entry.blocks.length])).to.deep.eq([
      [idOf('t1'), 1],
      [idOf('t2'), 3],
      [idOf('u1'), 1],
      [idOf('u2'), 3],
    ]);
    // An unchanged run keeps its identity, so its panel does not render again.
    expect(arrange().messages[1]).to.eq(arranged.messages[1]);
  });

  test('different agents answering at once are blocks too', ({ expect }) => {
    const arranged = arrangeLanes({ messages, tail: 1, lanes: [lane('a', 'running'), lane('b', 'running')], laneOf });
    expect(texts(arranged.messages)).to.deep.eq(['research', 'computing', '17 x 23', '391', 'translate', 'queued']);
  });

  test('titles a thread from its latest status block, starts with the request, and keeps the last title when done', ({
    expect,
  }) => {
    const statusMessage = (name: string, statusText: string) =>
      Message.make({ id: idOf(name), sender: { role: 'assistant' }, blocks: [{ _tag: 'status', statusText }] });
    const callMessage = (name: string) =>
      Message.make({
        id: idOf(name),
        sender: { role: 'assistant' },
        blocks: [{ _tag: 'toolCall', toolCallId: name, name: 'eval', input: '{}', providerExecuted: false }],
      });

    const mapLanes = new Map([
      [idOf('s_m1'), 'a'],
      [idOf('s_b1'), 'b'],
      [idOf('s_b2'), 'b'],
      [idOf('s_b3'), 'b'],
      [idOf('s_b4'), 'b'],
      [idOf('s_b5'), 'b'],
      [idOf('s_b6'), 'b'],
      [idOf('s_c1'), 'c'],
    ]);
    const arrange = (feedMessages: Message.Message[], lanes: Reducer.Lane[]) => {
      const projection = projectThread({ feedMessages, laneOf: mapLanes });
      return arrangeLanes({ ...projection, lanes });
    };

    const m1 = message('s_m1', 'user', 'Main request');
    const b1 = message(
      's_b1',
      'user',
      'Please write a very long report on ocean currents and thermohaline circulation',
    );
    const c1 = message('s_c1', 'user', 'Translate once ready');
    const purpose = 'Please write a very long report on ocean currents and thermohaline circulation';

    // Before the first status arrives, the title is the opening request.
    const initial = arrange(
      [m1, b1, c1],
      [lane('a', 'running'), lane('b', 'running', { purpose }), lane('c', 'running')],
    );
    expect(initial.lanes.get(idOf('s_b1'))?.title).to.eq(purpose);

    // First status folded into a tool run updates both the thread's title and a lane waiting on it.
    const afterFirst = arrange(
      [m1, b1, statusMessage('s_b2', 'Reading ocean data'), callMessage('s_b3'), c1],
      [
        lane('a', 'waiting', { waitingOn: 'b' }),
        lane('b', 'running', { purpose, backgrounded: true }),
        lane('c', 'running'),
      ],
    );
    expect(afterFirst.lanes.get(idOf('s_m1'))?.waitingOn?.title).to.eq('Reading ocean data');
    const card = afterFirst.messages.at(-1);
    expect(card && Message.extractText(card)).to.include('"title":"Reading ocean data"');

    // Later status replaces earlier ones; blank status is ignored; finished background thread keeps its last status.
    const finished = arrange(
      [
        m1,
        b1,
        statusMessage('s_b2', 'Reading ocean data'),
        callMessage('s_b3'),
        statusMessage('s_b4', 'Drafting the summary'),
        statusMessage('s_b5', '   '),
        message('s_b6', 'assistant', 'Here is the report.'),
        c1,
      ],
      [lane('a', 'done'), lane('b', 'done', { purpose, backgrounded: true }), lane('c', 'running')],
    );
    expect(finished.lanes.get(idOf('s_b6'))?.title).to.eq('Drafting the summary');
  });
});
