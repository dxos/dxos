//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

import { SUMMARY_PROMPT } from '../../operations/summarize/summary-prompt.ts';

/**
 * The Inbox skill's `summaries` resource: how a script summarizes mail with the prompt the mailbox's own summarizer
 * uses, through the ready-made stage, and saves the result where the mailbox shows it.
 */
export const SUMMARIES = trim`
  # Summaries of email

  How a pipeline script writes summaries the mailbox shows. \`InboxStage.summaries\` from \`@dxos/pipeline-email\` does
  the work; give it the prompt below word for word, which is the one the mailbox's own summarizer uses.

  - A summary covers a conversation (a thread), not one message: summarizing each reply alone repeats the same
    question and never says where the exchange stands. The stage summarizes the conversation a new message ends, and
    reads its earlier messages from \`InboxStage.threads(feed)\`.
  - It is filed under the thread's newest message with the Add summary operation. The stage skips a message that
    already has one (\`InboxStage.summarizedMessages\`) before calling the model. A later reply makes a new newest
    message, so the next run summarizes the thread again.
  - It summarizes every conversation a person wrote and skips one only machines wrote (newsletters, notifications).
    Do not make a summary depend on contacts: a mailbox of first emails from strangers has no contacts, and the user
    who asks for summaries still wants them.

  The stage, in a pipeline over the mailbox's new messages:

  \`\`\`js
  import AddSummary from 'dxn:org.dxos.operation.inbox.addSummary' with { type: 'dx-operation' };
  import { InboxStage } from '@dxos/pipeline-email';

  const SUMMARY_PROMPT = ${JSON.stringify(SUMMARY_PROMPT)};

  // Context that spans the whole mailbox, read once without a model call.
  const threadOf = yield* InboxStage.threads(feed);
  const summarized = yield* InboxStage.summarizedMessages(
    mailbox.annotations ? yield* Database.load(mailbox.annotations) : undefined,
  );
  const spaceId = yield* Database.spaceId;

  // \`position\` is the routine's Cursor (the handler's \`cursor\` input, loaded), and \`messages\` the mail past it,
  // read with \`Filter.feedCursor\` as the Pipeline skill's script format shows.
  yield* Stream.fromIterable(messages).pipe(
    InboxStage.summaries({
      prompt: SUMMARY_PROMPT,
      threadOf,
      summarized,
      save: (message, text) =>
        Operation.invoke(AddSummary, { mailbox: Ref.make(mailbox), message: message.id, text }, { spaceId }).pipe(
          Effect.map(({ added }) => added),
        ),
    }),
    // ...the pipeline's other stages
    Stream.grouped(PAGE),
    // Advance per page, once the stages have saved the page's work.
    Pipeline.run({
      name: 'Inbox',
      sink: (page) => Effect.sync(() => Cursor.advance(position, Feed.getCursor(page[page.length - 1]))),
    }),
  );
  \`\`\`

  Declare \`AiService.AiService\` (\`import { AiService } from '@dxos/ai'\`) in the operation's \`services\`. To check the
  summaries the stage wrote, open a thread in the mailbox: its summary is the first thing it shows.
`;
