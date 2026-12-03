//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Operation from '@dxos/compute/Operation';
import * as Finance from '@dxos/plugin-finance/Finance';
import * as SpaceCapabilities from '@dxos/plugin-space/SpaceCapabilities';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';

import { IBKR_CONNECTOR_ID, IBKR_INSTITUTION, IBKR_PORTFOLIO_ENTRY } from '../constants.ts';

export default Capability.makeModule(
  Effect.fnUntraced(function* () {
    return [
      Capability.contributeAll(SpaceCapabilities.CreateObjectEntry, [
        {
          // Not a typename: plugin-finance owns the plain Portfolio entry; this one creates a portfolio IBKR syncs.
          id: IBKR_PORTFOLIO_ENTRY,
          createObject: (_props, options) =>
            Operation.invoke(
              SpaceOperation.AddObject,
              {
                object: Finance.makePortfolio({ name: IBKR_INSTITUTION, connector: IBKR_CONNECTOR_ID }),
                target: options.target,
              },
              { spaceId: options.db.spaceId },
            ),
        },
      ]),
    ];
  }),
);
