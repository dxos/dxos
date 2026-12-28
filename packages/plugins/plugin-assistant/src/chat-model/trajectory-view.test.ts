//
// Copyright 2026 DXOS.org
//

import * as Atom from 'effect/reactivity/Atom';
import * as AtomRegistry from 'effect/reactivity/AtomRegistry';
import { describe, test, vi } from 'vitest';

import { Alarm, Legacy } from '@dxos/assistant';
import * as Reducer from '@dxos/compute/Reducer';
import * as Trajectory from '@dxos/compute/Trajectory';
import { Obj } from '@dxos/echo';
import { FeedProtocol } from '@dxos/protocols';
import { Message } from '@dxos/types';

import { getBlockInfo, getTurn } from './block-info.ts';
import { type ViewBase, makeCachedTrajectoryView, makeTrajectoryView, selectThread } from './trajectory-view.ts';

const say = (text: string, role: Trajectory.Role = 'assistant', thread?: Trajectory.ThreadId) =>
  Trajectory.make({ payload: { _tag: 'message', blocks: [{ _tag: 'text', text }] }, sender: { role }, thread });

const texts = (messages: readonly Message.Message[]) => messages.map((message) => Message.extractText(message));

const setup = () => {
  const registry = AtomRegistry.make();
  const items = Atom.make<readonly Obj.Unknown[]>([]);
  const view = makeTrajectoryView(items);
  return {
    read: () => registry.get(view),
    set: (next: readonly Obj.Unknown[]) => registry.set(items, next),
  };
};

describe('makeTrajectoryView', () => {
  test('a prompt shows as queued until consumed, then where the turn took it up', ({ expect }) => {
    const { read, set } = setup();
    const question = say('question', 'user');
    const earlier = say('earlier');
    set([earlier, question]);

    const waiting = read().messages;
    expect(texts(waiting)).toEqual(['earlier', 'question']);
    expect(Legacy.isQueued(waiting[1])).toBe(true);

    const consume = Trajectory.make({
      payload: { _tag: 'promptConsume', message: question.id },
      sender: { role: 'assistant' },
    });
    set([earlier, question, say('meanwhile'), consume]);
    const consumed = read().messages;
    expect(texts(consumed)).toEqual(['earlier', 'meanwhile', 'question']);
    expect(Legacy.isQueued(consumed[2])).toBe(false);
    // Unchanged rows keep their identity across updates.
    expect(consumed[0]).toBe(waiting[0]);
  });

  test('a row learns where it was produced once the store names its block', ({ expect }) => {
    const { read, set } = setup();
    const answer = say('answer');
    set([answer]);
    const [before] = read().messages;
    expect(getBlockInfo(before)[0]).not.toHaveProperty('origin');

    Obj.update(answer, (answer) => {
      Obj.getMeta(answer).keys.push({ source: FeedProtocol.KEY_FEED_BLOCK, id: FeedProtocol.formatBlockId('me', 1) });
    });
    set([answer, say('next')]);
    const [after] = read().messages;
    expect(getBlockInfo(after)[0].origin).toBe('local');
    expect(after).not.toBe(before);
  });

  test('a row names its turn, from when the agent began it until it ended', ({ expect }) => {
    const { read, set } = setup();
    const turn = Trajectory.ThreadId.make('turn');
    const inTurn = (payload: Trajectory.Payload) =>
      Trajectory.make({ payload, sender: { role: 'assistant' }, thread: turn });
    const begin = inTurn({ _tag: 'turnBegin' });
    const answer = inTurn({ _tag: 'message', blocks: [{ _tag: 'text', text: 'answer' }] });
    set([begin, answer]);
    const [row] = read().messages;
    expect(getTurn(row)).toEqual({ id: turn, started: begin.created, status: 'running' });

    set([begin, answer, inTurn({ _tag: 'turnEnd', finishReason: 'stop' })]);
    expect(read().messages[0]).toBe(row);
    expect(getTurn(row)?.status).toBe('done');
  });

  test('a cancelled prompt leaves the thread', ({ expect }) => {
    const { read, set } = setup();
    const question = say('never mind', 'user');
    set([
      question,
      Trajectory.make({ payload: { _tag: 'promptCancel', message: question.id }, sender: { role: 'user' } }),
    ]);
    expect(read().messages).toEqual([]);
  });

  test('pending alarms sort by wake time, and fired ones count as self-wakes until a person prompts', ({ expect }) => {
    const { read, set } = setup();
    const later = Trajectory.make({ payload: { _tag: 'alarmSet', wakeAt: 2_000 }, sender: { role: 'event' } });
    const sooner = Trajectory.make({ payload: { _tag: 'alarmSet', wakeAt: 1_000 }, sender: { role: 'event' } });
    const fire = Trajectory.make({ payload: { _tag: 'alarmFire', alarm: sooner.id }, sender: { role: 'event' } });
    set([later, sooner, fire]);
    expect(read().alarms.map((alarm) => alarm.wakeAt)).toEqual([2_000]);
    expect(read().selfWakes).toBe(1);

    set([later, sooner, fire, say('back again', 'user')]);
    expect(read().selfWakes).toBe(0);
  });

  test('legacy records render alongside events', ({ expect }) => {
    const { read, set } = setup();
    const alarm = Alarm.make({ wakeAt: 5_000 });
    set([Message.make({ sender: 'user', blocks: [{ _tag: 'text', text: 'legacy' }] }), alarm, say('new')]);
    expect(texts(read().messages)).toEqual(['legacy', 'new']);
    expect(read().alarms.map((entry) => entry.id)).toEqual([alarm.id]);
  });
});

