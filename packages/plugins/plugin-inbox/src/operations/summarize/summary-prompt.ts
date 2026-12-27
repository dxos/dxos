//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/** What a conversation's summary says; the Inbox skill's `summaries` resource gives a pipeline the same text. */
export const SUMMARY_PROMPT = trim`
  Summarize this email conversation in one or two plain sentences for someone triaging their inbox:
  where the exchange stands now, and any action or deadline it leaves open. Cover the whole thread
  rather than only its latest message, and prefer the most recent state when messages disagree. No
  preamble, no greeting, no heading, no bullet points — just the summary.
`;
