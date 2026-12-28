//
// Copyright 2026 DXOS.org
//

import { type Client } from '@dxos/client';
import { type Space } from '@dxos/client/echo';
import { Filter, Obj } from '@dxos/echo';
import { MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Message, Task, TaskSet } from '@dxos/types';

import { DRAFT_STATE, citationsOf, reasonOf } from './model.ts';

const snapshotTask = async (task: Task.Task): Promise<unknown> => ({
  title: task.title,
  status: task.status,
  reason: reasonOf(task),
  agent: task.delegate?.name,
  description: task.description,
  history: (task.history ?? []).map((entry) => ({
    event: entry.event,
    date: entry.date,
    actor: entry.actor?.name,
    text: entry.event === 'question' ? entry.text : entry.event === 'answer' ? entry.answer : entry.description,
    context: entry.event === 'question' ? entry.context : undefined,
  })),
  drafts: (await Promise.all((task.artifacts ?? []).map((ref) => ref.tryLoad())))
    .filter((artifact) => Obj.instanceOf(Message.Message, artifact))
    .map((draft) => ({
      state: draft.properties?.[DRAFT_STATE],
      created: draft.created,
      to: draft.properties?.to,
      subject: draft.properties?.subject,
      text: Message.extractText(draft),
      citations: citationsOf(draft).map(({ scope, title, heading }) => `${scope}: ${title}, ${heading}`),
    })),
  steps: await Promise.all(
    (await Promise.all((task.subtasks ?? []).map((ref) => ref.tryLoad())))
      .filter((step) => step !== undefined)
      .map(snapshotTask),
  ),
});

/**
 * What a space holds, as one member's client reads it, without the ids: those are random, so two equal runs differ in
 * nothing else.
 */
export const snapshotSpace = async (client: Client, space: Space) => {
  const taskSet = (await space.db.query(Filter.type(TaskSet.TaskSet)).run()).at(0);
  const tasks = (await Promise.all((taskSet?.tasks ?? []).map((ref) => ref.tryLoad()))).filter(
    (task) => task !== undefined,
  );
  const facts = await EffectEx.runPromise(client.memory(space.id).query(MemoryQuery.facts()));
  return {
    facts: facts.map(({ id, assertion }) => `${id}: ${assertion.quote}`).sort(),
    tasks: await Promise.all(tasks.map(snapshotTask)),
  };
};
