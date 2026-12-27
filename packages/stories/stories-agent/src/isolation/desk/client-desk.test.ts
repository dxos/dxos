//
// Copyright 2026 DXOS.org
//

// The clients' crypto rejects the byte arrays of jsdom, this package's default environment.
// @vitest-environment node

import { type ExpectStatic, describe, onTestFinished, test } from 'vitest';

import { type Client } from '@dxos/client';
import { Filter, Query, Scope } from '@dxos/echo';
import { MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Task, TaskSet } from '@dxos/types';

import { type ClientKey, CLIENTS, EMAILS, GENERAL_FACTS } from '../fixtures/index.ts';
import { ClientDesk, NOT_A_CLIENT } from './client-desk.ts';
import { SEND_PROPOSED, isWaiting, reasonOf } from './model.ts';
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
  return { outcomes, spaces, desk: await snapshotSpace(desk.operator, desk.deskSpace) };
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
  'tallypay: Should we open a branch in Dunmere before the summer?': 'low-confidence',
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
  test('an agent opens its own space and Knowledge, and nothing else', { timeout: 60_000 }, async ({ expect }) => {
    const desk = await openDesk();
    // Each client's space holds a fact, so an agent that finds none in another's was kept out.
    for (let count = 0; count < 5; count++) {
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
      expect(names(agent.client)).toEqual([desk.client(key).space.id, desk.knowledgeSpace.id].sort());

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
      for (const id of others) {
        expect(await facts(id)).toHaveLength(0);
      }
    }
  });

  test('two runs from the start are identical', { timeout: 180_000 }, async ({ expect }) => {
    const first = await run(await openDesk(), expect);
    expect(first.outcomes).toEqual(OUTCOMES);
    const second = await run(await openDesk(), expect);
    expect(second).toEqual(first);
    expect(EMAILS).toHaveLength(26);
  });
});