describe('makeCachedTrajectoryView', () => {
  test('starts from the loaded checkpoints and folds only the items after them', async ({ expect }) => {
    const registry = AtomRegistry.make();
    const question = say('question', 'user');
    const fire = Trajectory.make({ payload: { _tag: 'alarmFire', alarm: question.id }, sender: { role: 'event' } });
    const folded = [question, say('answer'), fire];
    const base: ViewBase = {
      thread: Reducer.run(Reducer.thread, folded),
      session: Reducer.run(Reducer.session, folded),
    };
    const tail = Atom.make<readonly Obj.Unknown[]>([]);
    let followed = 0;
    const view = makeCachedTrajectoryView({
      load: async () => base,
      follow: () => {
        followed++;
        return tail;
      },
    });
    const unmount = registry.mount(view);

    expect(registry.get(view).messages).toEqual([]);
    await vi.waitFor(() => expect(texts(registry.get(view).messages)).toEqual(['question', 'answer']));
    expect(registry.get(view).selfWakes).toBe(1);

    registry.set(tail, [say('more')]);
    expect(texts(registry.get(view).messages)).toEqual(['question', 'answer', 'more']);
    registry.set(tail, [say('more'), say('again', 'user')]);
    expect(texts(registry.get(view).messages)).toEqual(['question', 'answer', 'more', 'again']);
    expect(registry.get(view).selfWakes).toBe(0);
    expect(followed).toBe(1);
    unmount();
  });

  test('folds the whole feed when its checkpoints do not load', async ({ expect }) => {
    const registry = AtomRegistry.make();
    const cursors: unknown[] = [];
    const view = makeCachedTrajectoryView({
      load: () => Promise.reject(new Error('Checkpoints are not readable.')),
      follow: (cursor) => {
        cursors.push(cursor);
        return Atom.make<readonly Obj.Unknown[]>([say('question', 'user'), say('answer')]);
      },
    });
    const unmount = registry.mount(view);
    await vi.waitFor(() => expect(texts(registry.get(view).messages)).toEqual(['question', 'answer']));
    expect(cursors).toEqual([undefined]);
    unmount();
  });

  test('shows legacy records when its checkpoints do not load', async ({ expect }) => {
    const registry = AtomRegistry.make();
    const alarm = Alarm.make({ wakeAt: 5_000 });
    const legacy = (text: string) => Message.make({ sender: 'user', blocks: [{ _tag: 'text', text }] });
    const items = [legacy('legacy'), alarm, say('new')];
    const tail = Atom.make<readonly Obj.Unknown[]>(items);
    let loads = 0;
    const view = makeCachedTrajectoryView({
      load: () => {
        loads++;
        return Promise.reject(new Error('Checkpoints are not readable.'));
      },
      follow: () => tail,
    });
    const unmount = registry.mount(view);
    await vi.waitFor(() => expect(texts(registry.get(view).messages)).toEqual(['legacy', 'new']));
    expect(registry.get(view).alarms.map((entry) => entry.id)).toEqual([alarm.id]);

    registry.set(tail, [...items, legacy('later')]);
    expect(texts(registry.get(view).messages)).toEqual(['legacy', 'new', 'later']);
    expect(loads).toBe(1);
    unmount();
  });
});

