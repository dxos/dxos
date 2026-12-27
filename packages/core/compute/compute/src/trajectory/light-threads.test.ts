//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { Obj } from '@dxos/echo';

import * as Reducer from './Reducer.ts';
import * as Trajectory from './Trajectory.ts';

const user: Trajectory.Sender = { role: 'user', name: 'alice' };
const assistant: Trajectory.Sender = { role: 'assistant', name: 'composer' };

const text = (value: string) => [{ _tag: 'text' as const, text: value }];

/**
 * An event written in `thread` (absent: main). An opener starts a thread of its own, as `Feed.fork` makes it the base
 * of a new branch; the branch takes the opener's id so a test can name the thread by its opener.
 */
const event = (
  payload: Trajectory.Payload,
  sender: Trajectory.Sender = assistant,
  thread?: string,
): Trajectory.Event => {
  if (payload._tag === 'turnBegin' || payload._tag === 'threadOpen') {
    const id = Obj.ID.random();
    return Trajectory.make({ id, payload, sender, thread: Trajectory.ThreadId.make(id) });
  }
  return Trajectory.make({
    payload,
    sender,
    thread: thread === undefined ? undefined : Trajectory.ThreadId.make(thread),
  });
};

/** The thread an opener started: its branch, which takes the opener's id here. */
const threadId = (opener: Trajectory.Event): Trajectory.ThreadId => Trajectory.ThreadId.make(opener.id);

const message = (value: string, sender: Trajectory.Sender = assistant, thread?: string) =>
  event({ _tag: 'message', blocks: text(value) }, sender, thread);

const texts = (entries: readonly Reducer.PromptEntry[]) =>
  entries.flatMap((entry) => entry.blocks.map((block) => (block._tag === 'text' ? block.text : block._tag)));

/**
 * Turn A on main is mid tool call when prompt B arrives and opens light thread L, which runs a turn of its own.
 */
const parallel = () => {
  const promptA = message('Write a poem about the sea.', user);
  const turnA = event({ _tag: 'turnBegin', from: { event: promptA.id } });
  const consumeA = event({ _tag: 'promptConsume', message: promptA.id }, assistant, turnA.id);
  const callA = event(
    {
      _tag: 'message',
      blocks: [{ _tag: 'toolCall', toolCallId: 'c1', name: 'search', input: '{"q":"sea"}', providerExecuted: false }],
    },
    assistant,
    turnA.id,
  );
  const promptB = message('What is 17 times 23?', user);
  const light = event({
    _tag: 'threadOpen',
    mode: 'light',
    from: { event: promptB.id },
    purpose: 'What is 17 times 23?',
    siblings: [threadId(turnA)],
  });
  const turnB = event({ _tag: 'turnBegin', from: { thread: Trajectory.ThreadId.make(light.id), event: light.id } });
  const consumeB = event({ _tag: 'promptConsume', message: promptB.id }, assistant, turnB.id);
  const answerB = message('391.', assistant, turnB.id);
  const endB = event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turnB.id);
  const mergeB = event({ _tag: 'threadMerge', mode: 'raw' }, assistant, light.id);
  const resultA = event(
    {
      _tag: 'message',
      blocks: [{ _tag: 'toolResult', toolCallId: 'c1', name: 'search', result: 'waves', providerExecuted: false }],
    },
    { role: 'tool' },
    turnA.id,
  );
  const poemA = message('The sea is wide.', assistant, turnA.id);
  const endA = event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turnA.id);
  return {
    promptA,
    turnA,
    light,
    turnB,
    head: [promptA, turnA, consumeA, callA, promptB, light, turnB, consumeB],
    tail: [answerB, endB, mergeB, resultA, poemA, endA],
  };
};

