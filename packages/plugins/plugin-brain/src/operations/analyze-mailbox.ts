//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Progress from '@dxos/app-toolkit/Progress';
import * as Operation from '@dxos/compute/Operation';
import * as Trace from '@dxos/compute/Trace';
import { Database } from '@dxos/echo';
import { Profile, analyze } from '@dxos/pipeline-conversation';
import * as InboxOperation from '@dxos/plugin-inbox/InboxOperation';

import { BrainOperation } from '#types';

/** Reads a whole mailbox for facts, reporting progress as it goes. */
const handler = BrainOperation.AnalyzeMailbox.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({
      mailbox: mailboxRef,
      pageSize = BrainOperation.DEFAULT_ANALYZE_MAILBOX_PAGE_SIZE,
      model,
      provider,
      strict,
    }) {
      const mailbox = yield* Database.load(mailboxRef);
      const feed = yield* Database.load(mailbox.feed);

      // Live progress via trace `status.update` events (`#analyze` key), projected into the runtime
      // ProgressRegistry — same seam as mail sync and the process pipeline.
      const traceWriter = yield* Trace.TraceService;
      const progressKey = InboxOperation.createFactsProgressKey(mailbox);
      let total: number | undefined;
      const reportStatus = (patch: { message?: string; current?: number; total?: number } = {}) => {
        total = patch.total ?? total;
        traceWriter.write(Trace.StatusUpdate, {
          message: patch.message ?? mailbox.name ?? 'Mailbox',
          progress: { key: progressKey, current: patch.current ?? 0, total },
        });
      };
      reportStatus({ current: 0 });

      const { read, facts } = yield* analyze(
        { subject: mailbox, feed },
        {
          profile: Profile.email,
          // Asked for by a person, so it looks at every message rather than stopping at the first ones already read.
          lookback: Number.POSITIVE_INFINITY,
          batchSize: pageSize,
          // Overrides let callers target a local model (e.g. ollama, strict: false) instead of the default one.
          extract: {
            ...(model !== undefined ? { model } : {}),
            ...(provider !== undefined ? { provider } : {}),
            ...(strict !== undefined ? { strict } : {}),
          },
          onProgress: ({ read, total }) => reportStatus({ current: read, total }),
        },
      );
      reportStatus({ message: Progress.STATUS_COMPLETE });
      return { processed: read, facts };
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
