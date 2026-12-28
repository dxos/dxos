//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import { DXN, Feed, Obj, Ref } from '@dxos/echo';
import { FeedProtocol } from '@dxos/protocols';

import * as Reducer from './Reducer.ts';
import * as Trajectory from './Trajectory.ts';

const user: Trajectory.Sender = { role: 'user', name: 'alice' };
const assistant: Trajectory.Sender = { role: 'assistant' };
const system: Trajectory.Sender = { role: 'event', name: 'alarm' };
const model = DXN.make('com.anthropic.model.claude-sonnet-5.default');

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

/** Stamps the block a store would name on reading the event back. */
const written = (event: Trajectory.Event, sequence: number): Trajectory.Event => {
  Obj.update(event, (event) => {
    Obj.getMeta(event).keys.push({
      source: FeedProtocol.KEY_FEED_BLOCK,
      id: FeedProtocol.formatBlockId('writer', sequence),
    });
  });
  return event;
};

const texts = (entries: readonly Reducer.PromptEntry[]) =>
  entries.flatMap((entry) => entry.blocks.map((block) => (block._tag === 'text' ? block.text : block._tag)));

describe('Reducer', () => {
  describe('session', () => {
    test('queue holds user messages until consumed or cancelled', ({ expect }) => {
      const first = message('one', user);
      const second = message('two', user);
      const reply = message('reply');
      const { state } = Reducer.run(Reducer.session, [
        first,
        second,
        reply,
        event({ _tag: 'promptConsume', message: first.id }),
      ]);
      expect(state.queue).to.deep.eq([second.id]);

      const cancelled = Reducer.run(Reducer.session, [event({ _tag: 'promptCancel', message: second.id })], {
        state,
        count: 4,
      });
      expect(cancelled.state.queue).to.deep.eq([]);
    });

    test('alarms, bindings, background tools, threads, turn and model', ({ expect }) => {
      const set = event({ _tag: 'alarmSet', wakeAt: 10, message: 'ping' });
      const fired = event({ _tag: 'alarmSet', wakeAt: 20 });
      const feed = Ref.make(Feed.make());
      const open = event({ _tag: 'threadOpen', mode: 'fresh' });
      const turn = event({ _tag: 'turnBegin', model });
      const { state } = Reducer.run(Reducer.session, [
        set,
        fired,
        event({ _tag: 'alarmFire', alarm: fired.id }),
        event({ _tag: 'contextBind', skills: [], objects: [feed, feed] }),
        event({ _tag: 'toolBackground', toolCallId: 't1', pid: 'p1' }),
        event({ _tag: 'toolBackground', toolCallId: 't2' }),
        event({
          _tag: 'toolDeliver',
          toolCallId: 't1',
          result: { _tag: 'toolResult', toolCallId: 't1', name: 'x', providerExecuted: false },
        }),
        open,
        event({ _tag: 'threadClose', status: 'completed' }, assistant, open.id),
        turn,
      ]);
      expect(state.alarms).to.deep.eq([{ id: set.id, wakeAt: 10, message: 'ping' }]);
      expect(state.objects).to.have.length(1);
      expect(state.background).to.deep.eq([{ toolCallId: 't2', pid: undefined }]);
      expect(state.threads).to.deep.eq([{ id: open.id, mode: 'fresh', status: 'completed' }]);
      expect(state.turns).to.deep.eq([turn.id]);
      expect(state.model).to.eq(model);

      const ended = Reducer.run(
        Reducer.session,
        [
          event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id),
          event({ _tag: 'contextUnbind', skills: [], objects: [feed] }),
        ],
        { state, count: 10 },
      );
      expect(ended.state.turns).to.deep.eq([]);
      expect(ended.state.objects).to.have.length(0);
    });

    test('the first consume in feed order claims a message; later ones are rejected', ({ expect }) => {
      const question = message('question', user);
      const first = event({ _tag: 'turnBegin', model, from: { event: question.id } });
      const second = event({ _tag: 'turnBegin', model, from: { event: question.id } });
      const won = event({ _tag: 'promptConsume', message: question.id }, assistant, first.id);
      const lost = event({ _tag: 'promptConsume', message: question.id }, assistant, second.id);
      const events = [question, first, second, won, lost];

      const session = Reducer.run(Reducer.session, events).state;
      expect(session.queue).to.deep.eq([]);
      expect(session.rejected).to.deep.eq([lost.id]);

      const thread = Reducer.run(Reducer.thread, events).state;
      expect(thread.items.map((item) => item.thread)).to.deep.eq([first.id]);

      const prompt = Reducer.run(Reducer.prompt, events).state;
      expect(texts(Reducer.promptFor(prompt, threadId(first)))).to.deep.eq(['question']);
      expect(texts(Reducer.promptFor(prompt, threadId(second)))).to.deep.eq([]);
    });
  });

  describe('thread', () => {
    test('renders every message with its queue status', ({ expect }) => {
      const first = message('one', user);
      const second = message('two', user);
      const { state } = Reducer.run(Reducer.thread, [
        first,
        second,
        event({ _tag: 'promptConsume', message: first.id }),
        event({ _tag: 'promptCancel', message: second.id }),
        message('reply'),
        event({ _tag: 'alarmSet', wakeAt: 1 }),
      ]);
      expect(state.items.map((item) => item.status)).to.deep.eq(['cancelled', 'consumed', 'sent']);
    });

    test('a consumed message moves to where the model sees it and joins the turn', ({ expect }) => {
      const typed = message('typed mid-turn', user);
      const turn = event({ _tag: 'turnBegin', model });
      const { state } = Reducer.run(Reducer.thread, [
        message('call'),
        typed,
        message('result'),
        turn,
        event({ _tag: 'promptConsume', message: typed.id }, assistant, turn.id),
      ]);
      expect(state.items.at(-1)?.thread).to.eq(turn.id);
      expect(
        state.items.map(
          (item) =>
            `${item.status}:${item.blocks.map((block) => (block._tag === 'text' ? block.text : block._tag)).join(' ')}`,
        ),
      ).to.deep.eq(['sent:call', 'sent:result', 'consumed:typed mid-turn']);
    });
    test('a resolution settles the request block it names, leaving the message itself as written', ({ expect }) => {
      const ask = event({
        _tag: 'message',
        blocks: [{ _tag: 'request', requestId: 'r1', title: 'Write note.txt', options: [] }],
      });
      const { state } = Reducer.run(Reducer.thread, [
        ask,
        event({ _tag: 'requestResolve', message: ask.id, requestId: 'r1', resolution: { outcome: 'cancelled' } }),
      ]);
      const [block] = state.items[0].blocks;
      expect(block._tag === 'request' && block.resolution).to.deep.eq({ outcome: 'cancelled' });
      expect(ask.payload._tag === 'message' && ask.payload.blocks[0]).to.not.have.property('resolution');
    });

    test('a message keeps the feed block it was read from, through its consumption and a checkpoint', ({ expect }) => {
      const typed = written(message('question', user), 1);
      const reply = written(message('reply'), 2);
      const { state } = Reducer.run(Reducer.thread, [
        typed,
        event({ _tag: 'promptConsume', message: typed.id }),
        reply,
        message('not echoed yet'),
      ]);
      const blocks = ['1@writer', '2@writer', undefined];
      expect(state.items.map((item) => item.block)).to.deep.eq(blocks);

      const stored = Schema.encodeSync(Reducer.thread.schema)(state);
      const restored = Schema.decodeSync(Reducer.thread.schema)(stored);
      expect(restored.items.map((item) => item.block)).to.deep.eq(blocks);
    });
  });

  describe('prompt', () => {
    test('a user message enters the prompt where it is consumed', ({ expect }) => {
      const prompt = message('question', user);
      const { state } = Reducer.run(Reducer.prompt, [
        message('earlier'),
        prompt,
        message('wake up', system),
        event({ _tag: 'promptConsume', message: prompt.id }),
      ]);
      expect(texts(state.entries)).to.deep.eq(['earlier', 'wake up', 'question']);
      expect(state.held).to.deep.eq({});
    });

    test('a raw merge splices the thread, a summary merge appends its summary', ({ expect }) => {
      const turn = event({ _tag: 'threadOpen', mode: 'fork' });
      const subagent = event({ _tag: 'threadOpen', mode: 'fresh' });
      const { state } = Reducer.run(Reducer.prompt, [
        turn,
        subagent,
        message('turn reply', assistant, turn.id),
        message('subagent work', assistant, subagent.id),
        message('meanwhile', system),
        event({ _tag: 'threadMerge', mode: 'raw' }, assistant, turn.id),
        event({ _tag: 'threadMerge', mode: 'summary', summary: text('subagent summary') }, assistant, subagent.id),
      ]);
      expect(texts(state.entries)).to.deep.eq(['meanwhile', 'turn reply', 'subagent summary']);
      expect(state.threads).to.deep.eq({});
    });

    test('a turn reaches the main prompt as one block at its turnEnd', ({ expect }) => {
      const question = message('question', user);
      const first = event({ _tag: 'turnBegin', model, from: { event: question.id } });
      const second = event({ _tag: 'turnBegin', model, from: { event: question.id } });
      const steps = [
        question,
        first,
        second,
        event({ _tag: 'promptConsume', message: question.id }, assistant, first.id),
        message('first: call', assistant, first.id),
        message('second: call', assistant, second.id),
        message('first: answer', assistant, first.id),
      ];
      const during = Reducer.run(Reducer.prompt, steps);
      expect(texts(during.state.entries)).to.deep.eq([]);
      expect(texts(Reducer.promptFor(during.state, threadId(first)))).to.deep.eq([
        'question',
        'first: call',
        'first: answer',
      ]);
      expect(texts(Reducer.promptFor(during.state, threadId(second)))).to.deep.eq(['second: call']);

      const { state } = Reducer.run(
        Reducer.prompt,
        [
          event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, first.id),
          event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, second.id),
        ],
        during,
      );
      expect(texts(state.entries)).to.deep.eq(['question', 'first: call', 'first: answer', 'second: call']);
      expect(state.threads).to.deep.eq({});
      // The second turn merged after a block it never saw.
      expect(Object.keys(state.stale)).to.deep.eq([second.id]);
      expect(state.stale[threadId(second)]).to.include.members([question.id, steps[4].id, steps[6].id]);
    });

    test('a turn sees only what was in the feed at its from.event, however late the rest syncs', ({ expect }) => {
      const question = message('question', user);
      const consume = event({ _tag: 'promptConsume', message: question.id });
      // Another writer's message, confirmed between what the turn saw and its turnBegin.
      const concurrent = message('concurrent', system);
      const turn = event({ _tag: 'turnBegin', model, from: { event: consume.id } });
      const during = Reducer.run(Reducer.prompt, [
        question,
        consume,
        concurrent,
        turn,
        message('answer', assistant, turn.id),
      ]);
      expect(texts(during.state.entries)).to.deep.eq(['question', 'concurrent']);
      expect(texts(Reducer.promptFor(during.state, threadId(turn)))).to.deep.eq(['question', 'answer']);

      const { state } = Reducer.run(
        Reducer.prompt,
        [event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id)],
        during,
      );
      expect(texts(state.entries)).to.deep.eq(['question', 'concurrent', 'answer']);
      expect(state.stale).to.deep.eq({ [turn.id]: [concurrent.id] });
    });

    test('a turn that saw everything merges clean', ({ expect }) => {
      const question = message('question', user);
      const consume = event({ _tag: 'promptConsume', message: question.id });
      const turn = event({ _tag: 'turnBegin', model, from: { event: consume.id } });
      const { state } = Reducer.run(Reducer.prompt, [
        question,
        consume,
        turn,
        message('answer', assistant, turn.id),
        event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id),
      ]);
      expect(texts(state.entries)).to.deep.eq(['question', 'answer']);
      expect(state.stale).to.deep.eq({});
    });

    test('a fork does not see what its parent gains after it opens', ({ expect }) => {
      const before = message('before');
      const fork = event({ _tag: 'threadOpen', mode: 'fork', from: { event: before.id } });
      const { state } = Reducer.run(Reducer.prompt, [
        before,
        fork,
        message('after'),
        message('forked', assistant, fork.id),
      ]);
      expect(texts(Reducer.promptFor(state, threadId(fork)))).to.deep.eq(['before', 'forked']);
    });

    test('a thread merged while a turn inside it runs stays frozen until the turn ends', ({ expect }) => {
      const fork = event({ _tag: 'threadOpen', mode: 'fork' });
      const brief = message('brief', system, fork.id);
      const turn = event(
        { _tag: 'turnBegin', model, from: { thread: Trajectory.ThreadId.make(fork.id), event: brief.id } },
        assistant,
        fork.id,
      );
      const during = Reducer.run(Reducer.prompt, [
        message('main'),
        fork,
        brief,
        turn,
        event({ _tag: 'threadMerge', mode: 'summary', summary: text('fork summary') }, assistant, fork.id),
      ]);
      expect(texts(Reducer.promptFor(during.state, threadId(turn)))).to.deep.eq(['main', 'brief']);
      expect(during.state.threads[threadId(fork)]?.closed).to.eq(true);

      const { state } = Reducer.run(
        Reducer.prompt,
        [message('work', assistant, turn.id), event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id)],
        during,
      );
      // The turn's parent had already ended, so its block lands in main; the frozen parent goes with it.
      expect(texts(state.entries)).to.deep.eq(['main', 'fork summary', 'work']);
      expect(state.threads).to.deep.eq({});
    });

    test('a turn inside a thread merges into that thread, not main', ({ expect }) => {
      const subagent = event({ _tag: 'threadOpen', mode: 'fresh' });
      const brief = message('brief', system, subagent.id);
      const turn = event(
        { _tag: 'turnBegin', model, from: { thread: Trajectory.ThreadId.make(subagent.id), event: brief.id } },
        assistant,
        subagent.id,
      );
      const { state } = Reducer.run(Reducer.prompt, [
        message('main'),
        subagent,
        brief,
        turn,
        message('work', assistant, turn.id),
        event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, turn.id),
      ]);
      expect(texts(state.entries)).to.deep.eq(['main']);
      expect(texts(Reducer.promptFor(state, threadId(subagent)))).to.deep.eq(['brief', 'work']);
    });

    test('rewind drops the main prompt and thread from its event on, and a fork records its origin', ({ expect }) => {
      const kept = message('kept');
      const dropped = message('dropped');
      const origin = { feed: Ref.make(Feed.make()), event: kept.id };
      const events = [
        event({ _tag: 'fork', from: origin }),
        kept,
        dropped,
        message('also dropped'),
        event({ _tag: 'rewind', from: dropped.id }),
        message('after'),
      ];
      const prompt = Reducer.run(Reducer.prompt, events).state;
      expect(texts(prompt.entries)).to.deep.eq(['kept', 'after']);
      expect(prompt.origin?.event).to.eq(kept.id);

      const thread = Reducer.run(Reducer.thread, events).state;
      expect(
        thread.items
          .filter((item) => item.status !== 'rewound')
          .flatMap((item) => item.blocks.map((block) => (block._tag === 'text' ? block.text : ''))),
      ).to.deep.eq(['kept', 'after']);
      expect(thread.items.filter((item) => item.status === 'rewound')).to.have.length(2);
    });

    test('compact replaces its range with the summary', ({ expect }) => {
      const first = message('one');
      const second = message('two');
      const { state } = Reducer.run(Reducer.prompt, [
        first,
        second,
        message('three'),
        event({ _tag: 'compact', from: first.id, to: second.id, summary: text('one and two') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['one and two', 'three']);
    });

    test('a compact starting at a queued message leaves the prompt unchanged', ({ expect }) => {
      const queued = message('queued', user);
      const reply = message('reply');
      const { state } = Reducer.run(Reducer.prompt, [
        message('earlier'),
        queued,
        reply,
        event({ _tag: 'compact', from: queued.id, to: reply.id, summary: text('summary') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['earlier', 'reply']);
    });

    test('of two compacts that only overlap the first stands, since neither read all the other covers', ({
      expect,
    }) => {
      const first = message('one');
      const second = message('two');
      const third = message('three');
      const { state } = Reducer.run(Reducer.prompt, [
        message('zero'),
        first,
        second,
        third,
        message('four'),
        event({ _tag: 'compact', from: first.id, to: second.id, summary: text('one and two') }),
        event({ _tag: 'compact', from: second.id, to: third.id, summary: text('two and three') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['zero', 'one and two', 'three', 'four']);
    });

    test('a compact may name an earlier summary as its end, also one that another has replaced', ({ expect }) => {
      const events = ['one', 'two', 'three', 'four'].map((value) => message(value));
      const compact = (from: { id: Trajectory.EventId }, to: { id: Trajectory.EventId }, summary: string) =>
        event({ _tag: 'compact', from: from.id, to: to.id, summary: text(summary) });
      const early = compact(events[0], events[1], 'one and two');
      const wider = compact(early, events[2], 'one to three');
      const widest = compact(early, events[3], 'one to four');
      const { state } = Reducer.run(Reducer.prompt, [...events, early, wider, widest]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['one to four']);
    });

    test('a thread keeps a summary of the part it saw where a wider one stands in main', ({ expect }) => {
      const events = ['one', 'two', 'three', 'four'].map((value) => message(value));
      const fork = event({ _tag: 'threadOpen', mode: 'fork', from: { event: events[1].id } }, user);
      const { state } = Reducer.run(Reducer.prompt, [
        ...events,
        fork,
        event({ _tag: 'compact', from: events[0].id, to: events[3].id, summary: text('one to four') }),
        event({ _tag: 'compact', from: events[0].id, to: events[1].id, summary: text('one and two') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['one to four']);
      expect(texts(Reducer.promptFor(state, threadId(fork)))).to.deep.eq(['one and two']);
    });

    test('a compact naming an event outside the prompt leaves it unchanged', ({ expect }) => {
      const alarm = event({ _tag: 'alarmSet', wakeAt: 1 });
      const later = message('later');
      const { state } = Reducer.run(Reducer.prompt, [
        message('earlier'),
        alarm,
        later,
        event({ _tag: 'compact', from: alarm.id, to: later.id, summary: text('summary') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['earlier', 'later']);
    });

    test('a reversed compact range leaves the prompt unchanged', ({ expect }) => {
      const first = message('one');
      const second = message('two');
      const third = message('three');
      const { state } = Reducer.run(Reducer.prompt, [
        first,
        second,
        third,
        event({ _tag: 'compact', from: third.id, to: first.id, summary: text('reversed') }),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['one', 'two', 'three']);
    });

    test('a compact that covers less than an earlier one leaves the wider summary in place', ({ expect }) => {
      const events = ['one', 'two', 'three', 'four'].map((value) => message(value));
      const compact = (to: number, summary: string) =>
        event({ _tag: 'compact', from: events[0].id, to: events[to].id, summary: text(summary) });
      const [narrow, wide] = [compact(1, 'one and two'), compact(2, 'one to three')];
      for (const order of [
        [narrow, wide],
        [wide, narrow],
      ]) {
        const { state } = Reducer.run(Reducer.prompt, [...events, ...order]);
        expect(texts(Reducer.promptFor(state))).to.deep.eq(['one to three', 'four']);
      }
    });

    test('a compact written in a turn holds for every thread that has its range, and for main once it merges', ({
      expect,
    }) => {
      const first = message('one');
      const second = message('two');
      const early = event({ _tag: 'threadOpen', mode: 'fork', from: { event: first.id } }, user);
      const turn = event({ _tag: 'turnBegin', model, from: { event: second.id } });
      const steps = ['step 1', 'step 2', 'step 3'].map((value) => message(value, assistant, threadId(turn)));
      const beside = event({ _tag: 'turnBegin', model, from: { event: second.id } });
      const written = [
        event({ _tag: 'compact', from: first.id, to: second.id, summary: text('history') }, assistant, threadId(turn)),
        event(
          { _tag: 'compact', from: steps[0].id, to: steps[1].id, summary: text('steps') },
          assistant,
          threadId(turn),
        ),
      ];
      const open = Reducer.run(Reducer.prompt, [first, second, early, turn, beside, ...steps, ...written]);
      const seen = (state: Reducer.PromptState, thread?: Trajectory.ThreadId) =>
        texts(Reducer.promptFor(state, thread));
      expect(seen(open.state, threadId(turn))).to.deep.eq(['history', 'steps', 'step 3']);
      expect(seen(open.state, threadId(beside))).to.deep.eq(['history']);
      // The fork saw only the first message, so a summary of both would tell it what it never knew.
      expect(seen(open.state, threadId(early))).to.deep.eq(['one']);
      expect(seen(open.state)).to.deep.eq(['history']);

      // Another thread joins main first, so its work stands between the history and the turn's own.
      const merged = Reducer.run(
        Reducer.prompt,
        [
          message('beside', assistant, threadId(beside)),
          event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, threadId(beside)),
          event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, threadId(turn)),
        ],
        open,
      );
      expect(seen(merged.state)).to.deep.eq(['history', 'beside', 'steps', 'step 3']);
    });

    test('a rewind into a compacted range gives the messages before it back', ({ expect }) => {
      const [first, second, third] = ['one', 'two', 'three'].map((value) => message(value));
      const { state } = Reducer.run(Reducer.prompt, [
        first,
        second,
        third,
        event({ _tag: 'compact', from: first.id, to: second.id, summary: text('one and two') }),
        event({ _tag: 'rewind', from: second.id }, user),
      ]);
      expect(texts(Reducer.promptFor(state))).to.deep.eq(['one']);
    });

    test('the reader sees every message and where the conversation was summarized', ({ expect }) => {
      const first = message('one');
      const second = message('two');
      const { state } = Reducer.run(Reducer.thread, [
        first,
        second,
        event({
          _tag: 'compact',
          from: first.id,
          to: second.id,
          summary: [{ _tag: 'summary', content: 'one and two' }],
        }),
      ]);
      expect(state.items.map((item) => item.blocks)).to.deep.eq([
        text('one'),
        text('two'),
        [{ _tag: 'summary', content: 'one and two' }],
      ]);
    });
  });

  describe('properties', () => {
    // Deterministic PRNG so a failing sequence reproduces.
    const random = (seed: number) => () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };

    const sequence = (seed: number, length: number): Trajectory.Event[] => {
      const next = random(seed);
      const pick = <T>(items: readonly T[]): T | undefined => items[Math.floor(next() * items.length)];
      const events: Trajectory.Event[] = [];
      const users: Trajectory.EventId[] = [];
      const threads: Trajectory.EventId[] = [];
      const turns: Trajectory.EventId[] = [];
      for (let index = 0; index < length; index++) {
        const roll = next();
        const thread = next() < 0.3 ? pick(threads) : undefined;
        const queued = pick(users);
        const merged = pick(threads);
        const ending = pick(turns);
        const compactFrom = pick(events.slice(0, 2));
        const compactTo = pick(events);
        let created: Trajectory.Event;
        if (roll < 0.25) {
          created = message(`user ${index}`, user, thread);
          users.push(created.id);
        } else if (roll < 0.45) {
          created = message(`assistant ${index}`, assistant, thread);
        } else if (roll < 0.55) {
          created = message(`event ${index}`, system);
        } else if (roll < 0.65 && queued) {
          created = event({ _tag: 'promptConsume', message: queued }, assistant, thread);
        } else if (roll < 0.7 && queued) {
          created = event({ _tag: 'promptCancel', message: queued }, user);
        } else if (roll < 0.8) {
          created = event({ _tag: 'threadOpen', mode: next() < 0.5 ? 'fork' : 'fresh' });
          threads.push(created.id);
        } else if (roll < 0.9 && merged) {
          const mode = next() < 0.5 ? 'raw' : 'summary';
          created = event({ _tag: 'threadMerge', mode, summary: text(`summary ${index}`) }, assistant, merged);
        } else if (roll < 0.95 && compactFrom && compactTo) {
          created = event({
            _tag: 'compact',
            from: compactFrom.id,
            to: compactTo.id,
            summary: text(`compact ${index}`),
          });
        } else if (roll < 0.97) {
          const head = events.at(-1);
          created = event(
            {
              _tag: 'turnBegin',
              model,
              from: head
                ? { ...(thread !== undefined ? { thread: Trajectory.ThreadId.make(thread) } : {}), event: head.id }
                : undefined,
            },
            assistant,
            thread,
          );
          threads.push(created.id);
          turns.push(created.id);
        } else if (ending) {
          created = event({ _tag: 'turnEnd', finishReason: 'stop' }, assistant, ending);
        } else {
          created = event({ _tag: 'alarmSet', wakeAt: index });
        }

        events.push(created);
      }

      return events;
    };

    test('the prompt only grows, except at compact and rewind', ({ expect }) => {
      for (let seed = 1; seed <= 50; seed++) {
        let state = Reducer.prompt.initial;
        for (const next of sequence(seed, 60)) {
          const after = Reducer.prompt.step(state, next);
          if (next.payload._tag !== 'compact' && next.payload._tag !== 'rewind') {
            const sent = Reducer.promptFor(state);
            expect(Reducer.promptFor(after).slice(0, sent.length), `seed ${seed}`).to.deep.eq(sent);
          }
          state = after;
        }
      }
    });

    test('an open turn or fork sends a prompt that only grows, whatever other writers append', ({ expect }) => {
      for (let seed = 1; seed <= 50; seed++) {
        let state = Reducer.prompt.initial;
        for (const next of sequence(seed, 60)) {
          const after = Reducer.prompt.step(state, next);
          if (next.payload._tag !== 'compact') {
            for (const id of Object.keys(state.threads).map((key) => Trajectory.ThreadId.make(key))) {
              if (after.threads[id]) {
                const sent = Reducer.promptFor(state, id);
                expect(Reducer.promptFor(after, id).slice(0, sent.length), `seed ${seed}`).to.deep.eq(sent);
              }
            }
          }
          state = after;
        }
      }
    });

    test('folding a batch matches stepping each event, and leaves the state it started from as it was', ({
      expect,
    }) => {
      const check = <S>(reducer: Reducer.Reducer<S>, events: readonly Trajectory.Event[], seed: number) => {
        const stepped = events.reduce(reducer.step, reducer.initial);
        const middle = Reducer.run(reducer, events.slice(0, 30));
        expect(Reducer.run(reducer, events.slice(30), middle).state, `seed ${seed}`).to.deep.eq(stepped);
        expect(Reducer.run(reducer, events.slice(30), middle).state, `seed ${seed}`).to.deep.eq(stepped);
        expect(middle.state, `seed ${seed}`).to.deep.eq(Reducer.run(reducer, events.slice(0, 30)).state);
      };

      for (let seed = 1; seed <= 20; seed++) {
        const events = sequence(seed, 60);
        check(Reducer.session, events, seed);
        check(Reducer.thread, events, seed);
        check(Reducer.prompt, events, seed);
      }
    });

    test('resuming from a checkpoint matches a full replay', ({ expect }) => {
      const check = <S>(reducer: Reducer.Reducer<S>, events: readonly Trajectory.Event[], seed: number) => {
        const full = Reducer.run(reducer, events);
        const resumed = Reducer.run(reducer, events.slice(25), Reducer.run(reducer, events.slice(0, 25)));
        expect(resumed, `seed ${seed}`).to.deep.eq(full);
      };

      for (let seed = 1; seed <= 20; seed++) {
        const events = sequence(seed, 60);
        check(Reducer.session, events, seed);
        check(Reducer.thread, events, seed);
        check(Reducer.prompt, events, seed);
      }
    });
  });
});
