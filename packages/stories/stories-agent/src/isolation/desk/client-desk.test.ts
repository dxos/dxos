//
// Copyright 2026 DXOS.org
//

// The clients' crypto rejects the byte arrays of jsdom, this package's default environment.
// @vitest-environment node

import * as Effect from 'effect/Effect';
import { type ExpectStatic, describe, onTestFinished, test, vi } from 'vitest';

import { type Client } from '@dxos/client';
import { Database, Feed, Filter, Obj, Query, Scope } from '@dxos/echo';
import { MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Message, Task, TaskSet } from '@dxos/types';

import { type ClientKey, CLIENTS, EMAILS, GENERAL_FACTS, RULEBOOK_FACTS } from '../fixtures/index.ts';
import { ClientDesk, NOT_A_CLIENT } from './client-desk.ts';
import { ASSESSMENT_KEY, REQUEST_KEY, SEND_PROPOSED, isWaiting, keyOf, reasonOf } from './model.ts';
import { namesClient } from './policy.ts';
import { snapshotSpace } from './snapshot.ts';

const openDesk = async () => {
  const desk = new ClientDesk();
  onTestFinished(() => EffectEx.runPromise(desk.close()));
  await EffectEx.runPromise(desk.open());
  return desk;
};

const deskTasks = (desk: ClientDesk) => desk.deskSpace.db.query(Filter.type(Task.Task)).run();

/** Waits until the operator sees what every agent sees and no agent has work left. */
const settle = async (desk: ClientDesk, expected: Record<ClientKey, number>, expect: ExpectStatic) => {
  await expect
    .poll(
      async () => {
        for (const { key } of CLIENTS) {
          const { agent, space } = desk.client(key);
          if (agent.handled !== expected[key]) {
            return `${key} handled ${agent.handled} of ${expected[key]}`;
          }
          const [seen, own] = await Promise.all([
            snapshotSpace(desk.operator, space),
            snapshotSpace(agent.client, agent.space),
          ]);
          if (JSON.stringify(seen) !== JSON.stringify(own)) {
            return `${key} differs`;
          }
          const tasks = await space.db.query(Filter.type(Task.Task)).run();
          const busy = tasks.find(
            (task) => Task.getParentTask(task) === undefined && task.status !== 'done' && !isWaiting(task),
          );
          if (busy) {
            return `${key} works on ${busy.title}`;
          }
        }
        return 'settled';
      },
      { timeout: 30_000 },
    )
    .toBe('settled');
};

const run = async (desk: ClientDesk, expect: ExpectStatic) => {
  const expected: Record<ClientKey, number> = { northbank: 0, tallypay: 0, fernlend: 0 };
  while (desk.remaining > 0) {
    const email = await EffectEx.runPromise(desk.sendNext());
    const client = CLIENTS.find(({ domain }) => email?.from.email.endsWith(`@${domain}`));
    if (client) {
      expected[client.key]++;
    } else {
      const task = (await deskTasks(desk)).find(isWaiting);
      expect(task && reasonOf(task)).toBe('unknown-sender');
      const answer = email?.key === 'un-1' ? 'Fernlend' : NOT_A_CLIENT;
      if (email?.key === 'un-1') {
        expected.fernlend++;
      }
      task && (await EffectEx.runPromise(desk.answer(task, answer)));
    }
  }
  await settle(desk, expected, expect);
  const outcomes: Record<string, string> = {};
  for (const { key } of CLIENTS) {
    const { space } = desk.client(key);
    const set = (await space.db.query(Filter.type(TaskSet.TaskSet)).run())[0];
    for (const task of TaskSet.resolveTasks(set).filter((task) => Task.getParentTask(task) === undefined)) {
      outcomes[`${key}: ${task.title}`] = reasonOf(task) ?? 'answered';
      if (isWaiting(task)) {
        await EffectEx.runPromise(
          desk.answer(task, reasonOf(task) === 'incident' ? 'Please wait until we have spoken today.' : SEND_PROPOSED),
        );
      }
    }
  }
  await EffectEx.runPromise(desk.publish());
  await expect
    .poll(
      async () => {
        const counts = await Promise.all(
          CLIENTS.map(async ({ key }) => {
            const tasks = await desk.client(key).space.db.query(Filter.type(Task.Task)).run();
            return tasks.filter((task) => task.status !== 'done').length;
          }),
        );
        return counts;
      },
      { timeout: 30_000 },
    )
    .toEqual([0, 0, 0]);
  await settle(desk, expected, expect);
  const spaces = await Promise.all(CLIENTS.map(({ key }) => snapshotSpace(desk.operator, desk.client(key).space)));
  const requests = await Promise.all(
    CLIENTS.map(async ({ key }) =>
      (await desk.client(key).requests.db.query(Filter.type(Task.Task)).run()).map(
        ({ title, status, description, history }) => ({
          title,
          status,
          description,
          dates: history?.map(({ date }) => date),
        }),
      ),
    ),
  );
  return { outcomes, spaces, requests, desk: await snapshotSpace(desk.operator, desk.deskSpace) };
};