describe('selectThread', () => {
  test('main leaves out a fork, which shows main up to its fork point and then its own messages', ({ expect }) => {
    const { read, set } = setup();
    const colour = say('Name a colour.');
    const blue = say('Blue.');
    const id = Obj.ID.random();
    const fork = Trajectory.ThreadId.make(id);
    const open = Trajectory.make({
      id,
      payload: { _tag: 'threadOpen', mode: 'fork', from: { event: blue.id }, purpose: 'Shapes' },
      sender: { role: 'assistant' },
      thread: fork,
    });
    set([colour, blue, say('Name an animal.'), say('Cat.'), open, say('Square.', 'assistant', fork)]);

    const view = read();
    expect(view.forks.map((lane) => [lane.id, lane.from, lane.purpose])).toEqual([[fork, blue.id, 'Shapes']]);
    const main = selectThread(view);
    expect(texts(main.messages)).toEqual(['Name a colour.', 'Blue.', 'Name an animal.', 'Cat.']);
    expect(main.lanes.some((lane) => lane.kind === 'fork')).toBe(false);
    expect(texts(selectThread(view, fork).messages)).toEqual(['Name a colour.', 'Blue.', 'Square.']);
  });

  test('a fork merged as a summary shows its conclusion on main; merged raw, its work joins main', ({ expect }) => {
    const id = Obj.ID.random();
    const fork = Trajectory.ThreadId.make(id);
    const blue = say('Blue.');
    const events = [
      say('Name a colour.'),
      blue,
      Trajectory.make({
        id,
        payload: { _tag: 'threadOpen', mode: 'fork', from: { event: blue.id } },
        sender: { role: 'assistant' },
        thread: fork,
      }),
      say('Square.', 'assistant', fork),
    ];

    const summary = setup();
    summary.set([
      ...events,
      Trajectory.make({
        payload: {
          _tag: 'threadMerge',
          mode: 'summary',
          summary: [{ _tag: 'text', text: 'A fork concluded: Square.' }],
        },
        sender: { role: 'user' },
        thread: fork,
      }),
    ]);
    expect(texts(selectThread(summary.read()).messages)).toEqual([
      'Name a colour.',
      'Blue.',
      'A fork concluded: Square.',
    ]);

    const raw = setup();
    raw.set([
      ...events,
      Trajectory.make({ payload: { _tag: 'threadMerge', mode: 'raw' }, sender: { role: 'user' }, thread: fork }),
    ]);
    expect(texts(selectThread(raw.read()).messages)).toEqual(['Name a colour.', 'Blue.', 'Square.']);
  });

  test("a subagent's thread shows only its own messages, and none of main or of another subagent", ({ expect }) => {
    const { read, set } = setup();
    const open = (purpose: string) => {
      const id = Obj.ID.random();
      const thread = Trajectory.ThreadId.make(id);
      const event = Trajectory.make({
        id,
        payload: { _tag: 'threadOpen', mode: 'fresh', purpose },
        sender: { role: 'assistant' },
        thread,
      });
      return { thread, event };
    };
    const blog = open('Blog post');
    const notes = open('Release notes');
    set([
      say('Write the launch posts.', 'user'),
      blog.event,
      say('Draft the blog post.', 'user', blog.thread),
      notes.event,
      say('Write the release notes.', 'user', notes.thread),
      say('Wrote the blog post.', 'assistant', blog.thread),
      say('Wrote the release notes.', 'assistant', notes.thread),
    ]);

    const view = read();
    expect(texts(selectThread(view, blog.thread).messages)).toEqual(['Draft the blog post.', 'Wrote the blog post.']);
    expect(texts(selectThread(view, notes.thread).messages)).toEqual([
      'Write the release notes.',
      'Wrote the release notes.',
    ]);
    expect(selectThread(view, blog.thread).lanes.map((lane) => lane.id)).toEqual([blog.thread]);
  });

  test("main never shows a subagent's waiting task as a prompt; the subagent's thread does", ({ expect }) => {
    const { read, set } = setup();
    const id = Obj.ID.random();
    const thread = Trajectory.ThreadId.make(id);
    const task = say('Draft the blog post.', 'user', thread);
    set([
      say('Write the launch posts.', 'user'),
      Trajectory.make({
        id,
        payload: { _tag: 'threadOpen', mode: 'fresh', purpose: 'Blog post' },
        sender: { role: 'assistant' },
        thread,
      }),
      task,
    ]);

    const view = read();
    expect(Legacy.isQueued(view.messages.at(-1) ?? task)).toBe(true);
    expect(texts(selectThread(view).messages)).toEqual(['Write the launch posts.']);
    expect(texts(selectThread(view, thread).messages)).toEqual(['Draft the blog post.']);
  });

  test("a reader's prompt still waiting stays on main", ({ expect }) => {
    const { read, set } = setup();
    set([say('earlier'), say('question', 'user')]);
    expect(texts(selectThread(read()).messages)).toEqual(['earlier', 'question']);
  });
});
