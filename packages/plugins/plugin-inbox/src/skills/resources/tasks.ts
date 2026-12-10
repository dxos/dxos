//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The Inbox skill's `tasks` resource: what counts as a task in an email, and the ready-made stage that files them once
 * per email. Hand-written stages asked the model again on every run and filed reworded duplicates.
 */
export const TASKS = trim`
  # Tasks from email

  How a pipeline script files the tasks an email asks of the user into a task list.

  - A task is directly actionable, assigned to the user (or clearly to someone), strongly implied by the email (no
    speculation), and specific enough that a reader knows what to do next. Most emails have none.
  - \`InboxStage.tasks({ taskSet })\` from \`@dxos/pipeline-email\` asks the model once per new email with that rule,
    files each task under the list, and keys it by the email it came from. It skips an email that already has a task
    before it calls the model, so a run that reads an email again (after the pipeline is reset) files nothing twice.
  - Find the task list by name, or make it once (\`TaskSet.make({ name })\`).

  The stage, in a pipeline over the mailbox's new messages:

  \`\`\`js
  import { InboxStage } from '@dxos/pipeline-email';
  import { Message, TaskSet } from '@dxos/types';

  const taskSet =
    (yield* Database.query(Filter.type(TaskSet.TaskSet)).run).find((set) => set.name === 'Inbox tasks') ??
    (yield* Database.add(TaskSet.make({ name: 'Inbox tasks' })));

  // \`cursor\` is the handler's input (\`input: Source.Input\`): the pipeline's position, which its routine passes.
  yield* Source.feed(feed, { name: 'inbox', cursor, filter: Filter.type(Message.Message) }, (messages) =>
    messages.pipe(
      // ...the pipeline's other stages
      InboxStage.tasks({ taskSet }),
      Pipeline.run({ name: taskSet.name }),
    ),
  );
  \`\`\`

  Declare \`AiService.AiService\` (\`import { AiService } from '@dxos/ai'\`) in the operation's \`services\`: the stage
  calls the model through it.
`;
