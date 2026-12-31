//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Type } from '@dxos/echo';
import { Person, Task } from '@dxos/types';

import { getTypeOperations } from '../../../components/SchemaDiagram/schema-operations.ts';
import { ALIEN_LABS, COMPANY_OPERATIONS, loadAccess } from './alienlabs/company.ts';
import { DIRECTORY_SOURCE } from './alienlabs/mounts.ts';
import { Deal } from './alienlabs/types.ts';
import { VERBS } from './alienlabs/verbs.ts';
import * as Gateway from './Gateway.ts';
import { isVisible } from './handlers.ts';
import { explainVerb } from './verbs.ts';

const { objects: COMPANY, findActor, findObject } = ALIEN_LABS;

const TASK = Type.getTypename(Task.Task);

const operationsOf = (type: Type.AnyEntity) =>
  getTypeOperations(Type.getTypename(type), COMPANY_OPERATIONS.definitions());

const signaturesOf = (type: Type.AnyEntity) =>
  Object.fromEntries(
    operationsOf(type).map(({ name, inputs, outputType }) => [
      name,
      `(${inputs.map(({ name, type, optional }) => `${name}${optional ? '?' : ''}: ${type}`).join(', ')}) → ${outputType}`,
    ]),
  );

describe('the operations people may choose from', () => {
  test('those of a person, one of the CRM plugin among them, and no read', ({ expect }) => {
    expect(signaturesOf(Person.Person)).toEqual({
      'Assign': '(task: Ref<Task>, assignee: Ref<Person>) → Task',
      'Request review': '(pullRequest: Ref<PullRequest>, reviewer: Ref<Person>) → PullRequest',
      'Research person': '(subject: Ref<Person>) → object',
      'Schedule a one-to-one': '(person: Ref<Person>, minutes?: number) → object',
      'Summarize open work': '(person: Ref<Person>) → string',
      'updateCompensation': '(payroll: string, person: Ref<Person>, baseSalary: number) → object',
    });
  });

  test('those of a task, one of the assistant among them', ({ expect }) => {
    expect(signaturesOf(Task.Task)).toEqual({
      'Assign': '(task: Ref<Task>, assignee: Ref<Person>) → Task',
      'commentOnIssue': '(repo: Ref<Repo>, issue: Ref<Task>, text: string) → Task',
      'Delegate to session': '(task: Ref<Task>, purpose: string) → string',
      'Make a task': '(message: Ref<Message>) → Task',
      'Split into subtasks': '(task: Ref<Task>) → Task[]',
      'updateIssue': '(team: Ref<Team>, issue: Ref<Task>, status: string) → Task',
    });
  });

  test('those of a deal', ({ expect }) => {
    expect(signaturesOf(Deal)).toEqual({
      'Draft renewal': '(deal: Ref<Deal>, months?: number) → string',
      'updateDealStage': '(pipeline: Ref<Pipeline>, deal: Ref<Deal>, stage: string) → Deal',
    });
  });

  test('a read is kept by the gateway, with its requirement, and is not offered', ({ expect }) => {
    const reads = Gateway.operations(ALIEN_LABS).filter(({ effect }) => effect === 'read');
    const offered = COMPANY_OPERATIONS.definitions().map(({ meta }) => String(meta.key));
    expect(reads.length).toBeGreaterThan(0);
    for (const { operation, requires } of reads) {
      expect(isVisible(operation)).toBe(false);
      expect(offered).not.toContain(String(operation.meta.key));
      expect(requires).toHaveLength(1);
    }
    expect(COMPANY_OPERATIONS.definitions().every(isVisible)).toBe(true);
  });

  test('one no service stands behind asks for the data permission it names', async ({ expect }) => {
    const model = await loadAccess();
    const task = COMPANY.find(({ typename, parts }) => {
      return typename === TASK && parts.some(({ resource }) => resource?.startsWith('linear:team:'));
    });
    const assign = VERBS.find(({ operation }) => operation.meta.name === 'Assign');
    const [omar, petra] = [findActor('emp_omar'), findActor('emp_petra')];
    if (!task || !assign || !omar || !petra) {
      throw new Error('The fixture has no such task, operation or actor.');
    }
    expect(explainVerb(model, omar, assign, task)).toEqual({ permitted: true });
    expect(explainVerb(model, petra, assign, task)).toMatchObject({ permitted: false });
  });

  test('a call on an object finds the resource its service holds it in, and none in another service', ({ expect }) => {
    const person = findObject(Type.getTypename(Person.Person), { source: DIRECTORY_SOURCE, id: 'emp_omar' });
    const [readPerson, readPay, readRepo] = [
      Gateway.findOperation(ALIEN_LABS, 'directory', 'readPerson'),
      Gateway.findOperation(ALIEN_LABS, 'directory', 'readCompensation'),
      Gateway.findOperation(ALIEN_LABS, 'github', 'readRepo'),
    ];
    if (!person || !readPerson || !readPay || !readRepo) {
      throw new Error('The fixture has no such person or operation.');
    }
    expect(Gateway.resourceFor(readPerson, person)).toBe('directory:staff');
    expect(Gateway.resourceFor(readPay, person)).toBe('directory:hr');
    expect(Gateway.resourceFor(readRepo, person)).toBeUndefined();
  });

  test('a list gives the objects of its resource alone', async ({ expect }) => {
    const model = await loadAccess();
    const caller = findActor('emp_omar');
    const list = Gateway.operations(ALIEN_LABS).find(({ name }) => name === 'listPullRequests');
    if (!caller || !list) {
      throw new Error('The fixture has no such actor or operation.');
    }
    const [first, second] = Gateway.resourcesOf(model, list).map(({ id }) => {
      const outcome = Gateway.invoke(model, caller, list, id);
      return outcome._tag === 'Called' ? outcome.objects : [];
    });
    expect(first.length).toBeGreaterThan(0);
    expect(first.filter((id) => second.includes(id))).toEqual([]);
  });
});