describe('light threads', () => {
  test('a light thread starts with main, a snapshot of its siblings, the separator and its prompt', ({ expect }) => {
    const { head, light, turnB, turnA } = parallel();
    const { state } = Reducer.run(Reducer.prompt, head);
    const prompt = Reducer.promptFor(state, threadId(turnB));
    expect(prompt.map((entry) => entry.role)).to.deep.eq(['event', 'user']);
    const [snapshot, request] = texts(prompt);
    expect(snapshot).to.include(`<thread id="${turnA.id}"`);
    expect(snapshot).to.include('alice: Write a poem about the sea.');
    expect(snapshot).to.include('[calls search({"q":"sea"})]');
    expect(snapshot).to.include(`You are thread ${light.id}.`);
    expect(snapshot).to.include('thread_wait');
    expect(request).to.eq('What is 17 times 23?');
    expect(prompt[0].ephemeral).to.eq(true);
  });

  test('the running turn does not see the light thread', ({ expect }) => {
    const { head, turnA } = parallel();
    const { state } = Reducer.run(Reducer.prompt, head);
    expect(texts(Reducer.promptFor(state, threadId(turnA)))).to.deep.eq(['Write a poem about the sea.', 'toolCall']);
  });

  test('merging drops the snapshot and keeps the closure in merge order', ({ expect }) => {
    const { head, tail, turnA } = parallel();
    const { state } = Reducer.run(Reducer.prompt, [...head, ...tail]);
    expect(texts(state.entries)).to.deep.eq([
      'What is 17 times 23?',
      '391.',
      'Write a poem about the sea.',
      'toolCall',
      'toolResult',
      'The sea is wide.',
    ]);
    // Turn A merged after the light thread it never saw.
    expect(Object.keys(state.stale)).to.deep.eq([turnA.id]);
    expect(state.threads).to.deep.eq({});
  });

  test('a light thread without siblings is a plain fork', ({ expect }) => {
    const prompt = message('hello', user);
    const light = event({ _tag: 'threadOpen', mode: 'light', from: { event: prompt.id }, siblings: [] });
    const { state } = Reducer.run(Reducer.prompt, [prompt, light]);
    expect(Reducer.promptFor(state, threadId(light))).to.deep.eq([]);
  });

  test('a long sibling keeps its request and its latest entries', ({ expect }) => {
    const prompt = message('count', user);
    const turn = event({ _tag: 'turnBegin', from: { event: prompt.id } });
    const steps = Array.from({ length: 30 }, (_, index) => message(`step ${index}`, assistant, turn.id));
    const light = event({
      _tag: 'threadOpen',
      mode: 'light',
      from: { event: steps[29].id },
      siblings: [threadId(turn)],
    });
    const { state } = Reducer.run(Reducer.prompt, [
      prompt,
      turn,
      event({ _tag: 'promptConsume', message: prompt.id }, assistant, turn.id),
      ...steps,
      light,
    ]);
    const [snapshot] = texts(Reducer.promptFor(state, threadId(light)));
    expect(snapshot).to.include('alice: count');
    expect(snapshot).to.include('earlier entries left out');
    expect(snapshot).to.include('step 29');
    expect(snapshot).not.to.include('step 3\n');
  });

  test('the thread view groups items into lanes and marks overlap, waits and ends', ({ expect }) => {
    const { head, tail, turnA, light, turnB } = parallel();
    const wait = event({ _tag: 'threadWait', on: threadId(turnA) }, assistant, turnB.id);
    const running = Reducer.run(Reducer.thread, [...head, wait]).state;
    expect(
      running.lanes.map(({ id, kind, status, overlapped, backgrounded }) => ({
        id,
        kind,
        status,
        overlapped,
        backgrounded,
      })),
    ).to.deep.eq([
      // The newer lane of the same owner sent the first one to the background.
      { id: turnA.id, kind: 'turn', status: 'running', overlapped: true, backgrounded: true },
      { id: light.id, kind: 'light', status: 'waiting', overlapped: true, backgrounded: undefined },
    ]);
    expect(running.lanes[1].waitingOn).to.eq(turnA.id);
    expect(running.items.map((item) => item.lane)).to.deep.eq([turnA.id, turnA.id, light.id]);

    const done = Reducer.run(Reducer.thread, tail, Reducer.run(Reducer.thread, [...head, wait])).state;
    expect(done.lanes.map((lane) => lane.status)).to.deep.eq(['done', 'done']);
    expect(
      done.items
        .filter((item) => item.lane === light.id)
        .flatMap((item) => item.blocks.map((block) => (block._tag === 'text' ? block.text : block._tag))),
    ).to.deep.eq(['What is 17 times 23?', '391.']);
  });

  test("another owner's lane does not send a lane to the background", ({ expect }) => {
    const prompt = message('plan it', user);
    const turn = event({ _tag: 'turnBegin', from: { event: prompt.id } });
    const other = event(
      { _tag: 'threadOpen', mode: 'light', from: { event: turn.id }, siblings: [threadId(turn)] },
      { role: 'assistant', name: 'claude' },
    );
    const { state } = Reducer.run(Reducer.thread, [prompt, turn, other]);
    expect(state.lanes.map((lane) => [lane.overlapped, lane.backgrounded])).to.deep.eq([
      [true, undefined],
      [true, undefined],
    ]);
    expect(state.lanes.map((lane) => lane.beside)).to.deep.eq([undefined, [turn.id]]);
  });

  test('a turn that never overlapped is a lane without overlap', ({ expect }) => {
    const prompt = message('hi', user);
    const turn = event({ _tag: 'turnBegin', from: { event: prompt.id } });
    const { state } = Reducer.run(Reducer.thread, [
      prompt,
      turn,
      event({ _tag: 'promptConsume', message: prompt.id }, assistant, turn.id),
      message('hello', assistant, turn.id),
      event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id),
    ]);
    expect(state.lanes).to.have.length(1);
    expect(state.lanes[0].overlapped).to.eq(undefined);
  });

  test('checkpoints round-trip through the codecs', ({ expect }) => {
    const { head } = parallel();
    const prompt = Reducer.run(Reducer.prompt, head).state;
    const thread = Reducer.run(Reducer.thread, head).state;
    const decodedPrompt = Schema.decodeUnknownSync(Reducer.prompt.schema)(
      Schema.encodeSync(Reducer.prompt.schema)(prompt),
    );
    const decodedThread = Schema.decodeUnknownSync(Reducer.thread.schema)(
      Schema.encodeSync(Reducer.thread.schema)(thread),
    );
    expect(texts(Reducer.promptFor(decodedPrompt, threadId(head[6])))).to.deep.eq(
      texts(Reducer.promptFor(prompt, threadId(head[6]))),
    );
    expect(decodedThread.lanes).to.deep.eq(thread.lanes);
  });
});

