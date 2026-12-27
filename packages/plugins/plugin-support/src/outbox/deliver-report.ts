//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Config } from '@dxos/config';
import { log } from '@dxos/log';
import type * as Observability from '@dxos/observability/Observability';

import { type SupportForbiddenError, SupportSubmitError } from '../errors.ts';
import * as SupportService from '../types/SupportService.ts';
import type * as OutboxStore from './OutboxStore.ts';

/** Failed deliveries after which the report is filed without the files that could not be uploaded. */
const MAX_UPLOAD_ATTEMPTS = 3;

export type DeliverReportOptions = {
  config: Config;
  observability: Observability.Observability | undefined;
  save: (uploads: OutboxStore.Uploads) => Effect.Effect<void, SupportSubmitError>;
};

/** Uploads what a queued report still lacks, then files it as a Linear issue. */
export const deliverReport = Effect.fnUntraced(function* (
  entry: OutboxStore.Entry,
  { config, observability, save }: DeliverReportOptions,
): Effect.fn.Return<SupportService.SupportIssueResult, SupportSubmitError | SupportForbiddenError> {
  const endpoint = SupportService.supportEndpoint(config);
  if (!endpoint || !observability) {
    return yield* Effect.fail(new SupportSubmitError({ message: 'The support service is not ready' }));
  }

  const { did, displayName, session, body, ...report } = entry.payload;
  const notes = [`Reported at ${new Date(entry.createdAt).toISOString()}.`];
  const missing: string[] = [];

  let screenshotUrl = entry.screenshotUrl;
  const { screenshot } = entry;
  if (!screenshotUrl && screenshot) {
    // Copied because a Blob part must be backed by an ArrayBuffer, which a driver's bytes need not be.
    const blob = new Blob([new Uint8Array(screenshot.bytes)], { type: screenshot.type });
    screenshotUrl = yield* SupportService.uploadIssueFile(endpoint, 'screenshot.jpg', blob);
    if (screenshotUrl) {
      yield* save({ screenshotUrl });
    } else {
      missing.push('screenshot');
    }
  }

  let logUrl = entry.logUrl;
  if (!logUrl && report.includeLogs) {
    // A report is worth filing without its logs, so a store that cannot be read does not hold it back.
    const logs = yield* Effect.tryPromise(() => observability.support.exportLogs()).pipe(
      Effect.catch(({ cause }) =>
        Effect.sync(() => {
          log.warn('debug logs not exported', { err: cause });
          return undefined;
        }),
      ),
    );
    if (!logs) {
      notes.push('There were no debug logs to attach.');
    } else {
      logUrl = yield* SupportService.uploadIssueFile(endpoint, 'composer-logs.ndjson.gz', logs);
      if (logUrl) {
        yield* save({ logUrl });
      } else {
        missing.push('debug logs');
      }
    }
  }

  if (missing.length > 0) {
    if (entry.attempts < MAX_UPLOAD_ATTEMPTS) {
      return yield* Effect.fail(new SupportSubmitError({ message: `Failed to upload: ${missing.join(', ')}` }));
    }
    notes.push(`Could not be uploaded: ${missing.join(', ')}.`);
  }

  return yield* SupportService.submitSupportIssue({
    endpoint,
    observability,
    report: { ...report, body: `${body}\n\n${notes.join(' ')}` },
    did,
    displayName,
    screenshotUrl,
    uploadedLogs: { url: logUrl },
    session,
  });
});
