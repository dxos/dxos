//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/**
 * The Inbox skill's `contacts` resource: which senders become contacts, and how a script saves them with the
 * rules `@dxos/extractor-lib` already holds rather than rules of its own.
 */
export const CONTACTS = trim`
  # Contacts from email

  Which senders become contacts, and how a pipeline script saves them. The rules are in \`@dxos/extractor-lib\`;
  use them rather than writing your own.

  A sender becomes a contact only when both hold:
  - They are a person, not a machine: not a no-reply or role address (\`news@\`, \`sales@\`, \`support@\`, ...), and the
    message is not bulk or list mail.
  - The user corresponds with them (the user wrote to them, or they replied to the user), or their domain belongs to
    an Organization the space already has.

  So a newsletter never becomes a contact, and neither does a stranger's first email (a cold pitch). A person whose
  company has no Organization yet gets one, unless their address is free mail.

  The user's own address is the mailbox's name when that is an email address. Otherwise \`deriveCorrespondents\`
  takes the address that more than half the messages are sent to.

  **Zero contacts is often the right answer.** A mailbox that holds only first emails from strangers (no replies,
  no mail the user sent, no known Organizations) yields no contacts. That is the rule working, not a bug: do not
  debug the library or rewrite the rule. Count the reasons with \`contactRejection\` (below), report them in the
  pipeline's result, and tell the user why no contacts were saved. Use a different rule only if the user asks for
  every sender to become a contact.

  A stage that saves contacts, for a pipeline over the mailbox's messages:

  \`\`\`js
  import {
    buildContactGraph,
    contactRejection,
    deriveCorrespondents,
    getIdentityIndex,
    normalizeEmail,
    senderSignals,
  } from '@dxos/extractor-lib';

  const { db } = yield* Database.Service;
  // Everyone the user wrote to or who replied to the user, worked out from the whole feed.
  const correspondents = new Set(deriveCorrespondents(messages, [mailbox.name]).map(({ email }) => email));
  // Finds the people and organizations the space already has, and those this run adds, so none is made twice.
  const index = yield* getIdentityIndex(db, { refresh: true });
  // Why senders were turned down, for the pipeline's result: { 'not-a-correspondent': 9 }.
  const rejected = {};

  const saveContact = Stage.map('save-contact', (message) =>
    Effect.gen(function* () {
      const sender = message.sender;
      const outbound = correspondents.has(normalizeEmail(sender?.email) ?? '');
      const signals = { ...senderSignals(message), outbound };
      const reason = contactRejection(sender?.email, signals, index);
      if (reason) {
        rejected[reason] = (rejected[reason] ?? 0) + 1;
        return message;
      }
      const { contact, organization } = sender ? yield* buildContactGraph(sender, db, { signals, index }) : {};
      if (organization) {
        db.add(organization);
        yield* Stage.created();
      }
      if (contact) {
        db.add(contact);
        yield* Stage.created();
      }
      return message;
    }),
  );
  \`\`\`

  \`buildContactGraph\` returns nothing for a sender that is already a contact, so a second run adds nothing.
  \`CONTACT_REJECTION_REASONS[reason]\` is one sentence per reason, for the reply to the user.
`;