/**
 * Turn A on main delegates a task to subagent S, a fresh thread on main whose task is queued in it; S runs one turn
 * and merges its final answer into main as a summary.
 */
const delegation = () => {
  const prompt = message('Compare the three libraries.', user);
  const turnA = event({ _tag: 'turnBegin', from: { event: prompt.id } });
  const consumeA = event({ _tag: 'promptConsume', message: prompt.id }, assistant, turnA.id);
  const contextA = message('I will ask a subagent about the first one.', assistant, turnA.id);
  const subagent = event(
    { _tag: 'threadOpen', mode: 'fresh', purpose: 'Research effect' },
    { role: 'assistant', name: 'subagent' },
  );
  const task = message('Research effect.', { role: 'user', name: 'task' }, subagent.id);
  const turnS = event({ _tag: 'turnBegin', from: { thread: Trajectory.ThreadId.make(subagent.id), event: task.id } });
  const consumeS = event({ _tag: 'promptConsume', message: task.id }, assistant, turnS.id);
  const workS = message('Reading the docs.', assistant, turnS.id);
  const answerS = message('Effect is a typed effect system.', assistant, turnS.id);
  const endS = event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turnS.id);
  const merge = event(
    {
      _tag: 'threadMerge',
      mode: 'summary',
      summary: text('Subagent "Research effect" finished: Effect is a typed effect system.'),
    },
    assistant,
    subagent.id,
  );
  return {
    turnA,
    turnS,
    subagent,
    running: [prompt, turnA, consumeA, contextA, subagent, task, turnS, consumeS, workS],
    rest: [answerS, endS, merge],
  };
};

