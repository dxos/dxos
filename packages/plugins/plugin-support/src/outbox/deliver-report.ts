//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Config } from '@dxos/config';
import { log } from '@dxos/log';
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
  save: (uploads: OutboxStore.Uploads) => Effect.Effect<void, SupportSubmitError>;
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
    screenshotUrl =
      (yield* SupportService.uploadIssueFile(endpoint, 'screenshot.jpg', blob)) ??
      (yield* Effect.promise(() => uploadScreenshot(blob, imageServiceUrl)));
    if (screenshotUrl) {
      yield* save({ screenshotUrl });
    } else if (imageServiceUrl && entry.attempts < MAX_SCREENSHOT_ATTEMPTS) {
      return yield* Effect.fail(new SupportSubmitError({ message: 'Failed to upload the screenshot' }));
    } else {
      notes.push('The screenshot could not be uploaded.');
    }
  }

  let { logKey, logUrl } = entry;
  if (!logKey && !logUrl && report.includeLogs) {
    // A report is worth filing without its logs, so a store that cannot be read does not hold it back.
    const logs = yield* Effect.tryPromise(() => observability.support.exportLogs()).pipe(
      Effect.catch(({ cause }) =>
        Effect.sync(() => {
          log.warn('debug logs not exported', { err: cause });
          return undefined;
        }),
      ),
    );
    logUrl = logs && (yield* SupportService.uploadIssueFile(endpoint, 'composer-logs.ndjson.gz', logs));
    if (!logUrl) {
      logKey = yield* SupportService.uploadLogs(observability, true);
    }
    if (logUrl) {
      yield* save({ logUrl });
    } else if (logKey) {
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
    uploadedLogs: { key: logKey, url: logUrl },
    session,
  });
});
