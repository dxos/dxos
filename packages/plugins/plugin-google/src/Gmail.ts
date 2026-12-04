//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { type GoogleMail } from '#apis';

export {
  GoogleMailApi as Api,
  type GoogleMailApiError as ApiError,
  type GoogleMailApiService as ApiService,
  GoogleCredentials as Credentials,
  type GmailDataset as Dataset,
  type GmailHistoryStep as HistoryStep,
} from '#services';

/** A full Gmail message as `messages.get` returns it. */
export type Message = GoogleMail.Message;

/** A MIME part of a {@link Message}. */
export type Part = GoogleMail.Part;

/** A mailbox label. */
export type Label = GoogleMail.Label;