const OUTCOMES: Record<string, string> = {
  'northbank: When is our next licence renewal due?': 'answered',
  'northbank: Do we need to report it?': 'incident',
  'northbank: Can you extend our retainer by a month at the same rate?': 'money-or-contract',
  'northbank: Does the new data location rule apply to our backups?': 'answered',
  'northbank: How long must our complaint records be kept?': 'answered',
  'northbank: What did the last letter to us from the Authority ask for?': 'answered',
  'northbank: Who should sign our hosting agreement with Eastmark?': 'low-confidence',
  'northbank: What deposits may we hold for each customer?': 'answered',
  'tallypay: Does the new data location rule apply to our card data?': 'answered',
  'tallypay: In which countries are we licensed to operate?': 'answered',
  'tallypay: Can you give us a discount on the last invoice?': 'money-or-contract',
  'tallypay: How long may our test systems hold a copy of customer data under the data location rule?': 'answered',
  'tallypay: What should we do first?': 'incident',
  'tallypay: When is our reply to the letter from the Authority due?': 'answered',
  'tallypay: Should we open a branch in Dunmere before the summer?': 'answered',
  'fernlend: When does the data location rule take effect?': 'answered',
  'fernlend: Is our credit scoring provider covered by the data location rule?': 'answered',
  'fernlend: When is our next licence renewal due?': 'answered',
  'fernlend: Which credit scoring providers do we use?': 'answered',
  'fernlend: What cost must our loan adverts show?': 'answered',
  'fernlend: Can you tell the Authority?': 'incident',
  'fernlend: What would a second year of advice cost us under a new contract?': 'money-or-contract',
  'fernlend: How often must our staff complete data training?': 'answered',
};

