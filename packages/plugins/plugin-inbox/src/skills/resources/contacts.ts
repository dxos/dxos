//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The Inbox skill's `contacts` resource: which senders become contacts, and the ready-made stage a pipeline script
 * saves them with, so the agent writes no rules of its own.
 */
export const CONTACTS = trim`
  # Contacts from email

  Which senders become contacts, and how a pipeline script saves them. The rules are in \`@dxos/extractor-lib\`, and
  \`InboxStage.contacts\` from \`@dxos/pipeline-email\` applies them; use it rather than writing your own.

  A sender becomes a contact only when both hold:
  - They are a person, not a machine: not a no-reply or role address (\`news@\`, \`sales@\`, \`support@\`, ...), and the
    message is not bulk or list mail.
  - The user corresponds with them (the user wrote to them, or they replied to the user), or their domain belongs to
    an Organization the space already has.

  So a newsletter never becomes a contact, and neither does a stranger's first email (a cold pitch). A person whose
  company has no Organization yet gets one, unless their address is free mail.

  The user's own address is the mailbox's name when that is an email address. Otherwise the address that more than
  half the messages are sent to is taken as the user's.

  **Zero contacts is often the right answer.** A mailbox that holds only first emails from strangers (no replies,
  no mail the user sent, no known Organizations) yields no contacts. That is the rule working, not a bug: do not
  debug the library or rewrite the rule. Report the reasons the stage counted in \`rejected\` in the pipeline's result,
  and tell the user why no contacts were saved (\`CONTACT_REJECTION_REASONS[reason]\` from \`@dxos/extractor-lib\` is one
  sentence per reason). Use a different rule only if the user asks for every sender to become a contact.

  The stage, in a pipeline over the mailbox's new messages:

  \`\`\`js
  import { InboxStage } from '@dxos/pipeline-email';

  // Who the user corresponds with spans the whole mailbox, so it is read in full, once, without a model call.
  const correspondents = yield* InboxStage.correspondents(feed, mailbox.name ? [mailbox.name] : []);
  // Why senders were turned down, for the pipeline's result: { 'not-a-correspondent': 9 }.
  const rejected = {};

  // \`position\` is the routine's Cursor (the handler's \`cursor\` input, loaded), and \`messages\` the mail past it,
  // read with \`Filter.feedCursor\` as the Pipeline skill's script format shows.
  yield* Stream.fromIterable(messages).pipe(
    InboxStage.contacts({ correspondents, rejected }),
    // ...the pipeline's other stages
    Stream.grouped(PAGE),
    // Advance per page, once the stages have saved the page's work.
    Pipeline.run({
      name: 'Inbox',
      sink: (page) => Effect.sync(() => Cursor.advance(position, Feed.getCursor(page[page.length - 1]))),
    }),
  );
  \`\`\`

  The stage saves a sender who is already a contact only once, so a second run adds nothing.
`;
