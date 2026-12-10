//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Filter, Obj } from '@dxos/echo';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as ExtractorLib from '@dxos/extractor-lib';
import { Milestone, Task, TaskSet } from '@dxos/types';

import { CONTACTS } from './contacts.ts';
import { SUMMARIES } from './summaries.ts';
import { TASK_SOURCE, TASKS } from './tasks.ts';

/** The names a recipe imports from `@dxos/extractor-lib`. */
const extractorImports = (recipe: string): string[] =>
  [...recipe.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@dxos\/extractor-lib'/g)].flatMap(([, names]) =>
    names
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name.length > 0),
  );

describe('Inbox recipes', () => {
  test('import only what @dxos/extractor-lib exports', ({ expect }) => {
    for (const recipe of [CONTACTS, SUMMARIES]) {
      const names = extractorImports(recipe);
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => !(name in ExtractorLib))).toEqual([]);
    }
  });

  test('contacts recipe reports why senders were turned down', ({ expect }) => {
    expect(extractorImports(CONTACTS)).toContain('contactRejection');
    expect(CONTACTS).toContain('Zero contacts is often the right answer');
  });

  test('summaries recipe does not depend on contacts', ({ expect }) => {
    expect(SUMMARIES).not.toContain('Filter.type(Person)');
    expect(extractorImports(SUMMARIES)).toContain('isAutomatedSender');
  });

  test('tasks recipe keys each task by its email, and reads the keys back as the recipe does', async ({ expect }) => {
    expect(TASKS).toContain(`source: '${TASK_SOURCE}', id: message.id`);

    const builder = await new EchoTestBuilder().open();
    try {
      const { db } = await builder.createDatabase({ types: [TaskSet.TaskSet, Task.Task, Milestone.Milestone] });
      const taskSet = db.add(TaskSet.make({ name: 'Inbox tasks' }));
      TaskSet.addTask(db, taskSet, 'Send the signed contract', {
        description: 'Ada asked for it by Friday.',
        [Obj.Meta]: { keys: [{ source: TASK_SOURCE, id: 'message-1' }] },
      });
      await db.flush();

      const [stored] = await db.query(Filter.type(TaskSet.TaskSet)).run();
      const filed = new Set(
        TaskSet.resolveTasks(stored).flatMap((task) =>
          Obj.getMeta(task)
            .keys.filter((key) => key.source === TASK_SOURCE)
            .map((key) => key.id),
        ),
      );
      expect([...filed]).toEqual(['message-1']);
    } finally {
      await builder.close();
    }
  });
});