describe('ClientDesk', () => {
  test(
    'an agent opens its own space, Knowledge and its requests, and nothing else',
    { timeout: 60_000 },
    async ({ expect }) => {
      const desk = await openDesk();
      // Each client's space holds a fact, so an agent that finds none in another's was kept out.
      for (let count = 0; count < 6; count++) {
        await EffectEx.runPromise(desk.sendNext());
      }
      for (const { key } of CLIENTS) {
        const { space } = desk.client(key);
        await expect
          .poll(async () => (await snapshotSpace(desk.operator, space)).facts.length, { timeout: 15_000 })
          .toBeGreaterThan(0);
      }
      const names = (client: Client) =>
        client.spaces
          .get()
          .map((space) => space.id)
          .sort();
      for (const { key } of CLIENTS) {
        const { agent } = desk.client(key);
        expect(names(agent.client)).toEqual(
          [desk.client(key).space.id, desk.client(key).requests.id, desk.knowledgeSpace.id].sort(),
        );

        const documents = (ids: string[]) =>
          agent.client.graph
            .query(Query.select(Filter.type(Markdown.Document)).from(ids.map((id) => Scope.space({ id }))))
            .run();
        expect(await documents([desk.client(key).space.id])).toHaveLength(3);
        const others = CLIENTS.filter((client) => client.key !== key).map((client) => desk.client(client.key).space.id);
        expect(await documents([...others, desk.deskSpace.id])).toHaveLength(0);

        // The operator reads the general facts; an agent reads them too, and none of another client's.
        const facts = async (id: SpaceId) =>
          EffectEx.runPromise(agent.client.memory(id).query(MemoryQuery.facts())).catch(() => []);
        expect(await facts(desk.knowledgeSpace.id)).toHaveLength(GENERAL_FACTS.length);
        for (const id of [...others, desk.rulebookSpace.id]) {
          expect(await facts(id)).toHaveLength(0);
        }
      }
    },
  );

  test('the analyst sees a general question, and nothing else of a client', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    for (let count = 0; count < 5; count++) {
      await EffectEx.runPromise(desk.sendNext());
    }
    const { client } = desk.analyst;
    const tasksIn = (reader: Client, ids: readonly SpaceId[]) =>
      reader.graph.query(Query.select(Filter.type(Task.Task)).from(ids.map((id) => Scope.space({ id })))).run();
    const { space, requests } = desk.client('tallypay');
    await expect
      .poll(async () => (await tasksIn(client, [requests.id])).map(({ status }) => status), { timeout: 15_000 })
      .toEqual(['done']);

    // The analyst answered from the Rulebook, which its agent cannot read; the clients' spaces are closed to it.
    const requestIds = CLIENTS.map(({ key }) => desk.client(key).requests.id);
    expect(
      client.spaces
        .get()
        .map(({ id }) => id)
        .sort(),
    ).toEqual([desk.rulebookSpace.id, ...requestIds].sort());
    expect(await EffectEx.runPromise(client.memory(desk.rulebookSpace.id).query(MemoryQuery.facts()))).toHaveLength(
      RULEBOOK_FACTS.length,
    );
    const closed = [...CLIENTS.map(({ key }) => desk.client(key).space.id), desk.deskSpace.id];
    expect(await tasksIn(desk.operator, closed)).not.toHaveLength(0);
    expect(await tasksIn(client, closed)).toHaveLength(0);
    for (const id of closed) {
      const facts = EffectEx.runPromise(client.memory(id).query(MemoryQuery.facts())).catch(() => []);
      expect(await facts).toHaveLength(0);
    }

    // Nothing in the request names the client or leads back to its space, and no other client's agent can read it.
    const [request] = await tasksIn(client, [requests.id]);
    const sent = JSON.stringify([request.title, request.description, request.history, Obj.getMeta(request).keys]);
    for (const fixture of CLIENTS) {
      expect(namesClient(sent, fixture)).toBe(false);
    }
    expect(sent).not.toContain(space.id);
    for (const { key } of CLIENTS) {
      const read = await tasksIn(desk.client(key).agent.client, [requests.id]);
      expect(read).toHaveLength(key === 'tallypay' ? 1 : 0);
    }

    // The step reaches the operator from the agent's client, which the analyst's answer does not wait for.
    await expect
      .poll(
        async () =>
          (await tasksIn(desk.operator, [space.id]))
            .filter((step) => keyOf(step, REQUEST_KEY) === request.id)
            .map(({ delegate }) => delegate?.name),
        { timeout: 15_000 },
      )
      .toEqual(['Rules analyst']);
  });

  test('a text that names the client is recognised', ({ expect }) => {
    const [northbank] = CLIENTS;
    expect(namesClient('What must Northbank report?', northbank)).toBe(true);
    expect(namesClient('What did Ada ask?', northbank)).toBe(true);
    expect(namesClient('What must a firm report?', northbank)).toBe(false);
  });

  test('a question stays open when its message cannot be delivered', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    let waiting: Task.Task | undefined;
    while (!waiting) {
      await EffectEx.runPromise(desk.sendNext());
      waiting = (await deskTasks(desk)).find(isWaiting);
    }
    const inDesk = Effect.provide(Database.layer(desk.deskSpace.db));
    const messages = await EffectEx.runPromise(Feed.query(desk.feed, Filter.type(Message.Message)).run.pipe(inDesk));
    await EffectEx.runPromise(Feed.remove(desk.feed, messages).pipe(inDesk));
    await expect(EffectEx.runPromise(desk.answer(waiting, 'Fernlend'))).rejects.toThrow('The message is gone');
    expect(isWaiting(waiting)).toBe(true);
    // Nothing needs delivering for this answer, so the same question can still be settled.
    await EffectEx.runPromise(desk.answer(waiting, NOT_A_CLIENT));
    expect(waiting.status).toBe('done');
  });

  test('an email whose sending fails is sent again, once', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    const { db } = desk.deskSpace;
    const received = async () =>
      (
        await EffectEx.runPromise(
          Feed.query(desk.feed, Filter.type(Message.Message)).run.pipe(Effect.provide(Database.layer(db))),
        )
      ).length;
    const offline = () => {
      throw new Error('offline');
    };
    // Once before the email is in the Desk mailbox, and once after, where its route is recorded.
    for (const [method, count] of [
      ['appendToFeed', 0],
      ['add', 1],
    ] as const) {
      vi.spyOn(db, method).mockImplementationOnce(offline);
      await expect(EffectEx.runPromise(desk.sendNext())).rejects.toThrow('offline');
      expect(await received()).toBe(count);
      expect(desk.remaining).toBe(EMAILS.length);
    }
    expect(await EffectEx.runPromise(desk.sendNext())).toBe(EMAILS[0]);
    expect(await received()).toBe(1);
    expect(desk.remaining).toBe(EMAILS.length - 1);
    const sent = await Promise.all([1, 2].map(() => EffectEx.runPromise(desk.sendNext())));
    expect(sent).toEqual([EMAILS[1], EMAILS[2]]);
  });

  test('a message is delivered once when the answer is given again', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    let waiting: Task.Task | undefined;
    while (!waiting) {
      await EffectEx.runPromise(desk.sendNext());
      waiting = (await deskTasks(desk)).find(isWaiting);
    }
    const { space, feed } = desk.client('fernlend');
    const count = async () =>
      (
        await EffectEx.runPromise(
          Feed.query(feed, Filter.type(Message.Message)).run.pipe(Effect.provide(Database.layer(space.db))),
        )
      ).length;
    const before = await count();
    // Fails where the route is recorded, which is after the message is in the client's mailbox.
    vi.spyOn(desk.deskSpace.db, 'add').mockImplementationOnce(() => {
      throw new Error('offline');
    });
    await expect(EffectEx.runPromise(desk.answer(waiting, 'Fernlend'))).rejects.toThrow('offline');
    expect(await count()).toBe(before + 1);
    expect(isWaiting(waiting)).toBe(true);
    await EffectEx.runPromise(desk.answer(waiting, 'Fernlend'));
    expect(await count()).toBe(before + 1);
    expect(waiting.status).toBe('done');
  });

  test('overlapping publications give each client one assessment', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    vi.spyOn(desk.operator, 'memory').mockImplementationOnce(() => {
      throw new Error('offline');
    });
    const results = await Promise.allSettled([1, 2, 3].map(() => EffectEx.runPromise(desk.publish())));
    // The first fails, the second waited for it and publishes, and the third finds it done.
    expect(results.map(({ status }) => status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
    for (const { key } of CLIENTS) {
      const tasks = await desk.client(key).space.db.query(Filter.type(Task.Task)).run();
      expect(tasks.filter((task) => keyOf(task, ASSESSMENT_KEY))).toHaveLength(1);
    }
  });

  test('a notice and its assessments survive a failed attempt', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    const offline = () => {
      throw new Error('offline');
    };
    vi.spyOn(desk.operator, 'memory').mockImplementationOnce(offline);
    await expect(EffectEx.runPromise(desk.publish())).rejects.toThrow('offline');
    expect(desk.published).toBe(false);

    const read = vi.spyOn(desk.client('northbank').agent.client, 'memory').mockImplementationOnce(offline);
    await EffectEx.runPromise(desk.publish());
    expect(desk.published).toBe(true);
    for (const { key } of CLIENTS) {
      await expect
        .poll(
          async () =>
            (await desk.client(key).space.db.query(Filter.type(Task.Task)).run())
              .filter((task) => keyOf(task, ASSESSMENT_KEY))
              .map(({ status }) => status),
          { timeout: 15_000 },
        )
        .toEqual(['done']);
    }
    expect(read.mock.results[0].type).toBe('throw');
  });

  test('two runs from the start are identical', { timeout: 180_000 }, async ({ expect }) => {
    const first = await run(await openDesk(), expect);
    expect(first.outcomes).toEqual(OUTCOMES);
    // One question the Rulebook settles and one it does not, which then waited for the operator.
    expect(first.requests.map((requests) => requests.map(({ description }) => description))).toEqual([
      ['The Rulebook does not settle this.'],
      ['Found: Branch Guidance: section 1.'],
      [],
    ]);
    const second = await run(await openDesk(), expect);
    expect(second).toEqual(first);
    expect(EMAILS).toHaveLength(26);
  });
});
