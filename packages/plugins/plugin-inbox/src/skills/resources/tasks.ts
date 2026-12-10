//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/** The source a task's foreign key names, so a rerun finds the tasks an email already produced. */
export const TASK_SOURCE = 'org.dxos.inbox.message';

/**
 * The Inbox skill's `tasks` resource: how a script files the tasks an email asks of the user, once per email.
 * Without the key a rerun asked the model again and filed reworded duplicates.
 */
export const TASKS = trim`
  # Tasks from email

  How a pipeline script files the tasks an email asks of the user into a task list.

  - A task is directly actionable, assigned to the user (or clearly to someone), strongly implied by the email (no
    speculation), and specific enough that a reader knows what to do next. Most emails have none.
  - Key each task by the email it came from: \`[Obj.Meta]: { keys: [{ source: '${TASK_SOURCE}', id: message.id }] }\`.
    The model words a task differently each time, so a rerun that compares titles files duplicates. Skip an email
    that already has a task with its key, before calling the model, so a second run files nothing and costs nothing.
  - Find the task list by name, or make it once (\`TaskSet.make({ name })\`); \`TaskSet.addTask\` files the task under
    it.

  A stage that files an email's tasks, for a pipeline over the mailbox's messages:

  \`\`\`js
  import * as LanguageModel from 'effect/ai/LanguageModel';
  import * as Layer from 'effect/Layer';
  import * as Schema from 'effect/Schema';
  import { AiService } from '@dxos/ai';
  import { Message, TaskSet } from '@dxos/types';

  const TASK_PROMPT = 'List the tasks this email asks of its reader. A task is directly actionable, clearly assigned, '
    + 'strongly implied by the email, and specific enough to act on. Return none when the email asks for nothing.';
  const Extracted = Schema.Struct({
    tasks: Schema.Array(Schema.Struct({ title: Schema.String, description: Schema.optional(Schema.String) })),
  });

  const { db } = yield* Database.Service;
  const taskSet =
    (yield* Database.query(Filter.type(TaskSet.TaskSet)).run).find((set) => set.name === 'Inbox tasks') ??
    (yield* Database.add(TaskSet.make({ name: 'Inbox tasks' })));
  // The emails that already have a task, read from the keys this stage writes.
  const filed = new Set(
    TaskSet.resolveTasks(taskSet).flatMap((task) =>
      Obj.getMeta(task).keys.filter((key) => key.source === '${TASK_SOURCE}').map((key) => key.id),
    ),
  );

  const fileTasks = Stage.map('file-tasks', (message) =>
    Effect.gen(function* () {
      if (filed.has(message.id)) {
        return message;
      }
      const prompt = \`\${TASK_PROMPT}\\n\\nSUBJECT: \${message.properties?.subject ?? ''}\\nFROM: \${message.sender?.email ?? ''}\\n\\n\${Message.extractText(message).slice(0, 4000)}\`;
      const { value } = yield* LanguageModel.generateObject({ prompt, schema: Extracted }).pipe(
        Effect.provide(AiService.languageModel('com.anthropic.model.claude-haiku-4-5.default').pipe(Layer.orDie)),
      );
      for (const { title, description } of value.tasks) {
        TaskSet.addTask(db, taskSet, title, {
          description,
          [Obj.Meta]: { keys: [{ source: '${TASK_SOURCE}', id: message.id }] },
        });
        yield* Stage.created();
      }
      filed.add(message.id);
      return message;
    }),
  );
  \`\`\`

  An email the model found no task in has no key, so the next run asks about it again; that costs one call per such
  email and files nothing.
`;