describe('delegated subagents', () => {
  test('a subagent sees only its task, and only its summary joins main', ({ expect }) => {
    const { running, rest, turnS, subagent } = delegation();
    const during = Reducer.run(Reducer.prompt, running).state;
    expect(texts(Reducer.promptFor(during, threadId(turnS)))).to.deep.eq(['Research effect.', 'Reading the docs.']);

    const after = Reducer.run(Reducer.prompt, rest, Reducer.run(Reducer.prompt, running)).state;
    expect(texts(after.entries)).to.deep.eq(['Subagent "Research effect" finished: Effect is a typed effect system.']);
    expect(after.threads[threadId(subagent)]).to.eq(undefined);
  });

  test('a subagent is a lane of its own that starts in the background', ({ expect }) => {
    const { running, rest, turnA, subagent } = delegation();
    const during = Reducer.run(Reducer.thread, running).state;
    expect(
      during.lanes.map(({ id, kind, status, overlapped, backgrounded }) => ({
        id,
        kind,
        status,
        overlapped,
        backgrounded,
      })),
    ).to.deep.eq([
      // Another owner's lane leaves the delegating turn in view.
      { id: turnA.id, kind: 'turn', status: 'running', overlapped: true, backgrounded: undefined },
      { id: subagent.id, kind: 'fresh', status: 'running', overlapped: true, backgrounded: true },
    ]);
    expect(during.items.filter((item) => item.lane === subagent.id).map((item) => item.status)).to.deep.eq([
      'consumed',
      'sent',
    ]);

    const done = Reducer.run(Reducer.thread, rest, Reducer.run(Reducer.thread, running)).state;
    expect(done.lanes[1].status).to.eq('done');
  });

  /** Lanes that each wait for the one `waits` names, in that order. */
  const waiting = (waits: Record<string, string>) => {
    const lanes = new Map(
      Object.keys(waits).map((name) => [name, event({ _tag: 'threadOpen', mode: 'light', purpose: name })]),
    );
    const idOf = (name: string) => {
      const opener = lanes.get(name);
      return opener === undefined ? Trajectory.ThreadId.make(name) : threadId(opener);
    };
    const events = Object.entries(waits).map(([name, on]) =>
      event({ _tag: 'threadWait', on: idOf(on) }, assistant, idOf(name)),
    );
    const view = (order: readonly Trajectory.Event[]) =>
      Reducer.run(Reducer.thread, [...lanes.values(), ...order]).state;
    return { events, view, idOf };
  };

  test('a circle of waits is found from each lane in it, and from no other', ({ expect }) => {
    const { events, view, idOf } = waiting({ a: 'b', b: 'c', c: 'a', outside: 'a', free: 'gone' });
    const cycle = (name: string) => Reducer.waitCycle(view(events), idOf(name)).map(({ purpose }) => purpose);
    expect(cycle('a')).toEqual(['a', 'b', 'c']);
    expect(cycle('b')).toEqual(['b', 'c', 'a']);
    expect(cycle('outside')).toEqual([]);
    expect(cycle('free')).toEqual([]);
    // It is no circle any more once one lane goes on.
    const resumed = view([...events, message('Going on.', assistant, idOf('b'))]);
    expect(Reducer.waitCycle(resumed, idOf('a'))).toEqual([]);
  });

  test('every reader names the same lane of a circle to give way, however the events reached it', ({ expect }) => {
    const { events, view, idOf } = waiting({ a: 'b', b: 'c', c: 'a' });
    const latest = events.toSorted((left, right) => (left.id < right.id ? -1 : 1)).at(-1);
    const named = [events, events.toReversed()].flatMap((order) =>
      ['a', 'b', 'c'].map((name) => Reducer.givesWay(Reducer.waitCycle(view(order), idOf(name)))),
    );
    expect(new Set(named)).toEqual(new Set([latest && Trajectory.threadOf(latest)]));
  });

  test('a lane that takes up a request another one has is its twin', ({ expect }) => {
    const { head, promptA, light, turnB, turnA } = parallel();
    const again = event({ _tag: 'promptConsume', message: promptA.id }, assistant, turnB.id);
    const { state } = Reducer.run(Reducer.thread, [...head, again]);
    expect(state.lanes.find(({ id }) => id === threadId(light))?.twinOf).toBe(threadId(turnA));
  });
});
