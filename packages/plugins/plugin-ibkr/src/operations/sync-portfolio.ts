//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Credential from '@dxos/compute/Credential';
import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';

import { IbkrOperation } from '#types';

import { IBKR_SOURCE } from '../constants.ts';
import { IbkrConnectionError, IbkrSyncError } from '../errors.ts';
import { fetchFlexReportXml } from '../services/index.ts';
import { storeReport } from './portfolio.ts';

const getCredential = Effect.gen(function* () {
  const credential = yield* Credential.CredentialsService.getCredential({ service: IBKR_SOURCE });
  const token = credential.apiKey;
  const queryId = credential.account;
  if (!token || !queryId) {
    return yield* Effect.fail(new IbkrConnectionError());
  }
  return { token, queryId };
});

const handler: Operation.WithHandler<typeof IbkrOperation.SyncPortfolioReport> = IbkrOperation.SyncPortfolioReport.pipe(
  Operation.withHandler(
    Effect.fn(function* ({ portfolio: portfolioRef }) {
      const portfolio = yield* Database.load(portfolioRef);
      const { token, queryId } = yield* getCredential;
      const xml = yield* Effect.tryPromise({
        try: () => fetchFlexReportXml({ token, queryId }),
        catch: (cause) => new IbkrSyncError(cause),
      });
      return yield* storeReport(portfolio, xml);
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
