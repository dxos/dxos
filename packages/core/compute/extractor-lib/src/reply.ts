//
// Copyright 2026 DXOS.org
//

import { Message } from '@dxos/types';

/**
 * The prompt that drafts a reply to a conversation: the newest message is the one answered, the earlier ones are its
 * context. `facts` are lines about the participants the caller knows; the model is told to hedge the uncertain ones.
 */
export const replyPrompt = ({
  thread,
  sender,
  facts = '',
}: {
  /** The conversation, oldest message first. */
  readonly thread: readonly Message.Message[];
  /** Who the reply is addressed to. */
  readonly sender: string;
  readonly facts?: string;
}): string => {
  const transcript = thread
    .map((entry) => `From: ${entry.sender.name ?? entry.sender.email ?? 'unknown'}\n${Message.extractText(entry)}`)
    .join('\n---\n');
  return [
    `Draft a reply to the email thread below, addressed to ${sender}.`,
    ...(facts.length > 0
      ? [
          'Use the known facts where relevant, hedging non-certain ones (factuality codes: CT certain, PR probable, PS possible; trailing "-" means negated).',
        ]
      : []),
    'Match the tone of the thread, be concise, and answer any questions the last message asks.',
    'Do not invent commitments or information that is not grounded in the thread or the facts.',
    'Respond with ONLY the reply body text — no subject line, no salutation placeholders like [Name].',
    '',
    ...(facts.length > 0 ? [`Known facts about the participants:\n${facts}`, ''] : []),
    'Thread (oldest first):',
    transcript,
  ].join('\n');
};
