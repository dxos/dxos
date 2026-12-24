//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Config } from '@dxos/config';
import type * as Observability from '@dxos/observability/Observability';

import { type SupportForbiddenError, SupportSubmitError } from '../errors.ts';
import * as SupportService from '../types/SupportService.ts';
import { uploadScreenshot } from '../util/screenshot.ts';
import type * as OutboxStore from './OutboxStore.ts';

/** Failed screenshot uploads after which the report is filed without the picture. */
const MAX_SCREENSHOT_ATTEMPTS = 3;

export type DeliverReportOptions = {
  config: Config;
  observability: Observability.Observability | undefined;
  imageServiceUrl: string | undefined;
  save: (uploads: { screenshotUrl?: string; logKey?: string }) => Effect.Effect<void, SupportSubmitError>;
};

/** Uploads what a queued report still lacks, then files it as a Linear issue. */
export const deliverReport = Effect.fnUntraced(function* (
  entry: OutboxStore.Entry,
  { config, observability, imageServiceUrl, save }: DeliverReportOptions,
): Effect.fn.Return<SupportService.SupportIssueResult, SupportSubmitError | SupportForbiddenError> {
  const endpoint = SupportService.supportEndpoint(config);
  if (!endpoint || !observability) {
    return yield* Effect.fail(new SupportSubmitError({ message: 'The support service is not ready' }));
  }

  const { did, session, body, ...report } = entry.payload;
  const notes = [`Reported at ${new Date(entry.createdAt).toISOString()}.`];

  let screenshotUrl = entry.screenshotUrl;
  const { screenshot } = entry;
  if (!screenshotUrl && screenshot) {
    // Copied because a Blob part must be backed by an ArrayBuffer, which a driver's bytes need not be.
    const blob = new Blob([new Uint8Array(screenshot.bytes)], { type: screenshot.type });
    screenshotUrl = yield* Effect.promise(() => uploadScreenshot(blob, imageServiceUrl));
    if (screenshotUrl) {
      yield* save({ screenshotUrl });
    } else if (imageServiceUrl && entry.attempts < MAX_SCREENSHOT_ATTEMPTS) {
      return yield* Effect.fail(new SupportSubmitError({ message: 'Failed to upload the screenshot' }));
    } else {
      notes.push('The screenshot could not be uploaded.');
    }
  }

  let logKey = entry.logKey;
  if (!logKey && report.includeLogs) {
    logKey = yield* SupportService.uploadLogs(observability, true);
    if (logKey) {
      yield* save({ logKey });
    } else {
      notes.push('The debug logs could not be uploaded.');
    }
  }

  return yield* SupportService.submitSupportIssue({
    endpoint,
    observability,
    report: { ...report, body: `${body}\n\n${notes.join(' ')}` },
    did,
    screenshotUrl,
    uploadedLogs: { key: logKey },
    session,
  });
});
