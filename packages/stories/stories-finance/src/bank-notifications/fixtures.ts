//
// Copyright 2026 DXOS.org
//

import { encodeBase64Url } from '@dxos/pipeline-bank';
import { BANK_MAILS, type BankMail } from '@dxos/pipeline-bank/testing';
import type * as Gmail from '@dxos/plugin-google/Gmail';

const toGmailMessage = ({ id, at, from, subject, body }: BankMail): Gmail.Message => {
  const data = encodeBase64Url(body.content);
  return {
    id,
    threadId: id,
    labelIds: ['INBOX'],
    snippet: body.content.slice(0, 100),
    internalDate: String(new Date(at).getTime()),
    payload: {
      headers: [
        { name: 'From', value: from },
        { name: 'To', value: 'me@example.com' },
        { name: 'Subject', value: subject },
        { name: 'Content-Type', value: 'multipart/alternative' },
      ],
      parts: [{ mimeType: body.type, body: { size: body.content.length, data } }],
    },
  };
};

/** pipeline-bank's fictional mailbox of bank mail, served by `Gmail.Api.mock`: newest last, as the mock expects. */
export const bankMailDataset: Gmail.Dataset = {
  labels: [{ id: 'INBOX', type: 'system', name: 'INBOX' }],
  messages: BANK_MAILS.map(toGmailMessage),
};

/** The search an import of this fictional mailbox runs: the banks' sender addresses over the last month. */
export const BANK_QUERY = [
  'from:(alerts@examplebank.com OR service@musterbank.example OR noreply@samplecu.example',
  'OR pkobp.example OR mbank.example OR revolut.example OR ing.example) newer_than:30d',
].join(' ');
